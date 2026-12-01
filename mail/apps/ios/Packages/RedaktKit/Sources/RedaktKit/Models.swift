import Foundation

// MARK: - Folders and views

/// The system mailboxes. Mirrors `MailFolderId` in `@redakt/core/mail/types`.
public enum MailFolderId: String, Codable, CaseIterable, Hashable, Sendable {
    case inbox, smart, starred, sent, drafts, spam, trash, archived

    public var title: String {
        switch self {
        case .inbox: "Inbox"
        case .smart: "Unread"
        case .starred: "Starred"
        case .sent: "Sent"
        case .drafts: "Drafts"
        case .spam: "Spam"
        case .trash: "Trash"
        case .archived: "Archived"
        }
    }
}

/// A list the user can open: a system folder or a user collection.
public enum MailView: Hashable, Sendable {
    case folder(MailFolderId)
    case collection(String)

    private static let collectionPrefix = "collection:"

    public init?(segment: String) {
        if let folder = MailFolderId(rawValue: segment) {
            self = .folder(folder)
        } else if segment.hasPrefix(Self.collectionPrefix) {
            self = .collection(String(segment.dropFirst(Self.collectionPrefix.count)))
        } else {
            return nil
        }
    }

    /// The `folder` query parameter the threads API expects.
    public var segment: String {
        switch self {
        case .folder(let folder): folder.rawValue
        case .collection(let id): Self.collectionPrefix + id
        }
    }

    public var folder: MailFolderId? {
        if case .folder(let folder) = self { return folder }
        return nil
    }

    public var collectionId: String? {
        if case .collection(let id) = self { return id }
        return nil
    }

    public func title(collections: [MailCollection]) -> String {
        switch self {
        case .folder(let folder):
            return folder.title
        case .collection(let id):
            return collections.first(where: { $0.id == id })?.name ?? "Folder"
        }
    }
}

// MARK: - Accounts

public enum MailConnector: String, Codable, Hashable, Sendable {
    case hosted, gmail

    public var label: String {
        switch self {
        case .hosted: "Custom email"
        case .gmail: "Gmail"
        }
    }
}

public enum MailAccountStatus: String, Codable, Hashable, Sendable {
    case connected, setup, reauthorize
}

public enum MailCapability: String, Sendable {
    case read, send, drafts, markUnread, star, archive, spam, trash
    case attachments, collections, sort, pushSync
}

public struct MailAccount: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var connector: MailConnector
    public var email: String
    public var displayName: String
    public var image: String?
    public var status: MailAccountStatus
    public var capabilities: [String]
    public var syncRevision: Int?

    public init(
        id: String,
        connector: MailConnector,
        email: String,
        displayName: String,
        image: String? = nil,
        status: MailAccountStatus,
        capabilities: [String],
        syncRevision: Int? = nil
    ) {
        self.id = id
        self.connector = connector
        self.email = email
        self.displayName = displayName
        self.image = image
        self.status = status
        self.capabilities = capabilities
        self.syncRevision = syncRevision
    }

    public func can(_ capability: MailCapability) -> Bool {
        capabilities.contains(capability.rawValue)
    }

    /// "folder" for hosted mail, "label" for Gmail. Copy uses it verbatim.
    public var collectionNoun: String {
        connector == .gmail ? "label" : "folder"
    }

    /// The system folders the sidebar shows for this mailbox. Mirrors
    /// `mailFoldersForAccount` in the web sidebar.
    public var visibleFolders: [MailFolderId] {
        MailFolderId.allCases.filter { folder in
            switch folder {
            case .starred: can(.star)
            case .drafts: can(.drafts)
            case .spam: can(.spam)
            case .trash: can(.trash)
            default: true
            }
        }
    }
}

// MARK: - Collections

public enum MailCollectionKind: String, Codable, Hashable, Sendable {
    case folder, label
}

public struct MailCollection: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var kind: MailCollectionKind
    public var icon: String?
    public var color: String?
    public var total: Int?
    public var unread: Int?

    public init(
        id: String,
        name: String,
        kind: MailCollectionKind,
        icon: String? = nil,
        color: String? = nil,
        total: Int? = nil,
        unread: Int? = nil
    ) {
        self.id = id
        self.name = name
        self.kind = kind
        self.icon = icon
        self.color = color
        self.total = total
        self.unread = unread
    }
}

// MARK: - Messages

public struct Address: Codable, Hashable, Sendable {
    public var name: String
    public var email: String
    /// A picture of the sender, when the server has one.
    public var image: String?

