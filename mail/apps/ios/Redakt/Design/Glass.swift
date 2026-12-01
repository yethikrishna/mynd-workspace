import SwiftUI

/// Liquid Glass on iOS 26, a material with the web's ring on iOS 18.
/// Everything floating over content (bars, chips, round buttons) goes
/// through here so the two paths stay in step.
struct GlassSurface<S: InsettableShape>: ViewModifier {
    var shape: S
    var tint: Color?
    var interactive: Bool
    @Environment(\.colorScheme) private var scheme

    @ViewBuilder
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.glassEffect(makeGlass(), in: shape)
        } else {
            content
                .background {
                    if let tint {
                        shape.fill(tint.opacity(0.92))
                    } else {
                        shape.fill(.regularMaterial)
                    }
                }
                .overlay(shape.strokeBorder(scheme == .dark ? Color.white.opacity(0.1) : Color.black.opacity(0.06), lineWidth: 0.75))
                .shadow(color: .black.opacity(scheme == .dark ? 0.32 : 0.08), radius: 14, y: 6)
        }
    }

    @available(iOS 26.0, *)
    private func makeGlass() -> Glass {
        var glass = Glass.regular
        if let tint { glass = glass.tint(tint) }
        if interactive { glass = glass.interactive() }
        return glass
    }
}

extension View {
    func glassSurface<S: InsettableShape>(_ shape: S, tint: Color? = nil, interactive: Bool = false) -> some View {
        modifier(GlassSurface(shape: shape, tint: tint, interactive: interactive))
    }

    func glassCapsule(tint: Color? = nil, interactive: Bool = false) -> some View {
        modifier(GlassSurface(shape: Capsule(), tint: tint, interactive: interactive))
    }

    func glassCircle(tint: Color? = nil, interactive: Bool = false) -> some View {
        modifier(GlassSurface(shape: Circle(), tint: tint, interactive: interactive))
    }

    /// Lets sibling glass shapes merge and morph on iOS 26. No-op earlier.
    @ViewBuilder
    func glassIdentity(_ id: some Hashable & Sendable, in namespace: Namespace.ID) -> some View {
        if #available(iOS 26.0, *) {
            self.glassEffectID(id, in: namespace)
        } else {
            self
        }
    }
}

/// Groups glass shapes so they blend when they touch. Plain container earlier.
struct GlassGroup<Content: View>: View {
    var spacing: CGFloat
    @ViewBuilder var content: () -> Content

    init(spacing: CGFloat = 16, @ViewBuilder content: @escaping () -> Content) {
        self.spacing = spacing
        self.content = content
    }

    var body: some View {
        if #available(iOS 26.0, *) {
            GlassEffectContainer(spacing: spacing) { content() }
        } else {
            content()
        }
    }
}

/// The product's primary call to action. Filled, glass-lit on iOS 26, with
/// the web's inverted "action" surface underneath.
struct PrimaryButtonStyle: ButtonStyle {
    var tint: Color = Theme.text
    var foreground: Color = Theme.surface
    var height: CGFloat = 44

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Type.bodySemibold)
            .foregroundStyle(foreground)
            .frame(maxWidth: .infinity, minHeight: height)
            .padding(.horizontal, 14)
            .background {
                let shape = Capsule()
                if #available(iOS 26.0, *) {
                    shape.fill(tint).glassEffect(.regular.tint(tint).interactive(), in: shape)
                } else {
                    shape.fill(tint)
                        .overlay(
                            LinearGradient(
                                colors: [.white.opacity(0.2), .clear, .black.opacity(0.14)],
                                startPoint: .top,
                                endPoint: .bottom
                            )
                            .clipShape(shape)
                        )
                }
            }
            .opacity(configuration.isPressed ? 0.88 : 1)
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(Motion.press, value: configuration.isPressed)
    }
}

/// The quiet button: text only, a hover-tone wash while pressed.
struct GhostButtonStyle: ButtonStyle {
    var color: Color = Theme.textMuted

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Type.uiMedium)
            .foregroundStyle(configuration.isPressed ? Theme.text : color)
            .frame(minHeight: 40)
            .padding(.horizontal, 12)
            .background(
                RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous)
                    .fill(configuration.isPressed ? Theme.hover : .clear)
            )
            .contentShape(RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(Motion.press, value: configuration.isPressed)
    }
}

/// A raised chip: the web's `--lift` surface. Used for the reply actions.
struct SoftButtonStyle: ButtonStyle {
    var on = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Type.uiMedium)
            .foregroundStyle(on || configuration.isPressed ? Theme.text : Theme.textMuted)
            .frame(minHeight: 36)
            .padding(.horizontal, 12)
            .background(
                RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous)
                    .fill(on || configuration.isPressed ? Theme.active : .clear)
            )
            .contentShape(RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.95 : 1)
            .animation(Motion.press, value: configuration.isPressed)
    }
}
