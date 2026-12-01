import RedaktKit
import SwiftUI

/// A folder or collection: the web's thread list, with swipe actions in
/// place of hover buttons and pull to refresh in place of the toolbar.
struct ThreadListView: View {
    @Bindable var store: MailStore
    var view: MailView
    var onOpen: (ThreadRoute) -> Void
    var onOpenDraft: (MailThread) -> Void = { _ in }
    @Environment(ShellChrome.self) private var chrome
    @State private var lastOffset: CGFloat = 0
    @State private var swipes = SwipeCoordinator()

    private var model: ThreadListModel { store.list(for: view) }

    var body: some View {
        @Bindable var model = model
        TitledScreen(title: view.title(collections: store.collections), onScroll: trackScroll) {
            content
        }
            .background(Theme.surface.ignoresSafeArea())
            .refreshable {
                await model.load(reset: true)
                await store.reload()
            }
            .task(id: "\(store.account.id)|\(view.segment)") {
                await model.loadIfNeeded()
            }
    }

    private func trackScroll(_ offset: CGFloat) {
        let delta = offset - lastOffset
        if abs(delta) > 6 {
            let compact = delta > 0 && offset > 80
            if chrome.barCompact != compact { chrome.barCompact = compact }
            lastOffset = offset
        }
        if offset <= 0, chrome.barCompact { chrome.barCompact = false }
    }

    private var title: String { view.title(collections: store.collections) }

