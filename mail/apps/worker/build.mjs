import { readFile } from "node:fs/promises";
import { builtinModules } from "node:module";
import { build } from "esbuild";

// The shared lib/ code marks server modules with `import "server-only"`. The
// whole worker is server-only, so the marker compiles to nothing.
const serverOnly = {
  name: "server-only",
  setup(builder) {
    builder.onResolve({ filter: /^server-only$/ }, () => ({
      path: "server-only",
      namespace: "empty",
    }));
    builder.onLoad({ filter: /.*/, namespace: "empty" }, () => ({
      contents: "",
      loader: "js",
    }));
  },
};

// @redakt/* workspace packages are TypeScript source, so they are bundled.
// Every other package stays in node_modules: some, like jsdom, read files
// next to their own source and break when bundled.
const externalPackages = {
  name: "external-packages",
  setup(builder) {
    builder.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.path.startsWith("@redakt/") || args.path === "server-only") {
        return undefined;
      }
      return { path: args.path, external: true };
    });
  },
};

const result = await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.mjs",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  tsconfig: "tsconfig.json",
  plugins: [serverOnly, externalPackages],
  sourcemap: true,
  metafile: true,
  logLevel: "info",
});

const builtins = new Set(builtinModules);
function packageName(specifier) {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

const imported = new Set();
for (const output of Object.values(result.metafile.outputs)) {
  for (const entry of output.imports) {
    if (!entry.external || entry.path.startsWith("node:")) continue;
    const name = packageName(entry.path);
    if (!builtins.has(name)) imported.add(name);
  }
}

const worker = JSON.parse(await readFile("package.json", "utf8"));
// Shared code in @redakt/core declares the versions the web app runs with.
const core = JSON.parse(
  await readFile("../../packages/core/package.json", "utf8"),
);
const coreVersions = { ...core.devDependencies, ...core.dependencies };
const problems = [];
for (const name of [...imported].sort()) {
  const declared = worker.dependencies?.[name];
  if (!declared) {
    problems.push(`${name} is imported but missing from worker dependencies.`);
  } else if (coreVersions[name] && coreVersions[name] !== declared) {
    problems.push(
      `${name} is ${declared} in the worker but ${coreVersions[name]} in @redakt/core.`,
    );
  }
}
if (problems.length > 0) {
  console.error(`Worker dependency check failed:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`Worker dependencies ok: ${[...imported].sort().join(", ")}`);
