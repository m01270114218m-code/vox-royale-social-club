// Android (Kotlin). Open VIP_URL in a WebView and answer the screen's requests.
class VipActivity : AppCompatActivity() {
    private lateinit var web: WebView

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        web = WebView(this).also { setContentView(it) }
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.addJavascriptInterface(Bridge(), "AndroidVip")   // the name must be exactly AndroidVip
        web.loadUrl(VIP_URL)                                 // only ever load your own VIP URL here
    }

    inner class Bridge {
        @JavascriptInterface
        fun postMessage(json: String) {
            val msg = JSONObject(json)
            val id = msg.getString("id")
            when (msg.getString("method")) {
                "getSession" -> api.getVipMe { me -> reply(id, me) }                       // GET /vip/me
                "purchase" -> api.purchaseVip(msg.getJSONObject("payload").getInt("level")) { r -> reply(id, r) } // POST /vip/purchase
                "close" -> runOnUiThread { finish() }
                "openRecharge" -> runOnUiThread { startActivity(Intent(this@VipActivity, RechargeActivity::class.java)) }
            }
        }
    }

    // `data` is the server's JSON object, passed through unchanged.
    private fun reply(id: String, data: JSONObject) {
        val envelope = JSONObject().put("id", id).put("ok", true).put("data", data)
        runOnUiThread { web.evaluateJavascript("window.__vipBridgeReceive($envelope)", null) }
    }
}