    @ViewBuilder
    private var content: some View {
        if store.account.status != .connected {
            ScrollView { VStack(spacing: 0) { ScreenTitle(text: title); accountNotice } }
        } else if model.loading && model.threads.isEmpty {
            ScrollView { VStack(spacing: 0) { ScreenTitle(text: title); SkeletonRows() } }
        } else if let error = model.error, model.threads.isEmpty {
            ScrollView { VStack(spacing: 0) { ScreenTitle(text: title); InlineError(message: error) { Task { await model.load(reset: true) } } } }
        } else if model.threads.isEmpty {
            ScrollView { VStack(spacing: 0) { ScreenTitle(text: title); EmptyState(title: emptyTitle, hint: emptyHint).frame(minHeight: 360) } }
        } else {
            list
        }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                ScreenTitle(text: title)
                ForEach(model.threads) { thread in
                    SwipeableRow(id: thread.id, leading: leadingActions(thread), trailing: trailingActions(thread)) {
                        Button {
                            if swipes.openRow != nil {
                                swipes.openRow = nil
                            } else if view == .folder(.drafts), thread.draftId != nil {
                                onOpenDraft(thread)
                            } else {
                                onOpen(ThreadRoute(threadId: thread.id, viewSegment: view.segment, subject: thread.subject))
                            }
                        } label: {
                            ThreadRow(thread: thread)
                        }
                        .buttonStyle(RowButtonStyle())
                    }
                    .onAppear { store.prefetchDetail(thread.id) }
                    .transition(.asymmetric(insertion: .opacity, removal: .opacity.combined(with: .scale(scale: 0.98, anchor: .center))))
                }

                if model.hasMore {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, Theme.Space.s4)
                        .task { await model.loadMore() }
                } else if model.total > 0 {
                    Text(model.total == 1 ? "1 conversation" : "\(model.total) conversations")
                        .font(Type.caption)
                        .monospacedDigit()
                        .foregroundStyle(Theme.textFaint)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, Theme.Space.s5)
                }
            }
            .animation(Motion.reflow, value: model.threads.map(\.id))
        }
        .environment(swipes)
        .onScrollPhaseChange { _, phase in
            if phase != .idle, swipes.openRow != nil { swipes.openRow = nil }
        }
    }

    private func leadingActions(_ thread: MailThread) -> [SwipeAction] {
        var actions: [SwipeAction] = []
        if store.account.can(.archive), view != .folder(.archived) {
            actions.append(SwipeAction(id: "archive", icon: Icon.archive, label: "Archive", tint: Theme.Swipe.archive) {
                Task { await store.archive(thread.id, from: view) }
            })
        }
        if store.account.can(.markUnread) {
            actions.append(SwipeAction(
                id: "unread",
                icon: thread.unread ? Icon.read : Icon.unread,
                label: thread.unread ? "Mark as read" : "Mark as unread",
                tint: Theme.Swipe.unread
            ) {
                Task { await store.setUnread(thread.id, !thread.unread) }
            })
        }
        return actions
    }

    private func trailingActions(_ thread: MailThread) -> [SwipeAction] {
        var actions: [SwipeAction] = []
        if store.account.can(.trash), view != .folder(.trash) {
            actions.append(SwipeAction(id: "trash", icon: Icon.trash, label: "Move to trash", tint: Theme.Swipe.trash) {
                Task { await store.move(thread.id, to: .trash, from: view) }
            })
        } else if store.account.can(.spam), view != .folder(.spam) {
            actions.append(SwipeAction(id: "spam", icon: Icon.spam, label: "Mark as spam", tint: Theme.Swipe.trash) {
                Task { await store.move(thread.id, to: .spam, from: view) }
            })
        } else if store.account.can(.archive), view != .folder(.archived) {
            actions.append(SwipeAction(id: "archive", icon: Icon.archive, label: "Archive", tint: Theme.Swipe.archive) {
                Task { await store.archive(thread.id, from: view) }
            })
        }
        if store.account.can(.star) {
            actions.append(SwipeAction(
                id: "star",
                icon: thread.isStarred ? Icon.star : Icon.starFilled,
                label: thread.isStarred ? "Unstar" : "Star",
                tint: Theme.Swipe.star
            ) {
                Task { await store.setStarred(thread.id, !thread.isStarred) }
            })
        }
        if !store.collections.isEmpty, store.account.can(.collections), view.collectionId == nil {
            // The first folder or label is one swipe away; the rest live in the thread menu.
            if let collection = store.collections.first {
                actions.append(SwipeAction(id: "collection", icon: Icon.move, label: "Move to \(collection.name)", tint: Theme.Swipe.folder) {
                    Task { await store.setCollection(thread.id, collectionId: collection.id, selected: true, from: view) }
                })
            }
        }
        return actions
    }

    private var emptyTitle: String {
        if model.unreadOnly || model.withAttachments { return "Nothing matches these filters" }
        switch view {
        case .folder(.inbox): return "You’re all caught up"
        case .folder(.smart): return "Nothing unread"
        case .folder(.starred): return "No starred conversations"
        case .folder(.drafts): return "No drafts"
        case .folder(.sent): return "Nothing sent yet"
        case .folder(.spam): return "No spam"
        case .folder(.trash): return "Trash is empty"
        case .folder(.archived): return "Nothing archived"
        case .collection: return "This \(store.account.collectionNoun) is empty"
        }
    }

    private var emptyHint: String? {
        if model.unreadOnly || model.withAttachments { return "Clear a filter to see more." }
        switch view {
        case .folder(.inbox): return "New mail lands here."
        case .collection: return "Move a conversation here from its actions."
        default: return nil
        }
    }

    @ViewBuilder
    private var accountNotice: some View {
        switch store.account.status {
        case .setup:
            EmptyState(title: "Finish domain setup first", hint: "Point your domain at Redakt on the web, then this mailbox can receive mail.", image: Icon.world) {
                OpenWebButton(path: "mail/settings/domains", title: "Open domain setup")
            }
        case .reauthorize:
            EmptyState(title: "Reconnect \(store.account.email)", hint: "Google needs you to sign in again before this mailbox can sync.", image: Icon.warning) {
                OpenWebButton(path: "mail/settings/account", title: "Reconnect on the web")
            }
        case .connected:
            EmptyView()
        }
    }
}

struct OpenWebButton: View {
    var path: String
    var title: String
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL

    var body: some View {
        Button(title) { openURL(model.server.baseURL.appending(path: path)) }
            .buttonStyle(SoftButtonStyle())
    }
}

