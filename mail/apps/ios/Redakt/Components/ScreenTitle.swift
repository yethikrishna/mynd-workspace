import SwiftUI

/// The large title, drawn as the first thing in a screen's content so it
/// scrolls and slides with everything else. The navigation bar shows the
/// inline title only once this has scrolled out of view.
struct ScreenTitle: View {
    var text: String

    var body: some View {
        Text(text)
            .font(.inter(34, .bold, relativeTo: .largeTitle))
            .tracking(-0.8)
            .foregroundStyle(Theme.text)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, Theme.Space.s4)
            .padding(.top, 2)
            .padding(.bottom, Theme.Space.s2)
            .accessibilityAddTraits(.isHeader)
    }
}

/// Wraps a screen: inline nav title that fades in as the content title
/// leaves, and a scroll offset feed for the floating bar.
struct TitledScreen<Content: View>: View {
    var title: String
    var onScroll: ((CGFloat) -> Void)? = nil
    @ViewBuilder var content: () -> Content
    @State private var scrolledPast = false

    var body: some View {
        content()
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if #available(iOS 26.0, *) {
                    ToolbarItem(placement: .principal) { inlineTitle }
                        .sharedBackgroundVisibility(.hidden)
                } else {
                    ToolbarItem(placement: .principal) { inlineTitle }
                }
            }
            .onScrollGeometryChange(for: CGFloat.self) { geometry in
                geometry.contentOffset.y + geometry.contentInsets.top
            } action: { _, offset in
                let past = offset > 44
                if past != scrolledPast {
                    withAnimation(Motion.snappy) { scrolledPast = past }
                }
                onScroll?(offset)
            }
    }

    /// Fades and rises in as the big title scrolls away.
    private var inlineTitle: some View {
        Text(title)
            .font(Type.title)
            .tracking(Type.Tracking.title)
            .foregroundStyle(Theme.text)
            .lineLimit(1)
            .opacity(scrolledPast ? 1 : 0)
            .offset(y: scrolledPast ? 0 : 8)
            .accessibilityHidden(!scrolledPast)
    }
}

/// An invisible stand-in for the inbox's trailing header button, so tabs
/// without one keep the same header layout and nothing shifts on switch.
struct HeaderPlaceholder: View {
    var body: some View {
        Glyph(Icon.filter, size: 21)
            .opacity(0)
            .accessibilityHidden(true)
            .allowsHitTesting(false)
    }
}
