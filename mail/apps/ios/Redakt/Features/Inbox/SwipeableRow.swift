import SwiftUI

/// One circular action revealed by swiping a row.
struct SwipeAction: Identifiable {
    var id: String
    var icon: String
    var label: String
    var tint: Color
    var perform: () -> Void
}

/// Which row is open, so opening one closes the others and a scroll closes all.
@MainActor
@Observable
final class SwipeCoordinator {
    var openRow: String?
}

/// A row that slides to reveal round actions in a tray, after Mail on iOS 26.
/// The row follows the finger 1:1; release settles on a spring; dragging
/// past half the width commits the first action with a nudge.
struct SwipeableRow<Content: View>: View {
    var id: String
    var leading: [SwipeAction]
    var trailing: [SwipeAction]
    @ViewBuilder var content: () -> Content

    @Environment(SwipeCoordinator.self) private var coordinator
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var offset: CGFloat = 0
    @State private var width: CGFloat = 0
    @State private var startOffset: CGFloat = 0
    @State private var armed = false
    @State private var committing = false

    private let circle: CGFloat = 44
    private let gap: CGFloat = 8
    private let trayPadding: CGFloat = 6
    private let margin: CGFloat = 12

    private func trayWidth(_ actions: [SwipeAction]) -> CGFloat {
        guard !actions.isEmpty else { return 0 }
        return CGFloat(actions.count) * circle + CGFloat(actions.count - 1) * gap + trayPadding * 2
    }

    private var openLeading: CGFloat { leading.isEmpty ? 0 : trayWidth(leading) + margin * 2 }
    private var openTrailing: CGFloat { trailing.isEmpty ? 0 : trayWidth(trailing) + margin * 2 }
    private var commitDistance: CGFloat { max(width * 0.5, 180) }

    var body: some View {
        content()
            .offset(x: offset)
            .background(alignment: .leading) { tray(leading, edge: .leading) }
            .background(alignment: .trailing) { tray(trailing, edge: .trailing) }
            .contentShape(Rectangle())
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { frame in
                width = frame.width
                SwipeRowRegistry.shared.update(id, frame: frame)
            }
            .onDisappear { SwipeRowRegistry.shared.remove(id) }
            .gesture(drag)
            .onChange(of: coordinator.openRow) { _, open in
                if open != id, offset != 0 { settle(to: 0) }
            }
    }

    // MARK: Tray

    /// The circles ride the row's moving edge and grow as each one emerges
    /// from under it. Past the commit point the primary color floods the
    /// row, so a fling leaves on that color.
    private func tray(_ actions: [SwipeAction], edge: HorizontalEdge) -> some View {
        let engaged = edge == .leading ? offset > 0 : offset < 0
        let revealed = abs(offset)
        let slide = edge == .leading ? min(0, offset - openLeading) : max(0, offset + openTrailing)
        // The primary action sits at the outer edge on both sides.
        let ordered = edge == .leading ? actions : Array(actions.reversed())
        let primary = actions.first
        let flood = engaged && armed
        return ZStack(alignment: edge == .leading ? .leading : .trailing) {
            if let primary {
                Rectangle()
                    .fill(primary.tint)
                    .scaleEffect(x: flood ? 1 : 0.001, anchor: edge == .leading ? .leading : .trailing)
                    .opacity(flood ? 1 : 0)
            }
            HStack(spacing: gap) {
                ForEach(Array(ordered.enumerated()), id: \.element.id) { position, action in
                    // Distance from the row's edge to this circle's near side.
                    let fromContent = edge == .leading ? ordered.count - 1 - position : position
                    let start = margin + trayPadding + CGFloat(fromContent) * (circle + gap)
                    let local = min(1, max(0, (revealed - start) / circle))
                    let isPrimary = action.id == primary?.id
                    Button {
                        commit(action)
                    } label: {
                        Glyph(action.icon, size: 22)
                            .foregroundStyle(.white)
                            .frame(width: circle, height: circle)
                            .background(action.tint, in: Circle())
                    }
                    .buttonStyle(PressableStyle(scale: 0.9))
                    .scaleEffect((0.4 + 0.6 * local) * (isPrimary && flood ? 1.16 : 1))
                    .opacity(flood && !isPrimary ? 0 : Double(local))
                    .accessibilityLabel(action.label)
                    .accessibilityHidden(!engaged)
                }
            }
            .padding(.horizontal, margin + trayPadding)
            .offset(x: slide)
        }
        .frame(maxHeight: .infinity)
        .opacity(engaged ? 1 : 0)
        .animation(Motion.snappy, value: flood)
        .allowsHitTesting(engaged)
    }

