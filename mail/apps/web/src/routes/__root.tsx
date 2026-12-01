import type { QueryClient } from "@tanstack/react-query";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from "@tanstack/react-router";
import { TrackInputModality } from "@/components/ui/input-modality";
import { DisableThemeTransitions } from "@/components/ui/theme-transitions";
import appCss from "../styles/globals.css?url";

const applyThemeBeforePaint = `(function(){try{var match=document.cookie.match(/(?:^|; )redakt_theme=([^;]*)/);var theme=match?decodeURIComponent(match[1]):"system";if(theme==="light"||theme==="dark")document.documentElement.dataset.theme=theme;else delete document.documentElement.dataset.theme}catch(error){}})()`;

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
}>()({
  head: () => ({
    links: [{ rel: "stylesheet", href: appCss }],
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      {
        name: "description",
        content: "A design-first open-source mail provider.",
      },
      { title: "Redakt" },
    ],
  }),
  component: RootDocument,
});

function RootDocument() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: applyThemeBeforePaint }} />
        <HeadContent />
      </head>
      <body>
        <DisableThemeTransitions />
        <TrackInputModality />
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}