    public init(name: String, email: String, image: String? = nil) {
        self.name = name
        self.email = email
        self.image = image
    }

    /// The name when there is one, otherwise the address.
    public var label: String {
        name.isEmpty ? email : name
    }
}

public struct Attachment: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var filename: String
    public var mimeType: String
    public var size: Int
    public var contentId: String?
    public var inline: Bool?

    public init(
        id: String,
        filename: String,
        mimeType: String,
        size: Int,
        contentId: String? = nil,
        inline: Bool? = nil
    ) {
        self.id = id
        self.filename = filename
        self.mimeType = mimeType
        self.size = size
        self.contentId = contentId
        self.inline = inline
    }

    public var isInline: Bool { inline ?? false }
}

public struct Message: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var threadId: String
    public var from: Address
    public var to: [Address]
    public var cc: [Address]?
    public var bcc: [Address]?
    public var date: String
    public var subject: String
    public var snippet: String
    public var text: String?
    public var html: String?
    public var attachments: [Attachment]

    public var dateValue: Date { ISODate.parse(date) ?? .distantPast }

    /// Files shown in the tray under the message. Inline images stay in the body.
    public var files: [Attachment] { attachments.filter { !$0.isInline } }
}

public struct MailThread: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var draftId: String?
    public var folder: String
    public var subject: String
    public var from: Address
    public var snippet: String
    public var date: String
    public var unread: Bool
    public var favorite: Bool?
    public var collectionIds: [String]?
    public var hasAttachment: Bool?
    public var messageCount: Int

    public var dateValue: Date { ISODate.parse(date) ?? .distantPast }
    public var isStarred: Bool { favorite ?? false }
    public var hasFiles: Bool { hasAttachment ?? false }
}

public struct ThreadListPage: Codable, Hashable, Sendable {
    public var threads: [MailThread]
    public var total: Int
    public var unread: Int
    public var hasMore: Bool
    public var nextCursor: String?
}

public struct ThreadDetail: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var draftId: String?
    public var folder: String
    public var subject: String
    public var from: Address
    public var snippet: String
    public var date: String
    public var unread: Bool
    public var favorite: Bool?
    public var collectionIds: [String]?
    public var hasAttachment: Bool?
    public var messageCount: Int
    public var messages: [Message]

    public var isStarred: Bool { favorite ?? false }
}

// MARK: - Session and shell

public struct SessionUser: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var email: String
    public var image: String?

    public init(id: String, name: String, email: String, image: String? = nil) {
        self.id = id
        self.name = name
        self.email = email
        self.image = image
    }
}

/// One round trip's worth of shell state, from `GET /api/mail/shell`.
public struct MailShell: Codable, Hashable, Sendable {
    public var user: SessionUser
    public var accounts: [MailAccount]
    public var account: MailAccount
    public var folderCounts: [String: Int]
    public var collections: [MailCollection]
    public var demoMode: Bool

    public func count(for folder: MailFolderId) -> Int {
        folderCounts[folder.rawValue] ?? 0
    }
}

// MARK: - Queries

public enum ThreadSort: String, Codable, Sendable {
    case date, from, subject
}

public enum ThreadOrder: String, Codable, Sendable {
    case asc, desc
}

/// Mirrors `threadQueryToSearch` in `@redakt/core/mail/query-params`.
public struct ThreadListQuery: Hashable, Sendable {
    public var q: String?
    public var unread = false
    public var hasAttachment = false
    public var sort: ThreadSort = .date
    public var order: ThreadOrder = .desc
    public var limit: Int?
    public var offset: Int?
    public var cursor: String?

    public init(
        q: String? = nil,
        unread: Bool = false,
        hasAttachment: Bool = false,
        sort: ThreadSort = .date,
        order: ThreadOrder = .desc,
        limit: Int? = nil,
        offset: Int? = nil,
        cursor: String? = nil
    ) {
        self.q = q
        self.unread = unread
        self.hasAttachment = hasAttachment
        self.sort = sort
        self.order = order
        self.limit = limit
        self.offset = offset
        self.cursor = cursor
    }

