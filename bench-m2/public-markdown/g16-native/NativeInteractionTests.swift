import XCTest

// XCTest's own Documents directory is the only coordination surface.
// The already-running G3 process, its documents and its launch arguments
// are owned exclusively by the synthetic replay, never by this test.
final class NativeInteractionTests: XCTestCase {
    func testDragDuringStream() throws {
        let fm = FileManager.default
        let dir = fm.urls(for: .documentDirectory, in: .userDomainMask)[0]
        try fm.createDirectory(at: dir, withIntermediateDirectories: true, attributes: nil)
        let go = dir.appendingPathComponent("g16-go")
        let stop = dir.appendingPathComponent("g16-stop")
        let result = dir.appendingPathComponent("g16-touches.json")
        let ready = dir.appendingPathComponent("g16-ready")
        func ms() -> Int64 { Int64((Date().timeIntervalSince1970 * 1000).rounded()) }
        for f in [go, stop, result] where fm.fileExists(atPath: f.path) {
            try fm.removeItem(at: f)
        }
        var rows = [[Int64]]()
        try JSONEncoder().encode(rows).write(to: result, options: .atomic)
        try Data(String(ms()).utf8).write(to: ready, options: .atomic)
        let deadline = ProcessInfo.processInfo.systemUptime + 360
        while !fm.fileExists(atPath: go.path) {
            if fm.fileExists(atPath: stop.path) { return }
            guard ProcessInfo.processInfo.systemUptime < deadline else { XCTFail("1"); return }
            Thread.sleep(forTimeInterval: 0.025)
        }
        let origin = ProcessInfo.processInfo.systemUptime
        let app = XCUIApplication(bundleIdentifier: "com.tauritavern.client")
        guard app.state == .runningForeground else { XCTFail("2"); return }
        let begin = app.coordinate(withNormalizedOffset: CGVector(dx: 0.47, dy: 0.24))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.47, dy: 0.62))
        // Absolute deadlines keep command overhead from accumulating between drags.
        for (i, offset) in [1.0, 4.5, 8.0, 11.5].enumerated() {
            let remaining = origin + offset - ProcessInfo.processInfo.systemUptime
            if remaining > 0 { Thread.sleep(forTimeInterval: remaining) }
            if fm.fileExists(atPath: stop.path) || ProcessInfo.processInfo.systemUptime - origin > 15.5 { break }
            let sent = ms()
            begin.press(forDuration: 0.075, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.10)
            rows.append([Int64(i), sent, ms()])
            try JSONEncoder().encode(rows).write(to: result, options: .atomic)
        }
        // Keep Documents available until the host has copied the receipt.
        while !fm.fileExists(atPath: stop.path) && ProcessInfo.processInfo.systemUptime - origin < 240 {
            Thread.sleep(forTimeInterval: 0.25)
        }
    }
}
