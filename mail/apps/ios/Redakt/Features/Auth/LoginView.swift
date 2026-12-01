import RedaktKit
import SwiftUI

/// The web's sign-in page: mark, headline, lead, form, legal links, and the
/// deck of mail cards rising from the bottom edge.
/// The front door: a clean welcome with two ways in. Email goes to its own
/// screens; Google finishes in a web sheet on servers that offer it.
struct LoginView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var deckShown = false
    @State private var route: Route?

    private enum Route: Identifiable {
        case email, create, google
        var id: Self { self }
    }

    var body: some View {
        ZStack {
            Theme.shell.ignoresSafeArea()
            VStack(spacing: 0) {
                Wordmark(size: 24)
                    .padding(.top, Theme.Space.s3)
                #if DEBUG
                ServerMenu()
                    .padding(.top, Theme.Space.s3)
                #endif

                Spacer(minLength: Theme.Space.s4)
                    .frame(maxHeight: 56)

                Text("Email, without the noise.")
                    .font(Type.display)
                    .tracking(Type.Tracking.display)
                    .foregroundStyle(Theme.text)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, Theme.Space.s5)

                Deck(shown: deckShown)
                    .frame(height: 150)
                    .padding(.top, Theme.Space.s3)

                Spacer(minLength: Theme.Space.s4)

                VStack(spacing: Theme.Space.s3) {
                    if let problem = model.connectionProblem {
                        ConnectionNotice(problem: problem)
                    }
                    if model.offersGoogle {
                        Button { route = .google } label: {
                            HStack(spacing: 10) {
                                GoogleMark()
                                Text("Continue with Google")
                            }
                        }
                        .buttonStyle(PrimaryButtonStyle(height: 52))
                    }
                    Button { route = .email } label: {
                        HStack(spacing: 10) {
                            Glyph(Icon.mail, size: 18)
                            Text(model.offersGoogle ? "Sign in with email" : "Sign in")
                        }
                    }
                    .buttonStyle(model.offersGoogle ? AnyButtonStyle(SecondaryButtonStyle(height: 52)) : AnyButtonStyle(PrimaryButtonStyle(height: 52)))
                    Button("Create an account") { route = .create }
                        .buttonStyle(GhostButtonStyle())
                }
                .padding(.horizontal, Theme.Space.s4)

                LegalLine()
                    .padding(.top, Theme.Space.s3)
                    .padding(.horizontal, Theme.Space.s5)
                    .padding(.bottom, Theme.Space.s2)
            }
            .frame(maxWidth: 440)
        }
        .ignoresSafeArea(.keyboard)
        .sheet(item: $route) { route in
            switch route {
            case .email: EmailSignInFlow()
            case .create: CreateAccountFlow()
            case .google: GoogleSignInSheet()
            }
        }
        .onAppear {
            withAnimation(Motion.respecting(reduceMotion, Motion.entrance)) { deckShown = true }
        }
    }
}

struct ConnectionNotice: View {
    var problem: String
    @Environment(AppModel.self) private var model

    var body: some View {
        HStack(spacing: Theme.Space.s2) {
            Glyph(Icon.warning, size: 16)
            Text("\(problem) (\(model.server.displayHost))")
                .lineLimit(2)
            Spacer(minLength: 0)
            Button("Retry") { Task { await model.boot() } }
                .font(Type.captionMedium)
        }
        .font(Type.caption)
        .foregroundStyle(Theme.textMuted)
        .padding(.horizontal, Theme.Space.s4)
        .padding(.vertical, Theme.Space.s3)
        .glassSurface(RoundedRectangle(cornerRadius: Theme.Radius.xl, style: .continuous))
    }
}

struct LegalLine: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        let base = model.server.baseURL.absoluteString
        Text(.init("By continuing, you agree to Redakt’s [Terms of Service](\(base)/terms) and acknowledge the [Privacy Policy](\(base)/privacy)."))
            .font(Type.caption)
            .foregroundStyle(Theme.textFaint)
            .tint(Theme.textMuted)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity)
    }
}

