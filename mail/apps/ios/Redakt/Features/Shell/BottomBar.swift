import SwiftUI

/// The floating bar: a glass pill of destinations and a detached round
/// action, after the Shop app. Over a thread it becomes back plus actions.
struct BottomBar: View {
    enum Mode { case tabs, thread, search }

    var mode: Mode
    var tab: ShellTab
    var compact: Bool
    var hidden = false
    var threadActions: ThreadActions?
    @Binding var searchText: String
    var onSelect: (ShellTab) -> Void
    var onCompose: () -> Void
    var onBack: () -> Void
    var onSubmitSearch: () -> Void
    var onCloseSearch: () -> Void

    @Namespace private var glass
    @Namespace private var selection
    @FocusState private var searchFocused: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private let itemSize = CGSize(width: 56, height: 52)

    var body: some View {
        GlassGroup(spacing: 14) {
            HStack(spacing: 14) {
                switch mode {
                case .tabs:
                    tabsPill
                    composeButton
                case .thread:
                    backButton
                    replyPill
                    replyButton
                case .search:
                    searchField
                    closeSearchButton
                }
            }
        }
        .padding(.horizontal, Theme.Space.s5)
        .padding(.top, Theme.Space.s2)
        .padding(.bottom, mode == .search ? Theme.Space.s3 : Theme.Space.s1)
        .opacity(hidden ? 0 : 1)
        .allowsHitTesting(!hidden)
        .animation(Motion.respecting(reduceMotion, Motion.snappy), value: hidden)
        .animation(Motion.respecting(reduceMotion, Motion.bar), value: mode)
        .animation(Motion.respecting(reduceMotion, Motion.bar), value: compact)
        .onChange(of: mode, initial: true) { _, mode in
            // Let the pill finish morphing into the field before the keyboard rises.
            if mode == .search {
                searchFocused = true
            } else {
                searchFocused = false
            }
        }
    }

    // MARK: Tabs

    private var tabsPill: some View {
        HStack(spacing: 2) {
            ForEach(ShellTab.allCases, id: \.self) { item in
                if !compact || item == tab {
                    Button {
                        onSelect(item)
                    } label: {
                        Glyph(item.icon, size: 23)
                            .font(.system(size: 19, weight: item == tab ? .semibold : .regular))
                            .foregroundStyle(item == tab ? Theme.text : Theme.textMuted)
                            .frame(width: itemSize.width, height: itemSize.height)
                            .background {
                                if item == tab, !compact {
                                    Capsule()
                                        .fill(Theme.text.opacity(0.08))
                                        .matchedGeometryEffect(id: "selected", in: selection)
                                }
                            }
                            .contentShape(Capsule())
                    }
                    .buttonStyle(PressableStyle(scale: 0.86))
                    .accessibilityLabel(item.title)
                    .accessibilityAddTraits(item == tab ? [.isSelected] : [])
                    .transition(.scale(scale: 0.6).combined(with: .opacity))
                }
            }
        }
        .padding(4)
        .glassCapsule(interactive: true)
        .glassIdentity("pill", in: glass)
    }

    private var composeButton: some View {
        Button(action: onCompose) {
            Glyph(Icon.compose, size: 22)
                .foregroundStyle(Theme.accentOnSolid)
                .frame(width: 60, height: 60)
                .contentShape(Circle())
        }
        .buttonStyle(PressableStyle(scale: 0.9))
        .glassCircle(tint: Theme.accent, interactive: true)
        .glassIdentity("action", in: glass)
        .accessibilityLabel("New email")
    }

    // MARK: Search

    /// The pill, grown into a field. Same glass identity, so it morphs.
    private var searchField: some View {
        HStack(spacing: Theme.Space.s2) {
            Glyph(Icon.search, size: 18)
                .foregroundStyle(Theme.textFaint)
            TextField("Search", text: $searchText)
                .font(Type.body)
                .foregroundStyle(Theme.text)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .focused($searchFocused)
                .onSubmit(onSubmitSearch)
            if !searchText.isEmpty {
                Button {
                    searchText = ""
                } label: {
                    Glyph(Icon.close, size: 14)
                        .foregroundStyle(Theme.text)
                        .frame(width: 34, height: 34)
                        .contentShape(Circle())
                }
                .buttonStyle(PressableStyle(scale: 0.9))
                .background(Circle().fill(Theme.active))
                .accessibilityLabel("Clear search")
                .transition(.scale(scale: 0.6).combined(with: .opacity))
            }
        }
        .padding(.leading, Theme.Space.s4)
        .padding(.trailing, 13)
        .frame(height: 60)
        .animation(Motion.snappy, value: searchText.isEmpty)
        .frame(maxWidth: .infinity)
        .glassCapsule(interactive: true)
        .glassIdentity("pill", in: glass)
        .transition(.opacity)
    }

    private var closeSearchButton: some View {
        Button(action: onCloseSearch) {
            Glyph(Icon.close, size: 20)
                .foregroundStyle(Theme.text)
                .frame(width: 60, height: 60)
                .contentShape(Circle())
        }
        .buttonStyle(PressableStyle(scale: 0.9))
        .glassCircle(interactive: true)
        .glassIdentity("action", in: glass)
        .accessibilityLabel("Close search")
    }

    // MARK: Thread

    private var backButton: some View {
        Button(action: onBack) {
            Glyph(Icon.back, size: 22)
                .foregroundStyle(Theme.text)
                .frame(width: 60, height: 60)
                .contentShape(Circle())
        }
        .buttonStyle(PressableStyle(scale: 0.9))
        .glassCircle(interactive: true)
        .glassIdentity("back", in: glass)
        .accessibilityLabel("Back to list")
    }

    /// Reply all and Forward share the pill; Reply, the main act, gets its
    /// own accent circle on the right.
    private var replyPill: some View {
        HStack(spacing: 2) {
            action(Icon.replyAll, "Reply all") { threadActions?.reply(.replyAll) }
            action(Icon.forward, "Forward") { threadActions?.reply(.forward) }
        }
        .padding(4)
        .glassCapsule(interactive: true)
        .glassIdentity("pill", in: glass)
        .disabled(threadActions == nil)
    }

    private var replyButton: some View {
        Button { threadActions?.reply(.reply) } label: {
            Glyph(Icon.reply, size: 22)
                .foregroundStyle(Theme.accentOnSolid)
                .frame(width: 60, height: 60)
                .contentShape(Circle())
        }
        .buttonStyle(PressableStyle(scale: 0.9))
        .glassCircle(tint: Theme.accent, interactive: true)
        .glassIdentity("action", in: glass)
        .disabled(threadActions == nil)
        .accessibilityLabel("Reply")
    }

    private func action(_ icon: String, _ label: String, _ perform: @escaping () -> Void, tint: Color? = nil) -> some View {
        Button {
            Haptic.light()
            perform()
        } label: {
            Glyph(icon, size: 22)
                .foregroundStyle(tint ?? Theme.text)
                .frame(width: itemSize.width, height: itemSize.height)
                .contentShape(Capsule())
        }
        .buttonStyle(PressableStyle(scale: 0.86))
        .accessibilityLabel(label)
    }
}
