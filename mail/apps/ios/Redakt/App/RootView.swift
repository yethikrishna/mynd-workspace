import SwiftUI

struct RootView: View {
    @Environment(AppModel.self) private var model
    @AppStorage("redakt.theme") private var theme = ThemePreference.system.rawValue

    var body: some View {
        Group {
            switch model.phase {
            case .booting:
                SplashView()
                    .transition(.opacity)
            case .signedOut:
                LoginView()
                    .transition(.opacity)
            case .ready(let store):
                MailShellView(store: store)
                    .transition(.opacity)
            }
        }
        .animation(Motion.entrance, value: model.isReady)
        .preferredColorScheme(ThemePreference(rawValue: theme)?.colorScheme)
        .task { await model.boot() }
    }
}

/// The wordmark, centered, while the session is checked.
struct SplashView: View {
    var body: some View {
        ZStack {
            Theme.shell.ignoresSafeArea()
            Wordmark(size: 34)
        }
    }
}

struct Wordmark: View {
    var size: CGFloat = 28

    var body: some View {
        HStack(spacing: size * 0.32) {
            Circle()
                .fill(Theme.accent)
                .frame(width: size * 0.42, height: size * 0.42)
                .offset(y: size * 0.02)
            Text("Redakt")
                .font(.inter(size, .semibold, relativeTo: .title))
                .tracking(-size * 0.03)
                .foregroundStyle(Theme.text)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Redakt")
    }
}
