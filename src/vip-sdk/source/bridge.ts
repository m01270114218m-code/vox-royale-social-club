// Message bridge between this screen and the native app that embeds it in a WebView.
// Browser-only: call from effects and event handlers, never during render.
//
// Web -> host:  JSON string  {"id": "<n>", "method": "getSession" | "purchase" | "close" | "openRecharge", "payload": {...}}
// Host -> web:  window.__vipBridgeReceive({"id": "<n>", "ok": true, "data": {...}})   or   {"id", "ok": false, "error": "..."}

export type HostKind = "android" | "ios" | "flutter" | "react-native" | "iframe";
type Poster = { postMessage: (message: string) => void };
type BridgeReply = { id?: unknown; ok?: unknown; data?: unknown; error?: unknown };

type HostWindow = Window & {
  AndroidVip?: Poster;
  VipChannel?: Poster;
  ReactNativeWebView?: Poster;
  webkit?: { messageHandlers?: { vip?: { postMessage: (message: unknown) => void } } };
  __vipBridgeReceive?: (reply: BridgeReply | string) => void;
};

const REQUEST_TIMEOUT_MS = 15_000;
const pending = new Map<string, { resolve: (data: unknown) => void; reject: (error: Error) => void }>();
let sequence = 0;
let listening = false;

function hostWindow(): HostWindow { return window as HostWindow; }

export function detectHost(): HostKind | null {
  const w = hostWindow();
  if (w.AndroidVip) return "android";
  if (w.webkit?.messageHandlers?.vip) return "ios";
  if (w.VipChannel) return "flutter";
  if (w.ReactNativeWebView) return "react-native";
  if (w.parent !== w && new URLSearchParams(w.location.search).get("host") === "iframe") return "iframe";
  return null;
}

function receive(raw: BridgeReply | string) {
  let reply: BridgeReply;
  try { reply = typeof raw === "string" ? (JSON.parse(raw) as BridgeReply) : raw; } catch { return; }
  if (!reply || typeof reply.id !== "string") return;
  const waiter = pending.get(reply.id);
  if (!waiter) return;
  pending.delete(reply.id);
  if (reply.ok === true) waiter.resolve(reply.data);
  else waiter.reject(new Error(typeof reply.error === "string" ? reply.error : "host_error"));
}

function listen() {
  if (listening) return;
  listening = true;
  const w = hostWindow();
  w.__vipBridgeReceive = receive;
  // iframe hosts and React Native answer with postMessage instead of calling the function.
  w.addEventListener("message", (event: MessageEvent) => {
    const data: unknown = event.data;
    if (typeof data === "string" || (typeof data === "object" && data !== null)) receive(data as BridgeReply | string);
  });
}

function post(host: HostKind, message: { id: string; method: string; payload: unknown }) {
  const w = hostWindow();
  const json = JSON.stringify(message);
  if (host === "android") w.AndroidVip?.postMessage(json);
  else if (host === "ios") w.webkit?.messageHandlers?.vip?.postMessage(message);
  else if (host === "flutter") w.VipChannel?.postMessage(json);
  else if (host === "react-native") w.ReactNativeWebView?.postMessage(json);
  else w.parent.postMessage(json, "*");
}

/** Send a request to the host app and wait for its reply. */
export function hostRequest(host: HostKind, method: string, payload: unknown = {}): Promise<unknown> {
  listen();
  sequence += 1;
  const id = String(sequence);
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => { pending.delete(id); reject(new Error("host_timeout")); }, REQUEST_TIMEOUT_MS);
    pending.set(id, {
      resolve: (data) => { window.clearTimeout(timer); resolve(data); },
      reject: (error) => { window.clearTimeout(timer); reject(error); },
    });
    post(host, { id, method, payload });
  });
}

/** Fire-and-forget notification to the host app (no reply expected). */
export function hostNotify(host: HostKind, method: string, payload: unknown = {}) {
  sequence += 1;
  post(host, { id: String(sequence), method, payload });
}
