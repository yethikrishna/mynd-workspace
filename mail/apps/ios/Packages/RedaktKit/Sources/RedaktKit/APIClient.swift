import Foundation

public enum APIError: Error, LocalizedError, Sendable, Equatable {
    case unauthorized
    case notFound
    case server(status: Int, message: String?)
    case transport(String)
    case decoding(String)

    public var errorDescription: String? {
        switch self {
        case .unauthorized:
            "Your session has expired. Sign in again."
        case .notFound:
            "That mail page doesn’t exist anymore."
        case .server(let status, let message):
            message ?? "The server answered with status \(status)."
        case .transport(let message):
            message
        case .decoding:
            "The server sent something this version of the app doesn’t understand."
        }
    }

    public var isConnectionFailure: Bool {
        if case .transport = self { return true }
        return false
    }
}

private struct ErrorBody: Decodable {
    var error: String?
    var message: String?
}

private struct EmptyBody: Encodable {}

/// A thin JSON client over the web app's `/api` routes. Sessions ride on the
/// same cookies the browser uses, kept in the shared cookie jar so they
/// survive relaunches.
public final class APIClient: Sendable {
    public let baseURL: URL
    private let session: URLSession
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()

    public init(baseURL: URL, session: URLSession = APIClient.makeSession()) {
        self.baseURL = baseURL
        self.session = session
    }

    public static func makeSession() -> URLSession {
        let configuration = URLSessionConfiguration.default
        configuration.httpCookieStorage = .shared
        configuration.httpCookieAcceptPolicy = .always
        configuration.httpShouldSetCookies = true
        configuration.timeoutIntervalForRequest = 30
        configuration.httpAdditionalHeaders = ["Accept": "application/json"]
        return URLSession(configuration: configuration)
    }

    // MARK: Session

    /// What the sign-in screen needs to know before anyone is signed in.
    public struct ServerInfo: Decodable, Hashable, Sendable {
        public var status: String
        public var demoMode: Bool?
        public var googleEnabled: Bool?

        public init(status: String = "ok", demoMode: Bool? = nil, googleEnabled: Bool? = nil) {
            self.status = status
            self.demoMode = demoMode
            self.googleEnabled = googleEnabled
        }
    }

    public func health() async throws -> ServerInfo {
        try await get("/api/health")
    }

    /// Starts Better Auth's Google flow; the returned URL is where the browser goes.
    public func googleSignInURL(callbackPath: String = "/mail") async throws -> URL {
        struct Payload: Encodable { var provider = "google"; var callbackURL: String }
        struct Body: Decodable { var url: String? }
        let data = try await send("POST", "/api/auth/sign-in/social", body: Payload(callbackURL: baseURL.appending(path: callbackPath).absoluteString))
        guard let body = try? decoder.decode(Body.self, from: data), let raw = body.url, let url = URL(string: raw) else {
            throw APIError.server(status: 500, message: "Google sign-in isn’t available on this server.")
        }
        return url
    }

    /// Adopts cookies a web view collected (after a browser-based sign-in).
    public func adopt(cookies: [HTTPCookie]) {
        for cookie in cookies where cookie.domain.contains(baseURL.host() ?? "") || baseURL.host()?.contains(cookie.domain.trimmingCharacters(in: CharacterSet(charactersIn: "."))) == true {
            HTTPCookieStorage.shared.setCookie(cookie)
        }
    }

    public func me() async throws -> SessionUser {
        struct Body: Decodable { var user: SessionUser }
        let body: Body = try await get("/api/me")
        return body.user
    }

    /// Demo servers accept the seed login here. Returns false when the server
    /// is not in demo mode, so the caller can fall back to Better Auth.
    public func signInDemo(email: String, password: String) async throws -> Bool {
        struct Payload: Encodable { var email: String; var password: String }
        do {
            _ = try await send("POST", "/api/auth/demo", body: Payload(email: email, password: password))
            return true
        } catch APIError.notFound {
            return false
        }
    }

