import SwiftUI

/// The web's centered empty pane: a title, a hint, an optional action.
struct EmptyState<Action: View>: View {
    var title: String
    var hint: String?
    var image: String?
    @ViewBuilder var action: () -> Action

    init(title: String, hint: String? = nil, image: String? = nil, @ViewBuilder action: @escaping () -> Action = { EmptyView() }) {
        self.title = title
        self.hint = hint
        self.image = image
        self.action = action
    }

    var body: some View {
        VStack(spacing: Theme.Space.s2) {
            if let image {
                Glyph(image)
                    .font(.system(size: 22, weight: .bold))
                    .foregroundStyle(Theme.textFaint)
                    .frame(width: 64, height: 64)
                    .glassCircle()
                    .padding(.bottom, Theme.Space.s2)
            }
            Text(title)
                .font(Type.uiMedium)
                .foregroundStyle(Theme.textMuted)
            if let hint {
                Text(hint)
                    .font(Type.caption)
                    .foregroundStyle(Theme.textFaint)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 280)
            }
            action()
                .padding(.top, Theme.Space.s2)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding(Theme.Space.s6)
    }
}

/// Section labels in the drawer and settings: caption, faint, a hair of tracking.
struct SectionLabel: View {
    var text: String

    var body: some View {
        Text(text)
            .font(Type.captionMedium)
            .tracking(Type.Tracking.caption)
            .foregroundStyle(Theme.textFaint)
    }
}

/// Grey bars where rows will be. Mirrors the web's skeleton list.
struct SkeletonRows: View {
    var count = 8

    var body: some View {
        VStack(spacing: 0) {
            ForEach(0 ..< count, id: \.self) { index in
                HStack(alignment: .center, spacing: 0) {
                    Circle().fill(Theme.mutedFill.opacity(0.5)).frame(width: 44, height: 44)
                        .padding(.leading, Theme.Space.s4)
                        .padding(.trailing, Theme.Space.s3)
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            bar(width: index.isMultiple(of: 2) ? 120 : 90, height: 12)
                            Spacer()
                            bar(width: 44)
                        }
                        bar(width: index.isMultiple(of: 3) ? 230 : 190)
                        bar(width: 160)
                    }
                    .padding(.trailing, Theme.Space.s4)
                }
                .padding(.vertical, 10)
            }
        }
        .redacted(reason: .placeholder)
        .accessibilityLabel("Loading")
    }

    private func bar(width: CGFloat, height: CGFloat = 10) -> some View {
        RoundedRectangle(cornerRadius: 4, style: .continuous)
            .fill(Theme.mutedFill.opacity(0.5))
            .frame(width: width, height: height)
    }
}

/// A small error line with a retry, used inside lists and readers.
struct InlineError: View {
    var message: String
    var retry: () -> Void

    var body: some View {
        VStack(spacing: Theme.Space.s3) {
            Text(message)
                .font(Type.ui)
                .foregroundStyle(Theme.textMuted)
                .multilineTextAlignment(.center)
            Button("Try again", action: retry)
                .buttonStyle(SoftButtonStyle())
        }
        .frame(maxWidth: .infinity)
        .padding(Theme.Space.s6)
    }
}
