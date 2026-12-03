// iOS (Swift, WKWebView). The handler name must be exactly "vip".
final class VipViewController: UIViewController, WKScriptMessageHandler {
    private var web: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "vip")
        web = WKWebView(frame: view.bounds, configuration: config)
        view.addSubview(web)
        web.load(URLRequest(url: vipURL))
    }

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let msg = message.body as? [String: Any], let id = msg["id"] as? String, let method = msg["method"] as? String else { return }
        switch method {
        case "getSession": api.vipMe { self.reply(id, $0) }                               // GET /vip/me
        case "purchase":
            let level = (msg["payload"] as? [String: Any])?["level"] as? Int ?? 0
            api.purchaseVip(level: level) { self.reply(id, $0) }                           // POST /vip/purchase
        case "close": dismiss(animated: true)
        case "openRecharge": present(RechargeViewController(), animated: true)
        default: break
        }
    }

    private func reply(_ id: String, _ data: [String: Any]) {
        let envelope: [String: Any] = ["id": id, "ok": true, "data": data]
        guard let json = try? JSONSerialization.data(withJSONObject: envelope), let text = String(data: json, encoding: .utf8) else { return }
        DispatchQueue.main.async { self.web.evaluateJavaScript("window.__vipBridgeReceive(\(text))") }
    }
}
