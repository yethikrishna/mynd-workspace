import Foundation
import XCTest
@testable import RedaktKit

final class ModelDecodingTests: XCTestCase {
    func testThreadPageDecodes() throws {
        let json = """
        {"threads":[{"id":"t1","folder":"inbox","subject":"Welcome","from":{"name":"Redakt","email":"hello@redakt.app"},"snippet":"Your mailbox is ready.","date":"2026-08-31T14:12:00.000Z","unread":true,"messageCount":1,"hasAttachment":false}],"total":1,"unread":1,"hasMore":false}
        """
        let page = try JSONDecoder().decode(ThreadListPage.self, from: Data(json.utf8))
        XCTAssertEqual(page.threads.count, 1)
        XCTAssertEqual(page.threads[0].from.label, "Redakt")
        XCTAssertTrue(page.threads[0].unread)
        XCTAssertFalse(page.threads[0].isStarred)
        XCTAssertNotEqual(page.threads[0].dateValue, .distantPast)
    }

    func testThreadDetailIgnoresAttachmentContent() throws {
        let json = """
        {"id":"t1","folder":"inbox","subject":"Invoice","from":{"name":"","email":"billing@northline.studio"},"snippet":"","date":"2026-08-30T20:40:00Z","unread":false,"messageCount":1,
         "messages":[{"id":"m1","threadId":"t1","from":{"name":"","email":"billing@northline.studio"},"to":[{"name":"Ada","email":"ada@redakt.local"}],"date":"2026-08-30T20:40:00Z","subject":"Invoice","snippet":"","html":"<p>Hi</p>",
         "attachments":[{"id":"a1","filename":"invoice.pdf","mimeType":"application/pdf","size":2048,"content":{"0":1,"1":2}}]}]}
        """
        let detail = try JSONDecoder().decode(ThreadDetail.self, from: Data(json.utf8))
        XCTAssertEqual(detail.messages[0].files.map(\.filename), ["invoice.pdf"])
        XCTAssertEqual(detail.messages[0].from.label, "billing@northline.studio")
    }

    func testShellDecodesAndCounts() throws {
        let json = """
        {"user":{"id":"demo","name":"Ada Meridian","email":"ada@redakt.local","image":null},
         "accounts":[{"id":"hosted","connector":"hosted","email":"ada@redakt.local","displayName":"Ada Meridian","status":"connected","capabilities":["read","send","markUnread","archive","attachments","collections","sort"],"syncRevision":0}],
         "account":{"id":"hosted","connector":"hosted","email":"ada@redakt.local","displayName":"Ada Meridian","status":"connected","capabilities":["read","archive"],"syncRevision":0},
         "folderCounts":{"inbox":4,"smart":2,"starred":0,"sent":1,"drafts":0,"spam":0,"trash":0,"archived":0},
         "collections":[{"id":"c1","name":"Receipts","kind":"folder","icon":"star","color":"#c9a34f","total":2}],
         "demoMode":true}
        """
        let shell = try JSONDecoder().decode(MailShell.self, from: Data(json.utf8))
        XCTAssertEqual(shell.count(for: .inbox), 4)
        XCTAssertEqual(shell.account.visibleFolders, [.inbox, .smart, .sent, .archived])
        XCTAssertEqual(shell.collections[0].kind, .folder)
        XCTAssertTrue(shell.account.can(.archive))
        XCTAssertFalse(shell.account.can(.trash))
    }
}

final class QueryTests: XCTestCase {
    func testQueryItemsMatchWebSerialization() {
        let query = ThreadListQuery(q: "  invoice ", unread: true, sort: .from, order: .asc, limit: 20, offset: 40)
        let items = Dictionary(uniqueKeysWithValues: query.queryItems.map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(items["q"], "invoice")
        XCTAssertEqual(items["unread"], "1")
        XCTAssertEqual(items["sort"], "from")
        XCTAssertEqual(items["order"], "asc")
        XCTAssertEqual(items["limit"], "20")
        XCTAssertEqual(items["offset"], "40")
        XCTAssertNil(items["hasAttachment"])
    }

    func testDefaultsAreOmitted() {
        XCTAssertTrue(ThreadListQuery().queryItems.isEmpty)
    }

    func testViewSegments() {
        XCTAssertEqual(MailView(segment: "inbox"), .folder(.inbox))
        XCTAssertEqual(MailView(segment: "collection:abc")?.collectionId, "abc")
        XCTAssertEqual(MailView.collection("abc").segment, "collection:abc")
        XCTAssertNil(MailView(segment: "nope"))
        let collections = [MailCollection(id: "abc", name: "Receipts", kind: .folder)]
        XCTAssertEqual(MailView.collection("abc").title(collections: collections), "Receipts")
        XCTAssertEqual(MailView.folder(.smart).title(collections: []), "Unread")
    }
}

final class FormattingTests: XCTestCase {
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        return calendar
    }

    func testDayLabels() {
        let now = ISODate.parse("2026-09-26T12:00:00Z")!
        XCTAssertEqual(RedaktFormat.day(ISODate.parse("2026-09-26T01:00:00Z")!, now: now, calendar: calendar), "Today")
        XCTAssertEqual(RedaktFormat.day(ISODate.parse("2026-09-25T23:00:00Z")!, now: now, calendar: calendar), "Yesterday")
        XCTAssertFalse(RedaktFormat.day(ISODate.parse("2026-08-28T23:00:00Z")!, now: now, calendar: calendar).contains("2026"))
        XCTAssertTrue(RedaktFormat.day(ISODate.parse("2025-08-28T23:00:00Z")!, now: now, calendar: calendar).contains("2025"))
    }

