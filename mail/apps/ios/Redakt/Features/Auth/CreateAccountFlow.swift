import RedaktKit
import SwiftUI

/// Account creation, one question per screen with a step counter: how you
/// want to use Redakt, your domain, a mailbox name, a password, your name,
/// then the DNS records that make it live.
struct CreateAccountFlow: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var domainName = ""
    @State private var mailbox = ""
    @State private var password = ""
    @State private var name = ""
    @State private var domain: DomainSetup?
    @State private var busy = false
    @State private var error: String?
    @State private var path: [Step] = []

    enum Step: Hashable { case domain, mailbox, password, name, dns }
    private let total = 5

    var body: some View {
        NavigationStack(path: $path) {
            providerStep
                .navigationDestination(for: Step.self) { step in
                    switch step {
                    case .domain:
                        StepScreen(counter: "Step 1 of \(total)", title: "What domain should receive mail?", lead: "Enter a domain you already own.", error: nil, busy: false, action: "Continue", canContinue: domainName.contains(".")) {
                            OnboardingField(placeholder: "acme.com", text: $domainName, keyboard: .URL, autofocus: true)
                        } onContinue: {
                            error = nil
                            path.append(.mailbox)
                        }
                    case .mailbox:
                        StepScreen(counter: "Step 2 of \(total)", title: "Pick your address", lead: "You’ll sign in with this.", error: nil, busy: false, action: "Continue", canContinue: !mailbox.trimmingCharacters(in: .whitespaces).isEmpty) {
                            HStack(spacing: 0) {
                                OnboardingField(placeholder: "you", text: $mailbox, keyboard: .emailAddress, autofocus: true)
                                Text("@\(domainName.lowercased())")
                                    .font(Type.body).foregroundStyle(Theme.textFaint).lineLimit(1)
                                    .padding(.leading, Theme.Space.s2)
                            }
                        } onContinue: {
                            path.append(.password)
                        }
                    case .password:
                        StepScreen(counter: "Step 3 of \(total)", title: "Choose a password", lead: "At least 8 characters.", error: error, busy: busy, action: "Create mailbox", canContinue: password.count >= 8) {
                            OnboardingField(placeholder: "Password", text: $password, secure: true, contentType: .newPassword, autofocus: true)
                        } onContinue: {
                            Task { await createMailbox() }
                        }
                    case .name:
                        StepScreen(counter: "Step 4 of \(total)", title: "What’s your name?", lead: "This name appears on mail you send.", error: error, busy: busy, action: "Continue", canContinue: !name.trimmingCharacters(in: .whitespaces).isEmpty) {
                            OnboardingField(placeholder: "Ada Meridian", text: $name, keyboard: .default, contentType: .name, autofocus: true)
                        } onContinue: {
                            Task { await saveName() }
                        }
                    case .dns:
                        dnsStep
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
        .interactiveDismissDisabled(domain != nil)
    }

    // MARK: Steps

    private var providerStep: some View {
        VStack(alignment: .leading, spacing: Theme.Space.s4) {
            Text("How do you want to use Redakt?")
                .font(Type.display).tracking(Type.Tracking.display).foregroundStyle(Theme.text)
                .fixedSize(horizontal: false, vertical: true)
            Text("Connect Gmail, or set up email on a domain you own.")
                .font(Type.ui).foregroundStyle(Theme.textMuted)

            VStack(spacing: Theme.Space.s3) {
                ChoiceCard(icon: Icon.world, title: "Use my own domain", detail: "Host mailboxes on a domain you control. Takes a few minutes and some DNS.") {
                    path.append(.domain)
                }
                ChoiceCard(icon: Icon.mail, title: "Connect Gmail", detail: model.offersGoogle ? "Sign in with Google and read Gmail here. Gmail stays the source of truth." : "Not offered on this server yet.", enabled: model.offersGoogle) {
                    openURL(model.server.baseURL.appending(path: "onboarding"))
                }
            }
            .padding(.top, Theme.Space.s2)
            Spacer()
        }
        .padding(Theme.Space.s5)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.shell.ignoresSafeArea())
    }

    private var dnsStep: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.Space.s4) {
                    Text("Step 5 of \(total)").font(Type.micro).tracking(Type.Tracking.micro).textCase(.uppercase).foregroundStyle(Theme.textFaint)
                    Text("Add DNS records").font(Type.display).tracking(Type.Tracking.display).foregroundStyle(Theme.text)
                    Text("Add these at your DNS provider, then check. Mail starts flowing once they resolve. You can also finish this later from Settings.")
                        .font(Type.ui).foregroundStyle(Theme.textMuted)
                    if let domain {
                        VStack(spacing: Theme.Space.s2) {
                            ForEach(Array(domain.checks.enumerated()), id: \.offset) { _, check in
                                DnsRecordRow(check: check)
                                    .padding(.horizontal, Theme.Space.s3)
                                    .background(Theme.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.xl, style: .continuous))
                            }
                        }
                    }
                    if let error { Text(error).font(Type.caption).foregroundStyle(Theme.danger) }
                }
                .padding(Theme.Space.s5)
            }
            VStack(spacing: Theme.Space.s2) {
                Button { Task { await verify() } } label: {
                    if busy { ProgressView().tint(Theme.surface) } else { Text(domain?.isLive == true ? "Open inbox" : "Check DNS") }
                }
                .buttonStyle(PrimaryButtonStyle(height: 52))
                Button("I’ll do this later") { Task { await model.boot(); dismiss() } }
                    .buttonStyle(GhostButtonStyle())
            }
            .padding(.horizontal, Theme.Space.s4)
            .padding(.bottom, Theme.Space.s2)
        }
        .background(Theme.shell.ignoresSafeArea())
        .navigationBarBackButtonHidden(true)
    }

    // MARK: Actions

    private func createMailbox() async {
        busy = true
        defer { busy = false }
        error = nil
        let host = domainName.trimmingCharacters(in: .whitespaces).lowercased()
        let local = mailbox.trimmingCharacters(in: .whitespaces).lowercased()
        let address = "\(local)@\(host)"
        do {
            do {
                try await model.client.signUp(name: local, email: address, password: password)
            } catch {
                // Existing mailbox: signing in with the same password is the web's fallback.
                do { try await model.client.signInEmail(email: address, password: password) } catch {
                    self.error = "This mailbox already exists, or the password was rejected. Pick a different name or sign in."
                    return
                }
            }
            domain = try await model.client.addDomain(name: host, mailbox: local, password: password)
            path.append(.name)
        } catch {
            self.error = (error as? APIError)?.errorDescription ?? "Unable to add this domain. Check the name, then try again."
        }
    }

    private func saveName() async {
        busy = true
        defer { busy = false }
        do {
            _ = try await model.client.updateName(name.trimmingCharacters(in: .whitespaces))
            path.append(.dns)
        } catch {
            self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func verify() async {
        guard let current = domain else { return }
        if current.isLive {
            await model.boot()
            dismiss()
            return
        }
        busy = true
        defer { busy = false }
        do {
            domain = try await model.client.verifyDomain(id: current.id)
            Haptic.success()
            error = nil
        } catch {
            self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
        }
    }
}

/// A large tappable option with an icon, a title, and a line of detail.
struct ChoiceCard: View {
    var icon: String
    var title: String
    var detail: String
    var enabled = true
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(alignment: .top, spacing: Theme.Space.s3) {
                Glyph(icon, size: 22)
                    .foregroundStyle(Theme.text)
                    .frame(width: 40, height: 40)
                    .background(Theme.active, in: RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous))
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(Type.bodySemibold).foregroundStyle(Theme.text)
                    Text(detail).font(Type.caption).foregroundStyle(Theme.textFaint).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                Glyph(Icon.chevronRight, size: 16).foregroundStyle(Theme.textFaint).padding(.top, 10)
            }
            .padding(Theme.Space.s4)
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.xxl, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.Radius.xxl, style: .continuous).strokeBorder(Theme.line, lineWidth: 1))
            .contentShape(RoundedRectangle(cornerRadius: Theme.Radius.xxl, style: .continuous))
        }
        .buttonStyle(PressableStyle(scale: 0.98))
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.55)
    }
}