/// One conversation. Sender and subject go bold while unread; the blue dot
/// is the only color in the row.
struct ThreadRow: View {
    var thread: MailThread

    var body: some View {
        HStack(alignment: .center, spacing: 0) {
            Avatar(name: thread.from.name, email: thread.from.email, image: thread.from.image, size: 44)
                .padding(.leading, Theme.Space.s4)
                .padding(.trailing, Theme.Space.s3)
                .opacity(thread.unread ? 1 : 0.7)

            VStack(alignment: .leading, spacing: 1) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(thread.from.label)
                        .font(thread.unread ? Type.bodySemibold : Type.bodyMedium)
                        .foregroundStyle(thread.unread ? Theme.text : Theme.textMuted)
                        .lineLimit(1)
                    if thread.messageCount > 1 {
                        Text(thread.messageCount, format: .number)
                            .font(Type.caption)
                            .monospacedDigit()
                            .foregroundStyle(Theme.textFaint)
                    }
                    Spacer(minLength: Theme.Space.s2)
                    // Icons center on the date text instead of hanging from its baseline.
                    HStack(spacing: 6) {
                        if thread.hasFiles {
                            Glyph(Icon.attach, size: 14)
                                .foregroundStyle(Theme.textFaint)
                        }
                        if thread.isStarred {
                            Glyph(Icon.starFilled, size: 14)
                                .foregroundStyle(Theme.accentText)
                        }
                        Text(RedaktFormat.shortWhen(thread.dateValue))
                            .font(thread.unread ? Type.uiSemibold : Type.ui)
                            .monospacedDigit()
                            .foregroundStyle(thread.unread ? Theme.text : Theme.textFaint)
                        Glyph(Icon.chevronRight, size: 15)
                            .foregroundStyle(Theme.textFaint.opacity(0.7))
                    }
                    .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 6 }
                }
                Text(thread.subject.isEmpty ? "No subject" : thread.subject)
                    .font(thread.unread ? Type.uiSemibold : Type.ui)
                    .foregroundStyle(thread.unread ? Theme.text : Theme.textMuted)
                    .lineLimit(1)
                Text(thread.snippet.isEmpty ? " " : thread.snippet)
                    .font(Type.ui)
                    .foregroundStyle(Theme.textFaint)
                    .lineLimit(1)
            }
            .padding(.trailing, Theme.Space.s4)
        }
        .padding(.vertical, 10)
        .background(Theme.surface)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel(accessibilityText)
    }

    private var accessibilityText: String {
        var parts = [thread.unread ? "Unread" : nil, thread.from.label, thread.subject, RedaktFormat.shortWhen(thread.dateValue)]
        if thread.hasFiles { parts.append("has attachment") }
        if thread.isStarred { parts.append("starred") }
        return parts.compactMap { $0 }.joined(separator: ", ")
    }
}

/// A table-cell press: the row washes with the hover tone while touched.
struct RowButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .overlay(configuration.isPressed ? Theme.hover : .clear)
            .animation(Motion.press, value: configuration.isPressed)
    }
}

/// Unread, attachments, and sort controls for the current list.
struct ListFilterMenu: View {
    @Bindable var model: ThreadListModel
    var canSort: Bool

    var body: some View {
        Menu {
            Toggle(isOn: $model.unreadOnly) { Label("Unread only", image: Icon.unread) }
            Toggle(isOn: $model.withAttachments) { Label("With attachments", image: Icon.attach) }
            if canSort {
                Section("Sort by") {
                    Picker("Sort by", selection: $model.sort) {
                        Text("Date").tag(ThreadSort.date)
                        Text("Sender").tag(ThreadSort.from)
                        Text("Subject").tag(ThreadSort.subject)
                    }
                    Picker("Order", selection: $model.order) {
                        Text("Newest first").tag(ThreadOrder.desc)
                        Text("Oldest first").tag(ThreadOrder.asc)
                    }
                }
            }
        } label: {
            Glyph(Icon.filter, size: 21)
        }
        .accessibilityLabel("Filter")
    }
}