/// Google's four-color G, drawn so no asset is needed.
struct GoogleMark: View {
    var body: some View {
        ZStack {
            Circle().trim(from: 0.0, to: 0.25).stroke(Color(red: 0.98, green: 0.74, blue: 0.02), lineWidth: 3.2).rotationEffect(.degrees(-45))
            Circle().trim(from: 0.25, to: 0.5).stroke(Color(red: 0.20, green: 0.66, blue: 0.33), lineWidth: 3.2).rotationEffect(.degrees(-45))
            Circle().trim(from: 0.5, to: 0.75).stroke(Color(red: 0.26, green: 0.52, blue: 0.96), lineWidth: 3.2).rotationEffect(.degrees(-45))
            Circle().trim(from: 0.75, to: 0.92).stroke(Color(red: 0.92, green: 0.26, blue: 0.21), lineWidth: 3.2).rotationEffect(.degrees(-45))
            Rectangle().fill(Color(red: 0.26, green: 0.52, blue: 0.96)).frame(width: 8, height: 3.2).offset(x: 4, y: 0)
        }
        .frame(width: 16, height: 16)
        .padding(1)
        .background(Circle().fill(.white))
        .accessibilityHidden(true)
    }
}

/// Outlined capsule: the second choice on a screen with a filled primary.
struct SecondaryButtonStyle: ButtonStyle {
    var height: CGFloat = 52

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Type.bodySemibold)
            .foregroundStyle(Theme.text)
            .frame(maxWidth: .infinity, minHeight: height)
            .padding(.horizontal, 14)
            .background(Capsule().fill(configuration.isPressed ? Theme.hover : Theme.surface))
            .overlay(Capsule().strokeBorder(Theme.line, lineWidth: 1))
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(Motion.press, value: configuration.isPressed)
    }
}

struct AnyButtonStyle: ButtonStyle {
    private let make: (Configuration) -> AnyView
    init<S: ButtonStyle>(_ style: S) { make = { AnyView(style.makeBody(configuration: $0)) } }
    func makeBody(configuration: Configuration) -> some View { make(configuration) }
}

// MARK: - Email sign-in, one field per screen

struct EmailSignInFlow: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var email = ""
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?
    @State private var path: [Step] = []

    private enum Step: Hashable { case password }

    var body: some View {
        NavigationStack(path: $path) {
            StepScreen(
                counter: nil,
                title: "Welcome back.",
                lead: "Enter the address you sign in with.",
                error: nil,
                busy: false,
                action: "Continue",
                canContinue: email.contains("@")
            ) {
                OnboardingField(placeholder: "you@acme.com", text: $email, keyboard: .emailAddress, contentType: .username, autofocus: true)
            } onContinue: {
                path.append(.password)
            }
            .navigationDestination(for: Step.self) { _ in
                StepScreen(
                    counter: nil,
                    title: "Enter your password",
                    lead: email,
                    error: error,
                    busy: busy,
                    action: "Sign in",
                    canContinue: !password.isEmpty
                ) {
                    OnboardingField(placeholder: "Password", text: $password, secure: true, contentType: .password, autofocus: true)
                } onContinue: {
                    Task { await signIn() }
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button { dismiss() } label: { Glyph(Icon.close, size: 20) }
                        .accessibilityLabel("Cancel")
                }
            }
        }
        .tint(Theme.text)
        .onAppear {
            if model.offersDemoLogin {
                email = "ada@redakt.local"
                password = "demo"
            }
        }
    }

    private func signIn() async {
        busy = true
        defer { busy = false }
        error = nil
        do {
            try await model.signIn(email: email.trimmingCharacters(in: .whitespaces), password: password)
            dismiss()
        } catch {
            self.error = (error as? APIError)?.errorDescription ?? "Unable to sign in. Check email and password, then try again."
        }
    }
}

/// The fan of mail cards along the bottom of the sign-in page.
private struct Deck: View {
    var shown: Bool

    private struct Card: Identifiable {
        let id = UUID()
        let from: String
        let subject: String
        let snippet: String
        let date: String
        let unread: Bool
        let left: CGFloat
        let rotate: Double
        let sink: CGFloat
    }

