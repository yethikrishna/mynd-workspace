import RedaktKit
import SwiftUI

enum ShellTab: Hashable, CaseIterable {
    case inbox, focus, search

    var title: String {
        switch self {
        case .inbox: "Inbox"
        case .focus: "Focus"
        case .search: "Search"
        }
    }

    var icon: String {
        switch self {
        case .inbox: Icon.inbox
        case .focus: Icon.focus
        case .search: Icon.search
        }
    }
}

struct ThreadRoute: Hashable {
    var threadId: String
    var viewSegment: String
    var subject: String

    var view: MailView { MailView(segment: viewSegment) ?? .folder(.inbox) }
}

/// The signed-in frame: a side drawer for folders and accounts, a navigation
/// stack per tab, and the floating glass bar.
struct MailShellView: View {
    @Bindable var store: MailStore
    @Environment(AppModel.self) private var model
    @State private var chrome = ShellChrome()
    @State private var tab: ShellTab = .inbox
    @State private var path: [ThreadRoute] = []
    @State private var drawerOpen = false
    @State private var composing: ComposeIntent?
    @State private var settingsOpen = false
    @State private var accountsOpen = false
    @State private var newCollection: CollectionDraft?
    /// Bumps after a send, so an open thread reloads and shows the reply.
    @State private var sentSignal = 0

    var body: some View {
        DrawerContainer(isOpen: $drawerOpen, edgeSwipeEnabled: path.isEmpty && !chrome.focusDragging) {
            FolderDrawer(
                store: store,
                tab: tab,
                onClose: { drawerOpen = false },
                onOpen: { view in
                    // A folder always lands on the inbox tab, even when it
                    // is the folder already showing behind Focus or Search.
                    if tab != .inbox { select(tab: .inbox) }
                    withAnimation(Motion.snappy) { store.view = view }
                },
                onSettings: {
                    drawerOpen = false
                    settingsOpen = true
                },
                onCompose: {
                    drawerOpen = false
                    composing = ComposeIntent(mode: .new)
                },
                onSearch: {
                    drawerOpen = false
                    select(tab: .search)
                },
                onFocus: {
                    drawerOpen = false
                    select(tab: .focus)
                },
                onNewCollection: {
                    drawerOpen = false
                    newCollection = CollectionDraft()
                }
            )
        } content: {
            NavigationStack(path: $path) {
                root
                    .navigationDestination(for: ThreadRoute.self) { route in
                        ThreadDetailView(store: store, route: route, onReply: { mode, message in
                            composing = ComposeIntent(mode: mode, message: message)
                        })
                    }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                @Bindable var chrome = chrome
                BottomBar(
                    mode: !path.isEmpty ? .thread : (tab == .search ? .search : .tabs),
                    tab: tab,
                    compact: chrome.barCompact && path.isEmpty && tab != .search,
                    hidden: chrome.focusDragging,
                    threadActions: chrome.threadActions,
                    searchText: $chrome.searchText,
                    onSelect: select(tab:),
                    onCompose: { composing = ComposeIntent(mode: .new) },
                    onBack: { if !path.isEmpty { path.removeLast() } },
                    onSubmitSearch: { chrome.searchSubmitted += 1 },
                    onCloseSearch: {
                        chrome.searchText = ""
                        select(tab: .inbox)
                    }
                )
            }
        }
        .environment(chrome)
        .sheet(item: $composing) { intent in
            ComposeView(store: store, intent: intent) { _ in
                sentSignal += 1
            }
        }
        .sheet(isPresented: $settingsOpen) {
            SettingsView(store: store)
        }
        .sheet(isPresented: $accountsOpen) {
            AccountSheet(store: store)
        }
        .sheet(item: $newCollection) { draft in
            CollectionEditorSheet(store: store, draft: draft)
        }
        .onChange(of: store.view) { _, _ in
            path.removeAll()
            tab = .inbox
        }
        .onChange(of: path.isEmpty) { _, empty in
            if empty { chrome.threadActions = nil }
        }
    }

