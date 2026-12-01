import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import stylex from "@stylexjs/unplugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import autoprefixer from "autoprefixer";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = path.resolve(projectRoot, "../..");

// Local settings live in the repository's root .env, shared by every app.
// Variables already set in the shell win over the file.
const rootEnvFile = path.join(repoRoot, ".env");
if (existsSync(rootEnvFile)) process.loadEnvFile(rootEnvFile);

const removeStylexDirective = {
  postcssPlugin: "remove-stylex-directive",
  AtRule: {
    stylex: (rule: { remove: () => void }) => rule.remove(),
  },
};

const serverOnlyBoundary = {
  name: "redakt-server-only-boundary",
  enforce: "pre" as const,
  resolveId(source: string, _importer: string | undefined, options: { ssr?: boolean }) {
    if (source !== "server-only") return null;
    if (!options.ssr) {
      throw new Error("A server-only Redakt module entered the client bundle.");
    }
    return "\0redakt-server-only";
  },
  load(id: string) {
    return id === "\0redakt-server-only" ? "export {};" : null;
  },
};

export default defineConfig(({ command }) => ({
  envDir: repoRoot,
  css: {
    postcss: {
      plugins: [removeStylexDirective, autoprefixer()],
    },
  },
  plugins: [
    serverOnlyBoundary,
    stylex.vite({
      aliases: { "@/*": [path.join(projectRoot, "*")] },
      // Vite's production command does not guarantee NODE_ENV is set in every
      // builder. Drive StyleX's mode from Vite itself so a production server
      // never references the development-only virtual stylesheet/runtime.
      dev: command === "serve",
      // The root route always links globals.css. Inject the complete StyleX
      // rule set there instead of a route chunk that the SSR shell may not
      // preload (which would render the login/onboarding flow unstyled).
      cssInjectionTarget: (fileName) => fileName.includes("globals-"),
      enableInlinedConditionalMerge: true,
      treeshakeCompensation: true,
      unstable_moduleResolution: {
        type: "commonJS",
        rootDir: projectRoot,
      },
      useCSSLayers: true,
    }),
    tanstackStart({
      srcDirectory: "src",
    }),
    nitro({
      preset: "cloudflare-module", cloudflare: { deployConfig: true, nodeCompat: true },
    }),
    react(),
  ],
  resolve: {
    tsconfigPaths: true,
    alias: { "isomorphic-dompurify": fileURLToPath(new URL("./shims/dompurify-worker.ts", import.meta.url)) },
  },
  ssr: {},
  server: {
    port: 3010,
    // A phone on the same Wi-Fi reaches `pnpm dev --host` by the Mac's
    // Bonjour name (`<name>.local`), which survives DHCP address changes.
    allowedHosts: [".local"],
  },
}));