    public func signInEmail(email: String, password: String) async throws {
        struct Payload: Encodable { var email: String; var password: String }
        do {
            _ = try await send("POST", "/api/auth/sign-in/email", body: Payload(email: email, password: password))
        } catch APIError.unauthorized {
            throw APIError.server(status: 401, message: "Unable to sign in. Check email and password, then try again.")
        }
    }

    public func signOut() async {
        _ = try? await send("DELETE", "/api/auth/demo")
        _ = try? await send("POST", "/api/auth/sign-out", body: EmptyBody())
        clearCookies()
    }

    public func clearCookies() {
        let storage = HTTPCookieStorage.shared
        for cookie in storage.cookies(for: baseURL) ?? [] {
            storage.deleteCookie(cookie)
        }
    }

    // MARK: Mail

    public func shell(accountId: String? = nil) async throws -> MailShell {
        var query: [URLQueryItem] = []
        if let accountId { query.append(URLQueryItem(name: "account", value: accountId)) }
        return try await get("/api/mail/shell", query: query)
    }

    public func threads(accountId: String, view: MailView, query: ThreadListQuery) async throws -> ThreadListPage {
        var items = [
            URLQueryItem(name: "folder", value: view.segment),
            URLQueryItem(name: "account", value: accountId),
        ]
        items.append(contentsOf: query.queryItems)
        return try await get("/api/mail/threads", query: items)
    }

    public func thread(accountId: String, id: String) async throws -> ThreadDetail {
        struct Body: Decodable { var thread: ThreadDetail }
        let body: Body = try await get(
            "/api/mail/threads/\(encode(id))",
            query: [URLQueryItem(name: "account", value: accountId)]
        )
        return body.thread
    }

    public func setUnread(accountId: String, threadId: String, unread: Bool) async throws {
        struct Payload: Encodable { var unread: Bool }
        try await patchThread(accountId: accountId, threadId: threadId, body: Payload(unread: unread))
    }

    public func setStarred(accountId: String, threadId: String, starred: Bool) async throws {
        struct Payload: Encodable { var action = "star"; var starred: Bool }
        try await patchThread(accountId: accountId, threadId: threadId, body: Payload(starred: starred))
    }

    public func archive(accountId: String, threadId: String, from view: MailView) async throws {
        struct Payload: Encodable { var action = "archive"; var fromFolder: String }
        try await patchThread(accountId: accountId, threadId: threadId, body: Payload(fromFolder: view.segment))
    }

    public enum MoveDestination: String, Sendable {
        case inbox, spam, trash
    }

    public func move(accountId: String, threadId: String, to destination: MoveDestination, from view: MailView) async throws {
        struct Payload: Encodable { var action = "move"; var destination: String; var fromFolder: String }
        try await patchThread(
            accountId: accountId,
            threadId: threadId,
            body: Payload(destination: destination.rawValue, fromFolder: view.segment)
        )
    }

    public func setCollection(accountId: String, threadId: String, collectionId: String, selected: Bool, from view: MailView) async throws {
        struct Payload: Encodable {
            var action = "collection"
            var collectionId: String
            var selected: Bool
            var fromFolder: String
        }
        try await patchThread(
            accountId: accountId,
            threadId: threadId,
            body: Payload(collectionId: collectionId, selected: selected, fromFolder: view.segment)
        )
    }

    private func patchThread<B: Encodable>(accountId: String, threadId: String, body: B) async throws {
        _ = try await send(
            "PATCH",
            "/api/mail/threads/\(encode(threadId))",
            query: [URLQueryItem(name: "account", value: accountId)],
            body: body
        )
    }

    // MARK: Compose

    public func send(accountId: String, input: ComposeInput) async throws -> SendResult {
        let data = try await send("POST", "/api/mail/send", query: [URLQueryItem(name: "account", value: accountId)], body: input)
        do { return try decoder.decode(SendResult.self, from: data) } catch { throw APIError.decoding(String(describing: error)) }
    }

    public func recipients(accountId: String) async throws -> [Address] {
        struct Body: Decodable { var recipients: [Address] }
        let body: Body = try await get("/api/mail/recipients", query: [URLQueryItem(name: "account", value: accountId)])
        return body.recipients
    }

