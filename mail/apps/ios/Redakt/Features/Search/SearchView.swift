import RedaktKit
import SwiftUI

/// Search results for whatever is typed in the bar below. With nothing
/// typed it offers where to look and what was searched before.
struct SearchView: View {
    @Bindable var store: MailStore
    var onOpen: (ThreadRoute) -> Void

    @Environment(ShellChrome.self) private var chrome
    @AppStorage("redakt.recentSearches") private var recentData = Data()
    @State private var scope: MailView = .folder(.inbox)
    @State private var results: [MailThread] = []
    @State private var total = 0
    @State private var searching = false
    @State private var error: String?
    @State private var task: Task<Void, Never>?

    private var query: String { chrome.searchText.trimmingCharacters(in: .whitespaces) }

    private var recents: [String] {
        (try? JSONDecoder().decode([String].self, from: recentData)) ?? []
    }

    var body: some View {
        TitledScreen(title: "Search") {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .center, spacing: Theme.Space.s3) {
                        ScreenTitle(text: "Search")
                        scopeMenu
                            .padding(.trailing, Theme.Space.s4)
                    }
                    .padding(.bottom, Theme.Space.s3)
                    content
                }
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .background(Theme.surface.ignoresSafeArea())
        .onChange(of: chrome.searchText) { _, _ in schedule() }
        .onChange(of: chrome.searchSubmitted) { _, _ in
            remember(query)
            schedule(immediately: true)
        }
        .onChange(of: scope) { _, _ in schedule(immediately: true) }
        .onAppear { scope = store.view.collectionId == nil ? store.view : .folder(.inbox) }
    }

    // MARK: Scope

    private var scopeMenu: some View {
            Menu {
                ForEach(store.account.visibleFolders, id: \.self) { folder in
                    Button { scope = .folder(folder) } label: {
                        Label(folder.title, image: scope == .folder(folder) ? Icon.check : Icon.folder(folder))
                    }
                }
                if !store.collections.isEmpty {
                    Section(store.account.collectionNoun == "label" ? "Labels" : "Folders") {
                        ForEach(store.collections) { collection in
                            Button { scope = .collection(collection.id) } label: {
                                Label(collection.name, image: scope == .collection(collection.id) ? Icon.check : Icon.collection(collection.icon))
                            }
                        }
                    }
                }
            } label: {
                HStack(spacing: 4) {
                    Text(scope.title(collections: store.collections)).lineLimit(1)
                    Glyph(Icon.chevronDown, size: 12)
                }
                .font(Type.uiMedium)
                .foregroundStyle(Theme.text)
                .padding(.horizontal, 14)
                .frame(height: 36)
                .contentShape(Capsule())
            }
            .buttonStyle(PressableStyle(scale: 0.96))
            .glassCapsule(interactive: true)
            .accessibilityLabel("Search in \(scope.title(collections: store.collections))")
    }

    // MARK: Content

    @ViewBuilder
    private var content: some View {
        if query.isEmpty {
            suggestions
        } else if searching && results.isEmpty {
            SkeletonRows(count: 4)
        } else if let error {
            InlineError(message: error) { schedule(immediately: true) }
        } else if results.isEmpty {
            EmptyState(title: "No matches for “\(query)”", hint: "Try fewer words, or another folder.")
                .frame(minHeight: 260)
        } else {
            Text(total == 1 ? "1 result" : "\(total) results")
                .font(Type.caption)
                .monospacedDigit()
                .foregroundStyle(Theme.textFaint)
                .padding(.horizontal, Theme.Space.s4)
                .padding(.bottom, Theme.Space.s1)
            ForEach(results) { thread in
                Button {
                    remember(query)
                    onOpen(ThreadRoute(threadId: thread.id, viewSegment: scope.segment, subject: thread.subject))
                } label: {
                    ThreadRow(thread: thread)
                }
                .buttonStyle(RowButtonStyle())
            }
        }
    }

    /// Before typing: past searches, then the places search can look.
    private var suggestions: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !recents.isEmpty {
                HStack {
                    SectionLabel(text: "Recent")
                    Spacer()
                    Button("Clear") { recentData = Data() }
                        .font(Type.captionMedium)
                        .foregroundStyle(Theme.textFaint)
                }
                .padding(.horizontal, Theme.Space.s4)
                .padding(.bottom, Theme.Space.s1)
                ForEach(recents, id: \.self) { term in
                    suggestionRow(icon: Icon.pending, title: term) {
                        chrome.searchText = term
                    }
                }
                Color.clear.frame(height: Theme.Space.s4)
            }
            SectionLabel(text: "Suggestions")
                .padding(.horizontal, Theme.Space.s4)
                .padding(.bottom, Theme.Space.s1)
            suggestionRow(icon: Icon.unread, title: "Unread in \(scope.title(collections: store.collections))", detail: "Filter") {
                chrome.searchText = "is:unread"
            }
            suggestionRow(icon: Icon.attach, title: "With attachments", detail: "Filter") {
                chrome.searchText = "has:attachment"
            }
            ForEach(store.collections.prefix(4)) { collection in
                suggestionRow(icon: Icon.collection(collection.icon), title: collection.name, detail: store.account.collectionNoun.capitalized) {
                    scope = .collection(collection.id)
                }
            }
        }
    }

    private func suggestionRow(icon: String, title: String, detail: String? = nil, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: Theme.Space.s3) {
                Glyph(icon, size: 18)
                    .foregroundStyle(Theme.textMuted)
                    .frame(width: 36, height: 36)
                    .background(Theme.active, in: RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous))
                Text(title).font(Type.body).foregroundStyle(Theme.text).lineLimit(1)
                Spacer()
                if let detail {
                    Text(detail).font(Type.caption).foregroundStyle(Theme.textFaint)
                }
            }
            .padding(.horizontal, Theme.Space.s4)
            .frame(height: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowButtonStyle())
    }

    // MARK: Search

    private func remember(_ term: String) {
        guard !term.isEmpty, !term.hasPrefix("is:"), !term.hasPrefix("has:") else { return }
        var list = recents.filter { $0.caseInsensitiveCompare(term) != .orderedSame }
        list.insert(term, at: 0)
        recentData = (try? JSONEncoder().encode(Array(list.prefix(6)))) ?? Data()
    }

    private func schedule(immediately: Bool = false) {
        task?.cancel()
        let text = query
        guard !text.isEmpty else {
            results = []
            total = 0
            searching = false
            return
        }
        task = Task {
            if !immediately { try? await Task.sleep(for: .milliseconds(280)) }
            guard !Task.isCancelled else { return }
            searching = true
            defer { searching = false }
            // "is:unread" and "has:attachment" map to the list filters.
            var listQuery = ThreadListQuery(limit: 50)
            var words: [String] = []
            for word in text.split(separator: " ") {
                switch word.lowercased() {
                case "is:unread": listQuery.unread = true
                case "has:attachment": listQuery.hasAttachment = true
                default: words.append(String(word))
                }
            }
            listQuery.q = words.isEmpty ? nil : words.joined(separator: " ")
            do {
                let page = try await store.client.threads(accountId: store.account.id, view: scope, query: listQuery)
                guard !Task.isCancelled else { return }
                results = page.threads
                total = page.total
                error = nil
            } catch {
                guard !Task.isCancelled else { return }
                self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}
