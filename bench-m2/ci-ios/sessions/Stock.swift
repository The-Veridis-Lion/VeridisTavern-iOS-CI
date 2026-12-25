import Foundation
import UIKit
import WebKit

// Plain foreground WKWebView for the official server on the same Mac.
// Only the synthetic benchmark from the bundle can write run status.
@main
final class App: UIResponder, UIApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    var window: UIWindow?
    let status = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("stock.json")

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey:Any]? = nil) -> Bool {
        let config = WKWebViewConfiguration()
        let bridge = config.userContentController
        bridge.add(self, name: "progress")
        let url = Bundle.main.url(forResource: "test", withExtension: "js")!
        let script = try! String(contentsOf: url, encoding: .utf8)
        bridge.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        let web = WKWebView(frame: UIScreen.main.bounds, configuration: config)
        web.navigationDelegate = self
        let controller = UIViewController()
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.translatesAutoresizingMaskIntoConstraints = false
        controller.view.addSubview(web)
        let area = controller.view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: area.topAnchor),
            web.bottomAnchor.constraint(equalTo: area.bottomAnchor),
            web.leftAnchor.constraint(equalTo: area.leftAnchor),
            web.rightAnchor.constraint(equalTo: area.rightAnchor)
        ])
        let w = UIWindow(frame: UIScreen.main.bounds)
        w.rootViewController = controller
        window = w
        w.makeKeyAndVisible()
        try? "{\"step\":\"WKWebView\"}".write(to:status, atomically:true, encoding:.utf8)
        web.load(URLRequest(url: URL(string: "http://127.0.0.1:18791/")!))
        return true
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              message.frameInfo.securityOrigin.host == "127.0.0.1",
              let body = message.body as? String, body.utf8.count < 2_000_000 else {return}
        try? body.write(to: status, atomically: true, encoding: .utf8)
    }
    func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        try? "{\"step\":\"load\",\"error\":\"navigation \((error as NSError).code)\"}".write(to:status, atomically:true, encoding:.utf8)
    }
}