    // MARK: Focus and AI

    public func aiSettings() async throws -> AiSettings {
        struct Body: Decodable { var settings: AiSettings }
        let body: Body = try await get("/api/settings/ai")
        return body.settings
    }

    public func focusStatus(accountId: String) async throws -> FocusStatus {
        try await get("/api/mail/focus", query: [URLQueryItem(name: "account", value: accountId)])
    }

    public func refreshFocus(accountId: String) async throws -> FocusResult {
        let data = try await send("POST", "/api/mail/focus", query: [URLQueryItem(name: "account", value: accountId)], body: EmptyBody())
        do { return try decoder.decode(FocusResult.self, from: data) } catch { throw APIError.decoding(String(describing: error)) }
    }

    /// Send with files: the same fields as JSON, as a multipart form.
    public func send(accountId: String, input: ComposeInput, files: [UploadFile]) async throws -> SendResult {
        guard !files.isEmpty else { return try await send(accountId: accountId, input: input) }
        let boundary = "redakt-\(UUID().uuidString)"
        var body = Data()
        func field(_ name: String, _ value: String?) {
            guard let value, !value.isEmpty else { return }
            body.append("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".data(using: .utf8)!)
        }
        field("to", input.to); field("cc", input.cc); field("bcc", input.bcc); field("subject", input.subject)
        field("text", input.text); field("inReplyTo", input.inReplyTo); field("threadId", input.threadId); field("draftId", input.draftId)
        for file in files {
            let name = file.filename.replacingOccurrences(of: "\"", with: "")
            body.append("--\(boundary)\r\nContent-Disposition: form-data; name=\"files\"; filename=\"\(name)\"\r\nContent-Type: \(file.mimeType)\r\n\r\n".data(using: .utf8)!)
            body.append(file.data)
            body.append("\r\n".data(using: .utf8)!)
        }
        body.append("--\(boundary)--\r\n".data(using: .utf8)!)
        var request = URLRequest(url: url("/api/mail/send", query: [URLQueryItem(name: "account", value: accountId)]))
        request.httpMethod = "POST"
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        let data = try await perform(request)
        do { return try decoder.decode(SendResult.self, from: data) } catch { throw APIError.decoding(String(describing: error)) }
    }

    public func saveDraft(accountId: String, input: ComposeInput) async throws {
        _ = try await send("POST", "/api/mail/drafts", query: [URLQueryItem(name: "account", value: accountId)], body: input)
    }

    public func deleteDraft(accountId: String, id: String) async throws {
        _ = try await send("DELETE", "/api/mail/drafts", query: [URLQueryItem(name: "account", value: accountId), URLQueryItem(name: "id", value: id)])
    }

    public func composeAssist(_ request: ComposeAssistRequest) async throws -> ComposeSuggestion {
        let data = try await send("POST", "/api/mail/compose", body: request)
        do { return try decoder.decode(ComposeSuggestion.self, from: data) } catch { throw APIError.decoding(String(describing: error)) }
    }

    public func preparedReply(accountId: String, threadId: String) async throws -> ComposeSuggestion? {
        struct Body: Decodable { struct Reply: Decodable { var suggestion: ComposeSuggestion }; var reply: Reply? }
        let body: Body = try await get("/api/mail/prepared-replies", query: [URLQueryItem(name: "account", value: accountId), URLQueryItem(name: "thread", value: threadId)])
        return body.reply?.suggestion
    }

    public func recordPreparedReply(accountId: String, threadId: String, used: Bool) async {
        _ = try? await send(used ? "POST" : "DELETE", "/api/mail/prepared-replies", query: [URLQueryItem(name: "account", value: accountId), URLQueryItem(name: "thread", value: threadId)])
    }

    // MARK: Collections