    func testBytes() {
        XCTAssertEqual(RedaktFormat.bytes(512), "512 B")
        XCTAssertEqual(RedaktFormat.bytes(12_288), "12 KB")
        XCTAssertEqual(RedaktFormat.bytes(1_468_006), "1.4 MB")
    }

    func testMessageSpacing() {
        func message(_ date: String, from: String) -> Message {
            Message(id: date, threadId: "t", from: Address(name: "", email: from), to: [], cc: nil, bcc: nil, date: date, subject: "", snippet: "", text: nil, html: nil, attachments: [])
        }
        let a = message("2026-09-26T10:00:00Z", from: "a@x.io")
        let b = message("2026-09-26T10:10:00Z", from: "a@x.io")
        let c = message("2026-09-26T12:00:00Z", from: "a@x.io")
        let d = message("2026-09-26T12:05:00Z", from: "b@x.io")
        let e = message("2026-09-27T12:05:00Z", from: "b@x.io")
        XCTAssertEqual(MessageSpacing.between(nil, a, calendar: calendar), .default)
        XCTAssertEqual(MessageSpacing.between(a, b, calendar: calendar), .compact)
        XCTAssertEqual(MessageSpacing.between(b, c, calendar: calendar), .default)
        XCTAssertEqual(MessageSpacing.between(c, d, calendar: calendar), .separated)
        XCTAssertEqual(MessageSpacing.between(d, e, calendar: calendar), .separated)
    }

    func testAudience() {
        let me = "ada@redakt.local"
        let base = Message(id: "m", threadId: "t", from: Address(name: "Mira", email: "mira@x.io"), to: [Address(name: "", email: me)], cc: nil, bcc: nil, date: "2026-09-26T10:00:00Z", subject: "", snippet: "", text: nil, html: nil, attachments: [])
        XCTAssertEqual(MessageCopy.audience(of: base, userEmail: me), "to me")
        var two = base
        two.cc = [Address(name: "Mira Chen", email: "mira@x.io")]
        XCTAssertEqual(MessageCopy.audience(of: two, userEmail: me), "to me and Mira Chen")
        var many = two
        many.cc?.append(Address(name: "Jules", email: "jules@x.io"))
        XCTAssertEqual(MessageCopy.audience(of: many, userEmail: me), "to me and 2 others")
    }
}

final class ServerStoreTests: XCTestCase {
    func testRoundTripAndPresetRefresh() {
        let defaults = UserDefaults(suiteName: "RedaktKitTests.\(UUID().uuidString)")!
        let store = ServerStore(defaults: defaults)
        XCTAssertEqual(store.load(default: .production), .production)
        store.save(.staging)
        XCTAssertEqual(store.load(default: .production), .staging)
        let custom = ServerEnvironment.custom(URL(string: "https://mail.example.test")!)
        store.save(custom)
        XCTAssertEqual(store.load(default: .production).displayHost, "mail.example.test")
        XCTAssertEqual(ServerEnvironment.localDemo.displayHost, "localhost:3000")
    }
}

final class ComposeTests: XCTestCase {
    private let message = Message(
        id: "m1", threadId: "t1",
        from: Address(name: "Mira Chen", email: "mira@x.io"),
        to: [Address(name: "Ada", email: "ada@redakt.local"), Address(name: "Jules", email: "jules@x.io")],
        cc: [Address(name: "", email: "MIRA@x.io")], bcc: nil,
        date: "2026-09-26T10:00:00Z", subject: "Notes", snippet: "", text: "Body", html: nil, attachments: []
    )

    func testReplyTargetsSender() {
        let draft = ComposeInput.reply(to: message, all: false, userEmail: "ada@redakt.local", includeFooter: true)
        XCTAssertEqual(draft.to, "mira@x.io")
        XCTAssertEqual(draft.subject, "Re: Notes")
        XCTAssertEqual(draft.inReplyTo, "m1")
        XCTAssertFalse(draft.hasAuthoredContent)
    }

    func testReplyAllDropsSelfAndDuplicates() {
        let draft = ComposeInput.reply(to: message, all: true, userEmail: "ada@redakt.local", includeFooter: false)
        XCTAssertEqual(draft.to, "mira@x.io, jules@x.io")
        XCTAssertEqual(draft.text, "")
    }

    func testForwardQuotes() {
        let draft = ComposeInput.forward(message, includeFooter: false)
        XCTAssertEqual(draft.subject, "Fwd: Notes")
        XCTAssertTrue(draft.text.contains("From: Mira Chen <mira@x.io>"))
        XCTAssertTrue(draft.hasAuthoredContent)
    }

    func testFocusGroupsKeepProductOrder() throws {
        let json = """
        {"items":[{"threadId":"a","category":"low_priority","reason":"r","confidence":0.9,"replyProbability":null,"thread":{"id":"a","folder":"inbox","subject":"A","from":{"name":"","email":"a@x.io"},"snippet":"","date":"2026-09-26T10:00:00Z","unread":false,"messageCount":1}},
                  {"threadId":"b","category":"needs_reply","reason":"r","confidence":0.9,"replyProbability":0.8,"thread":{"id":"b","folder":"inbox","subject":"B","from":{"name":"","email":"b@x.io"},"snippet":"","date":"2026-09-26T10:00:00Z","unread":true,"messageCount":1}}],
         "analyzedAt":"2026-09-26T12:00:00Z","total":2}
        """
        let result = try JSONDecoder().decode(FocusResult.self, from: Data(json.utf8))
        XCTAssertEqual(result.groups.map(\.category), [.needsReply, .lowPriority])
    }
}
