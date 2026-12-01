import SwiftUI

/// A side drawer that slides the screen aside, the way the ChatGPT app
/// reveals its list. Pull from the left edge to open; swipe the panel
/// right-to-left, or tap it, to close.
struct DrawerContainer<Drawer: View, Content: View>: View {
    @Binding var isOpen: Bool
    /// Off while a screen is pushed, so the system back swipe keeps the edge.
    var edgeSwipeEnabled = true
    @ViewBuilder var drawer: () -> Drawer
    @ViewBuilder var content: () -> Content

    /// 0 closed, 1 open. Follows the finger during a drag, springs on release.
    @State private var progress: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.colorScheme) private var scheme

    /// Wide enough to read like a page of its own; the main panel keeps a sliver.
    private var width: CGFloat { min(UIScreen.main.bounds.width * 0.82, 340) }

    var body: some View {
        ZStack(alignment: .leading) {
            // Behind the panel (and under the keyboard) the floor is the
            // panel's own color, so nothing darker shows at rounded corners.
            (progress > 0 ? Theme.shell : Theme.surface).ignoresSafeArea()

            drawer()
                .frame(width: width)
                .ignoresSafeArea(.keyboard)
                // Stays put and comes into focus: a little scale and fade,
                // never a slide, so nothing is ever cut off at the edge.
                .scaleEffect(0.94 + 0.06 * progress, anchor: .center)
                .opacity(Double(min(1, progress * 1.6)))
                .accessibilityHidden(!isOpen)

            content()
                .disabled(isOpen)
                .overlay {
                    // Sits over the panel itself (before the offset), so a tap
                    // on the pushed-aside screen closes the drawer.
                    if isOpen {
                        Color.black.opacity(0.001)
                            .contentShape(Rectangle())
                            .onTapGesture { settle(open: false) }
                            .accessibilityLabel("Close folders")
                            .accessibilityAddTraits(.isButton)
                    }
                }
                .compositingGroup()
                .mask {
                    // Reaches into the status bar and home indicator, so the
                    // screen's own background is never cut off at the safe area.
                    RoundedRectangle(cornerRadius: 44 * progress, style: .continuous)
                        .ignoresSafeArea()
                }
                .overlay {
                    // A hairline once the panel lifts off, so its edge reads
                    // against the drawer behind it.
                    RoundedRectangle(cornerRadius: 44 * progress, style: .continuous)
                        .strokeBorder((scheme == .dark ? Color.white : Color.black).opacity(0.16 * progress), lineWidth: 1)
                        .ignoresSafeArea()
                        .allowsHitTesting(false)
                }
                .shadow(color: .black.opacity(0.22 * progress), radius: 28, x: -10)
                .offset(x: width * progress)
                .simultaneousGesture(isOpen ? closeGesture : nil)
                .gesture(openGesture)
        }
        .onChange(of: isOpen) { _, open in
            let target: CGFloat = open ? 1 : 0
            if progress != target {
                withAnimation(Motion.respecting(reduceMotion, Motion.drawer)) { progress = target }
            }
        }
    }

    private var closeGesture: some Gesture {
        DragGesture(minimumDistance: 12)
            .onChanged { value in
                follow(1 + min(0, value.translation.width) / width)
            }
            .onEnded { value in
                let close = value.translation.width < -width * 0.3 || value.predictedEndTranslation.width < -width * 0.6
                settle(open: !close)
            }
    }

    private var openGesture: EdgePan {
        EdgePan(
            enabled: edgeSwipeEnabled && !isOpen,
            changed: { translation in
                follow(max(0, translation) / width)
            },
            ended: { translation, velocity in
                settle(open: translation > width * 0.3 || velocity > 350)
            }
        )
    }

    /// Tracks the finger with no animation, so it never fights the spring.
    private func follow(_ value: CGFloat) {
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) {
            progress = min(1, max(0, value))
        }
    }

    private func settle(open: Bool) {
        withAnimation(Motion.respecting(reduceMotion, Motion.drawer)) {
            progress = open ? 1 : 0
        }
        isOpen = open
    }
}

/// A rightward pan from anywhere on the panel. It yields to every other pan
/// under the finger (a scrolling list, a row's swipe actions), so it only
/// opens the drawer where nothing else wanted the drag.
struct EdgePan: UIGestureRecognizerRepresentable {
    var enabled: Bool
    var changed: (_ translation: CGFloat) -> Void
    var ended: (_ translation: CGFloat, _ velocity: CGFloat) -> Void

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }

    func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
        let recognizer = UIPanGestureRecognizer()
        recognizer.maximumNumberOfTouches = 1
        recognizer.delegate = context.coordinator
        return recognizer
    }

    func updateUIGestureRecognizer(_ recognizer: UIPanGestureRecognizer, context: Context) {
        recognizer.isEnabled = enabled
    }

    func handleUIGestureRecognizerAction(_ recognizer: UIPanGestureRecognizer, context: Context) {
        let translation = recognizer.translation(in: recognizer.view).x
        switch recognizer.state {
        case .began, .changed:
            changed(translation)
        case .ended, .cancelled, .failed:
            ended(translation, recognizer.velocity(in: recognizer.view).x)
        default:
            break
        }
    }

    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        /// The screen's left edge always belongs to the drawer, as on any
        /// iOS side panel. Elsewhere, a touch that lands on a swipeable row
        /// belongs to the row outright.
        static let edgeWidth: CGFloat = 28

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            let point = touch.location(in: nil)
            if point.x <= Self.edgeWidth { return true }
            return MainActor.assumeIsolated { !SwipeRowRegistry.shared.contains(point) }
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
            // Any other pan wins, except when the drag began at the edge.
            guard other !== gestureRecognizer, other is UIPanGestureRecognizer else { return false }
            return !startedAtEdge
        }

        private var startedAtEdge = false

        func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
            guard let pan = gestureRecognizer as? UIPanGestureRecognizer else { return true }
            let velocity = pan.velocity(in: pan.view)
            let start = pan.location(in: nil).x - pan.translation(in: nil).x
            startedAtEdge = start <= Self.edgeWidth
            return velocity.x > 0 && velocity.x > abs(velocity.y) * 1.4
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
            false
        }
    }
}
