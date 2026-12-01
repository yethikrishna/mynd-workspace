import Foundation
import Observation
import RedaktKit

/// The signed-in mailbox: accounts, the selected account, its folder counts
/// and collections, plus a cache of list models so a thread opened from a
/// list can update that list in place.
@MainActor
@Observable
final class MailStore {
    let client: APIClient
    private(set) var user: SessionUser
    private(set) var accounts: [MailAccount]
    private(set) var account: MailAccount
    private(set) var folderCounts: [String: Int]
    private(set) var collections: [MailCollection]
    private(set) var demoMode: Bool
    private(set) var reloading = false
    var shellError: String?

    /// The list currently shown under the Inbox tab.
    var view: MailView = .folder(.inbox)

    private var lists: [String: ThreadListModel] = [:]
    private let onSessionExpired: () -> Void

    /// Conversations already fetched, so opening one is instant. Filled from
    /// the list as rows appear and refreshed quietly when a thread is opened.
    private(set) var details: [String: ThreadDetail] = [:]
    private var prefetching: Set<String> = []

    init(client: APIClient, shell: MailShell, onSessionExpired: @escaping () -> Void) {
        self.client = client
        self.user = shell.user
        self.accounts = shell.accounts
        self.account = shell.account
        self.folderCounts = shell.folderCounts
        self.collections = shell.collections
        self.demoMode = shell.demoMode
        self.onSessionExpired = onSessionExpired
    }

    var viewTitle: String { view.title(collections: collections) }

    func count(for folder: MailFolderId) -> Int {
        folderCounts[folder.rawValue] ?? 0
    }

    func collection(for view: MailView) -> MailCollection? {
        guard let id = view.collectionId else { return nil }
        return collections.first(where: { $0.id == id })
    }

    // MARK: Shell

    func reload(accountId: String? = nil) async {
        reloading = true
        defer { reloading = false }
        do {
            let shell = try await client.shell(accountId: accountId ?? account.id)
            apply(shell)
            shellError = nil
        } catch APIError.unauthorized {
            onSessionExpired()
        } catch {
            shellError = (error as? APIError)?.errorDescription ?? error.localizedDescription
        }
    }

    func switchAccount(_ id: String) async {
        guard id != account.id else { return }
        lists.removeAll()
        details.removeAll()
        view = .folder(.inbox)
        await reload(accountId: id)
    }

    private func apply(_ shell: MailShell) {
        user = shell.user
        accounts = shell.accounts
        account = shell.account
        folderCounts = shell.folderCounts
        collections = shell.collections
        demoMode = shell.demoMode
        if let id = view.collectionId, !collections.contains(where: { $0.id == id }) {
            view = .folder(.inbox)
        }
    }

    // MARK: Details

    func cachedDetail(_ id: String) -> ThreadDetail? { details[id] }

    func prefetchDetail(_ id: String) {
        guard details[id] == nil, !prefetching.contains(id) else { return }
        prefetching.insert(id)
        Task(priority: .utility) {
            defer { prefetching.remove(id) }
            if let detail = try? await client.thread(accountId: account.id, id: id) {
                details[id] = detail
            }
        }
    }

    @discardableResult
    func loadDetail(_ id: String) async throws -> ThreadDetail {
        let detail = try await client.thread(accountId: account.id, id: id)
        details[id] = detail
        return detail
    }

    // MARK: Lists

    func list(for view: MailView) -> ThreadListModel {
        let key = "\(account.id)|\(view.segment)"
        if let existing = lists[key] { return existing }
        let model = ThreadListModel(client: client, accountId: account.id, view: view)
        lists[key] = model
        return model
    }

    private func forEachList(_ body: (ThreadListModel) -> Void) {
        for model in lists.values { body(model) }
    }

    // MARK: Thread mutations

    /// Opening an unread thread marks it read, the way the web does on click.
    func markRead(_ thread: ThreadDetail, in view: MailView) async {
        guard thread.unread, account.can(.markUnread) else { return }
        forEachList { $0.setUnread(thread.id, false) }
        await perform { try await client.setUnread(accountId: account.id, threadId: thread.id, unread: false) }
    }

    func setUnread(_ threadId: String, _ unread: Bool) async {
        forEachList { $0.setUnread(threadId, unread) }
        await perform { try await client.setUnread(accountId: account.id, threadId: threadId, unread: unread) }
    }

