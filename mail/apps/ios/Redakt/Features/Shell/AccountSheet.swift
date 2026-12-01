import RedaktKit
import SwiftUI

/// The account switcher, after Gmail's: who you are up top, the other
/// mailboxes beneath with their unread counts, then the ways to add or
/// manage them.
struct AccountSheet: View {
    @Bindable var store: MailStore
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var managing = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: Theme.Space.s2) {
                    currentCard

                    VStack(spacing: 2) {
                        ForEach(store.accounts.filter { $0.id != store.account.id }) { account in
                            accountRow(account)
                        }
                        actionRow(icon: Icon.add, title: "Add another account") {
                            openURL(model.server.baseURL.appending(path: "/").appending(queryItems: [URLQueryItem(name: "add", value: "account")]))
                        }
                        actionRow(icon: Icon.person, title: "Manage accounts on this device") {
                            managing = true
                        }
                    }
                    .background(Theme.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.xxl, style: .continuous))

                    Spacer(minLength: Theme.Space.s6)

                    HStack(spacing: Theme.Space.s3) {
                        Button("Privacy Policy") { openURL(model.server.baseURL.appending(path: "privacy")) }
                        Text("·")
                        Button("Terms of Service") { openURL(model.server.baseURL.appending(path: "terms")) }
                    }
                    .font(Type.caption)
                    .foregroundStyle(Theme.textFaint)
                    .buttonStyle(.plain)
                    .padding(.bottom, Theme.Space.s3)
                }
                .padding(.horizontal, Theme.Space.s4)
                .padding(.top, Theme.Space.s5)
            }
            .background(Theme.shell.ignoresSafeArea())
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(isPresented: $managing) {
                MailboxesView(store: store)
            }
        }
        .presentationDetents([.medium, .large])
        .tint(Theme.text)
    }

    private var currentCard: some View {
        HStack(spacing: Theme.Space.s4) {
            Avatar(name: store.user.name, email: store.account.email, image: store.account.image ?? store.user.image, size: 56)
            VStack(alignment: .leading, spacing: 2) {
                Text(store.user.name)
                    .font(.inter(20, .semibold, relativeTo: .title3))
                    .foregroundStyle(Theme.text)
                    .lineLimit(1)
                Text(store.account.email)
                    .font(Type.ui)
                    .foregroundStyle(Theme.textMuted)
                    .lineLimit(1)
                    .truncationMode(.middle)
            }
            Spacer(minLength: 0)
            AccountMark(connector: store.account.connector, size: 16)
                .foregroundStyle(Theme.textFaint)
        }
        .padding(Theme.Space.s4)
        .background(Theme.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.xxl, style: .continuous))
    }

    private func accountRow(_ account: MailAccount) -> some View {
        Button {
            Task { await store.switchAccount(account.id) }
            dismiss()
        } label: {
            HStack(spacing: Theme.Space.s3) {
                Avatar(name: account.displayName, email: account.email, image: account.image, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(account.displayName.isEmpty ? account.email : account.displayName)
                        .font(Type.bodyMedium)
                        .foregroundStyle(Theme.text)
                        .lineLimit(1)
                    Text(account.email)
                        .font(Type.caption)
                        .foregroundStyle(Theme.textFaint)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
                Spacer()
                if account.status != .connected {
                    Text(account.status == .setup ? "Setup" : "Reconnect")
                        .font(Type.caption)
                        .foregroundStyle(Theme.danger)
                }
            }
            .padding(.horizontal, Theme.Space.s4)
            .frame(height: 64)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowButtonStyle())
    }

    private func actionRow(icon: String, title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: Theme.Space.s3) {
                Glyph(icon, size: 20)
                    .foregroundStyle(Theme.textMuted)
                    .frame(width: 40, height: 40)
                    .background(Theme.active, in: Circle())
                Text(title)
                    .font(Type.bodyMedium)
                    .foregroundStyle(Theme.text)
                Spacer()
            }
            .padding(.horizontal, Theme.Space.s4)
            .frame(height: 60)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowButtonStyle())
    }
}
