import RedaktKit
import SwiftUI

/// The top card's drag, kept apart from the screen's state so that only
/// the views that need every frame (the slots) redraw every frame.
@MainActor
@Observable
final class FocusDragState {
    var active = false
    var offset: CGSize = .zero

    func update(_ value: CGSize) {
        offset = value
        let now = value != .zero
        if now != active { active = now }
    }
}

/// Focus as a deck: the conversations that need you, one card at a time,
/// classified, with the answer already drafted where there is one. Swipe
/// right to act, left to skip, up to archive.
struct FocusView: View {
    @Bindable var store: MailStore
    var onOpen: (ThreadRoute) -> Void
    var onReply: (Message, ComposeSuggestion?) -> Void

    enum Direction { case left, right, up }

    private enum Phase: Equatable {
        case loading
        case ready(FocusResult, refreshing: Bool)
        case off
        case unavailable(String)
        case failed(String)
    }

    private enum Outcome { case skipped, archived, replied }
    private struct Handled { let item: FocusItem; let outcome: Outcome }

    @State private var phase: Phase = .loading
    @State private var filter: FocusCategory?
    @State private var handled: [Handled] = []
    @State private var replies: [String: ComposeSuggestion] = [:]
    @State private var enabling = false
    @State private var enableError: String?
    /// The top card's displacement, for the screen-wide wash behind it.
    @State private var dragState = FocusDragState()
    /// Where the deck sits on screen, so the slots can flank it.
    @State private var deckFrame: CGRect = .zero
    @Environment(ShellChrome.self) private var chrome
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// While the top card is in hand everything else steps aside.
    private var dragging: Bool { dragState.active }

    private var result: FocusResult? {
        if case .ready(let result, _) = phase { return result }
        return nil
    }

    private var deck: [FocusItem] {
        guard let result else { return [] }
        let done = Set(handled.map(\.item.id))
        return result.items
            .filter { !done.contains($0.id) }
            .filter { filter == nil || $0.category == filter }
            .sorted { rank($0) < rank($1) }
    }

    private func rank(_ item: FocusItem) -> Int {
        FocusCategory.allCases.firstIndex(of: item.category) ?? 9
    }