    private static let cards: [Card] = [
        Card(from: "Redakt", subject: "Welcome to Redakt", snippet: "Your mailbox is ready.", date: "2026-08-31T14:12:00.000Z", unread: true, left: -0.06, rotate: -9, sink: 40),
        Card(from: "Northline Studio", subject: "Invoice 1842 is ready", snippet: "August retainer, due September 14.", date: "2026-08-30T20:40:00.000Z", unread: false, left: 0.22, rotate: 4, sink: 56),
        Card(from: "Mira Chen", subject: "Notes from Thursday", snippet: "Three things I don’t want to lose.", date: "2026-08-28T23:05:00.000Z", unread: false, left: 0.5, rotate: -3, sink: 22),
        Card(from: "Jules Park", subject: "Draft for Friday", snippet: "Can you look at the second paragraph?", date: "2026-08-31T18:40:00.000Z", unread: true, left: 0.78, rotate: 5, sink: 28),
    ]

    private static let shown = Array(cards.prefix(3))

    var body: some View {
        GeometryReader { proxy in
            let cardWidth = min(proxy.size.width * 0.62, 236)
            ZStack {
                ForEach(Array(Self.shown.enumerated()), id: \.element.id) { index, card in
                    let spread = CGFloat(index) - 1
                    cardView(card)
                        .frame(width: cardWidth)
                        .rotationEffect(.degrees(shown ? Double(spread) * 6 : Double(spread) * 6 + 8), anchor: .bottom)
                        .offset(x: spread * 34, y: shown ? abs(spread) * 6 : 40)
                        .opacity(shown ? 1 : 0)
                        .zIndex(index == 1 ? 3 : Double(index))
                        .animation(Motion.entrance.delay(Double(index) * 0.08), value: shown)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .padding(.top, 8)
        }
        .accessibilityHidden(true)
    }

    private func cardView(_ card: Card) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: Theme.Space.s2) {
                if card.unread {
                    Circle().fill(Theme.unreadDot).frame(width: 6, height: 6)
                }
                Text(card.from)
                    .font(Type.captionMedium)
                    .foregroundStyle(Theme.textMuted)
                    .lineLimit(1)
                Spacer(minLength: 0)
                Text(RedaktFormat.shortWhen(ISODate.parse(card.date) ?? .now))
                    .font(Type.micro)
                    .monospacedDigit()
                    .foregroundStyle(Theme.textFaint)
            }
            Text(card.subject)
                .font(Type.uiMedium)
                .foregroundStyle(Theme.text)
                .lineLimit(1)
            Text(card.snippet)
                .font(Type.caption)
                .foregroundStyle(Theme.textFaint)
                .lineLimit(1)
        }
        .padding(Theme.Space.s3)
        .background(Theme.surface.opacity(0.78), in: RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous))
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous).strokeBorder(Theme.line, lineWidth: 1))
    }
}

/// Debug-only: pick which Redakt server the app talks to.
struct ServerMenu: View {
    @Environment(AppModel.self) private var model
    @State private var askingForURL = false
    @State private var customURL = ""

    var body: some View {
        Menu {
            ForEach(model.availableServers) { server in
                Button {
                    model.use(server: server)
                } label: {
                    if server == model.server {
                        Label(server.name, image: Icon.check)
                    } else {
                        Text(server.name)
                    }
                }
            }
            Divider()
            Button("Custom URL…") {
                customURL = model.server.isCustom ? model.server.baseURL.absoluteString : "https://"
                askingForURL = true
            }
        } label: {
            HStack(spacing: 6) {
                Glyph(Icon.server)
                    .font(.system(size: 12, weight: .bold))
                Text(model.server.name)
                    .font(Type.captionMedium)
                Glyph(Icon.chevronDown, size: 9)
            }
            .foregroundStyle(Theme.textMuted)
            .padding(.horizontal, 12)
            .frame(height: 32)
            .glassCapsule(interactive: true)
        }
        .accessibilityLabel("Server: \(model.server.name)")
        .alert("Custom server", isPresented: $askingForURL) {
            TextField("https://mail.example.com", text: $customURL)
                .textInputAutocapitalization(.never)
                .keyboardType(.URL)
            Button("Use") {
                if let url = URL(string: customURL.trimmingCharacters(in: .whitespaces)), url.scheme != nil, url.host() != nil {
                    model.use(server: .custom(url))
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("The web app's origin, without a path.")
        }
    }
}
