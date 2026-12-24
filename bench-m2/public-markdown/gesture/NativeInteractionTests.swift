import XCTest

final class NativeInteractionTests: XCTestCase {
    func testScrollWhileRendering() throws {
        let app = XCUIApplication(bundleIdentifier: "dev.veridis.synthetic")
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 60))
        let begin = app.coordinate(withNormalizedOffset: CGVector(dx: 0.47, dy: 0.24))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.47, dy: 0.62))
        for n in 0..<20 {
            guard app.staticTexts["arm\(n)"].waitForExistence(timeout: 120) else {
                XCTFail("No armed gesture \(n)")
                return
            }
            begin.press(forDuration: 0.075, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.10)
            Thread.sleep(forTimeInterval: 2.5)
        }
        XCTAssertTrue(app.staticTexts["finished"].waitForExistence(timeout: 60))
    }
}
