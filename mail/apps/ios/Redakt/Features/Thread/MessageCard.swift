import QuickLook
import RedaktKit
import SwiftUI

/// One message, the way Mail lays it out: a sender row, then the body at
/// full width. Earlier messages in a long thread start collapsed to a line.
struct MessageCard: View {
    var message: Message
    var userEmail: String
    var accountId: String
    var client: APIClient
    var expanded = true

    @State private var isExpanded = true
    @State private var showDetails = false
    @State private var detailsHeight: CGFloat = 0
    @State private var previewURL: URL?
    @State private var downloading: String?
    @State private var downloadError: String?

    private var isMe: Bool { message.from.email == userEmail }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            senderRow
                .padding(.horizontal, Theme.Space.s4)
            if isExpanded {
                // Always in the tree at a measured height, so opening and
                // closing it animates the layout instead of snapping.
                Color.clear
                    .frame(height: showDetails ? detailsHeight : 0)
                    .overlay(alignment: .top) {
                        details
                            .fixedSize(horizontal: false, vertical: true)
                            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { detailsHeight = $0 }
                    }
                    .clipped()
                    .opacity(showDetails ? 1 : 0)
                    .allowsHitTesting(showDetails)
                    .accessibilityHidden(!showDetails)
                    .padding(.top, showDetails ? Theme.Space.s3 : 0)
                MessageBodyView(message: message)
                    .padding(.horizontal, Theme.Space.s4)
                    .padding(.top, Theme.Space.s4)
                if !message.files.isEmpty {
                    tray
                        .padding(.top, Theme.Space.s3)
                }
            } else {
                Text(message.snippet)
                    .font(Type.ui)
                    .foregroundStyle(Theme.textFaint)
                    .lineLimit(2)
                    .padding(.horizontal, Theme.Space.s4)
                    .padding(.leading, 40 + Theme.Space.s3)
                    .padding(.top, 2)
            }
        }
        .onAppear { isExpanded = expanded }
        .quickLookPreview($previewURL)
        .alert("Couldn’t open attachment", isPresented: Binding(get: { downloadError != nil }, set: { if !$0 { downloadError = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(downloadError ?? "")
        }
    }

    private var senderRow: some View {
        Button {
            withAnimation(Motion.snappy) {
                if isExpanded { showDetails.toggle() } else { isExpanded = true }
            }
        } label: {
            HStack(alignment: .top, spacing: Theme.Space.s3) {
                Avatar(name: message.from.name, email: message.from.email, image: message.from.image, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(isMe ? "You" : message.from.label)
                            .font(Type.bodySemibold)
                            .foregroundStyle(Theme.text)
                            .lineLimit(1)
                        Spacer(minLength: Theme.Space.s2)
                        Text(RedaktFormat.when(message.dateValue))
                            .font(Type.caption)
                            .monospacedDigit()
                            .foregroundStyle(Theme.textFaint)
                    }
                    if isExpanded {
                        HStack(spacing: 4) {
                            Text(MessageCopy.audience(of: message, userEmail: userEmail).map { $0.prefix(1).uppercased() + $0.dropFirst() } ?? "To you")
                                .lineLimit(1)
                            Glyph(Icon.chevronDown, size: 12)
                                .rotationEffect(.degrees(showDetails ? 180 : 0))
                        }
                        .font(Type.ui)
                        .foregroundStyle(Theme.textFaint)
                    }
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(StaticButtonStyle())
        .accessibilityLabel("\(isMe ? "You" : message.from.label), \(RedaktFormat.when(message.dateValue))")
        .accessibilityHint(isExpanded ? "Shows recipients" : "Expands the message")
    }

    /// Full addresses, revealed by the To line.
    /// A full-width band, like Mail's expanded header.
    private var details: some View {
        VStack(alignment: .leading, spacing: 8) {
            addressLine("From", [message.from])
            addressLine("To", message.to)
            if let cc = message.cc, !cc.isEmpty { addressLine("Cc", cc) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, Theme.Space.s4)
        .padding(.vertical, Theme.Space.s3)
        .background(Theme.shell)
        .overlay(alignment: .top) { Divider().overlay(Theme.line) }
        .overlay(alignment: .bottom) { Divider().overlay(Theme.line) }
    }

    private func addressLine(_ label: String, _ addresses: [Address]) -> some View {
        HStack(alignment: .top, spacing: Theme.Space.s3) {
            Text(label).font(Type.ui).foregroundStyle(Theme.textFaint).frame(width: 44, alignment: .leading)
            Text(addresses.map { $0.name.isEmpty ? $0.email : "\($0.name) <\($0.email)>" }.joined(separator: ", "))
                .font(Type.ui)
                .foregroundStyle(Theme.textMuted)
                .textSelection(.enabled)
        }
    }

    private var tray: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Space.s2) {
                ForEach(message.files) { file in
                    Button {
                        open(file)
                    } label: {
                        HStack(spacing: Theme.Space.s2) {
                            if downloading == file.id {
                                ProgressView().controlSize(.small)
                            } else {
                                Glyph(Icon.attach, size: 15)
                            }
                            VStack(alignment: .leading, spacing: 1) {
                                Text(file.filename)
                                    .font(Type.captionMedium)
                                    .foregroundStyle(Theme.text)
                                    .lineLimit(1)
                                    .truncationMode(.middle)
                                Text(RedaktFormat.bytes(file.size))
                                    .font(Type.caption)
                                    .monospacedDigit()
                                    .foregroundStyle(Theme.textFaint)
                            }
                        }
                        .foregroundStyle(Theme.textMuted)
                        .padding(.horizontal, Theme.Space.s3)
                        .frame(height: 52)
                        .frame(maxWidth: 240)
                        .background(Theme.shell, in: RoundedRectangle(cornerRadius: Theme.Radius.xl, style: .continuous))
                    }
                    .buttonStyle(PressableStyle(scale: 0.96))
                    .accessibilityLabel("Attachment \(file.filename), \(RedaktFormat.bytes(file.size))")
                }
            }
            .padding(.horizontal, Theme.Space.s4)
        }
    }

    private func open(_ file: Attachment) {
        guard downloading == nil else { return }
        downloading = file.id
        Task {
            defer { downloading = nil }
            do {
                previewURL = try await client.download(client.attachmentURL(accountId: accountId, attachment: file), suggestedName: file.filename)
            } catch {
                downloadError = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}

/// Plain text renders natively; HTML goes through a locked-down web view.
struct MessageBodyView: View {
    var message: Message
    @AppStorage("redakt.loadRemoteImages") private var loadRemoteImages = true
    @State private var loadOnce = false
    @State private var height: CGFloat = 24

    /// Native text whenever the mail is only text; a web view only for rich mail.
    private var nativeText: String? {
        guard let html = message.html, !html.isEmpty else { return message.text ?? message.snippet }
        guard EmailDocument.isSimple(html) else { return nil }
        if let text = message.text, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return text }
        return EmailDocument.plainText(html)
    }

    var body: some View {
        if let nativeText {
            Text(nativeText)
                .font(Type.reading)
                .lineSpacing(4)
                .foregroundStyle(Theme.text)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        } else if let html = message.html, !html.isEmpty {
            VStack(alignment: .leading, spacing: Theme.Space.s2) {
                if !loadRemoteImages, !loadOnce, EmailDocument.hasRemoteImages(html) {
                    HStack(spacing: Theme.Space.s2) {
                        Text("Remote images are hidden.")
                        Button("Show") { loadOnce = true }
                            .font(Type.captionMedium)
                    }
                    .font(Type.caption)
                    .foregroundStyle(Theme.textFaint)
                }
                EmailWebView(html: html, allowRemoteImages: loadRemoteImages || loadOnce, height: $height)
                    .frame(height: height)
                    .transaction { $0.animation = nil }
            }
        }
    }
}

/// Wraps chips onto as many lines as they need.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(proposal: proposal, subviews: subviews)
        let height = rows.last.map { $0.y + $0.height } ?? 0
        return CGSize(width: proposal.width ?? 0, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for row in arrange(proposal: proposal, subviews: subviews) {
            for item in row.items {
                subviews[item.index].place(
                    at: CGPoint(x: bounds.minX + item.x, y: bounds.minY + row.y),
                    proposal: ProposedViewSize(item.size)
                )
            }
        }
    }

    private struct Row { var y: CGFloat; var height: CGFloat; var items: [(index: Int, x: CGFloat, size: CGSize)] }

    private func arrange(proposal: ProposedViewSize, subviews: Subviews) -> [Row] {
        let maxWidth = proposal.width ?? .infinity
        var rows: [Row] = []
        var current = Row(y: 0, height: 0, items: [])
        var x: CGFloat = 0
        for (index, subview) in subviews.enumerated() {
            var size = subview.sizeThatFits(ProposedViewSize(width: maxWidth, height: nil))
            size.width = min(size.width, maxWidth)
            if x > 0, x + size.width > maxWidth {
                rows.append(current)
                current = Row(y: current.y + current.height + spacing, height: 0, items: [])
                x = 0
            }
            current.items.append((index, x, size))
            current.height = max(current.height, size.height)
            x += size.width + spacing
        }
        if !current.items.isEmpty { rows.append(current) }
        return rows
    }
}