/// One question, one field, one button pinned above the keyboard.
struct StepScreen<Fields: View>: View {
    var counter: String?
    var title: String
    var lead: String
    var error: String?
    var busy: Bool
    var action: String
    var canContinue: Bool
    @ViewBuilder var fields: () -> Fields
    var onContinue: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.Space.s4) {
                    if let counter {
                        Text(counter).font(Type.micro).tracking(Type.Tracking.micro).textCase(.uppercase).foregroundStyle(Theme.textFaint)
                    }
                    Text(title).font(Type.display).tracking(Type.Tracking.display).foregroundStyle(Theme.text).fixedSize(horizontal: false, vertical: true)
                    Text(lead).font(Type.ui).foregroundStyle(Theme.textMuted).lineLimit(2)
                    VStack(spacing: Theme.Space.s3) { fields() }
                        .padding(.top, Theme.Space.s2)
                    if let error { Text(error).font(Type.caption).foregroundStyle(Theme.danger) }
                }
                .padding(Theme.Space.s5)
            }
            .scrollDismissesKeyboard(.interactively)
            Button(action: onContinue) {
                if busy { ProgressView().tint(Theme.surface) } else { Text(action) }
            }
            .buttonStyle(PrimaryButtonStyle(height: 52))
            .disabled(!canContinue || busy)
            .padding(.horizontal, Theme.Space.s4)
            .padding(.bottom, Theme.Space.s2)
        }
        .background(Theme.shell.ignoresSafeArea())
    }
}

struct OnboardingField: View {
    var placeholder: String
    @Binding var text: String
    var keyboard: UIKeyboardType = .default
    var secure = false
    var contentType: UITextContentType? = nil
    var autofocus = false
    @FocusState private var focused: Bool

    var body: some View {
        Group {
            if secure {
                SecureField(placeholder, text: $text).textContentType(contentType ?? .newPassword)
            } else {
                TextField(placeholder, text: $text).keyboardType(keyboard).textContentType(contentType)
            }
        }
        .font(Type.body)
        .foregroundStyle(Theme.text)
        .textInputAutocapitalization(keyboard == .default ? .words : .never)
        .autocorrectionDisabled(keyboard != .default)
        .focused($focused)
        .padding(.horizontal, Theme.Space.s4)
        .frame(height: 52)
        .background(Theme.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.xl, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.Radius.xl, style: .continuous).strokeBorder(Theme.line, lineWidth: 1))
        .onAppear { if autofocus { focused = true } }
    }
}
