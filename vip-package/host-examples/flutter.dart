// Flutter (webview_flutter). The channel name must be exactly VipChannel.
late final WebViewController controller = WebViewController()
  ..setJavaScriptMode(JavaScriptMode.unrestricted)
  ..addJavaScriptChannel('VipChannel', onMessageReceived: (message) async {
    final msg = jsonDecode(message.message) as Map<String, dynamic>;
    final id = msg['id'] as String;
    switch (msg['method']) {
      case 'getSession':
        _reply(id, await api.vipMe());                                   // GET /vip/me
      case 'purchase':
        _reply(id, await api.purchaseVip(msg['payload']['level'] as int)); // POST /vip/purchase
      case 'close':
        Navigator.of(context).pop();
      case 'openRecharge':
        Navigator.of(context).pushNamed('/recharge');
    }
  })
  ..loadRequest(Uri.parse(vipUrl));

void _reply(String id, Map<String, dynamic> data) {
  final envelope = jsonEncode({'id': id, 'ok': true, 'data': data});
  controller.runJavaScript('window.__vipBridgeReceive($envelope)');
}
