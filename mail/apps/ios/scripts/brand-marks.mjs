// Sender logos for the sample mailboxes, as vector assets: real brands come
// from svgl.app, the fictional ones are drawn here.
// Run: node scripts/brand-marks.mjs  (from apps/ios)
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";

const out = path.join(import.meta.dirname, "..", "Redakt", "Resources", "Assets.xcassets", "Brands");

const W = "#ffffff";
const stroke = (d, width = 3, color = W) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d, color = W) => `<path d="${d}" fill="${color}"/>`;
const circle = (cx, cy, r, color = W) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>`;
const rect = (x, y, w, h, r = 2, color = W) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color}"/>`;

/** Real brands: svgl title → asset id. The logo sits on a white disc. */
const svgl = {
  GitHub: "github",
  Google: "google",
  Linear: "linear",
  Figma: "figma",
  Railway: "railway",
  Cloudflare: "cloudflare",
  Airbnb: "airbnb",
  Spotify: "spotify",
  "Cal.com": "cal",
  Stripe: "stripe",
  Dribbble: "dribbble",
  Framer: "framer",
  Uber: "uber",
};

/** Fictional brands: id → [background, marks] in a 40×40 circle. */
const drawn = {
  redakt: ["#111111", circle(20, 20, 6.5, "#f25a1f")],
  "redakt-calendar": ["#2563eb", rect(11, 12, 18, 17, 3) + rect(11, 12, 18, 5, 2, "rgba(37,99,235,0.45)") + circle(16, 23, 1.6, "#2563eb") + circle(20, 23, 1.6, "#2563eb") + circle(24, 23, 1.6, "#2563eb")],
  summit: ["#e11d48", stroke("M11 14h18v13H11z") + stroke("M11 15l9 7 9-7")],
  yubico: ["#84cc16", stroke("M20 11.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z", 3, "#0f172a") + circle(20, 20, 2.6, "#0f172a")],
  readinglist: ["#b45309", rect(11, 13, 18, 3, 1.5) + rect(11, 19, 13, 3, 1.5) + rect(11, 25, 16, 3, 1.5)],
  finance: ["#1d4ed8", rect(11, 21, 4, 8, 1) + rect(18, 15, 4, 14, 1) + rect(25, 11, 4, 18, 1)],
  northline: ["#334155", stroke("M13 28V12l14 16V12", 3.4)],
  define: ["#0f172a", rect(13, 11, 3, 18, 1.5) + rect(18, 26, 10, 3, 1.5)],
  atlas: ["#0369a1", fill("M31 20l-9-2.5V11l-3-1.5v8L9 20v2.5l10-1.5v5l-3 2v2l4.5-1 4.5 1v-2l-3-2v-5l10 1.5z")],
  casaaurora: ["#c2410c", fill("M20 10l10 8v11H10V18z") + rect(17, 22, 6, 7, 1, "#c2410c")],
  library: ["#7c3aed", stroke("M20 13c-2-1.5-5-2-9-2v16c4 0 7 .5 9 2 2-1.5 5-2 9-2V11c-4 0-7 .5-9 2z") + stroke("M20 13v16", 2)],
  dense: ["#111111", [12, 20, 28].flatMap((x) => [12, 20, 28].map((y) => circle(x, y, 2.3))).join("")],
  objecthouse: ["#111111", stroke("M20 10l9 5v10l-9 5-9-5V15z") + stroke("M11 15l9 5 9-5M20 20v10", 2.4)],
  growthmail: ["#16a34a", fill("M20 10l8 9h-5v11h-6V19h-5z")],
  bellstreet: ["#475569", rect(12, 12, 16, 17, 1.5) + rect(15, 15, 3, 3, .6, "#475569") + rect(22, 15, 3, 3, .6, "#475569") + rect(15, 21, 3, 3, .6, "#475569") + rect(22, 21, 3, 3, .6, "#475569")],
  ledger: ["#ff5a5f", rect(11, 22, 18, 5, 2.5) + rect(13, 15.5, 14, 5, 2.5) + rect(15, 9, 10, 5, 2.5)],
  skylane: ["#0f4c81", fill("M31 20l-9-2.5V11l-3-1.5v8L9 20v2.5l10-1.5v5l-3 2v2l4.5-1 4.5 1v-2l-3-2v-5l10 1.5z")],
  norrland: ["#0058a3", `<ellipse cx="20" cy="20" rx="12" ry="7" fill="#ffcd00"/>` + `<ellipse cx="20" cy="20" rx="7" ry="3.5" fill="#0058a3"/>`],
  wardrobe: ["#09b1ba", stroke("M20 13a2.5 2.5 0 1 1 2.5 2.5c-1.4 0-2.5 1-2.5 2.4v1L9.5 25.5V28h21v-2.5L20 19")],
  volt: ["#7c3aed", fill("M22 9l-10 13h7l-1 9 10-13h-7z")],
  hackney: ["#1f7a4d", fill("M20 10l9 3v7c0 5-4 9-9 11-5-2-9-6-9-11v-7z") + fill("M20 14l5.5 1.8v4.7c0 3-2.2 5.6-5.5 7-3.3-1.4-5.5-4-5.5-7v-4.7z", "#1f7a4d")],
  dental: ["#0d9488", fill("M14.5 10c-3 0-5 2.5-5 6 0 2 1 3.5 1.5 5 .8 2.5 1 6 2.5 9 .5 1 1.7 1 2 0 .5-2 .7-5.5 2.5-5.5s2 3.5 2.5 5.5c.3 1 1.5 1 2 0 1.5-3 1.7-6.5 2.5-9 .5-1.5 1.5-3 1.5-5 0-3.5-2-6-5-6-2 0-3 1-3.5 1s-1.5-1-3.5-1z")],
  runners: ["#16a34a", stroke("M12 12l7 8-7 8M21 12l7 8-7 8", 3.4)],
  slowsundays: ["#8b5e34", circle(20, 20, 6) + stroke("M20 8v3M20 29v3M8 20h3M29 20h3M11.5 11.5l2.1 2.1M26.4 26.4l2.1 2.1M11.5 28.5l2.1-2.1M26.4 13.6l2.1-2.1", 2.4)],
  lingo: ["#58cc02", fill("M11 13a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-7l-6 5v-5h-2a3 3 0 0 1-3-3z") + circle(16, 17.5, 1.5, "#58cc02") + circle(20, 17.5, 1.5, "#58cc02") + circle(24, 17.5, 1.5, "#58cc02")],
  backers: ["#05ce78", fill("M20 9l9 10h-5.5v12h-7V19H11z")],
  tickets: ["#f05537", fill("M10 14a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v3.5a2.5 2.5 0 0 0 0 5V26a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2v-3.5a2.5 2.5 0 0 0 0-5z") + stroke("M24 13v14", 1.6, "#f05537")],
  pace: ["#fc4c02", fill("M10 12l6 8-6 8h5l6-8-6-8zM19 12l6 8-6 8h5l6-8-6-8z")],
  printworks: ["#d946ef", rect(10, 12, 20, 16, 3) + fill("M12 26l5-6 4 4 3-3 4 5z", "#d946ef") + circle(24, 17, 2, "#d946ef")],
  hearth: ["#b91c1c", fill("M20 9c1 4 6 6 6 12a6 6 0 0 1-12 0c0-2 .8-3.6 2-5 .3 1.6 1.2 2.6 2.5 3 0-4 .5-7 1.5-10z")],
  surgery: ["#005eb8", rect(17, 10, 6, 20, 1.5) + rect(10, 17, 20, 6, 1.5)],
  aurora: ["#7c2d12", stroke("M13 11h11a3 3 0 0 1 3 3v16H16a3 3 0 0 1-3-3z") + stroke("M13 27a3 3 0 0 1 3-3h11", 2.4)],
  ground: ["#3f2a1d", fill("M11 15h14v8a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6z") + stroke("M25 17h2.5a3 3 0 0 1 0 6H25", 2.4) + stroke("M15 9.5c-1 1.5 1 2.5 0 4M19 9.5c-1 1.5 1 2.5 0 4", 1.8)],
  hmrc: ["#008476", fill("M11 27h18v3H11zM11 14l4.5 4L20 11l4.5 7 4.5-4-1.5 11h-15z")],
  royalmail: ["#e30613", stroke("M11 14h18v13H11z", 2.6) + stroke("M11 15l9 7 9-7", 2.6)],
  typewell: ["#111111", fill("M12 23c0-4 2-7 6-9l1 1.6c-2 1-3.2 2.4-3.6 4 .3-.1.7-.2 1.1-.2 1.9 0 3.3 1.4 3.3 3.3S18.4 26 16.5 26 12 24.7 12 23zM22 23c0-4 2-7 6-9l1 1.6c-2 1-3.2 2.4-3.6 4 .3-.1.7-.2 1.1-.2 1.9 0 3.3 1.4 3.3 3.3S28.4 26 26.5 26 22 24.7 22 23z")],
  signwell: ["#2563eb", stroke("M11 21l6 6 12-13", 3.8)],
};