    var body: some View {
        TitledScreen(title: "Focus") {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    header
                    content
                }
                .padding(.bottom, Theme.Space.s7)
            }
            .scrollBounceBehavior(.basedOnSize)
            .refreshable { await refresh() }
        }
        .background {
            ZStack {
                Theme.surface
                dropSlots
            }
            .ignoresSafeArea()
        }
        .onChange(of: dragging) { _, value in
            withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) { chrome.focusDragging = value }
        }
        .onDisappear { chrome.focusDragging = false }
        .task(id: store.account.id) { await load() }
        .onChange(of: deck.prefix(3).map(\.id), initial: true) { _, ids in
            for id in ids {
                store.prefetchDetail(id)
                if let item = deck.first(where: { $0.id == id }), item.category == .needsReply, replies[id] == nil {
                    Task { replies[id] = try? await store.client.preparedReply(accountId: store.account.id, threadId: id) }
                }
            }
        }
    }

    // MARK: Header

    private var header: some View {
        VStack(alignment: .leading, spacing: Theme.Space.s3) {
            HStack(alignment: .firstTextBaseline) {
                ScreenTitle(text: "Focus")
                Spacer()
                if let result, let date = result.analyzedDate {
                    Text("Last sync \(RedaktFormat.whenOrTime(date))")
                        .font(Type.caption)
                        .foregroundStyle(Theme.textFaint)
                        .padding(.trailing, Theme.Space.s4)
                }
            }
            if let result, !result.items.isEmpty {
                chips(result)
            }
        }
        .padding(.bottom, Theme.Space.s4)
        .blur(radius: dragging ? 14 : 0)
        .opacity(dragging ? 0.35 : 1)
        .animation(Motion.respecting(reduceMotion, Motion.snappy), value: dragging)
    }

    private func chips(_ result: FocusResult) -> some View {
        let done = Set(handled.map(\.item.id))
        let remaining = result.items.filter { !done.contains($0.id) }
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Space.s2) {
                chip(title: "All", count: remaining.count, selected: filter == nil) { filter = nil }
                ForEach(FocusCategory.allCases, id: \.self) { category in
                    let count = remaining.filter { $0.category == category }.count
                    if count > 0 {
                        chip(title: category.shortTitle, count: count, selected: filter == category, tint: tint(category)) {
                            filter = filter == category ? nil : category
                        }
                    }
                }
            }
            .padding(.horizontal, Theme.Space.s4)
            .padding(.vertical, 4)
        }
        .scrollClipDisabled()
        // A horizontal scroller: its drags are its own, not the drawer's.
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { SwipeRowRegistry.shared.update("focus-chips", frame: $0) }
        .onDisappear { SwipeRowRegistry.shared.remove("focus-chips") }
    }

    private func chip(title: String, count: Int, selected: Bool, tint: Color? = nil, action: @escaping () -> Void) -> some View {
        Button {
            Haptic.light()
            withAnimation(Motion.snappy) { action() }
        } label: {
            HStack(spacing: 6) {
                if let tint {
                    Circle().fill(tint).frame(width: 7, height: 7)
                }
                Text(title)
                Text(count, format: .number)
                    .foregroundStyle(selected ? Theme.surface.opacity(0.7) : Theme.textFaint)
            }
            .font(Type.captionMedium)
            .foregroundStyle(selected ? Theme.surface : Theme.text)
            .padding(.horizontal, 12)
            .frame(height: 34)
            .contentShape(Capsule())
        }
        .buttonStyle(PressableStyle(scale: 0.95))
        .glassCapsule(tint: selected ? Theme.text : nil, interactive: true)
        .accessibilityLabel("\(title), \(count)")
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }

    // MARK: Content

    @ViewBuilder
    private var content: some View {
        switch phase {
        case .loading:
            deckSkeleton
        case .off:
            enableState
        case .unavailable(let message):
            EmptyState(title: "Focus isn’t available here", hint: message, image: Icon.focus)
                .frame(minHeight: 420)
        case .failed(let message):
            InlineError(message: message) { Task { await load() } }
        case .ready(let result, let refreshing):
            if deck.isEmpty {
                doneState(result, refreshing: refreshing)
            } else {
                deckView
                    .padding(.bottom, Theme.Space.s6)
            }
        }
    }

    private var deckSkeleton: some View {
        RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous)
            .fill(Theme.shell)
            .frame(height: 380)
            .padding(.horizontal, Theme.Space.s4)
            .redacted(reason: .placeholder)
    }

    // MARK: Deck

    private var deckView: some View {
        let cards = Array(deck.prefix(3))
        return ZStack {
            ForEach(Array(cards.enumerated().reversed()), id: \.element.id) { position, item in
                FocusCard(
                    item: item,
                    body: bodyText(item),
                    reply: replies[item.id],
                    tint: tint(item.category),
                    isTop: position == 0,
                    depth: position,
                    onOpen: { open(item) },
                    onSwipe: { direction in handle(item, direction) },
                    onDrag: position == 0 ? { dragState.update($0) } : nil,
                    moreMenu: { moreMenu(item) }
                )
                .zIndex(Double(3 - position))
                .scaleEffect(1 - CGFloat(position) * 0.045, anchor: .top)
                .offset(y: CGFloat(position) * -14)
                // The cards behind step out entirely while one is in hand;
                // their blurred edges would otherwise shade the slots.
                .opacity(position == 0 ? 1 : dragging ? 0 : position == 2 ? 0.7 : 1)
                .animation(Motion.respecting(reduceMotion, Motion.snappy), value: dragging)
                .animation(Motion.respecting(reduceMotion, Motion.snappy), value: cards.map(\.id))
                .transition(.asymmetric(insertion: .opacity, removal: .identity))
            }
        }
        .padding(.horizontal, Theme.Space.s5 + 4)
        // The cards behind peek 14pt each above the top one; leave room for
        // them so the stack never crowds the chips.
        .padding(.top, Theme.Space.s4 + CGFloat(max(0, cards.count - 1)) * 14)
        .frame(maxWidth: .infinity)
        .animation(Motion.respecting(reduceMotion, Motion.snappy), value: cards.count)
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { frame in
            deckFrame = frame
            SwipeRowRegistry.shared.update("focus-deck", frame: frame)
        }
        .onDisappear { SwipeRowRegistry.shared.remove("focus-deck") }
    }

    @ViewBuilder
    private func moreMenu(_ top: FocusItem) -> some View {
        Button { open(top) } label: { Label("Open conversation", image: Icon.mail) }
        if store.account.can(.markUnread) {
            Button { Task { await store.setUnread(top.id, true) }; handle(top, .left) } label: { Label("Keep unread", image: Icon.unread) }
        }
        if !store.collections.isEmpty {
            Section(store.account.collectionNoun == "label" ? "Add label" : "Move to") {
                ForEach(store.collections) { collection in
                    Button {
                        Task { await store.setCollection(top.id, collectionId: collection.id, selected: true, from: .folder(.inbox)) }
                        handle(top, .left)
                    } label: { Label(collection.name, image: Icon.collection(collection.icon)) }
                }
            }
        }
    }

    // MARK: Drop slots

    private var replyTint: Color {
        let isReply = deck.first.map { $0.category == .needsReply || $0.category == .waiting } ?? false
        return isReply ? Theme.accent : Theme.Swipe.archive
    }

    private var dropSlots: some View {
        FocusDropSlots(
            state: dragState,
            deckFrame: deckFrame,
            isReply: deck.first.map { $0.category == .needsReply || $0.category == .waiting } ?? false,
            replyTint: replyTint,
            reduceMotion: reduceMotion
        )
    }

    // MARK: States

    private func doneState(_ result: FocusResult, refreshing: Bool) -> some View {
        VStack(spacing: Theme.Space.s3) {
            EmptyState(
                title: refreshing && result.items.isEmpty ? "Sorting your inbox" : filter == nil ? "Nothing needs you right now" : "Nothing left in \(filter?.shortTitle ?? "")",
                hint: refreshing && result.items.isEmpty ? "Classifying recent conversations." : "New conversations are sorted as they arrive.",
                image: Icon.focus
            )
            .frame(minHeight: 300)
            if let last = handled.last {
                Button {
                    undo(last)
                } label: {
                    Label("Undo \(last.outcome == .archived ? "archive" : last.outcome == .replied ? "reply" : "skip")", image: Icon.refresh)
                        .font(Type.uiMedium)
                        .padding(.horizontal, 16)
                        .frame(height: 44)
                }
                .buttonStyle(PressableStyle(scale: 0.96))
                .glassCapsule(interactive: true)
            }
        }
        .frame(maxWidth: .infinity)
    }

    private var enableState: some View {
        VStack(alignment: .leading, spacing: Theme.Space.s4) {
            FocusPreviewCard()
            Text("Turn on Focus")
                .font(Type.title)
                .tracking(Type.Tracking.title)
                .foregroundStyle(Theme.text)
            Text("Focus sorts recent conversations by what needs a reply, has a deadline, or is waiting on someone, and drafts replies for the ones that need one. Redakt sends only the email content needed through Vercel AI Gateway, reads bounded message content only when a classification is uncertain, and never sends anything on your behalf. The full terms are in AI settings.")
                .font(Type.ui)
                .foregroundStyle(Theme.textMuted)
                .fixedSize(horizontal: false, vertical: true)
            if let enableError {
                Text(enableError).font(Type.caption).foregroundStyle(Theme.danger)
            }
            Button {
                enable()
            } label: {
                if enabling { ProgressView().tint(Theme.surface) } else { Text("Agree and turn on") }
            }
            .buttonStyle(PrimaryButtonStyle(height: 52))
            .disabled(enabling)
        }
        .padding(.horizontal, Theme.Space.s4)
        .padding(.top, Theme.Space.s3)
    }

    // MARK: Actions

    private func handle(_ item: FocusItem, _ direction: Direction) {
        switch direction {
        case .left:
            Haptic.light()
            withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) { handled.append(Handled(item: item, outcome: .skipped)) }
        case .up:
            Haptic.success()
            withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) { handled.append(Handled(item: item, outcome: .archived)) }
            Task { await store.archive(item.id, from: .folder(.inbox)) }
        case .right:
            if item.category == .needsReply || item.category == .waiting {
                Haptic.light()
                withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) { handled.append(Handled(item: item, outcome: .replied)) }
                Task {
                    if let detail = try? await store.loadDetail(item.id), let message = detail.messages.last {
                        onReply(message, replies[item.id])
                    }
                }
            } else {
                handle(item, .up)
            }
        }
    }

    private func undo(_ last: Handled) {
        Haptic.light()
        withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) { handled.removeAll { $0.item.id == last.item.id } }
        if last.outcome == .archived {
            Task { await store.move(last.item.id, to: .inbox, from: .folder(.archived)) }
        }
    }

    private func open(_ item: FocusItem) {
        onOpen(ThreadRoute(threadId: item.id, viewSegment: item.thread.folder, subject: item.thread.subject))
    }

    private func bodyText(_ item: FocusItem) -> String {
        if let detail = store.cachedDetail(item.id), let message = detail.messages.last {
            if let text = message.text, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return text.trimmingCharacters(in: .whitespacesAndNewlines)
            }
            if let html = message.html, !html.isEmpty {
                return EmailDocument.plainText(html)
            }
        }
        return item.thread.snippet
    }

    private func tint(_ category: FocusCategory) -> Color {
        switch category {
        case .needsReply: Theme.accent
        case .deadline: Theme.Folder.rose
        case .waiting: Theme.Folder.amber
        case .informational: Theme.Folder.blue
        case .lowPriority: Theme.Folder.neutral
        }
    }

    // MARK: Loading

    private var cacheKey: String { "redakt.focus.\(store.account.id)" }

    private func cachedResult() -> FocusResult? {
        guard let data = UserDefaults.standard.data(forKey: cacheKey) else { return nil }
        return try? JSONDecoder().decode(FocusResult.self, from: data)
    }

    private func cache(_ result: FocusResult) {
        if let data = try? JSONEncoder().encode(result) { UserDefaults.standard.set(data, forKey: cacheKey) }
    }

    private func load() async {
        // Show the last deck at once; the network only ever improves on it.
        if let cached = cachedResult(), !cached.items.isEmpty {
            phase = .ready(cached, refreshing: true)
        } else {
            phase = .loading
        }
        do {
            let status = try await store.client.focusStatus(accountId: store.account.id)
            if let snapshot = status.snapshot {
                cache(snapshot)
                phase = .ready(snapshot, refreshing: status.stale)
                if status.stale, status.refreshing != true { await refresh() }
            } else {
                if case .loading = phase {
                    phase = .ready(FocusResult(items: [], analyzedAt: "", total: 0), refreshing: true)
                }
                await refresh()
            }
        } catch {
            settle(after: error)
        }
    }

    private func refresh() async {
        if case .ready(let result, _) = phase { phase = .ready(result, refreshing: true) }
        do {
            let result = try await store.client.refreshFocus(accountId: store.account.id)
            cache(result)
            withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) {
                phase = .ready(result, refreshing: false)
            }
        } catch {
            settle(after: error)
        }
    }

    /// A failed refresh keeps whatever deck is showing; only an empty screen
    /// gets the error.
    private func settle(after error: Error) {
        if case .ready(let result, _) = phase, !result.items.isEmpty {
            phase = .ready(result, refreshing: false)
        } else if let cached = cachedResult(), !cached.items.isEmpty {
            phase = .ready(cached, refreshing: false)
        } else {
            phase = describe(error)
        }
    }

    private func enable() {
        enabling = true
        enableError = nil
        Task {
            defer { enabling = false }
            do {
                _ = try await store.client.updateAiSettings(AiSettingsInput(enabled: true, composerEnabled: true, prepareReplies: true, consent: true))
                Haptic.success()
                await load()
            } catch {
                enableError = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }

    private func describe(_ error: Error) -> Phase {
        guard let api = error as? APIError else { return .failed(error.localizedDescription) }
        switch api {
        case .server(let status, let message):
            if status == 409 { return .off }
            if status == 503 { return .unavailable(message ?? "This server has no AI gateway configured.") }
            return .failed(message ?? api.errorDescription ?? "Focus could not read this mailbox.")
        default:
            return .failed(api.errorDescription ?? "Focus could not read this mailbox.")
        }
    }
}

// MARK: - Card

/// One conversation on the deck. The top card follows the finger and tilts;
/// past a threshold it flies off and the action fires.
private struct FocusCard: View {
    var item: FocusItem
    var bodyText: String
    var reply: ComposeSuggestion?
    var tint: Color
    var isTop: Bool
    var depth: Int
    var onOpen: () -> Void
    var onSwipe: (FocusView.Direction) -> Void
    var moreMenu: () -> AnyView

    init<MoreMenu: View>(item: FocusItem, body: String, reply: ComposeSuggestion?, tint: Color, isTop: Bool, depth: Int, onOpen: @escaping () -> Void, onSwipe: @escaping (FocusView.Direction) -> Void, onDrag: ((CGSize) -> Void)? = nil, @ViewBuilder moreMenu: @escaping () -> MoreMenu) {
        self.onDrag = onDrag
        self.item = item
        self.bodyText = body
        self.reply = reply
        self.tint = tint
        self.isTop = isTop
        self.depth = depth
        self.onOpen = onOpen
        self.onSwipe = onSwipe
        self.moreMenu = { AnyView(moreMenu()) }
    }

    @State private var drag: CGSize = .zero
    @State private var replyExpanded = false
    /// Where the finger landed on the card, as a fraction of its size. All
    /// scaling happens about this point, so the card stays under the finger.
    @State private var grip: UnitPoint = .center
    @State private var cardSize: CGSize?
    var onDrag: ((CGSize) -> Void)?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private let commit: CGFloat = 80
    /// Archive sits well above the deck; the card has to travel to it.
    private let upCommit: CGFloat = 220

    private var isReply: Bool { item.category == .needsReply || item.category == .waiting }

    /// How far toward each edge the card has gone, 0…1. Vertical wins when
    /// the drag is mostly upward, so the three tints never mix.
    private var progress: (left: CGFloat, right: CGFloat, up: CGFloat) {
        let upward = drag.height < 0 && abs(drag.height) > abs(drag.width)
        let up = upward ? min(1, -drag.height / commit) : 0
        let right = upward ? 0 : min(1, max(0, drag.width) / commit)
        let left = upward ? 0 : min(1, max(0, -drag.width) / commit)
        return (up: up, right: right, left: left) as (left: CGFloat, right: CGFloat, up: CGFloat)
    }

    private var inHand: Bool { isTop && drag != .zero }

    @State private var compactSize: CGSize?

    /// Shifts the compact face so its grip point sits over the full face's.
    private var compactOffset: CGFloat {
        guard let full = cardSize, let small = compactSize else { return 0 }
        return grip.y * (full.height - small.height)
    }

    /// How committed the drag is toward its target, 0…1, eased so the shrink
    /// builds over the whole approach rather than finishing in the first inch.
    private var pull: CGFloat {
        let upward = drag.height < 0 && abs(drag.height) > abs(drag.width)
        let raw = upward ? min(1, -drag.height / (upCommit * 1.2)) : min(1, abs(drag.width) / (commit * 1.8))
        return raw * raw * (3 - 2 * raw)
    }

    var body: some View {
        // One view the whole time, so the drag never loses its target; the
        // full and compact faces cross-fade inside it.
        // Both faces align at the grip point, so the compact face appears
        // exactly where the finger is on the full one.
        ZStack(alignment: Alignment(horizontal: .center, vertical: .top)) {
            card
                .opacity(inHand ? 0 : 1)
                .onGeometryChange(for: CGSize.self) { $0.size } action: { cardSize = $0 }
            compactCard
                .opacity(inHand ? 1 : 0)
                .allowsHitTesting(false)
                .onGeometryChange(for: CGSize.self) { $0.size } action: { compactSize = $0 }
                .offset(y: compactOffset)
        }
        // In hand it drops to 72%, then keeps shrinking as it nears a slot,
        // always about the point under the finger so it never jumps.
        .scaleEffect(inHand ? 0.72 - 0.22 * pull : 1, anchor: grip)
        .rotationEffect(.degrees(Double(drag.width / 28)), anchor: grip)
        .animation(Motion.respecting(reduceMotion, Motion.snappy), value: inHand)
        .offset(drag)
            .gesture(isTop ? swipe : nil)
            .onTapGesture { if isTop { onOpen() } }
            .accessibilityElement(children: .contain)
            .accessibilityActions {
                Button("Open") { onOpen() }
                Button("Skip") { onSwipe(.left) }
                Button("Archive") { onSwipe(.up) }
                Button("Reply") { onSwipe(.right) }
            }
    }

    private var swipe: some Gesture {
        DragGesture(minimumDistance: 8)
            .onChanged { value in
                if drag == .zero, let size = cardSize, size.width > 0, size.height > 0 {
                    grip = UnitPoint(
                        x: min(1, max(0, value.startLocation.x / size.width)),
                        y: min(1, max(0, value.startLocation.y / size.height))
                    )
                }
                var transaction = Transaction()
                transaction.disablesAnimations = true
                withTransaction(transaction) {
                    drag = value.translation
                }
                onDrag?(drag)
            }
            .onEnded { value in
                let dx = value.translation.width
                let dy = value.translation.height
                let vx = value.predictedEndTranslation.width - dx
                let vy = value.predictedEndTranslation.height - dy
                let direction: FocusView.Direction?
                if (dy < -upCommit && abs(dy) > abs(dx)) || (vy < -900 && dy < -60) {
                    direction = .up
                } else if dx > commit || (vx > 350 && dx > 30) {
                    direction = .right
                } else if dx < -commit || (vx < -350 && dx < -30) {
                    direction = .left
                } else {
                    direction = nil
                }
                guard let direction else {
                    withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) { drag = .zero }
                    onDrag?(.zero)
                    return
                }
                let fling: CGSize
                switch direction {
                case .up: fling = CGSize(width: dx * 0.4, height: -900)
                case .right: fling = CGSize(width: 700, height: dy)
                case .left: fling = CGSize(width: -700, height: dy)
                }
                withAnimation(Motion.respecting(reduceMotion, .snappy(duration: 0.28, extraBounce: 0))) { drag = fling }
                onDrag?(fling)
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(160))
                    onSwipe(direction)
                    onDrag?(.zero)
                }
            }
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Category pill and date up top, as before.
            HStack(spacing: Theme.Space.s2) {
                Text(item.category.shortTitle)
                    .font(Type.captionMedium)
                    .foregroundStyle(item.category == .lowPriority ? Theme.text : .white)
                    .padding(.horizontal, 11)
                    .frame(height: 28)
                    .background(tint, in: Capsule())
                Spacer()
                Text(RedaktFormat.when(item.thread.dateValue))
                    .font(Type.caption)
                    .foregroundStyle(Theme.textFaint)
            }

            HStack(alignment: .center, spacing: Theme.Space.s3) {
                Avatar(name: item.thread.from.name, email: item.thread.from.email, image: item.thread.from.image, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.thread.from.label)
                        .font(Type.bodySemibold)
                        .foregroundStyle(Theme.text)
                        .lineLimit(1)
                    Text(item.thread.from.email)
                        .font(Type.caption)
                        .foregroundStyle(Theme.textFaint)
                        .lineLimit(1)
                }
            }
            .padding(.top, Theme.Space.s4)

            Text(item.thread.subject.isEmpty ? "No subject" : item.thread.subject)
                .font(.inter(21, .semibold, relativeTo: .title3))
                .tracking(-0.5)
                .foregroundStyle(Theme.text)
                .lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, Theme.Space.s4)

            Text(bodyText)
                .font(Type.ui)
                .lineSpacing(4)
                .foregroundStyle(Theme.textMuted)
                .lineLimit(reply == nil ? 7 : replyExpanded ? 2 : 4)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, Theme.Space.s2)

            if let reply {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: Theme.Space.s2) {
                        Text("Drafted reply")
                            .font(Type.captionMedium)
                            .foregroundStyle(Theme.accentText)
                        Spacer()
                        Button {
                            Haptic.light()
                            withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) { replyExpanded.toggle() }
                        } label: {
                            Glyph(Icon.chevronDown, size: 14)
                                .foregroundStyle(Theme.textMuted)
                                .rotationEffect(.degrees(replyExpanded ? 180 : 0))
                                .frame(width: 28, height: 28)
                                .background(Theme.active, in: Circle())
                                .contentShape(Circle())
                        }
                        .buttonStyle(PressableStyle(scale: 0.9))
                        .accessibilityLabel(replyExpanded ? "Collapse drafted reply" : "Show full drafted reply")
                    }
                    if replyExpanded {
                        // Its own scroll view, so a drag inside reads as
                        // scrolling the reply rather than moving the card.
                        ScrollView {
                            Text(reply.plainText)
                                .font(Type.ui)
                                .lineSpacing(3)
                                .foregroundStyle(Theme.text)
                                .fixedSize(horizontal: false, vertical: true)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .frame(maxHeight: 180)
                        .scrollIndicators(.hidden)
                    } else {
                        // Paragraph breaks would spend the line budget on
                        // blanks; the preview reads as one run of text.
                        Text(reply.plainText.replacingOccurrences(of: "\n\n", with: " ").replacingOccurrences(of: "\n", with: " "))
                            .font(Type.ui)
                            .lineSpacing(3)
                            .foregroundStyle(Theme.text)
                            .lineLimit(3)
                    }
                }
                .padding(Theme.Space.s3)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Theme.shell, in: RoundedRectangle(cornerRadius: Theme.Radius.xl, style: .continuous))
                .padding(.top, Theme.Space.s3)
            }

            Spacer(minLength: Theme.Space.s2)
            footer
        }
        .padding(Theme.Space.s4)
        .frame(maxWidth: .infinity, minHeight: 340, alignment: .topLeading)
        .background(Theme.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous)
                .strokeBorder(Theme.line, lineWidth: 1)
        )
        // No cast shadow while the wash is up: on color it reads as a dark box.
        .shadow(color: .black.opacity(inHand ? 0 : depth == 0 ? 0.18 : 0.08), radius: depth == 0 ? 24 : 10, y: depth == 0 ? 12 : 4)
        .contentShape(RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
    }
}