    public func createCollection(accountId: String, name: String, icon: String?, color: String?) async throws -> MailCollection {
        struct Payload: Encodable { var name: String; var icon: String?; var color: String? }
        struct Body: Decodable { var collection: MailCollection }
        let data = try await send("POST", "/api/mail/collections", query: [URLQueryItem(name: "account", value: accountId)], body: Payload(name: name, icon: icon, color: color))
        do { return try decoder.decode(Body.self, from: data).collection } catch { throw APIError.decoding(String(describing: error)) }
    }

    public func updateCollection(accountId: String, id: String, name: String, icon: String?, color: String?) async throws -> MailCollection {
        struct Payload: Encodable { var name: String; var icon: String?; var color: String? }
        struct Body: Decodable { var collection: MailCollection }
        let data = try await send("PATCH", "/api/mail/collections/\(encode(id))", query: [URLQueryItem(name: "account", value: accountId)], body: Payload(name: name, icon: icon, color: color))
        do { return try decoder.decode(Body.self, from: data).collection } catch { throw APIError.decoding(String(describing: error)) }
    }

    public func deleteCollection(accountId: String, id: String) async throws {
        _ = try await send("DELETE", "/api/mail/collections/\(encode(id))", query: [URLQueryItem(name: "account", value: accountId)])
    }

    // MARK: Account and settings

    public func signUp(name: String, email: String, password: String) async throws {
        struct Demo: Encodable { var email: String; var password: String; var name: String }
        do {
            _ = try await send("POST", "/api/auth/demo", body: Demo(email: email, password: password, name: name))
            return
        } catch APIError.notFound {
            // Not a demo server; fall through to Better Auth.
        }
        struct Payload: Encodable { var name: String; var email: String; var password: String }
        _ = try await send("POST", "/api/auth/sign-up/email", body: Payload(name: name, email: email, password: password))
    }

    public func updateName(_ name: String) async throws -> SessionUser {
        struct Payload: Encodable { var name: String }
        struct Body: Decodable { var user: SessionUser }
        let data = try await send("PATCH", "/api/me", body: Payload(name: name))
        do { return try decoder.decode(Body.self, from: data).user } catch { throw APIError.decoding(String(describing: error)) }
    }

    public func preferences() async throws -> UserPreferences {
        struct Body: Decodable { var preferences: UserPreferences }
        let body: Body = try await get("/api/settings/preferences")
        return body.preferences
    }

    public func updatePreferences(_ patch: PreferencesPatch) async throws -> UserPreferences {
        struct Body: Decodable { var preferences: UserPreferences }
        let data = try await send("PATCH", "/api/settings/preferences", body: patch)
        do { return try decoder.decode(Body.self, from: data).preferences } catch { throw APIError.decoding(String(describing: error)) }
    }

    public func updateAiSettings(_ input: AiSettingsInput) async throws -> AiSettings {
        struct Body: Decodable { var settings: AiSettings }
        let data = try await send("PUT", "/api/settings/ai", body: input)
        do { return try decoder.decode(Body.self, from: data).settings } catch { throw APIError.decoding(String(describing: error)) }
    }

    public func changePassword(current: String, new: String, confirm: String, revokeOthers: Bool) async throws {
        struct Payload: Encodable { var currentPassword: String; var newPassword: String; var confirmPassword: String; var revokeOtherSessions: Bool }
        _ = try await send("POST", "/api/settings/password", body: Payload(currentPassword: current, newPassword: new, confirmPassword: confirm, revokeOtherSessions: revokeOthers))
    }

    public func deleteAccount(password: String) async throws {
        struct Payload: Encodable { var password: String }
        _ = try await send("DELETE", "/api/settings/account", body: Payload(password: password))
        clearCookies()
    }

    public func sessions() async throws -> [PublicSession] {
        struct Body: Decodable { var sessions: [PublicSession] }
        let body: Body = try await get("/api/settings/sessions")
        return body.sessions
    }

    public func revokeSession(id: String) async throws {
        struct Payload: Encodable { var id: String }
        _ = try await send("DELETE", "/api/settings/sessions", body: Payload(id: id))
    }

    public func revokeOtherSessions() async throws {
        _ = try await send("POST", "/api/settings/sessions/revoke-others", body: EmptyBody())
    }

    // MARK: Domains

