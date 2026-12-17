import { ScrollViewStyleReset } from "expo-router/html";
import type { ReactNode } from "react";

// Expo Router owns the web entry scripts and document metadata injection.
// Keep this document minimal; these tags are not exported by expo-router/html.
export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#0D1117" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <link rel="manifest" href="/app/manifest.json" />
        <link rel="apple-touch-icon" href="/app/pwa-icon.png" />
        <ScrollViewStyleReset />
      </head>
      <body>
        <div id="root">{children}</div>
      </body>
    </html>
  );
}
