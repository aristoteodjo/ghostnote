import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

// Set by Vercel at build time, follows a custom domain once there is one.
const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const host = domain ? `https://${domain}` : "http://localhost:1471";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  define: { __SITE_URL__: JSON.stringify(host) },
  plugins: [
    nitro(),
    tailwindcss(),
    tanstackStart({
      prerender: {
        enabled: true,
        crawlLinks: true,
        autoSubfolderIndex: false,
        // Links to files, such as the DMG, are not pages.
        filter: (page) => !/\.[a-z0-9]+$/i.test(page.path),
      },
      pages: [
        { path: "/", sitemap: { priority: 1, changefreq: "monthly" } },
        { path: "/404", sitemap: { exclude: true } },
        { path: "/mentions-legales", sitemap: { exclude: true } },
        { path: "/cgu", sitemap: { exclude: true } },
      ],
      sitemap: { enabled: true, host },
    }),
    viteReact(),
  ],
});
