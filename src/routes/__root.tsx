import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { AppShell } from "@/components/app/AppShell";
import { AndroidToaster } from "@/components/app/toast";
import { AuthBridge } from '@/components/app/session';
import { CloudBridge } from '@/components/app/cloud';
import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  useEffect(() => {
    console.error("[App] route rendering failed; keeping the current route for recovery", error);
  }, [error]);

  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-background px-5" dir="rtl">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 text-center shadow-lg">
        <h2 className="text-lg font-black text-foreground">تعذر فتح هذه الصفحة</h2>
        <p className="mt-2 break-words text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "حدث خطأ غير متوقع أثناء تحميل الصفحة"}
        </p>
        <button type="button" onClick={() => reset()} className="mt-4 w-full rounded-full bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">
          إعادة المحاولة
        </button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" },
      { name: "theme-color", content: "#07122d" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { title: "الوحدة العربية - غرف دردشة صوتية" },
      { name: "description", content: "الوحدة العربية: غرف دردشة صوتية عربية وهدايا وغرفتك الخاصة" },
      { name: "author", content: "الوحدة العربية" },
      { property: "og:title", content: "الوحدة العربية" },
      { property: "og:description", content: "الوحدة العربية: غرف دردشة صوتية عربية وهدايا وغرفتك الخاصة" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
          ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Playfair+Display:ital,wght@1,700&display=swap" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  // Keep uploaded Storage assets in the browser's persistent cache. Signed URLs
  // may rotate, but the service worker keys files by bucket + object path so the
  // same image/frame/gift is reused instantly on later visits.
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "https:" && window.location.hostname !== "localhost") return;
    let active = true;
    void navigator.serviceWorker.register("/asset-cache-sw.js", { scope: "/", updateViaCache: "none" })
      .then(registration => {
        if (!active) return;
        void registration.update().catch(() => undefined);
      })
      .catch(error => console.warn("[assets] persistent cache worker registration failed:", error));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const block = (event: Event) => event.preventDefault();
    const blockKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && ["c", "x", "a", "u", "s"].includes(event.key.toLowerCase())) {
        event.preventDefault();
      }
    };
    document.addEventListener("copy", block);
    document.addEventListener("cut", block);
    document.addEventListener("contextmenu", block, { capture: true });
    document.addEventListener("selectstart", block);
    document.addEventListener("dragstart", block);
    document.addEventListener("keydown", blockKey);
    return () => {
      document.removeEventListener("copy", block);
      document.removeEventListener("cut", block);
      document.removeEventListener("contextmenu", block, { capture: true });
      document.removeEventListener("selectstart", block);
      document.removeEventListener("dragstart", block);
      document.removeEventListener("keydown", blockKey);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthBridge/><CloudBridge/>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <AppShell>
        <Outlet />
      </AppShell>
      <AndroidToaster />
    </QueryClientProvider>
  );
}