    public var queryItems: [URLQueryItem] {
        var items: [URLQueryItem] = []
        if let q = q?.trimmingCharacters(in: .whitespacesAndNewlines), !q.isEmpty {
            items.append(URLQueryItem(name: "q", value: q))
        }
        if unread { items.append(URLQueryItem(name: "unread", value: "1")) }
        if hasAttachment { items.append(URLQueryItem(name: "hasAttachment", value: "1")) }
        if sort != .date { items.append(URLQueryItem(name: "sort", value: sort.rawValue)) }
        if order == .asc { items.append(URLQueryItem(name: "order", value: "asc")) }
        if let limit, limit > 0 { items.append(URLQueryItem(name: "limit", value: String(limit))) }
        if let offset, offset > 0 { items.append(URLQueryItem(name: "offset", value: String(offset))) }
        if let cursor, !cursor.isEmpty { items.append(URLQueryItem(name: "cursor", value: cursor)) }
        return items
    }
}

// MARK: - Dates

public enum ISODate {
    private static let fractional: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    private static let whole: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()

    public static func parse(_ value: String) -> Date? {
        fractional.date(from: value) ?? whole.date(from: value)
    }
}

// MARK: - Compose

/// Mirrors `ComposeInput` in `@redakt/core/mail/types`, minus attachments.
public struct ComposeInput: Codable, Hashable, Sendable {
    public var to: String
    public var cc: String?
    public var bcc: String?
    public var subject: String
    public var text: String
    public var inReplyTo: String?
    public var threadId: String?
    public var draftId: String?

    public init(
        to: String,
        cc: String? = nil,
        bcc: String? = nil,
        subject: String,
        text: String,
        inReplyTo: String? = nil,
        threadId: String? = nil,
        draftId: String? = nil
    ) {
        self.to = to
        self.cc = cc
        self.bcc = bcc
        self.subject = subject
        self.text = text
        self.inReplyTo = inReplyTo
        self.threadId = threadId
        self.draftId = draftId
    }

    public static let footer = "Sent from redakt.app"

    /// The web's `draftFromMessage`: who a reply goes to and what it quotes.
    public static func reply(to message: Message, all: Bool, userEmail: String, includeFooter: Bool) -> ComposeInput {
        let me = userEmail.lowercased()
        let recipients: [String]
        if all {
            var seen = Set<String>()
            recipients = ([message.from.email] + message.to.map(\.email) + (message.cc ?? []).map(\.email))
                .filter { seen.insert($0.lowercased()).inserted && $0.lowercased() != me }
        } else {
            recipients = [message.from.email]
        }
        let subject = message.subject.hasPrefix("Re:") ? message.subject : "Re: \(message.subject)"
        return ComposeInput(
            to: recipients.joined(separator: ", "),
            subject: subject,
            text: includeFooter ? "\n\n\(footer)" : "",
            inReplyTo: message.id,
            threadId: message.threadId
        )
    }

    public static func forward(_ message: Message, includeFooter: Bool) -> ComposeInput {
        let from = message.from.name.isEmpty ? message.from.email : "\(message.from.name) <\(message.from.email)>"
        let subject = message.subject.hasPrefix("Fwd:") ? message.subject : "Fwd: \(message.subject)"
        let quoted = "---------- Forwarded message ----------\nFrom: \(from)\nDate: \(message.date)\nSubject: \(message.subject)\n\n\(message.text ?? "")"
        return ComposeInput(
            to: "",
            subject: subject,
            text: (includeFooter ? "\n\n\(footer)" : "") + "\n\n" + quoted,
            inReplyTo: message.id,
            threadId: message.threadId
        )
    }

    public static func blank(includeFooter: Bool) -> ComposeInput {
        ComposeInput(to: "", subject: "", text: includeFooter ? "\n\n\(footer)" : "")
    }

    /// True when someone typed more than the footer.
    public var hasAuthoredContent: Bool {
        let stripped = text.replacingOccurrences(of: Self.footer, with: "").trimmingCharacters(in: .whitespacesAndNewlines)
        return !stripped.isEmpty
    }
}

public struct SendResult: Codable, Hashable, Sendable {
    public var id: String
    public var threadId: String
    public var sentAt: String
}

// MARK: - Focus

public enum FocusCategory: String, Codable, CaseIterable, Sendable {
    case needsReply = "needs_reply"
    case deadline
    case waiting
    case informational
    case lowPriority = "low_priority"

    /// The short label a filter chip or card pill shows.
    public var shortTitle: String {
        switch self {
        case .needsReply: "Needs reply"
        case .deadline: "Deadline"
        case .waiting: "Waiting"
        case .informational: "Info"
        case .lowPriority: "Low priority"
        }
    }

    public var title: String {
        switch self {
        case .needsReply: "Needs my reply"
        case .deadline: "Has a deadline"
        case .waiting: "Waiting on someone else"
        case .informational: "Informational"
        case .lowPriority: "Probably low priority"
        }
    }
}