    public func domains() async throws -> [DomainSetup] {
        struct Body: Decodable { var domains: [DomainSetup] }
        let body: Body = try await get("/api/domains")
        return body.domains
    }

    public func addDomain(name: String, mailbox: String, password: String?) async throws -> DomainSetup {
        struct Payload: Encodable { var name: String; var mailbox: String; var password: String? }
        struct Body: Decodable { var domain: DomainSetup }
        let data = try await send("POST", "/api/domains", body: Payload(name: name, mailbox: mailbox, password: password))
        do { return try decoder.decode(Body.self, from: data).domain } catch { throw APIError.decoding(String(describing: error)) }
    }

    public func verifyDomain(id: String) async throws -> DomainSetup {
        struct Body: Decodable { var domain: DomainSetup }
        let data = try await send("POST", "/api/domains/\(encode(id))/verify", body: EmptyBody())
        do { return try decoder.decode(Body.self, from: data).domain } catch { throw APIError.decoding(String(describing: error)) }
    }

    public func attachmentURL(accountId: String, attachment: Attachment) -> URL {
        url(
            "/api/mail/attachments/\(encode(attachment.id))",
            query: [
                URLQueryItem(name: "account", value: accountId),
                URLQueryItem(name: "filename", value: attachment.filename),
            ]
        )
    }

    /// Downloads a file into the caches directory and returns its location.
    public func download(_ remote: URL, suggestedName: String) async throws -> URL {
        let (temporary, response) = try await session.download(from: remote)
        try check(response, data: nil)
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("redakt-attachments", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let safeName = suggestedName.replacingOccurrences(of: "/", with: "-")
        let destination = folder.appendingPathComponent(safeName)
        try? FileManager.default.removeItem(at: destination)
        try FileManager.default.moveItem(at: temporary, to: destination)
        return destination
    }

    // MARK: Transport

    private func get<T: Decodable>(_ path: String, query: [URLQueryItem] = []) async throws -> T {
        let data = try await send("GET", path, query: query)
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decoding(String(describing: error))
        }
    }

    @discardableResult
    private func send(_ method: String, _ path: String, query: [URLQueryItem] = []) async throws -> Data {
        var request = URLRequest(url: url(path, query: query))
        request.httpMethod = method
        return try await perform(request)
    }

    @discardableResult
    private func send<B: Encodable>(_ method: String, _ path: String, query: [URLQueryItem] = [], body: B) async throws -> Data {
        var request = URLRequest(url: url(path, query: query))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try encoder.encode(body)
        return try await perform(request)
    }

    private func perform(_ request: URLRequest) async throws -> Data {
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch let error as URLError {
            throw APIError.transport(Self.describe(error))
        } catch {
            throw APIError.transport(error.localizedDescription)
        }
        try check(response, data: data)
        return data
    }

    private func check(_ response: URLResponse, data: Data?) throws {
        guard let http = response as? HTTPURLResponse else {
            throw APIError.transport("The server sent an unexpected response.")
        }
        switch http.statusCode {
        case 200 ..< 300:
            return
        case 401:
            throw APIError.unauthorized
        case 404:
            throw APIError.notFound
        default:
            let message = data.flatMap { try? decoder.decode(ErrorBody.self, from: $0) }
            throw APIError.server(status: http.statusCode, message: message?.error ?? message?.message)
        }
    }

    private func url(_ path: String, query: [URLQueryItem]) -> URL {
        var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false)!
        components.path = path
        components.queryItems = query.isEmpty ? nil : query
        return components.url!
    }

    private func encode(_ segment: String) -> String {
        segment.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.subtracting(CharacterSet(charactersIn: "/"))) ?? segment
    }

    private static func describe(_ error: URLError) -> String {
        switch error.code {
        case .cannotConnectToHost, .cannotFindHost, .networkConnectionLost, .notConnectedToInternet, .timedOut, .dnsLookupFailed:
            "Can’t reach the server right now."
        case .appTransportSecurityRequiresSecureConnection:
            "This server needs HTTPS."
        default:
            error.localizedDescription
        }
    }
}
