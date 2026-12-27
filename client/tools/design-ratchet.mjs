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
  // One spacing scale (DESIGN.md, "Spacing"; the steps are SPACE in lib/design/tokens.ts).
  // Allowed steps: 0 0.5 1 1.5 2 3 4 5 6 8 10 12 16 20. `pl-7`, `pl-9`, `pr-7` and `pr-9`
  // are also fine: they make room for an icon inside a field.
  spaceStep: /(?<![\w-])(?:[^\s"'`:]+:)*-?(?:(?:p|px|py|pt|pb|m|mx|my|mt|mb|ml|mr|ms|me|gap|gap-x|gap-y|space-x|space-y)-(?!(?:0|0\.5|1|1\.5|2|3|4|5|6|8|10|12|16|20)(?![\w.]))|(?:pl|pr|ps|pe)-(?!(?:0|0\.5|1|1\.5|2|3|4|5|6|7|8|9|10|12|16|20)(?![\w.])))\d+(?:\.\d+)?(?![\w.-])/,
  spaceByHand: /(?<![\w-])-?(?:p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|ms|me|gap|gap-x|gap-y|space-x|space-y)-\[/,
  // Corners: sm 4, md 6, lg 8, xl 12, 2xl 16, or full. Not a bare `rounded`, not 3xl.
  corner: /(?<![\w-])rounded(?:-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee))?-(?:\[|xs(?![\w-])|[34]xl(?![\w-]))|(?<=["\s:])rounded(?=[\s"][^"\n]*(?:\b(?:p|px|py|h|w|bg|border|text)-)[^"\n]*")/,
  // Tailwind's own size names. The app has its own: text-caption, text-body...
  textName: /(?<![\w-])text-(?:xs|sm|base|lg|xl|[2-9]xl)(?![\w-])/,
  // Shadows are shadow-card, shadow-lift and shadow-float. A colour ring is `ring-*`.
  shadowName: /(?<![\w-])shadow-(?:\[|(?:2xs|xs|sm|md|lg|xl|2xl)(?![\w-]))/,
  // A height picked in px, or a control height between two steps.
  heightByHand: /(?<![\w-])(?:h|min-h|size)-(?:\[\d+(?:\.\d+)?px\]|(?:[4-9]|[1-9]\d+)\.\d+(?![\w.]))/,
  letterSpace: /(?<![\w-])(?:tracking|leading)-\[/,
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
const CODE_ONLY = new Set(["colorValue", "spaceStep", "corner", "textName", "shadowName", "heightByHand"]);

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

/** Says where each broken rule is, so nobody has to search for it. */
export function findPlaces(files, rules) {
  const out = [];
  for (const [rel, src] of Object.entries(files)) {
    if (isExempt(rel)) continue;
    src.split("\n").forEach((line, i) => {
      for (const rule of rules) {
        const hit = (CODE_ONLY.has(rule) ? stripComments(line) : line).match(RULES[rule]);
        if (hit) out.push(`  ${rel}:${i + 1}  ${rule}  ${hit[0].slice(0, 60)}`);
      }
    });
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
  if (!r.ok) for (const line of findPlaces(readTree(root), r.worse)) console.error(line);
  console.log("Places that break each design rule:", JSON.stringify(current));
  if (!r.ok) {
    console.error(`Design debt went UP for: ${r.worse.join(", ")}. Use the ds pieces (Heading, Text, Icon, Img, AppDialog) and the named sizes, colors, corners, shadows and spacing steps. They are listed in DESIGN.md at the root of the repo.`);
    process.exit(1);
  }
  if (r.better.length) console.log(`Debt went down for: ${r.better.join(", ")}. Run with --update to lower the baseline.`);
}