public struct FocusItem: Codable, Hashable, Identifiable, Sendable {
    public var threadId: String
    public var category: FocusCategory
    public var reason: String
    public var confidence: Double
    public var replyProbability: Double?
    public var thread: MailThread
    public var replyReady: Bool?

    /// The classifier may key items by its own id; the thread is the identity.
    public var id: String { thread.id }
}

public struct FocusResult: Codable, Hashable, Sendable {
    public var items: [FocusItem]
    public var analyzedAt: String
    public var total: Int

    public init(items: [FocusItem], analyzedAt: String, total: Int) {
        self.items = items
        self.analyzedAt = analyzedAt
        self.total = total
    }

    public var analyzedDate: Date? { ISODate.parse(analyzedAt) }

    /// Items grouped in the product's category order, empty groups dropped.
    public var groups: [(category: FocusCategory, items: [FocusItem])] {
        FocusCategory.allCases.compactMap { category in
            let matching = items.filter { $0.category == category }
            return matching.isEmpty ? nil : (category, matching)
        }
    }
}

/// `GET /api/mail/focus`: the stored result plus whether it needs a refresh.
public struct FocusStatus: Codable, Hashable, Sendable {
    public var snapshot: FocusResult?
    public var stale: Bool
    public var refreshing: Bool?
}

public struct AiSettings: Codable, Hashable, Sendable {
    public var enabled: Bool
    public var composerEnabled: Bool
    public var prepareReplies: Bool?
    public var consentVersion: Int?
    public var consentedAt: String?

    public init(enabled: Bool, composerEnabled: Bool, prepareReplies: Bool? = nil, consentVersion: Int? = nil, consentedAt: String? = nil) {
        self.enabled = enabled
        self.composerEnabled = composerEnabled
        self.prepareReplies = prepareReplies
        self.consentVersion = consentVersion
        self.consentedAt = consentedAt
    }

    /// True when the stored agreement matches the text the app shows.
    public var hasCurrentConsent: Bool { (consentVersion ?? 0) == AiSettingsInput.consentVersion }
}

// MARK: - Preferences and settings

public struct UserPreferences: Codable, Hashable, Sendable {
    public var theme: String
    public var density: String
    public var loadRemoteImages: Bool
    public var includeRedaktFooter: Bool
    public var singleKeyShortcuts: Bool?
    public var messagePreview: String
}

/// Only the keys present are sent; the server keeps the rest.
public struct PreferencesPatch: Encodable, Hashable, Sendable {
    public var theme: String?
    public var density: String?
    public var loadRemoteImages: Bool?
    public var includeRedaktFooter: Bool?
    public var messagePreview: String?

    public init(theme: String? = nil, density: String? = nil, loadRemoteImages: Bool? = nil, includeRedaktFooter: Bool? = nil, messagePreview: String? = nil) {
        self.theme = theme
        self.density = density
        self.loadRemoteImages = loadRemoteImages
        self.includeRedaktFooter = includeRedaktFooter
        self.messagePreview = messagePreview
    }
}

public struct PublicSession: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var current: Bool
    public var createdAt: String
    public var updatedAt: String
    public var expiresAt: String
    public var ipAddress: String?
    public var userAgent: String?

    /// "Safari on macOS", "Redakt for iOS": enough to tell devices apart.
    public var deviceLabel: String {
        guard let agent = userAgent?.lowercased(), !agent.isEmpty else { return "Unknown device" }
        if agent.contains("redakt") { return "Redakt for iOS" }
        let browser = agent.contains("edg") ? "Edge" : agent.contains("chrome") ? "Chrome" : agent.contains("firefox") ? "Firefox" : agent.contains("safari") ? "Safari" : "Browser"
        let system = agent.contains("iphone") ? "iPhone" : agent.contains("ipad") ? "iPad" : agent.contains("android") ? "Android" : agent.contains("mac os") ? "macOS" : agent.contains("windows") ? "Windows" : agent.contains("linux") ? "Linux" : "device"
        return "\(browser) on \(system)"
    }
}

public struct AiSettingsInput: Encodable, Hashable, Sendable {
    public var enabled: Bool
    public var composerEnabled: Bool
    public var prepareReplies: Bool?
    public var consent: Bool

    public init(enabled: Bool, composerEnabled: Bool, prepareReplies: Bool? = nil, consent: Bool) {
        self.enabled = enabled
        self.composerEnabled = composerEnabled
        self.prepareReplies = prepareReplies
        self.consent = consent
    }

    /// The agreement text version the app knows. Mirrors `AI_CONSENT_VERSION`.
    public static let consentVersion = 4
}

