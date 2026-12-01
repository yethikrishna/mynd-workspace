import Foundation

/// Which Redakt deployment the app talks to. The web app is the API, so a
/// server is just a base URL plus whether its sign-in form should offer the
/// demo credentials.
public struct ServerEnvironment: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var baseURL: URL
    /// True when the server runs in demo mode and accepts the seed login.
    public var offersDemoLogin: Bool

    public init(id: String, name: String, baseURL: URL, offersDemoLogin: Bool) {
        self.id = id
        self.name = name
        self.baseURL = baseURL
        self.offersDemoLogin = offersDemoLogin
    }

    public static let localDemo = ServerEnvironment(
        id: "local-demo",
        name: "Local demo",
        baseURL: URL(string: "http://localhost:3000")!,
        offersDemoLogin: true
    )

    public static let hostedDemo = ServerEnvironment(
        id: "hosted-demo",
        name: "Public demo",
        baseURL: URL(string: "https://demo.redakt.app")!,
        offersDemoLogin: true
    )

    public static let staging = ServerEnvironment(
        id: "staging",
        name: "Staging",
        baseURL: URL(string: "https://redakt-staging.up.railway.app")!,
        offersDemoLogin: false
    )

    public static let production = ServerEnvironment(
        id: "production",
        name: "Production",
        baseURL: URL(string: "https://redakt.app")!,
        offersDemoLogin: false
    )

    public static let presets: [ServerEnvironment] = [
        .localDemo, .hostedDemo, .staging, .production,
    ]

    public static func custom(_ url: URL) -> ServerEnvironment {
        ServerEnvironment(id: "custom", name: "Custom", baseURL: url, offersDemoLogin: false)
    }

    public var isCustom: Bool { id == "custom" }

    /// The host as people read it, without scheme or trailing slash.
    public var displayHost: String {
        var host = baseURL.host() ?? baseURL.absoluteString
        if let port = baseURL.port { host += ":\(port)" }
        return host
    }
}

/// Remembers the selected server across launches.
public struct ServerStore: Sendable {
    private let key = "redakt.server"
    private let defaults: UserDefaults

    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    public func load(default fallback: ServerEnvironment) -> ServerEnvironment {
        guard let data = defaults.data(forKey: key),
              let stored = try? JSONDecoder().decode(ServerEnvironment.self, from: data)
        else { return fallback }
        // Presets can change between releases; prefer the current definition.
        return ServerEnvironment.presets.first(where: { $0.id == stored.id }) ?? stored
    }

    public func save(_ server: ServerEnvironment) {
        if let data = try? JSONEncoder().encode(server) {
            defaults.set(data, forKey: key)
        }
    }
}
