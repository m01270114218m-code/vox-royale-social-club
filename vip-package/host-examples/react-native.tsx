// React Native (react-native-webview). window.ReactNativeWebView is provided automatically.
export function VipScreen({ navigation }) {
  const web = useRef<WebView>(null);
  const reply = (id: string, data: unknown) =>
    web.current?.injectJavaScript(`window.__vipBridgeReceive(${JSON.stringify({ id, ok: true, data })}); true;`);

  return (
    <WebView
      ref={web}
      source={{ uri: VIP_URL }}
      onMessage={async (event) => {
        const msg = JSON.parse(event.nativeEvent.data);
        if (msg.method === "getSession") reply(msg.id, await api.vipMe());                       // GET /vip/me
        if (msg.method === "purchase") reply(msg.id, await api.purchaseVip(msg.payload.level));  // POST /vip/purchase
        if (msg.method === "close") navigation.goBack();
        if (msg.method === "openRecharge") navigation.navigate("Recharge");
      }}
    />
  );
}
