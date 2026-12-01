import XCTest
@testable import Redakt

final class ThemeTests: XCTestCase {
    func testHexParsing() {
        let color = UIColor(hex: "#f45000")
        var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
        color.getRed(&red, green: &green, blue: &blue, alpha: &alpha)
        XCTAssertEqual(red, 0.957, accuracy: 0.01)
        XCTAssertEqual(green, 0.314, accuracy: 0.01)
        XCTAssertEqual(blue, 0, accuracy: 0.01)
    }

    func testEmailDocumentStripsScriptsAndHandlers() {
        let html = "<div onclick=\"steal()\">Hi<script>alert(1)</script></div>"
        let document = EmailDocument.wrap(html, allowRemoteImages: false)
        XCTAssertFalse(document.contains("<script"))
        XCTAssertFalse(document.contains("onclick"))
        XCTAssertTrue(document.contains("img-src data: blob:"))
        XCTAssertTrue(document.contains("Content-Security-Policy"))
    }

    func testRemoteImageDetection() {
        XCTAssertTrue(EmailDocument.hasRemoteImages("<img src=\"https://x.test/a.png\">"))
        XCTAssertFalse(EmailDocument.hasRemoteImages("<img src=\"cid:abc\">"))
    }
}