    // MARK: Gesture

    private var drag: HorizontalPan {
        HorizontalPan(
            began: {
                coordinator.openRow = id
                startOffset = offset
            },
            changed: { translation, _ in
                guard !committing else { return }
                var next = startOffset + translation
                if next > 0, leading.isEmpty { next = 0 }
                if next < 0, trailing.isEmpty { next = 0 }
                // Past the open position the row keeps following, with drag.
                let limit = next > 0 ? openLeading : openTrailing
                if abs(next) > limit {
                    let extra = abs(next) - limit
                    next = (next > 0 ? 1 : -1) * (limit + extra * 0.85)
                }
                offset = next
                let nowArmed = abs(next) > commitDistance
                if nowArmed != armed {
                    armed = nowArmed
                    Haptic.light()
                }
            },
            ended: { _, velocity in
                guard !committing else { return }
                if armed, let action = offset > 0 ? leading.first : trailing.first {
                    commit(action, flingTo: offset > 0 ? width : -width)
                    return
                }
                if offset > 0 {
                    let open = velocity > 200 || (velocity > -200 && offset > openLeading * 0.4)
                    settle(to: open ? openLeading : 0)
                } else if offset < 0 {
                    let open = velocity < -200 || (velocity < 200 && -offset > openTrailing * 0.4)
                    settle(to: open ? -openTrailing : 0)
                }
            }
        )
    }

    private func settle(to target: CGFloat) {
        withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) {
            offset = target
        }
        if target == 0, coordinator.openRow == id { coordinator.openRow = nil }
    }

    private func commit(_ action: SwipeAction, flingTo destination: CGFloat? = nil) {
        committing = true
        Haptic.success()
        coordinator.openRow = nil
        guard let destination else {
            // A tapped circle: close and act.
            withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) { offset = 0 }
            action.perform()
            committing = false
            return
        }
        // A full swipe: the row leaves, the color holds the space for a beat,
        // then the list takes the row away.
        withAnimation(Motion.respecting(reduceMotion, Motion.snappy)) {
            armed = true
            offset = destination
        }
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(400))
            action.perform()
            try? await Task.sleep(for: .milliseconds(350))
            armed = false
            committing = false
            offset = 0
        }
    }
}

/// A pan that begins only when the finger moves sideways, so the scroll view
/// keeps every vertical drag. UIKit arbitrates the two the way table-view
/// swipes always have.
struct HorizontalPan: UIGestureRecognizerRepresentable {
    var began: () -> Void
    var changed: (_ translation: CGFloat, _ velocity: CGFloat) -> Void
    var ended: (_ translation: CGFloat, _ velocity: CGFloat) -> Void

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }

    func makeUIGestureRecognizer(context: Context) -> RowPanRecognizer {
        let recognizer = RowPanRecognizer()
        recognizer.maximumNumberOfTouches = 1
        recognizer.delegate = context.coordinator
        return recognizer
    }

    func handleUIGestureRecognizerAction(_ recognizer: RowPanRecognizer, context: Context) {
        let translation = recognizer.translation(in: recognizer.view).x
        let velocity = recognizer.velocity(in: recognizer.view).x
        switch recognizer.state {
        case .began:
            began()
            changed(translation, velocity)
        case .changed:
            changed(translation, velocity)
        case .ended, .cancelled, .failed:
            ended(translation, velocity)
        default:
            break
        }
    }

    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
            guard let pan = gestureRecognizer as? UIPanGestureRecognizer else { return true }
            // The screen edge is the drawer's.
            let start = pan.location(in: nil).x - pan.translation(in: nil).x
            if start <= 28 { return false }
            let velocity = pan.velocity(in: pan.view)
            return abs(velocity.x) > abs(velocity.y) * 1.4
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
            false
        }
    }
}

/// Marks a row's swipe recognizer, so the drawer's pan can step aside for it.
final class RowPanRecognizer: UIPanGestureRecognizer {}

/// Where swipeable rows are on screen right now, in window coordinates, so
/// other gestures can tell whether a touch began on one.
@MainActor
final class SwipeRowRegistry {
    static let shared = SwipeRowRegistry()
    private(set) var frames: [String: CGRect] = [:]

    func update(_ id: String, frame: CGRect) { frames[id] = frame }
    func remove(_ id: String) { frames[id] = nil }
    func contains(_ point: CGPoint) -> Bool { frames.values.contains { $0.contains(point) } }
}
