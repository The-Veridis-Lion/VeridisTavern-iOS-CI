import XCTest

final class NativeInteractionTests: XCTestCase {
    func testSaveWelcomeAndReopen() throws {
        let app = XCUIApplication(bundleIdentifier: "com.veridistavern.client")
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        func capture(_ name: String) throws {
            XCTAssertEqual(app.state, .runningForeground)
            let image = XCUIScreen.main.screenshot()
            try image.pngRepresentation.write(to: docs.appendingPathComponent("launch-" + name + ".png"))
        }
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 60))
        let save = app.webViews.buttons["Save"].firstMatch
        let visible = save.waitForExistence(timeout: 180)
        try capture("welcome")
        // Blank English iPhone X. The welcome dialog's fixed Save button is at
        // (562,2160) in the 1125x2436 preflight capture. Keep the stock name.
        if visible {
            save.tap()
        } else {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.887)).tap()
        }
        Thread.sleep(forTimeInterval: 20)
        try capture("saved")
        app.terminate()
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 60))
        Thread.sleep(forTimeInterval: 40)
        try capture("reopened")
        // Open the settings drawer, without applying any settings.
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.05, dy: 0.075)).tap()
        Thread.sleep(forTimeInterval: 4)
        try capture("drawer")
    }
}