extension FocusCard {
    /// The card while it is being dragged: just enough to know which one.
    var compactCard: some View {
        VStack(alignment: .leading, spacing: Theme.Space.s2) {
            HStack(spacing: Theme.Space.s2) {
                Text(item.category.shortTitle)
                    .font(Type.captionMedium)
                    .foregroundStyle(item.category == .lowPriority ? Theme.text : .white)
                    .padding(.horizontal, 10)
                    .frame(height: 24)
                    .background(tint, in: Capsule())
                Spacer()
                Text(RedaktFormat.shortWhen(item.thread.dateValue))
                    .font(Type.caption)
                    .foregroundStyle(Theme.textFaint)
            }
            HStack(spacing: Theme.Space.s3) {
                Avatar(name: item.thread.from.name, email: item.thread.from.email, image: item.thread.from.image, size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.thread.from.label)
                        .font(Type.bodySemibold)
                        .foregroundStyle(Theme.text)
                        .lineLimit(1)
                    Text(item.thread.subject.isEmpty ? "No subject" : item.thread.subject)
                        .font(Type.ui)
                        .foregroundStyle(Theme.textMuted)
                        .lineLimit(1)
                }
            }
            Text(bodyText)
                .font(Type.ui)
                .foregroundStyle(Theme.textFaint)
                .lineLimit(2)
        }
        .padding(Theme.Space.s4)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(Theme.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous).strokeBorder(Theme.line, lineWidth: 1))
        .contentShape(RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
    }

    /// Quick actions as the card's own footer: skip, archive, reply, more.
    var footer: some View {
        HStack(spacing: Theme.Space.s2) {
            footerButton(Icon.close, "Skip") { onSwipe(.left) }
            footerButton(Icon.archive, "Archive") { onSwipe(.up) }
            Spacer()
            Menu { moreMenu() } label: {
                Glyph(Icon.more, size: 18)
                    .foregroundStyle(Theme.text)
                    .frame(width: 44, height: 44)
                    .background(Theme.active, in: Circle())
                    .contentShape(Circle())
            }
            .buttonStyle(PressableStyle(scale: 0.9))
            .accessibilityLabel("More")
            Button {
                Haptic.light()
                onSwipe(.right)
            } label: {
                HStack(spacing: 8) {
                    Glyph(item.category == .needsReply || item.category == .waiting ? Icon.reply : Icon.archive, size: 18)
                    Text(item.category == .needsReply || item.category == .waiting ? "Reply" : "Done")
                }
                .font(Type.uiSemibold)
                .foregroundStyle(Theme.surface)
                .padding(.horizontal, 18)
                .frame(height: 44)
                .background(Theme.text, in: Capsule())
                .contentShape(Capsule())
            }
            .buttonStyle(PressableStyle(scale: 0.95))
        }
        .padding(.top, Theme.Space.s2)
    }

    private func footerButton(_ icon: String, _ label: String, action: @escaping () -> Void) -> some View {
        Button {
            Haptic.light()
            action()
        } label: {
            Glyph(icon, size: 18)
                .foregroundStyle(Theme.text)
                .frame(width: 44, height: 44)
                .background(Theme.active, in: Circle())
                .contentShape(Circle())
        }
        .buttonStyle(PressableStyle(scale: 0.9))
        .accessibilityLabel(label)
    }
}

