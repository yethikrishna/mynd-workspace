import RedaktKit
import SwiftUI

/// A conversation: day headings, one card per message, reply actions at
/// the end. Mirrors the web reader; the toolbar lives in the bottom bar.
struct ThreadDetailView: View {
    @Bindable var store: MailStore
    var route: ThreadRoute
    var onReply: (ComposeIntent.Mode, Message?) -> Void

    @Environment(ShellChrome.self) private var chrome
    @Environment(\.dismiss) private var dismiss
    @Environment(\.sentSignal) private var sentSignal
    @AppStorage("redakt.theme") private var theme = ThemePreference.system.rawValue
    @State private var detail: ThreadDetail?
    @State private var error: String?
    @State private var starred = false

    private var view: MailView { route.view }

    var body: some View {
        Group {
            if let detail {
                reader(detail)
            } else if let error {
                InlineError(message: error) { Task { await load() } }
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: Theme.Space.s4) {
                        header(subject: route.subject, count: nil)
                        SkeletonRows(count: 3)
                    }
                    .padding(Theme.Space.s4)
                }
            }
        }
        .background(Theme.surface.ignoresSafeArea())
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let detail {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    if store.account.can(.archive), view != .folder(.archived) {
                        Button(action: archive) { Glyph(Icon.archive, size: 21) }
                            .accessibilityLabel("Archive")
                    }
                    if store.account.can(.trash), view != .folder(.trash) {
                        Button { move(.trash) } label: { Glyph(Icon.trash, size: 21) }
                            .accessibilityLabel("Move to trash")
                    } else if store.account.can(.spam), view != .folder(.spam) {
                        Button { move(.spam) } label: { Glyph(Icon.spam, size: 21) }
                            .accessibilityLabel("Mark as spam")
                    }
                    if store.account.can(.star) {
                        Button(action: toggleStar) { Glyph(starred ? Icon.starFilled : Icon.star, size: 21) }
                            .tint(starred ? Theme.accentText : nil)
                            .accessibilityLabel(starred ? "Unstar" : "Star")
                    } else if store.account.can(.markUnread) {
                        Button(action: markUnread) { Glyph(Icon.unread, size: 21) }
                            .accessibilityLabel("Mark as unread")
                    }
                    moreMenu(detail)
                }
            }
        }
        .task(id: route) { await load() }
        .onChange(of: sentSignal) { _, _ in Task { await load(quietly: true) } }
        .onDisappear { chrome.threadActions = nil }
    }

    // MARK: Reader

    private func reader(_ detail: ThreadDetail) -> some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                header(subject: detail.subject, count: detail.messages.count)
                    .padding(.horizontal, Theme.Space.s4)
                    .padding(.bottom, Theme.Space.s6)

                ForEach(Array(detail.messages.enumerated()), id: \.element.id) { index, message in
                    if index > 0 {
                        Divider().overlay(Theme.line)
                            .padding(.vertical, Theme.Space.s5)
                    }
                    MessageCard(
                        message: message,
                        userEmail: store.account.email,
                        accountId: store.account.id,
                        client: store.client,
                        expanded: index == detail.messages.count - 1 || detail.messages.count <= 3
                    )
                }
                Color.clear.frame(height: Theme.Space.s7)
            }
            .padding(.top, Theme.Space.s2)
            .padding(.bottom, Theme.Space.s6)
            .frame(maxWidth: 720)
            .frame(maxWidth: .infinity)
        }
        .scrollIndicators(.hidden)
    }

    private func header(subject: String, count: Int?) -> some View {
        VStack(alignment: .leading, spacing: Theme.Space.s1) {
            Text(subject.isEmpty ? "No subject" : subject)
                .font(.inter(22, .semibold, relativeTo: .title2))
                .tracking(-0.5)
                .foregroundStyle(Theme.text)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            HStack(spacing: 4) {
                Text(view.title(collections: store.collections))
                if let count, count > 1 {
                    Text("·")
                    Text("\(count) messages")
                }
            }
            .font(Type.caption)
            .foregroundStyle(Theme.textFaint)
        }
    }

    // MARK: Toolbar

    private func moreMenu(_ detail: ThreadDetail) -> some View {
        Menu {
            if store.account.can(.markUnread) {
                Button { markUnread() } label: { Label("Mark as unread", image: Icon.unread) }
            }
            if store.account.can(.star) {
                Button { toggleStar() } label: {
                    Label(starred ? "Remove star" : "Star", image: starred ? Icon.star : Icon.starFilled)
                }
            }
            if view != .folder(.inbox), view != .folder(.smart) {
                Button { move(.inbox) } label: { Label("Move to inbox", image: Icon.inbox) }
            }
            if store.account.can(.spam), view != .folder(.spam) {
                Button { move(.spam) } label: { Label("Mark as spam", image: Icon.spam) }
            }
            if store.account.can(.trash), view != .folder(.trash) {
                Button(role: .destructive) { move(.trash) } label: { Label("Move to trash", image: Icon.trash) }
            }
            if store.account.can(.collections), !store.collections.isEmpty {
                Section(store.account.collectionNoun == "label" ? "Labels" : "Folders") {
                    ForEach(store.collections) { collection in
                        let selected = detail.collectionIds?.contains(collection.id) ?? false
                        Button {
                            setCollection(collection, !selected)
                        } label: {
                            Label(collection.name, image: selected ? Icon.check : Icon.collection(collection.icon))
                        }
                    }
                }
            }
        } label: {
            Glyph(Icon.more, size: 21)
        }
        .accessibilityLabel("More")
    }

    // MARK: Loading and actions

    private func load(quietly: Bool = false) async {
        if !quietly { error = nil }
        // Show what the list already fetched at once; the network refreshes it.
        if detail == nil, let cached = store.cachedDetail(route.threadId) {
            detail = cached
            starred = cached.isStarred
            publishActions()
            await store.markRead(cached, in: view)
        }
        do {
            let loaded = try await store.loadDetail(route.threadId)
            detail = loaded
            starred = loaded.isStarred
            publishActions()
            await store.markRead(loaded, in: view)
        } catch APIError.unauthorized {
            store.shellError = APIError.unauthorized.errorDescription
        } catch {
            self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func publishActions() {
        chrome.threadActions = ThreadActions(
            canArchive: store.account.can(.archive) && view != .folder(.archived),
            canTrash: store.account.can(.trash) && view != .folder(.trash),
            canSpam: store.account.can(.spam) && view != .folder(.spam),
            canStar: store.account.can(.star),
            canMarkUnread: store.account.can(.markUnread),
            starred: starred,
            archive: archive,
            trash: { move(.trash) },
            spam: { move(.spam) },
            toggleStar: toggleStar,
            markUnread: markUnread,
            reply: { mode in onReply(mode, detail?.messages.last) }
        )
    }

    private func archive() {
        let id = route.threadId
        leave()
        Task { await store.archive(id, from: view) }
    }

    private func move(_ destination: APIClient.MoveDestination) {
        let id = route.threadId
        leave()
        Task { await store.move(id, to: destination, from: view) }
    }

    private func markUnread() {
        let id = route.threadId
        leave()
        Task { await store.setUnread(id, true) }
    }

    private func toggleStar() {
        withAnimation(Motion.snappy) {
            starred.toggle()
            publishActions()
        }
        let value = starred
        Task { await store.setStarred(route.threadId, value) }
        if !value, view == .folder(.starred) { leave() }
    }

    private func setCollection(_ collection: MailCollection, _ selected: Bool) {
        var ids = Set(detail?.collectionIds ?? [])
        if selected { ids.insert(collection.id) } else { ids.remove(collection.id) }
        detail?.collectionIds = Array(ids)
        let id = route.threadId
        if collection.kind == .folder || (!selected && view.collectionId == collection.id) { leave() }
        Task { await store.setCollection(id, collectionId: collection.id, selected: selected, from: view) }
    }

    private func leave() {
        Haptic.success()
        chrome.threadActions = nil
        dismiss()
    }
}
