import RedaktKit
import SwiftUI

/// The web sidebar as a drawer, laid out the way the ChatGPT app does it:
/// a title row, tall icon rows, plain section headers, and floating glass
/// controls at the foot.
struct FolderDrawer: View {
    @Bindable var store: MailStore
    /// What the bottom bar is showing; the folders only count as selected
    /// while it is on the inbox.
    var tab: ShellTab
    var onClose: () -> Void
    var onOpen: (MailView) -> Void
    var onSettings: () -> Void
    var onCompose: () -> Void
    var onSearch: () -> Void
    var onFocus: () -> Void
    var onNewCollection: () -> Void
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL

    var body: some View {
        ZStack(alignment: .bottom) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {

                    row(label: "Focus", icon: Icon.focus, active: tab == .focus, action: onFocus)
                    ForEach(store.account.visibleFolders, id: \.self) { folder in
                        row(
                            label: folder.title,
                            icon: Icon.folder(folder),
                            active: tab == .inbox && store.view == .folder(folder),
                            count: store.count(for: folder)
                        ) {
                            open(.folder(folder))
                        }
                    }

                    if store.account.can(.collections) {
                        HStack {
                            Text(store.account.collectionNoun == "label" ? "Labels" : "Folders")
                                .font(Type.bodySemibold)
                                .foregroundStyle(Theme.text)
                                .accessibilityAddTraits(.isHeader)
                            Spacer()
                            Button(action: onNewCollection) {
                                Glyph(Icon.add, size: 18)
                                    .foregroundStyle(Theme.textMuted)
                                    .frame(width: 36, height: 36)
                                    .contentShape(Circle())
                            }
                            .buttonStyle(PressableStyle(scale: 0.9))
                            // Centers the plus over the counts column below it:
                            // a one- or two-digit count centers about 7pt in
                            // from the row's edge.
                            .padding(.trailing, -11)
                            .accessibilityLabel("New \(store.account.collectionNoun)")
                        }
                        .padding(.top, Theme.Space.s3)
                        .padding(.bottom, Theme.Space.s1)
                        ForEach(store.collections) { collection in
                            let view = MailView.collection(collection.id)
                            row(label: collection.name, active: tab == .inbox && store.view == view, count: collection.total) {
                                if collection.kind == .label {
                                    Glyph(Icon.tag, size: 18)
                                        .font(.system(size: 17, weight: .bold))
                                } else {
                                    FolderMark(seed: collection.id, color: collection.color, icon: collection.icon, width: 21)
                                }
                            } action: {
                                open(view)
                            }
                        }
                    }
                }
                .padding(.horizontal, Theme.Space.s5)
                .padding(.top, Theme.Space.s2)
                .padding(.bottom, 120)
            }
            .scrollIndicators(.hidden)
            // The title row floats above the list, with a fade under it so
            // scrolled rows dissolve before they reach the wordmark.
            .safeAreaInset(edge: .top, spacing: 0) {
                titleRow
                    .padding(.horizontal, Theme.Space.s5)
                    .padding(.bottom, Theme.Space.s2)
                    .background(alignment: .bottom) {
                        LinearGradient(colors: [Theme.shell, Theme.shell, Theme.shell.opacity(0)], startPoint: .top, endPoint: .bottom)
                            .padding(.bottom, -28)
                            .ignoresSafeArea(edges: .top)
                    }
            }

            footer
        }
        .background(Theme.shell.ignoresSafeArea())
    }

    // MARK: Title and account

    private var titleRow: some View {
        HStack(spacing: Theme.Space.s3) {
            Wordmark(size: 26)
                .frame(height: 44)
            Spacer()
            Button(action: onSearch) {
                Glyph(Icon.search, size: 21)
                    .foregroundStyle(Theme.text)
                    .frame(width: 44, height: 44)
                    .contentShape(Circle())
            }
            .buttonStyle(PressableStyle(scale: 0.9))
            .glassCircle(interactive: true)
            .accessibilityLabel("Search mail")
        }
    }

    // MARK: Rows

    private func row(label: String, icon: String, active: Bool, count: Int? = nil, action: @escaping () -> Void) -> some View {
        row(label: label, active: active, count: count) {
            Glyph(icon, size: 18)
        } action: {
            action()
        }
    }

    private func row<Leading: View>(label: String, active: Bool, count: Int?, @ViewBuilder leading: () -> Leading, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: Theme.Space.s3) {
                leading()
                    .frame(width: 24, height: 24)
                    .foregroundStyle(Theme.text)
                Text(label)
                    .font(active ? Font.inter(16, .semibold, relativeTo: .callout) : Font.inter(16, .medium, relativeTo: .callout))
                    .foregroundStyle(Theme.text)
                    .lineLimit(1)
                Spacer(minLength: Theme.Space.s2)
                if let count, count > 0 {
                    Text(count, format: .number)
                        .font(Font.inter(16, relativeTo: .callout))
                        .foregroundStyle(Theme.textFaint)
                }
            }
            .padding(.horizontal, 10)
            .frame(height: 42)
            .background {
                if active {
                    RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous)
                        .fill(Theme.active)
                }
            }
            .contentShape(RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous))
        }
        .buttonStyle(DrawerRowStyle())
        .padding(.horizontal, -10)
        .accessibilityLabel(count.map { "\(label), \($0)" } ?? label)
        .accessibilityAddTraits(active ? [.isSelected] : [])
    }

    private func open(_ view: MailView) {
        Haptic.light()
        onOpen(view)
        onClose()
    }

    // MARK: Footer

    private var footer: some View {
        GlassGroup(spacing: 16) {
            HStack {
                Button(action: onCompose) {
                    HStack(spacing: 8) {
                        Glyph(Icon.compose, size: 19)
                        Text("New email")
                    }
                        .font(Type.bodySemibold)
                        .foregroundStyle(Theme.surface)
                        .padding(.horizontal, 22)
                        .frame(height: 56)
                        .contentShape(Capsule())
                }
                .buttonStyle(PressableStyle(scale: 0.95))
                .glassCapsule(tint: Theme.text, interactive: true)

                Spacer()

                Button(action: onSettings) {
                    Glyph(Icon.settings, size: 22)
                        .foregroundStyle(Theme.text)
                        .frame(width: 56, height: 56)
                        .contentShape(Circle())
                }
                .buttonStyle(PressableStyle(scale: 0.9))
                .glassCircle(interactive: true)
                .accessibilityLabel("Settings")
            }
        }
        .padding(.horizontal, Theme.Space.s5)
        .padding(.bottom, Theme.Space.s2)
        .padding(.top, Theme.Space.s3)
        .background(alignment: .top) {
            LinearGradient(colors: [Theme.shell.opacity(0), Theme.shell, Theme.shell], startPoint: .top, endPoint: .bottom)
                .padding(.top, -36)
                .ignoresSafeArea(edges: .bottom)
        }
        .allowsHitTesting(true)
    }
}

/// Drawer rows: a wash and a slight shrink while pressed, on the press spring.
private struct DrawerRowStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(
                RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous)
                    .fill(configuration.isPressed ? Theme.hover : .clear)
            )
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(Motion.press, value: configuration.isPressed)
    }
}

/// The connector glyph beside an address: the globe for hosted mail, the
/// Gmail mark for Google.
struct AccountMark: View {
    var connector: MailConnector
    var size: CGFloat = 17

    var body: some View {
        switch connector {
        case .hosted:
            Glyph(Icon.world)
                .font(.system(size: size, weight: .bold))
        case .gmail:
            Image("Gmail")
                .resizable()
                .scaledToFit()
                .frame(width: size + 2, height: size - 1)
        }
    }
}
