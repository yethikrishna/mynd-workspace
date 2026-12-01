import RedaktKit
import SwiftUI

/// Settings, laid out as an inset-grouped list the way Linear and Claude do
/// it: a profile row up top, then mail, appearance, AI, security, and the
/// door out. Each row pushes its own screen.
struct SettingsView: View {
    @Bindable var store: MailStore
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                SettingsSection {
                    NavigationLink {
                        ProfileView(store: store)
                    } label: {
                        HStack(spacing: Theme.Space.s3) {
                            Avatar(name: store.user.name, email: store.user.email, image: store.user.image, size: 44)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(store.user.name).font(Type.bodyMedium).foregroundStyle(Theme.text)
                                Text(store.user.email).font(Type.caption).foregroundStyle(Theme.textFaint)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                }

                SettingsSection {
                    NavigationLink { MailboxesView(store: store) } label: { row("Mailboxes", Icon.inbox, detail: "\(store.accounts.count)") }
                    if store.account.can(.collections) {
                        NavigationLink { ManageCollectionsView(store: store) } label: {
                            row(store.account.collectionNoun == "label" ? "Labels" : "Folders", Icon.move, detail: "\(store.collections.count)")
                        }
                    }
                    if store.account.connector == .hosted {
                        NavigationLink { DomainsView(store: store) } label: { row("Domains", Icon.world) }
                    }
                } header: {
                    SectionLabel(text: "Mail")
                }

                SettingsSection {
                    NavigationLink { AppearanceSettingsView(store: store) } label: { row("Appearance", Icon.appearance) }
                    NavigationLink { AISettingsView(store: store) } label: { row("AI features", Icon.sparkles) }
                } header: {
                    SectionLabel(text: "Preferences")
                }

                SettingsSection {
                    NavigationLink { SecurityView(store: store) } label: { row("Security", Icon.lock) }
                } header: {
                    SectionLabel(text: "Account")
                }

                #if DEBUG
                SettingsSection {
                    HStack {
                        row("Server", Icon.server)
                        Spacer()
                        ServerMenu()
                    }
                } header: {
                    SectionLabel(text: "Developer")
                } footer: {
                    Text("Switching servers signs you out of this one.").font(Type.caption)
                }
                #endif

                SettingsSection {
                    Button(role: .destructive) {
                        dismiss()
                        Task { await model.signOut() }
                    } label: {
                        HStack {
                            Text("Sign out").font(Type.bodyMedium)
                            Spacer()
                            Glyph(Icon.logout)
                        }
                        .foregroundStyle(Theme.danger)
                    }
                } footer: {
                    Text("Redakt for iOS \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") · \(store.demoMode ? "Demo data" : model.server.displayHost)")
                        .font(Type.caption)
                        .frame(maxWidth: .infinity)
                        .padding(.top, Theme.Space.s4)
                }
            }
            .settingsListStyle()
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button { dismiss() } label: { Glyph(Icon.close, size: 20) }
                        .accessibilityLabel("Close")
                }
            }
        }
        .presentationDetents([.large])
        .tint(Theme.text)
    }

    private func row(_ title: String, _ icon: String, detail: String? = nil) -> some View {
        HStack(spacing: Theme.Space.s3) {
            Glyph(icon, size: 19)
                .font(.system(size: 15))
                .foregroundStyle(Theme.textMuted)
                .frame(width: 24)
            Text(title).font(Type.body).foregroundStyle(Theme.text)
            if let detail {
                Spacer()
                Text(detail).font(Type.ui).foregroundStyle(Theme.textFaint)
            }
        }
    }
}

/// Shared chrome for pushed settings screens.
struct SettingsScreen<Content: View>: View {
    var title: String
    @ViewBuilder var content: () -> Content

    var body: some View {
        List { content() }
            .settingsListStyle()
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
    }
}

// MARK: - Profile

