import SwiftUI
import UIKit
import WebKit

/// Builds the document the reader frame shows. Same head as the web's
/// `wrapEmailDocument`: no scripts, no forms, images only where allowed.
enum EmailDocument {
    static func hasRemoteImages(_ html: String) -> Bool {
        html.range(of: #"<img[^>]+src\s*=\s*["']?https?:"#, options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// True when the HTML is just formatted text: no images, tables, or
    /// stylesheets. Such mail renders natively, instantly.
    static func isSimple(_ html: String) -> Bool {
        html.range(of: #"<(img|table|style|iframe|video|svg|picture|object)\b"#, options: [.regularExpression, .caseInsensitive]) == nil
    }

    /// A readable plain-text version of simple HTML: paragraphs and line
    /// breaks kept, tags dropped, common entities decoded.
    static func plainText(_ html: String) -> String {
        var text = html
        text = text.replacingOccurrences(of: #"<\s*br\s*/?>"#, with: "\n", options: [.regularExpression, .caseInsensitive])
        text = text.replacingOccurrences(of: #"</\s*(p|div|li|h[1-6]|blockquote|tr)\s*>"#, with: "\n\n", options: [.regularExpression, .caseInsensitive])
        text = text.replacingOccurrences(of: #"<\s*li\b[^>]*>"#, with: "• ", options: [.regularExpression, .caseInsensitive])
        text = text.replacingOccurrences(of: #"<[^>]+>"#, with: "", options: .regularExpression)
        let entities = ["&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&apos;": "'", "&mdash;": "—", "&ndash;": "–", "&hellip;": "…", "&rsquo;": "’", "&lsquo;": "‘", "&rdquo;": "”", "&ldquo;": "“"]
        for (entity, value) in entities { text = text.replacingOccurrences(of: entity, with: value) }
        text = text.replacingOccurrences(of: #"\n[ \t]+"#, with: "\n", options: .regularExpression)
        text = text.replacingOccurrences(of: #"\n{3,}"#, with: "\n\n", options: .regularExpression)
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func wrap(_ html: String, allowRemoteImages: Bool) -> String {
        let stripped = html
            .replacingOccurrences(of: #"<script\b[^>]*>[\s\S]*?</script>"#, with: "", options: [.regularExpression, .caseInsensitive])
            .replacingOccurrences(of: #"\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)"#, with: "", options: [.regularExpression, .caseInsensitive])
        let images = allowRemoteImages ? "https: data: blob:" : "data: blob:"
        let head = """
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="referrer" content="no-referrer" />
        <meta name="color-scheme" content="light dark" />
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src \(images); media-src data: blob:; style-src 'unsafe-inline'; font-src 'self' data:; base-uri 'none'; form-action 'none'; object-src 'none';" />
        <style>
          @font-face { font-family: "Inter"; src: url("Inter-Regular.ttf"); font-weight: 400; }
          @font-face { font-family: "Inter"; src: url("Inter-Medium.ttf"); font-weight: 500; }
          @font-face { font-family: "Inter"; src: url("Inter-SemiBold.ttf"); font-weight: 600; }
          @font-face { font-family: "Inter"; src: url("Inter-Bold.ttf"); font-weight: 700; }
          :root { color-scheme: light dark; }
          html, body { margin: 0; padding: 0; background: transparent; }
          body {
            display: flow-root;
            color: #090909;
            font-family: "Inter", -apple-system, system-ui, sans-serif;
            font-size: 16px;
            line-height: 1.6;
            overflow-wrap: break-word;
            -webkit-text-size-adjust: 100%;
          }
          a { color: #a22000; text-underline-position: from-font; text-decoration-thickness: from-font; }
          img { max-width: 100%; height: auto; color: inherit; font: inherit; }
          table { max-width: 100%; }
          pre { max-width: 100%; overflow: auto; }
          blockquote { margin: 12px 0; padding-inline-start: 12px; color: #666666; border-inline-start: 2px solid #d4d4d4; }
          .redakt-composer { white-space: pre-wrap; }
          .redakt-composer p { margin: 0; }
          @media (prefers-color-scheme: dark) {
            body { color: #fafafa; }
            a { color: #ff8642; }
            blockquote { color: #b7b7b7; border-inline-start-color: #3c3c3c; }
          }
        </style>
        """
        if stripped.range(of: #"^\s*<html[\s>]"#, options: [.regularExpression, .caseInsensitive]) != nil {
            if stripped.range(of: #"<head[\s>]"#, options: [.regularExpression, .caseInsensitive]) != nil {
                return "<!doctype html>\n" + stripped.replacingOccurrences(of: #"<head([^>]*)>"#, with: "<head$1>\(head)", options: [.regularExpression, .caseInsensitive])
            }
            return "<!doctype html>\n" + stripped.replacingOccurrences(of: #"<html([^>]*)>"#, with: "<html$1><head>\(head)</head>", options: [.regularExpression, .caseInsensitive])
        }
        return "<!doctype html>\n<html><head>\(head)</head><body>\(stripped)</body></html>"
    }
}

/// A web view that sizes itself to its content and never runs the sender's
/// scripts. Links open outside the app.
struct EmailWebView: UIViewRepresentable {
    var html: String
    var allowRemoteImages: Bool
    @Binding var height: CGFloat

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> SizingWebView {
        let configuration = WKWebViewConfiguration()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = false
        configuration.dataDetectorTypes = [.link, .phoneNumber]
        let view = SizingWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.isScrollEnabled = false
        view.scrollView.bounces = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.setContentHuggingPriority(.required, for: .vertical)
        return view
    }

    func updateUIView(_ view: SizingWebView, context: Context) {
        view.onHeight = { [height = $height] value in
            if abs(height.wrappedValue - value) > 1 { height.wrappedValue = value }
        }
        let document = EmailDocument.wrap(html, allowRemoteImages: allowRemoteImages)
        guard document != context.coordinator.loaded else { return }
        context.coordinator.loaded = document
        view.loadHTMLString(document, baseURL: Bundle.main.resourceURL)
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        var loaded: String?

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if action.navigationType == .linkActivated, let url = action.request.url {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(action.navigationType == .other ? .allow : .cancel)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            (webView as? SizingWebView)?.measure()
        }
    }
}

/// Tracks its document height and asks SwiftUI to re-layout when it moves.
final class SizingWebView: WKWebView {
    var onHeight: ((CGFloat) -> Void)?
    private(set) var contentHeight: CGFloat = 24 {
        didSet {
            if oldValue != contentHeight {
                invalidateIntrinsicContentSize()
                onHeight?(contentHeight)
            }
        }
    }
    private var observation: NSKeyValueObservation?
    private var lastWidth: CGFloat = 0

    override init(frame: CGRect, configuration: WKWebViewConfiguration) {
        super.init(frame: frame, configuration: configuration)
        observation = scrollView.observe(\.contentSize, options: [.new]) { [weak self] _, _ in
            Task { @MainActor in self?.measure() }
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    override var intrinsicContentSize: CGSize {
        CGSize(width: UIView.noIntrinsicMetric, height: contentHeight)
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        // A narrower frame reflows the document; re-measure only then, so a
        // height change alone does not loop back into another measurement.
        if abs(bounds.width - lastWidth) > 0.5 {
            lastWidth = bounds.width
            measure()
        }
    }

    func measure() {
        evaluateJavaScript("Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)") { [weak self] result, _ in
            guard let self, let value = result as? NSNumber else { return }
            let height = max(24, CGFloat(truncating: value))
            if abs(height - self.contentHeight) > 1 {
                self.contentHeight = height
            }
        }
    }
}
