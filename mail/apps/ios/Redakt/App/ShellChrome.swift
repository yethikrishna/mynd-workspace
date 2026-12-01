import Observation
import SwiftUI

/// What a thread screen can do, handed to the floating bar while it is open.
struct ThreadActions {
    var canArchive = false
    var canTrash = false
    var canSpam = false
    var canStar = false
    var canMarkUnread = false
    var starred = false
    var archive: () -> Void = {}
    var trash: () -> Void = {}
    var spam: () -> Void = {}
    var toggleStar: () -> Void = {}
    var markUnread: () -> Void = {}
    var reply: (ComposeIntent.Mode) -> Void = { _ in }
}

/// Shared chrome state: whether the bar is tucked in, and which thread
/// actions it shows. Screens write it; the shell reads it.
@MainActor
@Observable
final class ShellChrome {
    var barCompact = false
    var threadActions: ThreadActions?
    /// What is typed in the bar while it is a search field.
    var searchText = ""
    /// Bumps when the search key is pressed, so the results commit at once.
    var searchSubmitted = 0
    /// True while a Focus card is being dragged; the chrome steps aside.
    var focusDragging = false
}

enum Haptic {
    @MainActor static func light() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    @MainActor static func success() {
        UINotificationFeedbackGenerator().notificationOccurred(.success)
    }
}

enum ThemePreference: String, CaseIterable, Identifiable {
    case system, light, dark

    var id: String { rawValue }

    var label: String {
        switch self {
        case .system: "System"
        case .light: "Light"
        case .dark: "Dark"
        }
    }

    var colorScheme: ColorScheme? {
        switch self {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }
}
