// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "RedaktKit",
    platforms: [.iOS(.v18), .macOS(.v14)],
    products: [
        .library(name: "RedaktKit", targets: ["RedaktKit"]),
    ],
    targets: [
        .target(name: "RedaktKit"),
        .testTarget(name: "RedaktKitTests", dependencies: ["RedaktKit"]),
    ]
)

for target in package.targets {
    target.swiftSettings = (target.swiftSettings ?? []) + [.swiftLanguageMode(.v5)]
}