/// A static sample card for the first-run state, so the promise is visible
/// before anyone agrees to anything.
private struct FocusPreviewCard: View {
    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.s3) {
            Text("Needs reply")
                .font(Type.captionMedium)
                .foregroundStyle(.white)
                .padding(.horizontal, 11).frame(height: 28)
                .background(Theme.accent, in: Capsule())
            Text("Calendar: design critique")
                .font(.inter(20, .semibold, relativeTo: .title3)).tracking(-0.4).foregroundStyle(Theme.text)
            Text("A response, approval, or decision appears to be waiting for you.")
                .font(Type.caption).foregroundStyle(Theme.accent)
            Text("Thursday 16:00–16:45, room 2. Bring work in progress; we’ll go through the reader and the list.")
                .font(Type.ui).foregroundStyle(Theme.textMuted).lineLimit(3)
        }
        .padding(Theme.Space.s4)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(Theme.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous).strokeBorder(Theme.line, lineWidth: 1))
        .shadow(color: .black.opacity(0.12), radius: 20, y: 10)
        .accessibilityHidden(true)
    }
}

/// Three targets around the card, one per side, like app icons on a home
/// screen: glass at rest, filled in their color as the card nears. Its own
/// view, so the per-frame drag redraws only these.
private struct FocusDropSlots: View {
    var state: FocusDragState
    var deckFrame: CGRect
    var isReply: Bool
    var replyTint: Color
    var reduceMotion: Bool

