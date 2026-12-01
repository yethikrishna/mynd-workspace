import SwiftUI
import UIKit

/// Inter, bundled as static instances. PostScript names are the font files'.
enum InterWeight: String {
    case regular = "Inter-Regular"
    case medium = "Inter-Medium"
    case semibold = "Inter-SemiBold"
    case bold = "Inter-Bold"
    case italic = "Inter-Italic"
}

extension Font {
    static func inter(_ size: CGFloat, _ weight: InterWeight = .regular, relativeTo style: Font.TextStyle = .body) -> Font {
        .custom(weight.rawValue, size: size, relativeTo: style)
    }
}

extension UIFont {
    static func inter(_ size: CGFloat, _ weight: InterWeight = .regular) -> UIFont {
        UIFont(name: weight.rawValue, size: size) ?? .systemFont(ofSize: size)
    }
}

/// The web type scale, opened up a step for a phone held at arm's length.
/// Sizes are points at the default Dynamic Type size and scale with it.
enum Type {
    static let micro = Font.inter(11, .medium, relativeTo: .caption2)
    static let caption = Font.inter(13, relativeTo: .footnote)
    static let captionMedium = Font.inter(13, .medium, relativeTo: .footnote)
    static let ui = Font.inter(15, relativeTo: .subheadline)
    static let uiMedium = Font.inter(15, .medium, relativeTo: .subheadline)
    static let uiSemibold = Font.inter(15, .semibold, relativeTo: .subheadline)
    static let body = Font.inter(17, relativeTo: .body)
    static let bodyMedium = Font.inter(17, .medium, relativeTo: .body)
    static let bodySemibold = Font.inter(17, .semibold, relativeTo: .body)
    static let reading = Font.inter(17, relativeTo: .body)
    static let title = Font.inter(20, .semibold, relativeTo: .title3)
    static let display = Font.inter(32, .semibold, relativeTo: .largeTitle)

    enum Tracking {
        static let micro: CGFloat = 0.44
        static let caption: CGFloat = 0.1
        static let title: CGFloat = -0.4
        static let display: CGFloat = -1.0
    }
}

/// UIKit chrome that SwiftUI cannot restyle from the inside.
enum Appearance {
    static func configure() {
        let navigation = UINavigationBar.appearance()
        let large = UINavigationBarAppearance()
        large.configureWithDefaultBackground()
        large.largeTitleTextAttributes = [
            .font: UIFont.inter(34, .bold),
            .kern: -0.8,
            .foregroundColor: UIColor(Theme.text),
        ]
        large.titleTextAttributes = [
            .font: UIFont.inter(17, .semibold),
            .kern: -0.3,
            .foregroundColor: UIColor(Theme.text),
        ]
        let transparent = large.copy()
        transparent.configureWithTransparentBackground()
        navigation.standardAppearance = large
        navigation.compactAppearance = large
        navigation.scrollEdgeAppearance = transparent
        navigation.compactScrollEdgeAppearance = transparent

        UITableView.appearance().sectionHeaderTopPadding = 0
    }
}
