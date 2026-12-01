import RedaktKit
import SwiftUI
import WebKit

/// Runs Better Auth's Google flow in a web view. When the server lands back
/// on the app's pages, the web view's session cookies are adopted and the
/// app reloads as signed in.
struct GoogleSignInSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var startURL: URL?
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Group {
                if let startURL {
                    AuthWebView(url: startURL, finishWhenPathHasPrefix: "/mail") { cookies in
                        Task {
                            await model.completeBrowserSignIn(cookies: cookies)
                            dismiss()
                        }
                    }
                    .ignoresSafeArea(edges: .bottom)
                } else if let error {
                    InlineError(message: error) { Task { await start() } }
                } else {
                    ProgressView()
                }
            }
            .background(Theme.surface.ignoresSafeArea())
            .navigationTitle("Google")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button { dismiss() } label: { Glyph(Icon.close, size: 20) }
                        .accessibilityLabel("Cancel")
                }
            }
        }
        .task { await start() }
        .tint(Theme.text)
    }

    private func start() async {
        error = nil
        do {
            startURL = try await model.client.googleSignInURL()
        } catch {
            self.error = (error as? APIError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct AuthWebView: UIViewRepresentable {
    var url: URL
    var finishWhenPathHasPrefix: String
    var onFinished: ([HTTPCookie]) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(prefix: finishWhenPathHasPrefix, host: url.host(), onFinished: onFinished) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let view = WKWebView(frame: .zero, configuration: configuration)
        // Google refuses embedded web views by user agent; identify as Safari.
        view.customUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
        view.navigationDelegate = context.coordinator
        view.load(URLRequest(url: url))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate {
        let prefix: String
        let appHost: String?
        let onFinished: ([HTTPCookie]) -> Void
        private var finished = false

        init(prefix: String, host: String?, onFinished: @escaping ([HTTPCookie]) -> Void) {
            self.prefix = prefix
            self.appHost = host
            self.onFinished = onFinished
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard !finished, let url = action.request.url, url.path.hasPrefix(prefix) else {
                decisionHandler(.allow)
                return
            }
            finished = true
            decisionHandler(.cancel)
            webView.configuration.websiteDataStore.httpCookieStore.getAllCookies { [onFinished] cookies in
                onFinished(cookies)
            }
        }
    }
}