struct ProfileView: View {
    @Bindable var store: MailStore
    @Environment(AppModel.self) private var model
    @State private var name = ""
    @State private var saving = false
    @State private var error: String?
    @State private var confirmDelete = false
    @State private var deletePassword = ""

    var body: some View {
        SettingsScreen(title: "Profile") {
            SettingsSection {
                HStack {
                    Text("Full name").font(Type.body).foregroundStyle(Theme.textMuted)
                    TextField("", text: $name)
                        .font(Type.body)
                        .foregroundStyle(Theme.text)
                        .multilineTextAlignment(.trailing)
                        .textContentType(.name)
                        .submitLabel(.done)
                        .onSubmit(save)
                }
                HStack {
                    Text("Email").font(Type.body).foregroundStyle(Theme.textMuted)
                    Spacer()
                    Text(store.user.email).font(Type.body).foregroundStyle(Theme.textFaint)
                }
            } footer: {
                Text(error ?? "This name appears on mail you send.")
                    .font(Type.caption)
                    .foregroundStyle(error == nil ? Theme.textFaint : Theme.danger)
            }

            SettingsSection {
                Button(role: .destructive) { confirmDelete = true } label: {
                    HStack(spacing: Theme.Space.s3) {
                        Glyph(Icon.trash)
                        Text("Delete account").font(Type.bodyMedium)
                    }
                    .foregroundStyle(Theme.danger)
                }
            } footer: {
                Text("Deletes your account and every mailbox, message, and setting Redakt keeps for it.").font(Type.caption)
            }
        }
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(action: save) {
                    if saving { ProgressView() } else { Glyph(Icon.check) }
                }
                .disabled(saving || name.trimmingCharacters(in: .whitespaces).isEmpty || name == store.user.name)
                .accessibilityLabel("Save")
            }
        }
        .onAppear { name = store.user.name }
        .alert("Delete your account?", isPresented: $confirmDelete) {
            SecureField("Password", text: $deletePassword)
            Button("Delete", role: .destructive) {
                Task {
                    do {
                        try await store.client.deleteAccount(password: deletePassword)
                        model.sessionExpired()
                    } catch {
                        self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
                    }
                    deletePassword = ""
                }
            }
            Button("Cancel", role: .cancel) { deletePassword = "" }
        } message: {
            Text("Enter your password to confirm. This cannot be undone.")
        }
    }

    private func save() {
        let trimmed = name.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty, trimmed != store.user.name else { return }
        saving = true
        Task {
            defer { saving = false }
            do {
                _ = try await store.client.updateName(trimmed)
                await store.reload()
                Haptic.success()
                error = nil
            } catch {
                self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}

// MARK: - Mailboxes

struct MailboxesView: View {
    @Bindable var store: MailStore
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL

    var body: some View {
        SettingsScreen(title: "Mailboxes") {
            SettingsSection {
                ForEach(store.accounts) { account in
                    Button {
                        Task { await store.switchAccount(account.id) }
                    } label: {
                        HStack(spacing: Theme.Space.s3) {
                            AccountMark(connector: account.connector, size: 16)
                                .foregroundStyle(Theme.textMuted)
                                .frame(width: 24)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(account.email).font(Type.body).foregroundStyle(Theme.text)
                                Text(account.status == .connected ? account.connector.label : account.status == .setup ? "Finish domain setup" : "Needs to reconnect")
                                    .font(Type.caption)
                                    .foregroundStyle(account.status == .connected ? Theme.textFaint : Theme.danger)
                            }
                            Spacer()
                            if account.id == store.account.id {
                                Glyph(Icon.check).foregroundStyle(Theme.text)
                            }
                        }
                    }
                }
            } footer: {
                Text("The selected mailbox is the one the inbox shows.").font(Type.caption)
            }
            SettingsSection {
                Button {
                    openURL(model.server.baseURL.appending(path: "mail/settings/account"))
                } label: {
                    HStack(spacing: Theme.Space.s3) {
                        Image("Gmail").resizable().scaledToFit().frame(width: 18, height: 14).frame(width: 24)
                        Text("Add a Gmail account").font(Type.body).foregroundStyle(Theme.text)
                        Spacer()
                        Glyph(Icon.externalLink).foregroundStyle(Theme.textFaint)
                    }
                }
            } footer: {
                Text("Google sign-in finishes in the browser, then the account appears here.").font(Type.caption)
            }
        }
    }
}

// MARK: - Appearance

struct AppearanceSettingsView: View {
    @Bindable var store: MailStore
    @AppStorage("redakt.theme") private var theme = ThemePreference.system.rawValue
    @AppStorage("redakt.loadRemoteImages") private var loadRemoteImages = true
    @AppStorage("redakt.includeFooter") private var includeFooter = true

    var body: some View {
        SettingsScreen(title: "Appearance") {
            SettingsSection {
                Picker(selection: $theme) {
                    ForEach(ThemePreference.allCases) { option in Text(option.label).tag(option.rawValue) }
                } label: {
                    Text("Theme").font(Type.body)
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            }
            SettingsSection {
                Toggle(isOn: $loadRemoteImages) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Load remote images").font(Type.body)
                        Text("Hidden images can be shown per message.").font(Type.caption).foregroundStyle(Theme.textFaint)
                    }
                }
            } header: {
                SectionLabel(text: "Reading")
            }
            SettingsSection {
                Toggle(isOn: $includeFooter) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Add “Sent from redakt.app”").font(Type.body)
                        Text("A short footer under new messages.").font(Type.caption).foregroundStyle(Theme.textFaint)
                    }
                }
            } header: {
                SectionLabel(text: "Writing")
            }
        }
        .tint(Theme.accent)
        .onChange(of: theme) { _, value in sync(PreferencesPatch(theme: value)) }
        .onChange(of: loadRemoteImages) { _, value in sync(PreferencesPatch(loadRemoteImages: value)) }
        .onChange(of: includeFooter) { _, value in sync(PreferencesPatch(includeRedaktFooter: value)) }
        .task {
            // Start from what the web has, so both stay in step.
            if let preferences = try? await store.client.preferences() {
                theme = preferences.theme
                loadRemoteImages = preferences.loadRemoteImages
                includeFooter = preferences.includeRedaktFooter
            }
        }
    }

    private func sync(_ patch: PreferencesPatch) {
        Task { _ = try? await store.client.updatePreferences(patch) }
    }
}

