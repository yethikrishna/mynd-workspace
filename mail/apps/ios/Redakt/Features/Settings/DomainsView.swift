import RedaktKit
import SwiftUI

/// Hosted-mail domains: their status, their DNS records, and a re-check.
struct DomainsView: View {
    @Bindable var store: MailStore
    @State private var domains: [DomainSetup] = []
    @State private var loaded = false
    @State private var error: String?
    @State private var adding = false

    var body: some View {
        SettingsScreen(title: "Domains") {
            if !loaded {
                SettingsSection { ProgressView().frame(maxWidth: .infinity) }
            } else if domains.isEmpty {
                SettingsSection {
                    VStack(alignment: .leading, spacing: Theme.Space.s2) {
                        Text("No domains yet").font(Type.bodyMedium).foregroundStyle(Theme.text)
                        Text(error ?? "Add a domain you own to receive mail on it.").font(Type.caption).foregroundStyle(Theme.textFaint)
                    }
                    .padding(.vertical, 4)
                }
            } else {
                SettingsSection {
                    ForEach(domains) { domain in
                        NavigationLink {
                            DomainDetailView(store: store, domain: domain) { updated in
                                if let index = domains.firstIndex(where: { $0.id == updated.id }) { domains[index] = updated }
                            }
                        } label: {
                            HStack(spacing: Theme.Space.s3) {
                                Circle().fill(domain.isLive ? Theme.positive : domain.status == "partial" ? Theme.Folder.amber : Theme.textFaint).frame(width: 8, height: 8)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(domain.name).font(Type.body).foregroundStyle(Theme.text)
                                    Text(domain.statusLabel).font(Type.caption).foregroundStyle(Theme.textFaint)
                                }
                            }
                        }
                    }
                }
            }
            SettingsSection {
                Button { adding = true } label: {
                    Label { Text("Add a domain").font(Type.body) } icon: { Glyph(Icon.add) }
                        .foregroundStyle(Theme.text)
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $adding) {
            AddDomainSheet(store: store) { domain in
                domains.append(domain)
            }
        }
    }

    private func load() async {
        do {
            domains = try await store.client.domains()
            error = nil
        } catch {
            self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
        }
        loaded = true
    }
}

struct DomainDetailView: View {
    @Bindable var store: MailStore
    @State var domain: DomainSetup
    var onUpdate: (DomainSetup) -> Void
    @State private var checking = false
    @State private var error: String?

    var body: some View {
        SettingsScreen(title: domain.name) {
            SettingsSection {
                HStack {
                    Text("Status").font(Type.body).foregroundStyle(Theme.textMuted)
                    Spacer()
                    Text(domain.statusLabel).font(Type.body).foregroundStyle(domain.isLive ? Theme.positive : Theme.text)
                }
                if let mailbox = domain.mailbox {
                    HStack {
                        Text("Mailbox").font(Type.body).foregroundStyle(Theme.textMuted)
                        Spacer()
                        Text(mailbox).font(Type.body).foregroundStyle(Theme.text)
                    }
                }
            } footer: {
                if let checked = domain.lastCheckedAt, let date = ISODate.parse(checked) {
                    Text("Last checked \(RedaktFormat.when(date))").font(Type.caption)
                }
            }
            SettingsSection {
                ForEach(Array(domain.checks.enumerated()), id: \.offset) { _, check in
                    DnsRecordRow(check: check)
                }
            } header: {
                SectionLabel(text: "DNS records")
            } footer: {
                Text(error ?? "Add these at your DNS provider. Tap a value to copy it.").font(Type.caption).foregroundStyle(error == nil ? Theme.textFaint : Theme.danger)
            }
            SettingsSection {
                Button(action: verify) {
                    HStack {
                        Label { Text("Check DNS").font(Type.bodyMedium) } icon: { Glyph(Icon.refresh) }
                        Spacer()
                        if checking { ProgressView() }
                    }
                    .foregroundStyle(Theme.text)
                }
                .disabled(checking)
            }
        }
    }

    private func verify() {
        checking = true
        Task {
            defer { checking = false }
            do {
                domain = try await store.client.verifyDomain(id: domain.id)
                onUpdate(domain)
                Haptic.success()
                error = nil
            } catch {
                self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}

struct DnsRecordRow: View {
    var check: DnsCheck
    @State private var copied = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: Theme.Space.s2) {
                Text(check.type).font(Type.micro).tracking(Type.Tracking.micro)
                    .padding(.horizontal, 6).padding(.vertical, 2)
                    .background(Theme.active, in: RoundedRectangle(cornerRadius: 4, style: .continuous))
                    .foregroundStyle(Theme.textMuted)
                Text(check.host).font(Type.uiMedium).foregroundStyle(Theme.text).lineLimit(1)
                Spacer()
                Glyph(check.ok ? Icon.checkCircle : Icon.pending)
                    .foregroundStyle(check.ok ? Theme.positive : Theme.textFaint)
            }
            Button {
                UIPasteboard.general.string = check.value
                copied = true
                Haptic.light()
                Task { try? await Task.sleep(for: .seconds(1.5)); copied = false }
            } label: {
                HStack(alignment: .top, spacing: Theme.Space.s2) {
                    Text(check.value)
                        .font(.system(size: 12, design: .monospaced))
                        .foregroundStyle(Theme.textMuted)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(copied ? "Copied" : "Copy").font(Type.captionMedium).foregroundStyle(copied ? Theme.positive : Theme.textFaint)
                }
                .padding(Theme.Space.s2)
                .background(Theme.shell, in: RoundedRectangle(cornerRadius: Theme.Radius.md, style: .continuous))
            }
            .buttonStyle(.plain)
            if let priority = check.priority {
                Text("Priority \(priority)").font(Type.caption).foregroundStyle(Theme.textFaint)
            }
            if !check.ok, let observed = check.observed {
                Text("Found: \(observed)").font(Type.caption).foregroundStyle(Theme.danger).lineLimit(2)
            }
        }
        .padding(.vertical, 4)
    }
}

struct AddDomainSheet: View {
    @Bindable var store: MailStore
    var onAdded: (DomainSetup) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var mailbox = "you"
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            SettingsScreen(title: "Add a domain") {
                SettingsSection {
                    TextField("acme.com", text: $name).font(Type.body).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                } header: { SectionLabel(text: "Domain") } footer: { Text("A domain you already own.").font(Type.caption) }
                SettingsSection {
                    HStack(spacing: 2) {
                        TextField("you", text: $mailbox).font(Type.body).textInputAutocapitalization(.never).autocorrectionDisabled()
                        Text("@\(name.isEmpty ? "domain" : name)").font(Type.body).foregroundStyle(Theme.textFaint).lineLimit(1)
                    }
                } header: { SectionLabel(text: "First mailbox") } footer: {
                    Text(error ?? "You’ll receive mail at this address once DNS is set.").font(Type.caption).foregroundStyle(error == nil ? Theme.textFaint : Theme.danger)
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(action: add) { if busy { ProgressView() } else { Text("Add").font(Type.bodySemibold) } }
                        .disabled(busy || !name.contains(".") || mailbox.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func add() {
        busy = true
        Task {
            defer { busy = false }
            do {
                let domain = try await store.client.addDomain(name: name.trimmingCharacters(in: .whitespaces).lowercased(), mailbox: mailbox.trimmingCharacters(in: .whitespaces).lowercased(), password: nil)
                onAdded(domain)
                Haptic.success()
                dismiss()
            } catch {
                self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}