// MARK: - Domains

public struct DnsRecord: Codable, Hashable, Sendable {
    public var type: String
    public var host: String
    public var value: String
    public var priority: Int?
}

public struct DnsCheck: Codable, Hashable, Sendable {
    public var type: String
    public var host: String
    public var value: String
    public var priority: Int?
    public var ok: Bool
    public var observed: String?
    public var mismatch: String?
    public var conflict: String?
}

public struct DomainSetup: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var status: String
    public var records: [DnsRecord]
    public var checks: [DnsCheck]
    public var mailbox: String?
    public var lastCheckedAt: String?

    public var isLive: Bool { status == "ok" }
    public var statusLabel: String {
        switch status {
        case "ok": "Live"
        case "partial": "Partly set up"
        default: "Waiting for DNS"
        }
    }
}

// MARK: - Collection appearance

public enum CollectionAppearance {
    public static let icons: [(id: String, label: String)] = [
        ("star", "Star"), ("pin", "Pin"), ("clock", "Clock"), ("calendar", "Calendar"), ("inbox", "Inbox"), ("mail", "Mail"),
        ("archive", "Archive"), ("tag", "Tag"), ("briefcase", "Briefcase"), ("home", "Home"), ("users", "People"), ("user", "Person"),
        ("heart", "Heart"), ("cloud", "Cloud"), ("code", "Code"), ("globe", "Globe"), ("shield", "Shield"), ("key", "Key"),
        ("settings", "Settings"), ("brush", "Brush"), ("camera", "Camera"), ("chart", "Chart"), ("rocket", "Rocket"), ("target", "Target"),
        ("idea", "Idea"), ("coffee", "Coffee"), ("music", "Music"), ("link", "Link"), ("attachment", "Attachment"), ("file", "File"),
        ("task", "Task"), ("sparkles", "Sparkles"),
    ]

    public static let colors: [(value: String, label: String)] = [
        ("#858b94", "Gray"), ("#d76565", "Red"), ("#d9788b", "Rose"), ("#df8756", "Orange"), ("#c9a34f", "Gold"),
        ("#91ad55", "Lime"), ("#67a979", "Green"), ("#57a7a1", "Teal"), ("#52a9c2", "Cyan"), ("#6595cf", "Blue"),
        ("#6f7dc9", "Indigo"), ("#8b7bd1", "Violet"), ("#a66fc2", "Purple"), ("#c574ad", "Pink"), ("#9b7a63", "Brown"),
    ]
}

// MARK: - Smart Compose

public enum ComposeTone: String, CaseIterable, Codable, Sendable {
    case balanced, professional, friendly, concise, direct
    public var label: String { rawValue.prefix(1).uppercased() + rawValue.dropFirst() }
}

public enum ComposeAssistAction: String, Codable, Sendable {
    case draft, improve, shorten, expand, proofread

    public var label: String {
        switch self {
        case .draft: "Draft a message"
        case .improve: "Improve"
        case .shorten: "Shorten"
        case .expand: "Expand"
        case .proofread: "Proofread"
        }
    }
}

public struct ComposeAssistRequest: Encodable, Hashable, Sendable {
    public var action: ComposeAssistAction
    public var accountId: String
    public var threadId: String?
    public var subject: String
    public var recipients: String
    public var draft: String
    public var selection: String?
    public var tone: ComposeTone

    public init(action: ComposeAssistAction, accountId: String, threadId: String? = nil, subject: String, recipients: String, draft: String, selection: String? = nil, tone: ComposeTone) {
        self.action = action
        self.accountId = accountId
        self.threadId = threadId
        self.subject = subject
        self.recipients = recipients
        self.draft = draft
        self.selection = selection
        self.tone = tone
    }
}

public struct ComposeSuggestion: Codable, Hashable, Sendable {
    public struct Run: Codable, Hashable, Sendable {
        public var text: String
    }
    public struct Block: Codable, Hashable, Sendable {
        public var runs: [Run]
    }
    public var blocks: [Block]

    /// Paragraphs joined the way the web inserts them into a plain-text body.
    public var plainText: String {
        blocks.map { $0.runs.map(\.text).joined() }.joined(separator: "\n\n")
    }
}

/// A file picked for an outgoing message.
public struct UploadFile: Hashable, Sendable {
    public var filename: String
    public var mimeType: String
    public var data: Data

    public init(filename: String, mimeType: String, data: Data) {
        self.filename = filename
        self.mimeType = mimeType
        self.data = data
    }
}
