// Design ratchet: counts, per rule, how many places break it. Fails if any count goes UP
// compared with tools/design-debt.json. Run: node tools/design-ratchet.mjs [--update]
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const RULES = {
  fontSize: /text-\[\d+(?:\.\d+)?px\]/,
  hexColor: /[a-z][a-z0-9-]*-\[#[0-9a-fA-F]{3,8}\]/,
  arbitraryWidth: /(?<![\w-])(?:w|min-w|max-w)-\[\d+(?:\.\d+)?px\]/,
  rawHeading: /<h[1-3][\s>]/,
  dialogWidth: /<DialogContent[^>]*?className="[^"]*(?:sm:|md:)?max-w-/,
  rawImg: /<img[\s>]/,
  // Colors must come from the named palette in globals.css (or tokens.ts for JS).
  // Tailwind's own palette, plain white/black, and color values written in code all bypass it.
  paletteClass: /(?<![\w-])(?:[a-z]+:)*(?:text|bg|border|ring|fill|stroke|from|to|via|divide|outline|shadow|placeholder|decoration|caret|accent)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/,
  whiteBlack: /(?<![\w-])(?:[a-z-]+:)*(?:text|bg|border|ring|fill|stroke|from|to|via|divide|outline|shadow|placeholder|decoration|caret|accent)-(?:white|black)(?![\w-])/,
  colorValue: /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])|(?<![a-zA-Z])(?:rgba?|hsla?|oklch)\(/,
  // A themed fill hovers only to its own `-hover` colour (lib/design/fills.ts).
  // `hover:bg-action`, `hover:bg-rail-ink/10` or `hover:bg-band-button/90` pick a
  // hover by hand, which is how a green menu item once hovered to grey.
  fillHover: /(?<![\w-])(?:[a-z-]+:)*hover:bg-(?:action|rail(?:-active|-ink|-deep)?|band-button|band|success|warning|danger)(?:\/[\w.\[\]]+)?(?![\w-])/,
  // A status colour hovers to its own colour: red text never gets an amber hover,
  // amber text never a red one. Checked inside one class string.
  toneHover: toneHoverRule(),
};

function toneHoverRule() {
  const tones = ["success", "warning", "danger"];
  const parts = [];
  for (const t of tones) {
    const others = tones.filter((o) => o !== t).join("|");
    const text = `\\btext-${t}(?![\\w-])`;
    const hover = `\\bhover:bg-(?:${others})(?:-[a-z]+)?(?![\\w-])`;
    parts.push(`"[^"\\n]*${text}[^"\\n]*${hover}[^"\\n]*"`, `"[^"\\n]*${hover}[^"\\n]*${text}[^"\\n]*"`);
  }
  return new RegExp(parts.join("|"));
}

/** Rules that look at code only, so a comment that names a hex does not count. */
const CODE_ONLY = new Set(["colorValue"]);

/** Removes comments, keeping strings. Good enough for counting, not a parser. */
export function stripComments(src) {
  return src.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m, str) => str ?? "");
}

const EXEMPT = ["components/ds/", "lib/design/", "app/globals.css"];
export const isExempt = (rel) => EXEMPT.some((e) => rel.startsWith(e));

export function countFiles(files) {
  const out = Object.fromEntries(Object.keys(RULES).map((k) => [k, 0]));
  for (const [rel, src] of Object.entries(files)) {
    if (isExempt(rel)) continue;
    const code = stripComments(src);
    for (const [rule, re] of Object.entries(RULES)) out[rule] += ((CODE_ONLY.has(rule) ? code : src).match(new RegExp(re.source, "g")) ?? []).length;
  }
  return out;
}

export function compare(baseline, current) {
  const worse = [], better = [];
  for (const k of Object.keys(current)) {
    if (current[k] > (baseline[k] ?? 0)) worse.push(k);
    else if (current[k] < (baseline[k] ?? 0)) better.push(k);
  }
  return { ok: worse.length === 0, worse, better };
}

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if ((p.endsWith(".tsx") || p.endsWith(".ts")) && !p.endsWith(".test.ts") && !p.endsWith(".test.tsx") && !p.endsWith(".d.ts")) acc.push(p);
  }
  return acc;
}

function readTree(root) {
  const files = {};
  for (const d of ["app", "components", "lib", "hooks"]) for (const f of walk(join(root, d))) files[relative(root, f).split(sep).join("/")] = readFileSync(f, "utf8");
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(fileURLToPath(import.meta.url), "..", "..");
  const baselinePath = join(root, "tools", "design-debt.json");
  const current = countFiles(readTree(root));
  if (process.argv.includes("--update")) {
    writeFileSync(baselinePath, JSON.stringify(current, null, 2) + "\n");
    console.log("Baseline written:", JSON.stringify(current));
    process.exit(0);
  }
  if (!existsSync(baselinePath)) {
    console.error("No baseline. Run: node tools/design-ratchet.mjs --update");
    process.exit(1);
  }
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  const r = compare(baseline, current);
  console.log("Places that break each design rule:", JSON.stringify(current));
  if (!r.ok) {
    console.error(`Design debt went UP for: ${r.worse.join(", ")}. Use the ds pieces (Heading, Text, Icon, Img, AppDialog) and the named sizes and colors in globals.css.`);
    process.exit(1);
  }
  if (r.better.length) console.log(`Debt went down for: ${r.better.join(", ")}. Run with --update to lower the baseline.`);
}