// MARK: - AI

struct AISettingsView: View {
    @Bindable var store: MailStore
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    @State private var settings: AiSettings?
    @State private var focus = false
    @State private var composer = false
    @State private var prepareReplies = false
    @State private var consent = false
    @State private var saving = false
    @State private var error: String?

    private var dirty: Bool {
        guard let settings else { return false }
        return focus != settings.enabled || composer != settings.composerEnabled || prepareReplies != (settings.prepareReplies ?? false) || consent != settings.hasCurrentConsent
    }

    var body: some View {
        SettingsScreen(title: "AI features") {
            SettingsSection {
                Toggle(isOn: $focus) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Focus").font(Type.body)
                        Text("Groups recent conversations by what needs a reply, has a deadline, or is waiting on someone.").font(Type.caption).foregroundStyle(Theme.textFaint)
                    }
                }
                Toggle(isOn: $composer) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Smart Compose").font(Type.body)
                        Text("Drafts and revises messages in a tone you pick. Nothing is sent without you.").font(Type.caption).foregroundStyle(Theme.textFaint)
                    }
                }
                Toggle(isOn: $prepareReplies) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Draft replies in advance").font(Type.body)
                        Text("Needs Focus and Smart Compose.").font(Type.caption).foregroundStyle(Theme.textFaint)
                    }
                }
                .disabled(!(focus && composer))
            }
            SettingsSection {
                Toggle(isOn: $consent) {
                    Text("I agree to AI processing").font(Type.bodyMedium)
                }
            } footer: {
                VStack(alignment: .leading, spacing: Theme.Space.s2) {
                    Text("Redakt sends only the email content needed for features you turn on through Vercel AI Gateway. Focus classifies new inbox conversations in the background, starting with previews and reading bounded message content only when a classification is uncertain. With Draft replies in advance, Smart Compose also writes replies for conversations that need one. Smart Compose may send the current draft, subject, recipients, and recent thread messages. Suggestions stay under your control and are never sent automatically. Redakt does not use this data to train models.")
                    Button("Read the privacy policy") { openURL(model.server.baseURL.appending(path: "privacy")) }
                        .font(Type.captionMedium)
                        .foregroundStyle(Theme.textMuted)
                    if let error {
                        Text(error).foregroundStyle(Theme.danger)
                    }
                }
                .font(Type.caption)
            }
        }
        .tint(Theme.accent)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(action: save) {
                    if saving { ProgressView() } else { Text("Save").font(Type.bodySemibold) }
                }
                .disabled(!dirty || saving)
            }
        }
        .task {
            if let loaded = try? await store.client.aiSettings() {
                settings = loaded
                focus = loaded.enabled
                composer = loaded.composerEnabled
                prepareReplies = loaded.prepareReplies ?? false
                consent = loaded.hasCurrentConsent
            } else {
                settings = AiSettings(enabled: false, composerEnabled: false, prepareReplies: false, consentVersion: 0, consentedAt: nil)
            }
        }
        .onChange(of: focus) { _, on in if !on { prepareReplies = false } }
        .onChange(of: composer) { _, on in if !on { prepareReplies = false } }
    }

    private func save() {
        if (focus || composer) && !consent {
            error = "Agree to AI processing to turn these on."
            return
        }
        saving = true
        error = nil
        Task {
            defer { saving = false }
            do {
                settings = try await store.client.updateAiSettings(AiSettingsInput(enabled: focus, composerEnabled: composer, prepareReplies: prepareReplies, consent: consent))
                Haptic.success()
            } catch {
                self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}

// MARK: - Security

struct SecurityView: View {
    @Bindable var store: MailStore
    @Environment(AppModel.self) private var model
    @State private var sessions: [PublicSession] = []
    @State private var error: String?
    @State private var confirmRevokeOthers = false

    var body: some View {
        SettingsScreen(title: "Security") {
            SettingsSection {
                NavigationLink { ChangePasswordView(store: store) } label: {
                    HStack(spacing: Theme.Space.s3) {
                        Glyph(Icon.key).foregroundStyle(Theme.textMuted).frame(width: 24)
                        Text("Change password").font(Type.body).foregroundStyle(Theme.text)
                    }
                }
            }
            SettingsSection {
                if sessions.isEmpty {
                    Text(error ?? "Loading sessions…").font(Type.ui).foregroundStyle(Theme.textFaint)
                }
                ForEach(sessions) { session in
                    HStack(spacing: Theme.Space.s3) {
                        Glyph(session.deviceLabel.contains("iPhone") || session.deviceLabel.contains("iOS") ? Icon.phone : Icon.desktop).foregroundStyle(Theme.textMuted).frame(width: 24)
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text(session.deviceLabel).font(Type.body).foregroundStyle(Theme.text)
                                if session.current {
                                    Text("This device").font(Type.micro).tracking(Type.Tracking.micro).textCase(.uppercase)
                                        .padding(.horizontal, 6).padding(.vertical, 2)
                                        .background(Theme.positiveSoft, in: Capsule()).foregroundStyle(Theme.positive)
                                }
                            }
                            Text("Active \(RedaktFormat.shortWhen(ISODate.parse(session.updatedAt) ?? .now))\(session.ipAddress.map { " · \($0)" } ?? "")")
                                .font(Type.caption).foregroundStyle(Theme.textFaint)
                        }
                    }
                    .swipeActions {
                        if !session.current {
                            Button(role: .destructive) { revoke(session) } label: { Label("Sign out", image: Icon.logout) }
                        }
                    }
                }
            } header: {
                SectionLabel(text: "Sessions")
            } footer: {
                Text("Swipe a session to sign it out.").font(Type.caption)
            }
            if sessions.contains(where: { !$0.current }) {
                SettingsSection {
                    Button(role: .destructive) { confirmRevokeOthers = true } label: {
                        Text("Sign out other sessions").font(Type.bodyMedium).foregroundStyle(Theme.danger)
                    }
                }
            }
        }
        .refreshable { await load() }
        .task { await load() }
        .confirmationDialog("Sign out every other session?", isPresented: $confirmRevokeOthers, titleVisibility: .visible) {
            Button("Sign out others", role: .destructive) {
                Task {
                    try? await store.client.revokeOtherSessions()
                    await load()
                }
            }
        }
    }

    private func load() async {
        do {
            sessions = try await store.client.sessions()
            error = nil
        } catch {
            self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func revoke(_ session: PublicSession) {
        sessions.removeAll { $0.id == session.id }
        Task {
            try? await store.client.revokeSession(id: session.id)
            await load()
        }
    }
}

struct ChangePasswordView: View {
    @Bindable var store: MailStore
    @Environment(\.dismiss) private var dismiss
    @State private var current = ""
    @State private var next = ""
    @State private var confirm = ""
    @State private var revokeOthers = true
    @State private var saving = false
    @State private var error: String?
    @State private var done = false

    var body: some View {
        SettingsScreen(title: "Change password") {
            SettingsSection {
                SecureField("Current password", text: $current).textContentType(.password).font(Type.body)
            }
            SettingsSection {
                SecureField("New password", text: $next).textContentType(.newPassword).font(Type.body)
                SecureField("Repeat new password", text: $confirm).textContentType(.newPassword).font(Type.body)
            } footer: {
                Text(error ?? "At least 8 characters.").font(Type.caption).foregroundStyle(error == nil ? Theme.textFaint : Theme.danger)
            }
            SettingsSection {
                Toggle(isOn: $revokeOthers) { Text("Sign out other sessions").font(Type.body) }
            }
        }
        .tint(Theme.accent)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(action: save) {
                    if saving { ProgressView() } else { Text("Save").font(Type.bodySemibold) }
                }
                .disabled(saving || current.isEmpty || next.count < 8 || next != confirm)
            }
        }
        .alert("Password updated", isPresented: $done) {
            Button("Done") { dismiss() }
        }
    }

    private func save() {
        saving = true
        error = nil
        Task {
            defer { saving = false }
            do {
                try await store.client.changePassword(current: current, new: next, confirm: confirm, revokeOthers: revokeOthers)
                Haptic.success()
                done = true
            } catch {
                self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}

/// The account sheet's treatment for every settings list: our surface on
/// our shell, hairline separators, roomy sections.
struct SettingsListStyle: ViewModifier {
    func body(content: Content) -> some View {
        content
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .listRowSeparatorTint(Theme.line)
            .listSectionSpacing(Theme.Space.s5)
            .environment(\.defaultMinListRowHeight, 52)
            .background(Theme.shell.ignoresSafeArea())
    }
}

extension View {
    func settingsListStyle() -> some View { modifier(SettingsListStyle()) }
}

/// A `Section` whose rows sit on our surface rather than the system's
/// lighter grouped gray. Same call shape as `Section`.
struct SettingsSection<Content: View, Header: View, Footer: View>: View {
    @ViewBuilder var content: () -> Content
    @ViewBuilder var header: () -> Header
    @ViewBuilder var footer: () -> Footer

    init(@ViewBuilder content: @escaping () -> Content, @ViewBuilder header: @escaping () -> Header = { EmptyView() }, @ViewBuilder footer: @escaping () -> Footer = { EmptyView() }) {
        self.content = content
        self.header = header
        self.footer = footer
    }

    var body: some View {
        Section {
            content()
                .listRowBackground(Theme.surface)
        } header: {
            header()
        } footer: {
            footer()
        }
    }
}
