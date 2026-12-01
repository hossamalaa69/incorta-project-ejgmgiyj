import { IncortaAuthProvider } from "@incorta/auth/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { Button } from "@incorta/ui/components/button";
import { Toaster } from "@incorta/ui/components/sonner";
import { TooltipProvider } from "@incorta/ui/components/tooltip";
import { DirectionProvider } from "@incorta/ui/components/direction";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { getLanguage } from "../lib/api/preferences.functions";
import { setActiveLang, type Lang } from "../lib/i18n";
import { LangContext } from "../lib/lang-context";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">
          Page not found
        </h2>
        <p className="mt-2 text-sm text-secondary-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          {/* Base UI composes through `render`, not `asChild`. */}
          <Button render={<Link to="/" />} nativeButton={false}>
            Go home
          </Button>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-secondary-foreground">
          Something went wrong on our end. You can try refreshing or head back
          home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => {
              router.invalidate();
              reset();
            }}
          >
            Try again
          </Button>
          <Button
            variant="outline"
            render={<a href="/" />}
            nativeButton={false}
          >
            Go home
          </Button>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    head: () => ({
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: "Noir Cafe Analytics" },
        { name: "description", content: "A TanStack Start application." },
        { property: "og:title", content: "Noir Cafe Analytics" },
        {
          property: "og:description",
          content: "A TanStack Start application.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
      links: [
        {
          rel: "stylesheet",
          href: appCss,
        },
      ],
    }),
    // The user's saved language, read once per page load so the server renders
    // the right language and direction from the first byte.
    loader: () => getLanguage(),
    staleTime: Infinity,
    shouldReload: false,
    shellComponent: RootShell,
    component: RootComponent,
    notFoundComponent: NotFoundComponent,
    errorComponent: ErrorComponent,
  },
);

function RootShell({ children }: { children: ReactNode }) {
  const saved = useRouterState({
    select: (s) => (s.matches.find((m) => m.routeId === "__root__")?.loaderData as Lang | undefined) ?? "en",
  });
  const [lang, setLang] = useState<Lang>(saved);
  // Formatters and t() read the active language during render.
  setActiveLang(lang);
  const dir = lang === "ar" ? "rtl" : "ltr";
  const ctx = useMemo(() => ({ lang, setLang }), [lang]);
  useEffect(() => {
    document.title = lang === "ar" ? "تحليلات نوار كافيه" : "Noir Cafe Analytics";
  }, [lang]);

  return (
    // suppressHydrationWarning covers each element's OWN attributes only:
    // browser extensions (Grammarly, LastPass, dark-mode…) stamp attributes
    // onto <html>/<body> before React hydrates, which would otherwise log a
    // hydration-mismatch error on every load for every user with such an
    // extension. Mismatches deeper in the tree still warn — this does not
    // mask real hydration bugs in app code.
    <html lang={lang} dir={dir} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        <LangContext value={ctx}>
          <DirectionProvider direction={dir}>{children}</DirectionProvider>
        </LangContext>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    // Incorta auth context: every route can read the signed-in user via
    // useUser()/useAuth() from @incorta/auth/react. The actual access gate
    // is server-side (src/server.ts) — keep this provider mounted.
    <IncortaAuthProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <Outlet />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </IncortaAuthProvider>
  );
}