    @ViewBuilder
    private var root: some View {
        Group {
            switch tab {
            case .inbox:
                ThreadListView(store: store, view: store.view, onOpen: { route in path.append(route) }, onOpenDraft: { thread in
                    Task {
                        if let detail = try? await store.client.thread(accountId: store.account.id, id: thread.id) {
                            composing = ComposeIntent(mode: .draft, message: detail.messages.last, draftId: detail.draftId ?? thread.draftId)
                        }
                    }
                })
                    .id("\(store.account.id)|\(store.view.segment)")
            case .focus:
                FocusView(store: store, onOpen: { route in path.append(route) }, onReply: { message, reply in
                    composing = ComposeIntent(mode: .reply, message: message, preparedReply: reply)
                })
                    .id(store.account.id)
            case .search:
                SearchView(store: store, onOpen: { route in path.append(route) })
                    .id(store.account.id)
            }
        }
        .id(tab)
        .transition(.blurFade)
        .environment(\.sentSignal, sentSignal)
        .toolbar {
            if #available(iOS 26.0, *) {
                ToolbarItem(placement: .topBarLeading) { menuButton }
                    .sharedBackgroundVisibility(chrome.focusDragging ? .hidden : .visible)
            } else {
                ToolbarItem(placement: .topBarLeading) { menuButton }
            }
            // The same item on every tab, so the header never re-lays out; off
            // the inbox it is invisible and, on iOS 26, loses its glass too.
            if #available(iOS 26.0, *) {
                ToolbarItem(placement: .topBarTrailing) {
                    ListFilterMenu(model: store.list(for: store.view), canSort: store.account.can(.sort))
                        .opacity(tab == .inbox ? 1 : 0)
                        .disabled(tab != .inbox)
                        .accessibilityHidden(tab != .inbox)
                }
                .sharedBackgroundVisibility(tab == .inbox ? .visible : .hidden)
                // A fixed spacer keeps the filter and the avatar in separate
                // glass circles instead of one shared pill.
                ToolbarSpacer(.fixed, placement: .topBarTrailing)
                ToolbarItem(placement: .topBarTrailing) { accountButton }
                    .sharedBackgroundVisibility(chrome.focusDragging ? .hidden : .visible)
            } else {
                ToolbarItem(placement: .topBarTrailing) {
                    ListFilterMenu(model: store.list(for: store.view), canSort: store.account.can(.sort))
                        .opacity(tab == .inbox ? 1 : 0)
                        .disabled(tab != .inbox)
                        .accessibilityHidden(tab != .inbox)
                }
                ToolbarItem(placement: .topBarTrailing) { accountButton }
            }
        }
    }

    private var menuButton: some View {
        Button {
            Haptic.light()
            drawerOpen = true
        } label: {
            Glyph(Icon.menu, size: 21)
        }
        .accessibilityLabel("Folders and accounts")
        .opacity(chrome.focusDragging ? 0 : 1)
        .animation(Motion.snappy, value: chrome.focusDragging)
    }

    /// Just the avatar, as Gmail does it; the sheet has the rest.
    private var accountButton: some View {
        Button {
            Haptic.light()
            accountsOpen = true
        } label: {
            // Sized to sit inside the same glass circle as the filter beside it.
            Avatar(name: store.user.name, email: store.account.email, image: store.account.image ?? store.user.image, size: 24)
        }
        .buttonStyle(PressableStyle(scale: 0.92))
        .opacity(chrome.focusDragging ? 0 : 1)
        .animation(Motion.snappy, value: chrome.focusDragging)
        .accessibilityLabel("Accounts, \(store.account.email)")
    }

    private func select(tab next: ShellTab) {
        Haptic.light()
        if !path.isEmpty { path.removeAll() }
        withAnimation(Motion.snappy) {
            tab = next
            chrome.barCompact = false
        }
    }
}

private struct SentSignalKey: EnvironmentKey {
    static let defaultValue = 0
}

extension EnvironmentValues {
    /// Increments after a message is sent from anywhere in the shell.
    var sentSignal: Int {
        get { self[SentSignalKey.self] }
        set { self[SentSignalKey.self] = newValue }
    }
}