/** Who gets which mark. Exact addresses win over domains. */
const registry = {
  emails: {
    "hello@redakt.dev": "redakt",
    "ops@redakt.dev": "redakt",
    "status@redakt.dev": "redakt",
    "calendar@redakt.local": "redakt-calendar",
    "billing@northline.studio": "northline",
    "finance@meridian.work": "finance",
    "management@bellstreet.example": "bellstreet",
  },
  domains: {
    "github.com": "github",
    "accounts.google.com": "google",
    "google.com": "google",
    "linear.app": "linear",
    "figma.com": "figma",
    "railway.com": "railway",
    "notify.cloudflare.com": "cloudflare",
    "cloudflare.com": "cloudflare",
    "airbnb.com": "airbnb",
    "spotify.com": "spotify",
    "cal.com": "cal",
    "stripe.com": "stripe",
    "dribbble.com": "dribbble",
    "framer.com": "framer",
    "uber.com": "uber",
    "deliverability-summit.example": "summit",
    "yubico.example": "yubico",
    "readinglist.example": "readinglist",
    "define.app": "define",
    "atlas-air.example": "atlas",
    "casaaurora.example": "casaaurora",
    "citylibrary.example": "library",
    "densediscovery.example": "dense",
    "objecthouse.example": "objecthouse",
    "growthmail.invalid": "growthmail",
    "ledger-bank.example": "ledger",
    "skylane.example": "skylane",
    "norrland.example": "norrland",
    "wardrobe.example": "wardrobe",
    "volt.example": "volt",
    "hackney.example": "hackney",
    "bellstreetdental.example": "dental",
    "bellstreetrunners.example": "runners",
    "slowsundays.example": "slowsundays",
    "lingo.example": "lingo",
    "backers.example": "backers",
    "tickets.example": "tickets",
    "pace.example": "pace",
    "printworks.example": "printworks",
    "hearth.example": "hearth",
    "bellstreetsurgery.example": "surgery",
    "aurorabooks.example": "aurora",
    "groundcoffee.example": "ground",
    "hmrc.example": "hmrc",
    "rm-redelivery.invalid": "royalmail",
    "typewell.example": "typewell",
    "signwell.example": "signwell",
  },
};

