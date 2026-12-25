import XCTest

// The real VT app is already running with its own WebKit and Tauri Pilot.
final class NativeInteractionTests: XCTestCase {
    func testHomeIcons() throws {
        continueAfterFailure = false
        let fm = FileManager.default
        let base = fm.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("VTIcons")
        try fm.createDirectory(at: base, withIntermediateDirectories: true)
        func url(_ name: String) -> URL { base.appendingPathComponent(name) }
        func signal(_ name: String) throws { try Data([1]).write(to: url(name), options: .atomic) }
        let app = XCUIApplication(bundleIdentifier: "com.veridistavern.client")
        let spring = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        func dismissNotice() {
            for target in [spring,app] {
                let dialog = target.alerts.firstMatch
                if dialog.exists {
                    let ok = dialog.buttons["OK"]
                    if ok.exists { ok.tap() }
                    else if dialog.buttons.count == 1 { dialog.buttons.firstMatch.tap() }
                }
            }
        }
        func acceptIconNotice(_ number: Int) throws {
            // On this simulator the icon notice is a system overlay, not always an AXAlert.
            Thread.sleep(forTimeInterval: 2)
            if number == 1 {
                try XCUIScreen.main.screenshot().pngRepresentation.write(to: url("SystemNotice.png"))
            }
            for target in [spring,app] {
                let button = target.buttons["OK"].firstMatch
                if button.waitForExistence(timeout: 3) && button.isHittable {
                    button.tap()
                    return
                }
            }
            // iPhone 17 portrait, OK is centered at (603, 1515) in the 1206 x 2622 screen.
            spring.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.578)).tap()
        }
        if app.state != .runningForeground { app.activate() }
        dismissNotice()
        try signal("ready")
        let deadline = Date().addingTimeInterval(1400)
        var n = 0
        while Date() < deadline {
            if fm.fileExists(atPath: url("done").path) { return }
            if fm.fileExists(atPath: url("notice-\(n)").path) {
                try acceptIconNotice(n)
                Thread.sleep(forTimeInterval: 1)
                try signal("dismissed-\(n)")
                try? fm.removeItem(at: url("notice-\(n)"))
            }
            if fm.fileExists(atPath: url("home-\(n)").path) {
                dismissNotice()
                XCUIDevice.shared.press(.home)
                Thread.sleep(forTimeInterval: 1.5)
                let icon = spring.icons["VeridisTavern"]
                if !icon.exists || !icon.isHittable {
                    spring.swipeLeft()
                    Thread.sleep(forTimeInterval: 1)
                }
                try XCUIScreen.main.screenshot().pngRepresentation.write(to: url("Home-\(n).png"))
                if icon.exists && icon.isHittable {
                    try icon.screenshot().pngRepresentation.write(to: url("Icon-\(n).png"))
                }
                app.activate()
                XCTAssertTrue(app.wait(for: .runningForeground, timeout: 25))
                try signal("back-\(n)")
                n += 1
            }
            Thread.sleep(forTimeInterval: 0.25)
        }
        XCTFail("Timed out waiting for VT icon choices")
    }
}
