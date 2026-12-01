import SwiftUI
import UIKit

extension UIColor {
    convenience init(hex: String) {
        var value = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if value.hasPrefix("#") { value.removeFirst() }
        var rgb: UInt64 = 0
        Scanner(string: value).scanHexInt64(&rgb)
        self.init(
            red: CGFloat((rgb >> 16) & 0xFF) / 255,
            green: CGFloat((rgb >> 8) & 0xFF) / 255,
            blue: CGFloat(rgb & 0xFF) / 255,
            alpha: 1
        )
    }
}

extension Color {
    /// One color for each appearance, resolved by the system at draw time.
    init(light: String, dark: String) {
        self.init(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light)
        })
    }

    init?(hex: String?) {
        guard let hex, hex.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil else { return nil }
        self.init(uiColor: UIColor(hex: hex))
    }
}

/// The web app's palette from `apps/web/theme/tokens.stylex.ts`, converted
/// from oklch to sRGB. Hueless neutrals, one amber accent.
enum Theme {
    // Surfaces (color-8 shell, color-9 card)
    static let shell = Color(light: "#f4f4f4", dark: "#090909")
    static let surface = Color(light: "#ffffff", dark: "#141414")
    static let input = shell

    // Text (color-1, color-2, color-3, color-4)
    static let text = Color(light: "#090909", dark: "#fafafa")
    static let textSecondary = Color(light: "#181818", dark: "#d7d7d7")
    static let textMuted = Color(light: "#666666", dark: "#b7b7b7")
    static let textFaint = Color(light: "#6f6f6f", dark: "#8c8c8c")

    // Lines (color-5 ring, color-6 muted row, color-7 border)
    static let ring = Color(light: "#d4d4d4", dark: "#3c3c3c")
    static let mutedFill = Color(light: "#dddddd", dark: "#323232")
    static let line = Color(light: "#e4e4e4", dark: "#272727")

    // Overlays
    static let hover = text.opacity(0.05)
    static let active = text.opacity(0.08)

    // Accent
    static let accent = Color(light: "#f45000", dark: "#f45000")
    static let accentText = Color(light: "#c51800", dark: "#ff6f00")
    static let accentOnSolid = Color.white
    static var accentSoft: Color { accent.opacity(0.22) }

    // Status
    static let positive = Color(light: "#006224", dark: "#6fd087")
    static let positiveSoft = Color(light: "#d8efdc", dark: "#172c1c")
    static let danger = Color(light: "#ac1922", dark: "#f47b74")
    static let dangerSolid = Color(light: "#ac1922", dark: "#ac1922")
    static let dangerOnSolid = Color.white

    /// The unread marker in list rows. Blue on purpose: it is the only
    /// non-amber chroma in the inbox, so it always reads as "new".
    static let unreadDot = Color(light: "#0088f2", dark: "#0088f2")

    /// Swipe action circles. System-bright on purpose: they are the one
    /// place the inbox borrows Mail's color code so muscle memory carries.
    enum Swipe {
        static let archive = Color(light: "#3478f6", dark: "#3d8bff")
        static let unread = Color(light: "#0088f2", dark: "#2b9cff")
        static let trash = Color(light: "#e5484d", dark: "#f0555a")
        static let star = Color(light: "#f5a524", dark: "#f7b13d")
        static let folder = Color(light: "#8a63f2", dark: "#9b7bff")
    }

    enum Folder {
        static let neutral = Color(light: "#9ea5b2", dark: "#868c99")
        static let rose = Color(light: "#f88d92", dark: "#d37b7e")
        static let amber = Color(light: "#e8af4f", dark: "#ca9c4e")
        static let green = Color(light: "#6cbd7f", dark: "#63a471")
        static let blue = Color(light: "#4cb0e5", dark: "#4d9cc7")
        static let violet = Color(light: "#b88fe6", dark: "#a583cc")
    }

    enum Radius {
        static let sm: CGFloat = 6
        static let md: CGFloat = 8
        static let lg: CGFloat = 10
        static let xl: CGFloat = 14
        static let xxl: CGFloat = 20
        static let card: CGFloat = 24
    }

    enum Space {
        static let s1: CGFloat = 4
        static let s2: CGFloat = 8
        static let s3: CGFloat = 12
        static let s4: CGFloat = 16
        static let s5: CGFloat = 20
        static let s6: CGFloat = 32
        static let s7: CGFloat = 48
    }
}

/// The web's `--elevation-1` ring-plus-cast, as a modifier.
struct RingElevation: ViewModifier {
    var radius: CGFloat
    @Environment(\.colorScheme) private var scheme

    func body(content: Content) -> some View {
        content
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .strokeBorder(scheme == .dark ? Color.white.opacity(0.08) : Color.black.opacity(0.06), lineWidth: 0.75)
            )
            .shadow(color: Color.black.opacity(scheme == .dark ? 0.24 : 0.04), radius: 1.5, y: 1)
    }
}

extension View {
    func ringElevation(radius: CGFloat = Theme.Radius.card) -> some View {
        modifier(RingElevation(radius: radius))
    }
}