    private static let commit: CGFloat = 80
    private static let upCommit: CGFloat = 220

    private var dragging: Bool { state.active }

    /// How far the top card has gone toward each edge, 0…1. Vertical wins
    /// when the drag is mostly upward, so only one slot lights up.
    private var dragProgress: (left: CGFloat, right: CGFloat, up: CGFloat) {
        let drag = state.offset
        let upward = drag.height < 0 && abs(drag.height) > abs(drag.width)
        let up = upward ? min(1, -drag.height / Self.upCommit) : 0
        let right = upward ? 0 : min(1, max(0, drag.width) / Self.commit)
        let left = upward ? 0 : min(1, max(0, -drag.width) / Self.commit)
        return (left, right, up)
    }

    var body: some View {
        let p = dragProgress
        let deck = deckFrame
        GeometryReader { geometry in
            let screen = geometry.frame(in: .global)
            let midY = deck.midY - screen.minY
            let side: CGFloat = 84
            ZStack {
                slot(icon: Icon.close, label: "Skip", tint: Theme.textMuted, armed: p.left > 0.5)
                    .frame(width: side, height: side)
                    .position(x: side / 2 + Theme.Space.s3, y: midY)
                slot(icon: isReply ? Icon.reply : Icon.archive, label: isReply ? "Reply" : "Done", tint: replyTint, armed: p.right > 0.5)
                    .frame(width: side, height: side)
                    .position(x: screen.width - side / 2 - Theme.Space.s3, y: midY)
                slot(icon: Icon.archive, label: "Archive", tint: Theme.Swipe.archive, armed: p.up > 0.5)
                    .frame(width: side, height: side)
                    .position(x: deck.midX - screen.minX, y: max(side / 2 + 64, deck.minY - screen.minY - side / 2 - 8))
            }
        }
        .opacity(dragging ? 1 : 0)
        .animation(Motion.respecting(reduceMotion, Motion.snappy), value: dragging)
        .allowsHitTesting(false)
    }

    private func slot(icon: String, label: String, tint: Color, armed: Bool) -> some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        return ZStack {
            // Glass at rest; a solid block of the action's color once armed.
            Color.clear
                .glassSurface(shape, tint: nil, interactive: true)
                .opacity(armed ? 0 : 1)
            shape.fill(tint)
                .opacity(armed ? 1 : 0)
            VStack(spacing: 6) {
                Glyph(icon, size: 24)
                Text(label).font(Type.captionMedium)
            }
            .foregroundStyle(armed ? .white : Theme.text)
        }
        // Pops up in place when the card is lifted and steps up once armed:
        // two discrete springs, so the glass is not re-rendered every frame.
        .scaleEffect(dragging ? (armed ? 1.12 : 1) : 0.7)
        .animation(Motion.respecting(reduceMotion, Motion.snappy), value: dragging)
        .animation(Motion.respecting(reduceMotion, Motion.snappy), value: armed)
    }
}
