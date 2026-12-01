import PhotosUI
import RedaktKit
import SwiftUI
import UniformTypeIdentifiers

/// What opened the composer: a blank message, a reply to a message, or a
/// saved draft to continue.
struct ComposeIntent: Identifiable {
    enum Mode { case new, reply, replyAll, forward, draft }
    let id = UUID()
    var mode: Mode
    var message: Message?
    var draftId: String?
    /// A drafted reply the person has already seen (on a Focus card); it
    /// goes straight into the body instead of behind a banner.
    var preparedReply: ComposeSuggestion?

    var title: String {
        switch mode {
        case .new: "New email"
        case .reply: "Reply"
        case .replyAll: "Reply all"
        case .forward: "Forward"
        case .draft: "Draft"
        }
    }
}

struct PendingAttachment: Identifiable, Hashable {
    let id = UUID()
    var file: UploadFile
}

/// The composer: recipients with suggestions, subject, body, send.
struct ComposeView: View {
    @Bindable var store: MailStore
    var intent: ComposeIntent
    var onSent: (SendResult) -> Void

    @Environment(\.dismiss) private var dismiss
    @AppStorage("redakt.includeFooter") private var includeFooter = true
    @State private var draft = ComposeInput(to: "", subject: "", text: "")
    @State private var showExtraRecipients = false
    @State private var suggestions: [Address] = []
    @State private var sending = false
    @State private var error: String?
    @State private var confirmDiscard = false
    @State private var attachments: [PendingAttachment] = []
    @State private var photoItems: [PhotosPickerItem] = []
    @State private var importingFiles = false
    @State private var aiEnabled = false
    @State private var tone: ComposeTone = .balanced
    @State private var assisting = false
    @State private var preparedReply: ComposeSuggestion?
    @FocusState private var focus: Field?

    private enum Field { case to, cc, bcc, subject, body }

    private var canSend: Bool {
        !sending && !draft.to.trimmingCharacters(in: .whitespaces).isEmpty && (draft.hasAuthoredContent || !attachments.isEmpty)
    }

    private var hasContent: Bool { draft.hasAuthoredContent || !draft.to.isEmpty || !attachments.isEmpty }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                recipientsField("To", text: $draft.to, field: .to) {
                    // Reveals Cc and Bcc, the way Mail does it.
                    Button {
                        withAnimation(Motion.snappy) { showExtraRecipients.toggle() }
                        if showExtraRecipients { focus = .cc }
                    } label: {
                        Glyph(Icon.chevronDown, size: 16)
                            .foregroundStyle(Theme.textFaint)
                            .rotationEffect(.degrees(showExtraRecipients ? 180 : 0))
                            .frame(width: 32, height: 32)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(StaticButtonStyle())
                    .accessibilityLabel(showExtraRecipients ? "Hide Cc and Bcc" : "Show Cc and Bcc")
                }
                divider
                if showExtraRecipients {
                    recipientsField("Cc", text: Binding(get: { draft.cc ?? "" }, set: { draft.cc = $0.isEmpty ? nil : $0 }), field: .cc)
                    divider
                    recipientsField("Bcc", text: Binding(get: { draft.bcc ?? "" }, set: { draft.bcc = $0.isEmpty ? nil : $0 }), field: .bcc)
                    divider
                }
                HStack(spacing: Theme.Space.s3) {
                    label("Subject")
                    TextField("", text: $draft.subject)
                        .font(Type.body)
                        .foregroundStyle(Theme.text)
                        .focused($focus, equals: .subject)
                        .submitLabel(.next)
                        .onSubmit { focus = .body }
                }
                .padding(.horizontal, Theme.Space.s4)
                .frame(height: 48)
                divider

                ZStack(alignment: .topLeading) {
                    if let matches = matchingSuggestions, !matches.isEmpty {
                        suggestionList(matches)
                            .zIndex(1)
                    }
                    VStack(spacing: 0) {
                        if let preparedReply {
                            preparedReplyBanner(preparedReply)
                        }
                        TextEditor(text: $draft.text)
                            .font(Type.reading)
                            .foregroundStyle(Theme.text)
                            .scrollContentBackground(.hidden)
                            .padding(.horizontal, Theme.Space.s3)
                            .padding(.top, Theme.Space.s2)
                            .focused($focus, equals: .body)
                            .overlay {
                                if assisting {
                                    ProgressView("Writing…").font(Type.caption).tint(Theme.textMuted)
                                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                                        .background(Theme.surface.opacity(0.7))
                                }
                            }
                        if !attachments.isEmpty {
                            attachmentTray
                        }
                    }
                }
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    composeBar
                }

