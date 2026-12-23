import XCTest

final class NativeInteractionTests: XCTestCase {
    func testScrollWhileRendering() throws {
        let fm = FileManager.default
        let root = try fm.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let app = XCUIApplication(bundleIdentifier: "dev.veridis.synthetic")
        if app.state != .runningForeground { app.activate() }
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 45))
        try Data("ready".utf8).write(to: root.appendingPathComponent("waiting"))
        let begin = app.coordinate(withNormalizedOffset: CGVector(dx: 0.47, dy: 0.24))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.47, dy: 0.62))
        for n in 0..<12 {
            let deadline = Date().addingTimeInterval(140)
            while !fm.fileExists(atPath: root.appendingPathComponent("go\(n)").path) {
                guard Date() < deadline else { XCTFail("No armed gesture"); return }
                Thread.sleep(forTimeInterval: 0.1)
            }
            begin.press(forDuration: 0.075, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.10)
        }
    }
}