    func setStarred(_ threadId: String, _ starred: Bool) async {
        forEachList { $0.setStarred(threadId, starred) }
        if !starred { list(for: .folder(.starred)).remove(threadId) }
        await perform { try await client.setStarred(accountId: account.id, threadId: threadId, starred: starred) }
    }

    func archive(_ threadId: String, from view: MailView) async {
        list(for: view).remove(threadId)
        await perform { try await client.archive(accountId: account.id, threadId: threadId, from: view) }
    }

    func move(_ threadId: String, to destination: APIClient.MoveDestination, from view: MailView) async {
        list(for: view).remove(threadId)
        await perform { try await client.move(accountId: account.id, threadId: threadId, to: destination, from: view) }
    }

    func setCollection(_ threadId: String, collectionId: String, selected: Bool, from view: MailView) async {
        if !selected, view.collectionId == collectionId { list(for: view).remove(threadId) }
        await perform {
            try await client.setCollection(accountId: account.id, threadId: threadId, collectionId: collectionId, selected: selected, from: view)
        }
    }

    /// Runs a mutation, then refreshes counts so the drawer stays honest.
    private func perform(_ work: () async throws -> Void) async {
        do {
            try await work()
            await reload()
        } catch APIError.unauthorized {
            onSessionExpired()
        } catch {
            shellError = (error as? APIError)?.errorDescription ?? error.localizedDescription
            forEachList { model in Task { await model.load(reset: true) } }
        }
    }
}

/// One folder's page of threads and its filters.
@MainActor
@Observable
final class ThreadListModel {
    let client: APIClient
    let accountId: String
    let view: MailView

    private(set) var threads: [MailThread] = []
    private(set) var total = 0
    private(set) var unread = 0
    private(set) var hasMore = false
    private(set) var nextCursor: String?
    private(set) var loading = false
    private(set) var loadingMore = false
    private(set) var loadedOnce = false
    var error: String?

    var unreadOnly = false { didSet { Task { await load(reset: true) } } }
    var withAttachments = false { didSet { Task { await load(reset: true) } } }
    var sort: ThreadSort = .date { didSet { Task { await load(reset: true) } } }
    var order: ThreadOrder = .desc { didSet { Task { await load(reset: true) } } }

    init(client: APIClient, accountId: String, view: MailView) {
        self.client = client
        self.accountId = accountId
        self.view = view
    }

    private var baseQuery: ThreadListQuery {
        ThreadListQuery(unread: unreadOnly, hasAttachment: withAttachments, sort: sort, order: order)
    }

    func loadIfNeeded() async {
        guard !loadedOnce, !loading else { return }
        await load(reset: true)
    }

    func load(reset: Bool) async {
        if reset { loading = true }
        defer { loading = false }
        do {
            let page = try await client.threads(accountId: accountId, view: view, query: baseQuery)
            threads = page.threads
            total = page.total
            unread = page.unread
            hasMore = page.hasMore
            nextCursor = page.nextCursor
            error = nil
            loadedOnce = true
        } catch {
            self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            loadedOnce = true
        }
    }

    func loadMore() async {
        guard hasMore, !loadingMore, !loading else { return }
        loadingMore = true
        defer { loadingMore = false }
        var query = baseQuery
        if let nextCursor {
            query.cursor = nextCursor
        } else {
            query.offset = threads.count
        }
        do {
            let page = try await client.threads(accountId: accountId, view: view, query: query)
            let known = Set(threads.map(\.id))
            threads.append(contentsOf: page.threads.filter { !known.contains($0.id) })
            total = page.total
            hasMore = page.hasMore
            nextCursor = page.nextCursor
        } catch {
            self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
        }
    }

    // Local edits, applied before the server answers.

    func remove(_ id: String) {
        guard let index = threads.firstIndex(where: { $0.id == id }) else { return }
        if threads[index].unread { unread = max(0, unread - 1) }
        threads.remove(at: index)
        total = max(0, total - 1)
    }

    func setUnread(_ id: String, _ value: Bool) {
        guard let index = threads.firstIndex(where: { $0.id == id }), threads[index].unread != value else { return }
        threads[index].unread = value
        unread = max(0, unread + (value ? 1 : -1))
    }

    func setStarred(_ id: String, _ value: Bool) {
        guard let index = threads.firstIndex(where: { $0.id == id }) else { return }
        threads[index].favorite = value
    }
}
