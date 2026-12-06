import { useEffect, useSyncExternalStore } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";

import { supabase } from '@/integrations/supabase/client';

type NativeGoogleAuthPlugin = {
  signIn(options: { webClientId: string }): Promise<{ idToken: string; nonce: string }>;
};

// Implemented in mobile/android as a Capacitor plugin using Android Credential Manager.
const NativeGoogleAuth = registerPlugin<NativeGoogleAuthPlugin>("NativeGoogleAuth");



/* ---------- Supabase-backed authentication ---------- */
export type Auth = { method: "google" | "facebook" | "phone" | "email" | "lovable"; phone?: string; at: string; userId?: string } | null;
const AKEY = "frost-auth-v1";
let auth: Auth = null;
let authLoaded = false;
const aSubs = new Set<() => void>();
// Serialize logout before the next Google exchange so a delayed SIGNED_OUT
// cannot immediately erase a newly selected Google account session.
let pendingSignOut: Promise<void> = Promise.resolve();
function readAuth(): Auth | undefined {
  return authLoaded ? auth : undefined;
}
export async function signIn(a: NonNullable<Auth>) {
  if (a.method === "facebook") {
    const redirectTo = Capacitor.isNativePlatform() || Capacitor.getPlatform() === "android"
      ? "com.sadachat.app://login-callback"
      : window.location.origin;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "facebook",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error) throw error;
    if (!data.url) throw new Error("Facebook OAuth URL was not returned");
    if (Capacitor.isNativePlatform() || Capacitor.getPlatform() === "android") {
      await Browser.open({ url: data.url });
      return;
    }
    window.location.assign(data.url);
    return;
  }

  if (a.method === "google") {
    try {
      const nativePlatform = Capacitor.isNativePlatform() || Capacitor.getPlatform() === "android";
      const androidDevice = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

      // The installed Capacitor app uses the registered deep-link callback.
      // A standalone Android browser is not the installed app and must open it.
      if (androidDevice && !nativePlatform) {
        throw new Error("افتح تطبيق صدى شات المثبّت على الهاتف لتسجيل الدخول بحساب Google مباشرة.");
      }

      if (nativePlatform) {
        // APK sign-in stays inside Android: Credential Manager displays the
        // native Google account chooser and returns an ID token directly.
        // No Chrome tab, browser OAuth redirect, or deep-link callback is used.
        await pendingSignOut;
        const webClientId = import.meta.env["VITE_GOOGLE_WEB_CLIENT_ID"];
        if (!webClientId) {
          throw new Error("تسجيل Google غير مُعدّ: أضف VITE_GOOGLE_WEB_CLIENT_ID إلى إعدادات بناء APK.");
        }
        const credential = await NativeGoogleAuth.signIn({ webClientId });
        if (!credential.idToken || !credential.nonce) {
          throw new Error("لم يتم استلام بيانات حساب Google بشكل صحيح.");
        }
        const { error } = await supabase.auth.signInWithIdToken({
          provider: "google",
          token: credential.idToken,
          nonce: credential.nonce,
        });
        if (error) throw error;
        return;
      }

      // Browser sign-in uses the real Supabase Google provider (never a local mock).
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (error) throw error;
      return;
    } catch (error) {
      console.error("[Auth] Google sign-in failed", error);
      throw error;
    }
  }

  // Preserve existing non-Google flows.
  auth = a;
  authLoaded = true;
  try { localStorage.setItem(AKEY, JSON.stringify(a)); } catch { /* ignore */ }
  aSubs.forEach((s) => s());
}
export function signOut(): Promise<void> {
  // Clear this app session only (not the user's other devices). Keep the promise
  // so a fast re-login cannot race a still-running SIGNED_OUT event.
  auth = null;
  authLoaded = true;
  try { localStorage.removeItem(AKEY); } catch { /* ignore */ }
  aSubs.forEach((s) => s());

  pendingSignOut = supabase.auth.signOut({ scope: "local" }).then(({ error }) => {
    if (error) {
      console.error("[Auth] Supabase sign-out failed", error);
      throw error;
    }
  }).then(async () => {
  }).catch((error) => {
    console.error("[Auth] Supabase sign-out failed", error);
  });
  return pendingSignOut;
}
/** `undefined` while rendering on the server / before hydration. */
export function useAuth(): Auth | undefined {
  return useSyncExternalStore((cb) => { aSubs.add(cb); return () => aSubs.delete(cb); }, readAuth, () => undefined);
}
export function AuthBridge() {
  useEffect(() => {
    let revision = 0;
    let urlListener: { remove: () => Promise<void> } | undefined;

    const handleOAuthCallback = async (url: string) => {
      if (!url.startsWith("com.sadachat.app://login-callback")) return;
      await Browser.close().catch(() => undefined);
      const parsed = new URL(url);
      const code = parsed.searchParams.get("code");
      if (!code) return;
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        localStorage.removeItem("vox-google-link-email-v1");
        console.error("[auth] OAuth callback exchange failed", error);
        return;
      }
      // A linked Google identity must use the same verified email as the existing account.
      const linkMarker = localStorage.getItem("vox-google-link-email-v1");
      if (linkMarker) {
        localStorage.removeItem("vox-google-link-email-v1");
        try {
          const marker = JSON.parse(linkMarker) as { email?: string; at?: number };
          const expectedEmail = String(marker.email ?? "").trim().toLowerCase();
          if (expectedEmail && Date.now() - Number(marker.at ?? 0) < 10 * 60 * 1000) {
            const { data: userData } = await supabase.auth.getUser();
            const googleIdentity = userData.user?.identities?.find(identity => identity.provider === "google");
            const identityEmail = String((googleIdentity?.identity_data as Record<string, unknown> | undefined)?.["email"] ?? "").trim().toLowerCase();
            if (googleIdentity && identityEmail && identityEmail !== expectedEmail) {
              const { error: unlinkError } = await supabase.auth.unlinkIdentity(googleIdentity);
              console.warn("[auth] Google identity email did not match the signed-in account; link reverted", unlinkError);
            }
          }
        } catch (linkCheckError) {
          console.warn("[auth] Google account email verification could not complete", linkCheckError);
        }
      }
      return;
    };

    const publishSession = (userId: string | undefined) => {
      authLoaded = true;
      auth = userId ? { method: "email", at: new Date().toISOString(), userId } : null;
      aSubs.forEach((s) => s());

      // Supabase's on_auth_user_created trigger creates the profile and wallet
      // atomically. Do not perform a client upsert here: it can violate generated
      // column types and must never overwrite existing account data.
    };

    if (Capacitor.isNativePlatform() || Capacitor.getPlatform() === "android") {
      void App.getLaunchUrl().then((launch) => {
        if (launch?.url) return handleOAuthCallback(launch.url);
        return undefined;
      }).catch((error) => console.warn("[auth] launch URL unavailable", error));
      void App.addListener("appUrlOpen", ({ url }) => handleOAuthCallback(url)).then((listener) => {
        urlListener = listener;
        return undefined;
      });
    }

    // Subscribe before reading storage so a fresh sign-in cannot be overwritten
    // by a slower initial getSession() response.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" ||
          event === "USER_UPDATED" || event === "INITIAL_SESSION" ||
          event === "TOKEN_REFRESHED") {
        revision += 1;
        publishSession(session?.user.id);
      }
      // Enroll the signed-in account's device so later registrations from
      // this device or network are routed to the admin review queue.
      if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && session?.access_token) {
        try {
          const key = "sada-chat-device-v1";
          let deviceId = localStorage.getItem(key);
          if (!deviceId) {
            deviceId = typeof crypto !== "undefined" && "randomUUID" in crypto
              ? crypto.randomUUID()
              : `sada-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
            localStorage.setItem(key, deviceId);
          }
          void supabase.functions.invoke("register-device", {
            body: { deviceId },
          }).then(({ error }) => {
            if (error) console.warn("[auth] device enrollment deferred:", error.message);
          });
        } catch (error) {
          console.warn("[auth] device enrollment unavailable:", error);
        }
      }
    });

    const initialRevision = revision;
    // Never leave the native app on an empty screen if WebView storage or the
    // initial Supabase session restore stalls. Release the login gate after 10s.
    let restoreTimer: ReturnType<typeof setTimeout> | undefined;
    const restoreTimeout = new Promise<never>((_, reject) => {
      restoreTimer = setTimeout(() => reject(new Error("Session restore timed out")), 10_000);
    });
    void Promise.race([supabase.auth.getSession(), restoreTimeout]).then(({ data: sessionData, error }) => {
      if (error) console.warn("[auth] session restore failed:", error.message);
      if (revision === initialRevision) {
        publishSession(sessionData.session?.user.id);
      }
    }).catch((error) => {
      console.warn("[auth] session restore unavailable:", error);
      if (revision === initialRevision) publishSession(undefined);
    }).finally(() => {
      if (restoreTimer) clearTimeout(restoreTimer);
    });

    return () => {
      data.subscription.unsubscribe();
      void urlListener?.remove();
    };
  }, []);
  return null;
}

/* ---------- active (possibly minimized) room ---------- */
let roomId: string | null = null;
const rSubs = new Set<() => void>();
export function setActiveRoom(id: string | null) {
  if (roomId === id) return;
  roomId = id;
  rSubs.forEach((s) => s());
}
export function useActiveRoom(): string | null {
  return useSyncExternalStore((cb) => { rSubs.add(cb); return () => rSubs.delete(cb); }, () => roomId, () => null);
}
