// Exports only the Hugeicons glyphs the iOS app uses into the asset catalog
// as template SVGs. Run from apps/web so the package resolves:
//   cd apps/web && node ../ios/scripts/export-hugeicons.mjs
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as icons from "@hugeicons/core-free-icons";

const here = path.dirname(fileURLToPath(import.meta.url));
const catalog = path.join(here, "..", "Redakt", "Resources", "Assets.xcassets", "Glyphs");

/** Phone glyphs read a touch heavier than the web's 1.5 at desktop sizes. */
const STROKE = 2.1;
const BADGE_STROKE = 3;

const glyphs = {
  menu: "Menu02Icon",
  inbox: "InboxIcon",
  focus: "ViewIcon",
  search: "Search01Icon",
  compose: "PencilEdit02Icon",
  settings: "Settings02Icon",
  world: "Globe02Icon",
  tag: "Tag01Icon",
  star: "StarIcon",
  archive: "ArchiveIcon",
  trash: "Delete02Icon",
  spam: "SpamIcon",
  unread: "InboxUnreadIcon",
  read: "MailOpen01Icon",
  more: "MoreHorizontalIcon",
  reply: "ReplyIcon",
  "reply-all": "ReplyAllIcon",
  forward: "ArrowTurnForwardIcon",
  attach: "Attachment02Icon",
  check: "Tick02Icon",
  "chevron-down": "ArrowDown01Icon",
  "chevron-right": "ArrowRight01Icon",
  back: "ArrowLeft01Icon",
  close: "Cancel01Icon",
  logout: "Logout02Icon",
  refresh: "Refresh01Icon",
  filter: "FilterHorizontalIcon",
  sort: "Sorting05Icon",
  add: "Add01Icon",
  server: "Database01Icon",
  warning: "Alert02Icon",
  person: "UserIcon",
  appearance: "PaintBrush01Icon",
  send: "SentIcon",
  "arrow-up": "ArrowUp02Icon",
  folder: "Folder01Icon",
  drafts: "FileEditIcon",
  key: "Key01Icon",
  lock: "SquareLock02Icon",
  sparkles: "SparklesIcon",
  photo: "Image01Icon",
  mail: "Mail01Icon",
  phone: "SmartPhone01Icon",
  desktop: "ComputerIcon",
  "clear-circle": "CancelCircleIcon",
  "check-circle": "CheckmarkCircle02Icon",
  pending: "Clock01Icon",
  pencil: "PencilEdit01Icon",
  "external-link": "ArrowUpRight01Icon",
  wand: "MagicWand02Icon",
  shorten: "ArrowShrink02Icon",
  expand: "ArrowExpand01Icon",
  proofread: "CheckmarkBadge02Icon",
  scope: "Target02Icon",
};

/** Collection badge icons, from apps/web/components/mail/collection-icon.tsx. */
const collection = {
  star: "StarIcon", pin: "PinIcon", clock: "Clock01Icon", calendar: "Calendar01Icon", inbox: "InboxIcon",
  mail: "Mail01Icon", archive: "ArchiveIcon", tag: "Tag01Icon", briefcase: "Briefcase02Icon", home: "Home04Icon",
  users: "UserMultiple02Icon", user: "UserIcon", heart: "HeartIcon", cloud: "CloudIcon", code: "CodeIcon",
  globe: "Globe02Icon", shield: "Shield01Icon", key: "Key01Icon", settings: "Settings02Icon", brush: "PaintBrush01Icon",
  camera: "Camera01Icon", chart: "ChartLineIcon", rocket: "RocketIcon", target: "Target02Icon", idea: "Idea01Icon",
  coffee: "Coffee01Icon", music: "MusicNote02Icon", link: "CopyLinkIcon", attachment: "Attachment02Icon", file: "File02Icon",
  task: "Task01Icon", sparkles: "WandSparklesIcon",
};

const kebab = (key) => key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

function render(name, { stroke = STROKE, fill = false } = {}) {
  const data = icons[name];
  if (!data) throw new Error(`Missing Hugeicons export: ${name}`);
  const body = data
    .map(([tag, attrs]) => {
      const out = [];
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "key") continue;
        if (key === "strokeWidth") { out.push(`stroke-width="${stroke}"`); continue; }
        if (key === "fill" && fill) continue;
        out.push(`${kebab(key)}="${value}"`);
      }
      if (fill) out.push(`fill="currentColor"`);
      return `<${tag} ${out.join(" ")}/>`;
    })
    .join("");
  // 18pt intrinsic size: system menus draw the image as-is, and 18 sits next
  // to 17pt text the way a symbol would. Glyph() resizes it everywhere else.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none">${body}</svg>\n`;
}

function write(assetName, svg) {
  const dir = path.join(catalog, `${assetName}.imageset`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${assetName}.svg`), svg);
  writeFileSync(
    path.join(dir, "Contents.json"),
    JSON.stringify(
      {
        images: [{ filename: `${assetName}.svg`, idiom: "universal" }],
        info: { author: "xcode", version: 1 },
        properties: { "preserves-vector-representation": true, "template-rendering-intent": "template" },
      },
      null,
      2,
    ) + "\n",
  );
}

rmSync(catalog, { recursive: true, force: true });
mkdirSync(catalog, { recursive: true });
writeFileSync(path.join(catalog, "Contents.json"), JSON.stringify({ info: { author: "xcode", version: 1 }, properties: { "provides-namespace": false } }, null, 2) + "\n");

const missing = [];
for (const [asset, name] of Object.entries(glyphs)) {
  try { write(`hi-${asset}`, render(name)); } catch { missing.push(name); }
}
try { write("hi-star-fill", render("StarIcon", { fill: true })); } catch { missing.push("StarIcon"); }
for (const [asset, name] of Object.entries(collection)) {
  try {
    write(`hc-${asset}`, render(name));
    write(`hc-${asset}-badge`, render(name, { stroke: BADGE_STROKE }));
  } catch { missing.push(name); }
}
if (missing.length) {
  console.error("Missing:", [...new Set(missing)].join(", "));
  process.exit(1);
}
console.log(`Exported ${Object.keys(glyphs).length + 1 + Object.keys(collection).length * 2} glyphs to ${catalog}`);