const unsupported = /<(style|filter|mask|clipPath|image|foreignObject|text|use|symbol)\b/i;

/** Places a fetched logo on a white disc, scaled to fit 22pt of the 40. */
function onDisc(svg) {
  const root = svg.match(/<svg\b[^>]*>/i)?.[0] ?? "";
  const inner = svg.replace(/^[\s\S]*?<svg\b[^>]*>/i, "").replace(/<\/svg>\s*$/i, "");
  const viewBox = root.match(/viewBox="([^"]+)"/i)?.[1]?.split(/[\s,]+/).map(Number);
  const width = Number(root.match(/\bwidth="([\d.]+)/i)?.[1]);
  const height = Number(root.match(/\bheight="([\d.]+)/i)?.[1]);
  const [vx, vy, vw, vh] = viewBox ?? [0, 0, width, height];
  if (!(vw > 0 && vh > 0)) throw new Error("no size");
  const scale = 22 / Math.max(vw, vh);
  const tx = 20 - (vx + vw / 2) * scale;
  const ty = 20 - (vy + vh / 2) * scale;
  return `${circle(20, 20, 20, "#ffffff")}<g transform="translate(${tx.toFixed(3)} ${ty.toFixed(3)}) scale(${scale.toFixed(4)})">${inner}</g>`;
}

/** Drops rectangular clip wrappers that only exist because of an export. */
function simplify(svg) {
  return svg
    .replace(/<defs>\s*(<clipPath[\s\S]*?<\/clipPath>\s*)+<\/defs>/gi, "")
    .replace(/\s+clip-path="url\(#[^)]+\)"/gi, "");
}

/** Logos svgl only ships in a form asset catalogs cannot render. */
const manual = {
  google: `<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`,
};

const index = await (await fetch("https://api.svgl.app")).json();
const marks = { ...drawn };
for (const [title, id] of Object.entries(svgl)) {
  if (manual[id]) {
    marks[id] = ["#ffffff", onDisc(manual[id])];
    continue;
  }
  const entry = index.find((item) => item.title === title);
  if (!entry) throw new Error(`svgl has no ${title}`);
  const url = typeof entry.route === "string" ? entry.route : entry.route.light;
  const svg = simplify(await (await fetch(url)).text());
  if (unsupported.test(svg)) {
    throw new Error(`${title} uses ${svg.match(unsupported)[1]}; draw it in \`manual\` instead`);
  }
  marks[id] = ["#ffffff", onDisc(svg)];
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "Contents.json"), JSON.stringify({ info: { author: "xcode", version: 1 } }, null, 2));
for (const [id, [background, inner]] of Object.entries(marks)) {
  const dir = path.join(out, `brand-${id}.imageset`);
  mkdirSync(dir);
  const disc = id in drawn ? circle(20, 20, 20, background) : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">${disc}${inner}</svg>\n`;
  writeFileSync(path.join(dir, `brand-${id}.svg`), svg);
  writeFileSync(
    path.join(dir, "Contents.json"),
    JSON.stringify(
      {
        images: [{ filename: `brand-${id}.svg`, idiom: "universal" }],
        info: { author: "xcode", version: 1 },
        properties: { "preserves-vector-representation": true },
      },
      null,
      2,
    ) + "\n",
  );
}

const missing = [...Object.values(registry.emails), ...Object.values(registry.domains)].filter((id) => !(id in marks));
if (missing.length) throw new Error(`registry names marks that were not written: ${[...new Set(missing)].join(", ")}`);

const swift = `import Foundation

/// Which senders show a logo instead of a face. Generated by
/// scripts/brand-marks.mjs together with the vector assets; edit that.
enum BrandMark {
    private static let emails: [String: String] = [
${Object.entries(registry.emails).map(([k, v]) => `        "${k}": "brand-${v}",`).join("\n")}
    ]

    private static let domains: [String: String] = [
${Object.entries(registry.domains).map(([k, v]) => `        "${k}": "brand-${v}",`).join("\n")}
    ]

    /// The asset name for a sender, or nil when it is a person.
    static func asset(for email: String) -> String? {
        let address = email.lowercased()
        if let exact = emails[address] { return exact }
        guard let at = address.lastIndex(of: "@") else { return nil }
        return domains[String(address[address.index(after: at)...])]
    }
}
`;
writeFileSync(path.join(import.meta.dirname, "..", "Redakt", "Design", "BrandMark.swift"), swift);
console.log(`wrote ${Object.keys(marks).length} marks`);
