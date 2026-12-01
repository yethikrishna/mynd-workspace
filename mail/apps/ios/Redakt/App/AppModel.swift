import Foundation
import Observation
import RedaktKit

/// Session and server state for the whole app. Owns the API client; hands a
/// `MailStore` to the shell once someone is signed in.
@MainActor
@Observable
final class AppModel {
    enum Phase {
        case booting
        case signedOut
        case ready(MailStore)
    }

    private(set) var phase: Phase = .booting
    private(set) var server: ServerEnvironment
    private(set) var client: APIClient
    /// Set when the server could not be reached at all, as opposed to
    /// answering that nobody is signed in.
    var connectionProblem: String?
    /// Public facts about the server, from `/api/health`.
    private(set) var serverInfo = APIClient.ServerInfo()

    var offersDemoLogin: Bool { serverInfo.demoMode ?? server.offersDemoLogin }
    var offersGoogle: Bool { serverInfo.googleEnabled ?? false }

    private let servers = ServerStore()

    /// Servers offered in the debug picker. A LAN entry appears when the
    /// build sets `REDAKT_LAN_DEMO_URL`, so a phone can reach the Mac.
    let availableServers: [ServerEnvironment]

    init() {
        var presets = ServerEnvironment.presets
        if let lan = Bundle.main.object(forInfoDictionaryKey: "RedaktLANDemoURL") as? String,
           let url = URL(string: lan), url.host() != nil {
            presets.insert(ServerEnvironment(id: "lan-demo", name: "Mac on Wi‑Fi", baseURL: url, offersDemoLogin: true), at: 1)
        }
        availableServers = presets
        #if DEBUG
        #if targetEnvironment(simulator)
        let fallback = ServerEnvironment.localDemo
        #else
        // A phone cannot see the Mac's localhost; prefer the LAN build setting,
        // then the hosted demo.
        let fallback = presets.first(where: { $0.id == "lan-demo" }) ?? ServerEnvironment.hostedDemo
        #endif
        #else
        let fallback = ServerEnvironment.production
        #endif
        let stored = servers.load(default: fallback)
        let server = presets.first(where: { $0.id == stored.id }) ?? stored
        self.server = server
        self.client = APIClient(baseURL: server.baseURL)
    }

    var isReady: Bool {
        if case .ready = phase { return true }
        return false
    }

    func boot() async {
        phase = .booting
        connectionProblem = nil
        do {
            serverInfo = (try? await client.health()) ?? APIClient.ServerInfo()
            _ = try await client.me()
            let shell = try await client.shell()
            phase = .ready(MailStore(client: client, shell: shell, onSessionExpired: { [weak self] in
                self?.sessionExpired()
            }))
        } catch APIError.unauthorized {
            phase = .signedOut
        } catch {
            connectionProblem = (error as? APIError)?.errorDescription ?? error.localizedDescription
            phase = .signedOut
        }
    }

    func use(server next: ServerEnvironment) {
        guard next != server else { return }
        servers.save(next)
        server = next
        client = APIClient(baseURL: next.baseURL)
        Task { await boot() }
    }

    func signIn(email: String, password: String) async throws {
        connectionProblem = nil
        let demo = try await client.signInDemo(email: email, password: password)
        if !demo {
            try await client.signInEmail(email: email, password: password)
        }
        await boot()
    }

    /// Finishes a browser-based Google sign-in: keep the cookies, reload.
    func completeBrowserSignIn(cookies: [HTTPCookie]) async {
        client.adopt(cookies: cookies)
        await boot()
    }

    func signOut() async {
        await client.signOut()
        phase = .signedOut
    }

    func sessionExpired() {
        client.clearCookies()
        phase = .signedOut
    }
}
