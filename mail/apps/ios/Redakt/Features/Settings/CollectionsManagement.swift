import RedaktKit
import SwiftUI

/// Folders (or labels, on Gmail): reorder-free list with edit and delete,
/// plus the editor sheet used from here and from the drawer.
struct ManageCollectionsView: View {
    @Bindable var store: MailStore
    @State private var editing: CollectionDraft?
    @State private var pendingDelete: MailCollection?
    @State private var error: String?

    private var noun: String { store.account.collectionNoun }

    var body: some View {
        SettingsScreen(title: noun == "label" ? "Labels" : "Folders") {
            SettingsSection {
                if store.collections.isEmpty {
                    Text("No \(noun)s yet.").font(Type.ui).foregroundStyle(Theme.textFaint)
                }
                ForEach(store.collections) { collection in
                    Button {
                        editing = CollectionDraft(collection: collection)
                    } label: {
                        HStack(spacing: Theme.Space.s3) {
                            if collection.kind == .label {
                                Glyph(Icon.tag).foregroundStyle(Theme.textMuted).frame(width: 24)
                            } else {
                                FolderMark(seed: collection.id, color: collection.color, icon: collection.icon, width: 22).frame(width: 24)
                            }
                            Text(collection.name).font(Type.body).foregroundStyle(Theme.text)
                            Spacer()
                            if let total = collection.total {
                                Text(total, format: .number).font(Type.ui).monospacedDigit().foregroundStyle(Theme.textFaint)
                            }
                        }
                    }
                    .swipeActions {
                        Button(role: .destructive) { pendingDelete = collection } label: { Label("Delete", image: Icon.trash) }
                        Button { editing = CollectionDraft(collection: collection) } label: { Label("Edit", image: Icon.pencil) }
                            .tint(Theme.textMuted)
                    }
                }
            } footer: {
                if let error { Text(error).font(Type.caption).foregroundStyle(Theme.danger) }
            }
            SettingsSection {
                Button { editing = CollectionDraft() } label: {
                    Label { Text("New \(noun)").font(Type.body) } icon: { Glyph(Icon.add) }
                        .foregroundStyle(Theme.text)
                }
            }
        }
        .sheet(item: $editing) { draft in
            CollectionEditorSheet(store: store, draft: draft)
        }
        .confirmationDialog("Delete “\(pendingDelete?.name ?? "")”?", isPresented: Binding(get: { pendingDelete != nil }, set: { if !$0 { pendingDelete = nil } }), titleVisibility: .visible) {
            Button("Delete \(noun)", role: .destructive) {
                if let collection = pendingDelete { delete(collection) }
                pendingDelete = nil
            }
        } message: {
            Text(noun == "label" ? "Conversations keep their other labels." : "Conversations inside move back to the inbox.")
        }
    }