                if let error {
                    Text(error)
                        .font(Type.caption)
                        .foregroundStyle(Theme.danger)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, Theme.Space.s4)
                        .padding(.vertical, Theme.Space.s2)
                        .background(Theme.shell)
                }
            }
            .background(Theme.surface.ignoresSafeArea())
            .navigationTitle(intent.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button {
                        if hasContent { confirmDiscard = true } else { dismiss() }
                    } label: {
                        Glyph(Icon.close, size: 20)
                    }
                    .accessibilityLabel("Close")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(action: send) {
                        if sending {
                            ProgressView()
                        } else {
                            Glyph(Icon.arrowUp, size: 20)
                        }
                    }
                    .disabled(!canSend)
                    .accessibilityLabel("Send")
                }
            }
            .confirmationDialog(store.account.can(.drafts) ? "Save this message as a draft?" : "Discard this message?", isPresented: $confirmDiscard, titleVisibility: .visible) {
                if store.account.can(.drafts) {
                    Button("Save draft") { saveDraft() }
                }
                Button(store.account.can(.drafts) ? "Delete draft" : "Discard", role: .destructive) {
                    if let draftId = draft.draftId {
                        Task { try? await store.client.deleteDraft(accountId: store.account.id, id: draftId); await store.reload() }
                    }
                    dismiss()
                }
                Button("Keep editing", role: .cancel) {}
            }
            .task {
                prefill()
                async let people = store.client.recipients(accountId: store.account.id)
                async let ai = store.client.aiSettings()
                suggestions = (try? await people) ?? []
                aiEnabled = (try? await ai)?.composerEnabled ?? false
                if let seen = intent.preparedReply {
                    insert(seen.plainText)
                    if let threadId = draft.threadId { await store.client.recordPreparedReply(accountId: store.account.id, threadId: threadId, used: true) }
                } else if let threadId = draft.threadId, intent.mode == .reply || intent.mode == .replyAll {
                    preparedReply = try? await store.client.preparedReply(accountId: store.account.id, threadId: threadId)
                }
            }
            .onChange(of: photoItems) { _, items in
                Task { await importPhotos(items) }
            }
            .fileImporter(isPresented: $importingFiles, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
                if case .success(let urls) = result { importFiles(urls) }
            }
            .interactiveDismissDisabled(hasContent)
        }
        .presentationDetents([.large])
    }

    private var divider: some View {
        Divider().overlay(Theme.line)
    }

    /// Above the keyboard: attach, and Smart Compose when it is turned on.
    private var composeBar: some View {
        HStack(spacing: Theme.Space.s2) {
            PhotosPicker(selection: $photoItems, maxSelectionCount: 5, matching: .any(of: [.images, .videos])) {
                Glyph(Icon.photo, size: 20)
                    .frame(width: 40, height: 40)
                    .contentShape(Circle())
            }
            .buttonStyle(PressableStyle(scale: 0.9))
            .glassCircle(interactive: true)
            .accessibilityLabel("Attach a photo")

            Button { importingFiles = true } label: {
                Glyph(Icon.attach, size: 20)
                    .frame(width: 40, height: 40)
                    .contentShape(Circle())
            }
            .buttonStyle(PressableStyle(scale: 0.9))
            .glassCircle(interactive: true)
            .accessibilityLabel("Attach a file")

            Spacer()

            if aiEnabled {
                Menu {
                    Section("Write") {
                        Button { assist(.draft) } label: { Label("Draft a message", image: Icon.sparkles) }
                        Button { assist(.improve) } label: { Label("Improve", image: Icon.wand) }
                        Button { assist(.shorten) } label: { Label("Shorten", image: Icon.shorten) }
                        Button { assist(.expand) } label: { Label("Expand", image: Icon.expand) }
                        Button { assist(.proofread) } label: { Label("Proofread", image: Icon.proofread) }
                    }
                    Picker("Tone", selection: $tone) {
                        ForEach(ComposeTone.allCases, id: \.self) { Text($0.label).tag($0) }
                    }
                } label: {
                    HStack(spacing: 6) {
                        Glyph(Icon.sparkles)
                        Text(tone.label).font(Type.captionMedium)
                    }
                    .padding(.horizontal, 14)
                    .frame(height: 40)
                    .contentShape(Capsule())
                }
                .buttonStyle(PressableStyle(scale: 0.95))
                .glassCapsule(interactive: true)
                .disabled(assisting)
                .accessibilityLabel("Smart Compose")
            }
        }
        .foregroundStyle(Theme.text)
        .padding(.horizontal, Theme.Space.s4)
        .padding(.vertical, Theme.Space.s2)
    }

    private var attachmentTray: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Space.s2) {
                ForEach(attachments) { item in
                    HStack(spacing: 6) {
                        Glyph(item.file.mimeType.hasPrefix("image") ? Icon.photo : Icon.attach)
                        Text(item.file.filename).lineLimit(1).truncationMode(.middle)
                        Text(RedaktFormat.bytes(item.file.data.count)).foregroundStyle(Theme.textFaint)
                        Button {
                            withAnimation(Motion.snappy) { attachments.removeAll { $0.id == item.id } }
                        } label: {
                            Glyph(Icon.clearCircle).foregroundStyle(Theme.textFaint)
                        }
                        .accessibilityLabel("Remove \(item.file.filename)")
                    }
                    .font(Type.caption)
                    .foregroundStyle(Theme.textMuted)
                    .padding(.horizontal, Theme.Space.s3)
                    .frame(height: 36)
                    .ringElevation(radius: Theme.Radius.lg)
                }
            }
            .padding(.horizontal, Theme.Space.s4)
            .padding(.vertical, Theme.Space.s2)
        }
        .background(Theme.shell)
    }

    private func preparedReplyBanner(_ suggestion: ComposeSuggestion) -> some View {
        let words = suggestion.plainText.split(separator: " ")
        let preview = words.count > 200 ? words.prefix(200).joined(separator: " ") + "…" : suggestion.plainText
        return VStack(alignment: .leading, spacing: Theme.Space.s3) {
            HStack(spacing: Theme.Space.s2) {
                Glyph(Icon.pencil, size: 16)
                    .foregroundStyle(Theme.textMuted)
                Text("Drafted reply")
                    .font(Type.uiMedium)
                    .foregroundStyle(Theme.text)
                Spacer()
                Button("Use") {
                    insert(suggestion.plainText)
                    withAnimation(Motion.snappy) { preparedReply = nil }
                    if let threadId = draft.threadId { Task { await store.client.recordPreparedReply(accountId: store.account.id, threadId: threadId, used: true) } }
                }
                .font(Type.uiSemibold)
                .foregroundStyle(Theme.surface)
                .padding(.horizontal, 14)
                .frame(height: 32)
                .background(Theme.text, in: Capsule())
                .buttonStyle(PressableStyle(scale: 0.95))
                Button {
                    withAnimation(Motion.snappy) { preparedReply = nil }
                    if let threadId = draft.threadId { Task { await store.client.recordPreparedReply(accountId: store.account.id, threadId: threadId, used: false) } }
                } label: {
                    Glyph(Icon.close, size: 14)
                        .foregroundStyle(Theme.text)
                        .frame(width: 32, height: 32)
                        .background(Theme.active, in: Circle())
                }
                .buttonStyle(PressableStyle(scale: 0.9))
                .accessibilityLabel("Dismiss drafted reply")
            }
            Text(preview)
                .font(Type.ui)
                .lineSpacing(3)
                .foregroundStyle(Theme.textMuted)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(Theme.Space.s3)
        .background(Theme.shell, in: RoundedRectangle(cornerRadius: Theme.Radius.xl, style: .continuous))
        .padding(.horizontal, Theme.Space.s3)
        .padding(.top, Theme.Space.s2)
    }

    /// Replaces what was written, keeping the footer and any quoted text.
    private func insert(_ text: String) {
        var tail = ""
        if let range = draft.text.range(of: ComposeInput.footer) {
            tail = "\n\n" + String(draft.text[range.lowerBound...])
        } else if let range = draft.text.range(of: "---------- Forwarded message ----------") {
            tail = "\n\n" + String(draft.text[range.lowerBound...])
        }
        draft.text = text + tail
    }

    private func assist(_ action: ComposeAssistAction) {
        assisting = true
        error = nil
        Task {
            defer { assisting = false }
            do {
                let authored = draft.text.replacingOccurrences(of: ComposeInput.footer, with: "").trimmingCharacters(in: .whitespacesAndNewlines)
                let suggestion = try await store.client.composeAssist(ComposeAssistRequest(
                    action: action, accountId: store.account.id, threadId: draft.threadId,
                    subject: draft.subject, recipients: draft.to, draft: authored, tone: tone
                ))
                insert(suggestion.plainText)
                Haptic.success()
            } catch {
                self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }

    private func importPhotos(_ items: [PhotosPickerItem]) async {
        for item in items {
            guard let data = try? await item.loadTransferable(type: Data.self) else { continue }
            let type = item.supportedContentTypes.first
            let ext = type?.preferredFilenameExtension ?? "jpg"
            let name = "\(type?.conforms(to: .movie) == true ? "Video" : "Photo") \(attachments.count + 1).\(ext)"
            attachments.append(PendingAttachment(file: UploadFile(filename: name, mimeType: type?.preferredMIMEType ?? "image/jpeg", data: data)))
        }
        photoItems = []
    }

    private func importFiles(_ urls: [URL]) {
        for url in urls {
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            guard let data = try? Data(contentsOf: url) else { continue }
            let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
            attachments.append(PendingAttachment(file: UploadFile(filename: url.lastPathComponent, mimeType: mime, data: data)))
        }
    }

    private func saveDraft() {
        Task {
            var input = draft
            input.to = input.to.trimmingCharacters(in: CharacterSet(charactersIn: ", "))
            try? await store.client.saveDraft(accountId: store.account.id, input: input)
            await store.reload()
            dismiss()
        }
    }

    /// Field labels sit at the same size as what is typed, only quieter.
    private func label(_ text: String) -> some View {
        Text(text)
            .font(Type.body)
            .foregroundStyle(Theme.textFaint)
            .frame(width: 64, alignment: .leading)
    }

    private func nextField(after field: Field) -> Field {
        switch field {
        case .to: showExtraRecipients ? .cc : .subject
        case .cc: .bcc
        default: .subject
        }
    }

    private func recipientsField<Trailing: View>(
        _ title: String,
        text: Binding<String>,
        field: Field,
        @ViewBuilder trailing: () -> Trailing = { EmptyView() }
    ) -> some View {
        HStack(spacing: Theme.Space.s3) {
            label(title)
            TextField("", text: text)
                .font(Type.body)
                .foregroundStyle(Theme.text)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textContentType(.emailAddress)
                .focused($focus, equals: field)
                .submitLabel(.next)
                .onSubmit { focus = nextField(after: field) }
            trailing()
        }
        .padding(.horizontal, Theme.Space.s4)
        .frame(height: 48)
    }

    // MARK: Suggestions

    /// People from past mail who match what is being typed after the last comma.
    private var matchingSuggestions: [Address]? {
        guard let focus, [.to, .cc, .bcc].contains(focus) else { return nil }
        let source = switch focus {
        case .cc: draft.cc ?? ""
        case .bcc: draft.bcc ?? ""
        default: draft.to
        }
        let fragment = source.split(separator: ",", omittingEmptySubsequences: false).last.map { $0.trimmingCharacters(in: .whitespaces) } ?? ""
        guard fragment.count >= 1 else { return nil }
        let needle = fragment.lowercased()
        return Array(suggestions.filter { $0.email.lowercased().contains(needle) || $0.name.lowercased().contains(needle) }.prefix(5))
    }

    private func suggestionList(_ matches: [Address]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(matches, id: \.email) { address in
                Button {
                    accept(address)
                } label: {
                    HStack(spacing: Theme.Space.s3) {
                        Avatar(name: address.name, email: address.email, image: address.image, size: 32)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(address.label).font(Type.uiMedium).foregroundStyle(Theme.text)
                            if !address.name.isEmpty {
                                Text(address.email).font(Type.caption).foregroundStyle(Theme.textFaint)
                            }
                        }
                        Spacer()
                    }
                    .padding(.horizontal, Theme.Space.s4)
                    .frame(height: 52)
                    .contentShape(Rectangle())
                }
                .buttonStyle(RowButtonStyle())
            }
        }
        .background(Theme.surface)
        .overlay(alignment: .bottom) { divider }
    }

    private func accept(_ address: Address) {
        func merged(_ current: String) -> String {
            var parts = current.split(separator: ",", omittingEmptySubsequences: false).map { $0.trimmingCharacters(in: .whitespaces) }
            if parts.isEmpty { parts = [""] }
            parts[parts.count - 1] = address.email
            return parts.filter { !$0.isEmpty }.joined(separator: ", ") + ", "
        }
        switch focus {
        case .cc: draft.cc = merged(draft.cc ?? "")
        case .bcc: draft.bcc = merged(draft.bcc ?? "")
        default: draft.to = merged(draft.to)
        }
    }

    // MARK: Prefill and send

    private func prefill() {
        let email = store.account.email
        switch (intent.mode, intent.message) {
        case (.reply, let message?):
            draft = .reply(to: message, all: false, userEmail: email, includeFooter: includeFooter)
            focus = .body
        case (.replyAll, let message?):
            draft = .reply(to: message, all: true, userEmail: email, includeFooter: includeFooter)
            focus = .body
        case (.forward, let message?):
            draft = .forward(message, includeFooter: includeFooter)
            focus = .to
        case (.draft, let message?):
            draft = ComposeInput(
                to: message.to.map(\.email).joined(separator: ", "),
                cc: (message.cc ?? []).isEmpty ? nil : message.cc?.map(\.email).joined(separator: ", "),
                subject: message.subject,
                text: message.text ?? "",
                draftId: intent.draftId
            )
            showExtraRecipients = draft.cc != nil || draft.bcc != nil
            focus = .body
        default:
            draft = .blank(includeFooter: includeFooter)
            focus = .to
        }
    }

    private func send() {
        guard canSend else { return }
        sending = true
        error = nil
        Task {
            defer { sending = false }
            do {
                var input = draft
                input.to = input.to.trimmingCharacters(in: CharacterSet(charactersIn: ", "))
                input.cc = input.cc?.trimmingCharacters(in: CharacterSet(charactersIn: ", "))
                let result = try await store.client.send(accountId: store.account.id, input: input, files: attachments.map(\.file))
                Haptic.success()
                onSent(result)
                dismiss()
                await store.reload()
            } catch {
                self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}
