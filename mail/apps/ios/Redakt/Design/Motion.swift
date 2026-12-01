import SwiftUI

/// Every interaction moves on one of these springs. Short and slightly
/// under-damped for direct manipulation, longer and flat for reflow, so the
/// app feels quick without wobbling.
enum Motion {
    /// A press or release: the finger is on the glass.
    static let press: Animation = .spring(duration: 0.16, bounce: 0.25)
    /// A tap's result: tab switch, selection, toggles.
    static let snappy: Animation = .snappy(duration: 0.26, extraBounce: 0.04)
    /// The floating bar morphing between shapes.
    static let bar: Animation = .spring(duration: 0.34, bounce: 0.22)
    /// The drawer sliding the screen aside.
    static let drawer: Animation = .spring(duration: 0.36, bounce: 0.1)
    /// Content arriving: cards, screens.
    static let entrance: Animation = .spring(duration: 0.5, bounce: 0.12)
    /// Layout settling after data changes: rows leaving, heights growing.
    static let reflow: Animation = .spring(duration: 0.3, bounce: 0)

    /// Nil when the person asked for reduced motion, so state still changes.
    static func respecting(_ reduce: Bool, _ animation: Animation) -> Animation? {
        reduce ? nil : animation
    }
}

/// A screen giving way to another: it softens and fades rather than sliding.
struct BlurFadeModifier: ViewModifier {
    var radius: CGFloat
    var opacity: Double

    func body(content: Content) -> some View {
        content
            .blur(radius: radius)
            .opacity(opacity)
    }
}

extension AnyTransition {
    static let blurFade: AnyTransition = .modifier(
        active: BlurFadeModifier(radius: 10, opacity: 0),
        identity: BlurFadeModifier(radius: 0, opacity: 1)
    )
}

/// Icon buttons in the bar and chips: they shrink under the finger and
/// spring back on release.
struct PressableStyle: ButtonStyle {
    var scale: CGFloat = 0.9

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? scale : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(Motion.press, value: configuration.isPressed)
    }
}

/// A button that shows no pressed state at all: for rows and disclosure
/// triggers where the content itself is the affordance.
struct StaticButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
    }
}