    private func delete(_ collection: MailCollection) {
        Task {
            do {
                try await store.client.deleteCollection(accountId: store.account.id, id: collection.id)
                await store.reload()
                Haptic.success()
            } catch {
                self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}

struct CollectionDraft: Identifiable {
    var id: String?
    var name = ""
    var icon = "star"
    var color = "#858b94"
    var kind: MailCollectionKind = .folder

    init() {}

    init(collection: MailCollection) {
        id = collection.id
        name = collection.name
        icon = collection.icon ?? "star"
        color = collection.color ?? "#858b94"
        kind = collection.kind
    }
}

/// Name, then an icon grid and a row of color swatches, the way category
/// editors on iOS do it. Labels on Gmail only take a name.
struct CollectionEditorSheet: View {
    @Bindable var store: MailStore
    @State var draft: CollectionDraft
    @Environment(\.dismiss) private var dismiss
    @State private var busy = false
    @State private var error: String?
    @FocusState private var nameFocused: Bool

    private var isNew: Bool { draft.id == nil }
    private var noun: String { store.account.collectionNoun }
    private var showsAppearance: Bool { store.account.connector == .hosted }
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 10), count: 8)

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: Theme.Space.s5) {
                    if showsAppearance {
                        FolderMark(seed: draft.id ?? draft.name, color: draft.color, icon: draft.icon, width: 72)
                            .padding(.top, Theme.Space.s3)
                    }

                    TextField(isNew ? "Name your \(noun)" : "Name", text: $draft.name)
                        .font(Type.body)
                        .foregroundStyle(Theme.text)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, Theme.Space.s4)
                        .frame(height: 48)
                        .background(Theme.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.xl, style: .continuous))
                        .focused($nameFocused)
                        .submitLabel(.done)
                        .onSubmit(save)

                    if showsAppearance {
                        VStack(alignment: .leading, spacing: Theme.Space.s2) {
                            SectionLabel(text: "Color")
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 10) {
                                    ForEach(CollectionAppearance.colors, id: \.value) { option in
                                        Button {
                                            withAnimation(Motion.snappy) { draft.color = option.value }
                                            Haptic.light()
                                        } label: {
                                            Circle()
                                                .fill(Color(hex: option.value) ?? Theme.textFaint)
                                                .frame(width: 32, height: 32)
                                                .overlay {
                                                    if draft.color == option.value {
                                                        Circle().strokeBorder(Theme.surface, lineWidth: 3)
                                                            .padding(2)
                                                    }
                                                }
                                                .overlay {
                                                    if draft.color == option.value {
                                                        Circle().strokeBorder(Theme.text, lineWidth: 2)
                                                    }
                                                }
                                        }
                                        .buttonStyle(PressableStyle(scale: 0.88))
                                        .accessibilityLabel(option.label)
                                        .accessibilityAddTraits(draft.color == option.value ? [.isSelected] : [])
                                    }
                                }
                                .padding(.horizontal, 2)
                                .padding(.vertical, 4)
                            }
                        }

                        VStack(alignment: .leading, spacing: Theme.Space.s2) {
                            SectionLabel(text: "Icon")
                            LazyVGrid(columns: columns, spacing: 10) {
                                ForEach(CollectionAppearance.icons, id: \.id) { option in
                                    Button {
                                        withAnimation(Motion.snappy) { draft.icon = option.id }
                                        Haptic.light()
                                    } label: {
                                        Glyph(Icon.collection(option.id), size: 15)
                                            .foregroundStyle(draft.icon == option.id ? Theme.surface : Theme.textMuted)
                                            .frame(maxWidth: .infinity)
                                            .frame(height: 38)
                                            .background(
                                                RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous)
                                                    .fill(draft.icon == option.id ? Theme.text : Theme.surface)
                                            )
                                    }
                                    .buttonStyle(PressableStyle(scale: 0.9))
                                    .accessibilityLabel(option.label)
                                    .accessibilityAddTraits(draft.icon == option.id ? [.isSelected] : [])
                                }
                            }
                        }
                    }

                    if let error {
                        Text(error).font(Type.caption).foregroundStyle(Theme.danger)
                    }
                }
                .padding(.horizontal, Theme.Space.s4)
                .padding(.bottom, Theme.Space.s6)
            }
            .background(Theme.shell.ignoresSafeArea())
            .navigationTitle(isNew ? "New \(noun)" : "Edit \(noun)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button { dismiss() } label: { Glyph(Icon.close) }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(action: save) {
                        if busy { ProgressView() } else { Glyph(Icon.check) }
                    }
                    .disabled(busy || draft.name.trimmingCharacters(in: .whitespaces).isEmpty)
                    .accessibilityLabel(isNew ? "Create" : "Save")
                }
            }
            .onAppear { if isNew { nameFocused = true } }
        }
        .presentationDetents(showsAppearance ? [.large] : [.medium])
        .tint(Theme.text)
    }

    private func save() {
        let name = draft.name.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty else { return }
        busy = true
        error = nil
        Task {
            defer { busy = false }
            do {
                let icon = showsAppearance ? draft.icon : nil
                let color = showsAppearance ? draft.color : nil
                if let id = draft.id {
                    _ = try await store.client.updateCollection(accountId: store.account.id, id: id, name: name, icon: icon, color: color)
                } else {
                    _ = try await store.client.createCollection(accountId: store.account.id, name: name, icon: icon, color: color)
                }
                await store.reload()
                Haptic.success()
                dismiss()
            } catch {
                self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}
