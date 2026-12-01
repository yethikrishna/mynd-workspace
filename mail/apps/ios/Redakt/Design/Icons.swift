import RedaktKit
import SwiftUI

/// The product's icon set: Hugeicons stroke glyphs, the same family the web
/// uses, exported as template vectors by `scripts/export-hugeicons.mjs`.
/// Components consume this registry rather than asset names directly.
enum Icon {
    static let menu = "hi-menu"
    static let inbox = "hi-inbox"
    static let focus = "hi-focus"
    static let search = "hi-search"
    static let compose = "hi-compose"
    static let settings = "hi-settings"
    static let world = "hi-world"
    static let tag = "hi-tag"
    static let star = "hi-star"
    static let starFilled = "hi-star-fill"
    static let archive = "hi-archive"
    static let trash = "hi-trash"
    static let spam = "hi-spam"
    static let unread = "hi-unread"
    static let read = "hi-read"
    static let more = "hi-more"
    static let reply = "hi-reply"
    static let replyAll = "hi-reply-all"
    static let forward = "hi-forward"
    static let attach = "hi-attach"
    static let check = "hi-check"
    static let chevronDown = "hi-chevron-down"
    static let chevronRight = "hi-chevron-right"
    static let back = "hi-back"
    static let close = "hi-close"
    static let logout = "hi-logout"
    static let refresh = "hi-refresh"
    static let filter = "hi-filter"
    static let sort = "hi-sort"
    static let add = "hi-add"
    static let server = "hi-server"
    static let warning = "hi-warning"
    static let person = "hi-person"
    static let appearance = "hi-appearance"
    static let send = "hi-send"
    static let arrowUp = "hi-arrow-up"
    static let move = "hi-folder"
    static let folderPlain = "hi-folder"
    static let drafts = "hi-drafts"
    static let key = "hi-key"
    static let lock = "hi-lock"
    static let sparkles = "hi-sparkles"
    static let photo = "hi-photo"
    static let mail = "hi-mail"
    static let phone = "hi-phone"
    static let desktop = "hi-desktop"
    static let clearCircle = "hi-clear-circle"
    static let checkCircle = "hi-check-circle"
    static let pending = "hi-pending"
    static let pencil = "hi-pencil"
    static let externalLink = "hi-external-link"
    static let wand = "hi-wand"
    static let shorten = "hi-shorten"
    static let expand = "hi-expand"
    static let proofread = "hi-proofread"
    static let scope = "hi-scope"

    static func folder(_ folder: MailFolderId) -> String {
        switch folder {
        case .inbox: inbox
        case .smart: unread
        case .starred: star
        case .sent: send
        case .drafts: drafts
        case .spam: spam
        case .trash: trash
        case .archived: archive
        }
    }

    private static let collectionNames: Set<String> = Set(CollectionAppearance.icons.map(\.id))

    /// The collection badge icons from `collection-appearance.ts`.
    static func collection(_ name: String?) -> String {
        guard let name, collectionNames.contains(name) else { return "hc-star" }
        return "hc-\(name)"
    }

    /// The same glyph with a heavier stroke, for the tiny folder-mark badge.
    static func collectionBadge(_ name: String?) -> String {
        collection(name) + "-badge"
    }
}

/// One icon at a point size. Template-rendered, so it takes the current
/// foreground style like a symbol would.
struct Glyph: View {
    var name: String
    var size: CGFloat = 18

    init(_ name: String, size: CGFloat = 18) {
        self.name = name
        self.size = size
    }

    var body: some View {
        Image(name)
            .renderingMode(.template)
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}
