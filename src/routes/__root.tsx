import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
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
  const router = useRouter();
  useEffect(() => {
    // Keep the technical exception in diagnostics, never expose a browser-like
    // "page could not be displayed" screen to the user.
    console.error("[App] recoverable route error", error);
    let homeTimer: ReturnType<typeof setTimeout> | undefined;
    const retryTimer = setTimeout(() => {
      router.invalidate();
      reset();
      homeTimer = setTimeout(() => {
        void router.navigate({ to: "/" });
      }, 1800);
    }, 900);
    return () => {
      clearTimeout(retryTimer);
      if (homeTimer) clearTimeout(homeTimer);
    };
  }, [error, reset, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="h-9 w-9 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
        <span className="text-sm font-semibold text-muted-foreground">جارٍ استعادة التطبيق…</span>
        <button
          onClick={() => {
            router.invalidate();
            reset();
            void router.navigate({ to: "/" });
          }}
          className="rounded-md px-4 py-2 text-sm font-semibold text-primary"
        >
          متابعة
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
