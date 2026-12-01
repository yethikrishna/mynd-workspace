import SwiftUI

@main
struct RedaktApp: App {
    @State private var model = AppModel()

    init() {
        Appearance.configure()
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
        }
    }
}
