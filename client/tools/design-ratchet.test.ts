import { test } from "node:test";
import assert from "node:assert/strict";
import { countFiles, compare, isExempt, stripComments } from "./design-ratchet.mjs";

const files = {
  "components/a.tsx": '<p className="text-[12px] text-[#fff]">x</p><h2>t</h2>',
  "components/b.tsx": '<p className="text-[13px] text-[14px]">x</p><img src="a" />',
  "components/ds/c.tsx": '<p className="text-[13px] text-[#000]">x</p>',
  "components/d.tsx": '<DialogContent className="sm:max-w-[600px]"><div className="w-[320px]" /></DialogContent>',
};

test("counts every place that breaks each rule, ignoring exempt folders", () => {
  const c = countFiles(files);
  assert.equal(c.fontSize, 3);
  assert.equal(c.hexColor, 1);
  assert.equal(c.rawHeading, 1);
  assert.equal(c.rawImg, 1);
  assert.equal(c.dialogWidth, 1);
  assert.equal(c.arbitraryWidth, 2);
});

test("exempt folders are components/ds, lib/design and globals.css, and components/ui is checked", () => {
  assert.ok(!isExempt("components/ui/button.tsx"));
  assert.ok(isExempt("components/ds/heading.tsx"));
  assert.ok(isExempt("lib/design/tokens.ts"));
  assert.ok(isExempt("app/globals.css"));
  assert.ok(!isExempt("components/sales/x.tsx"));
});

test("a higher count than the baseline fails", () => {
  const r = compare({ fontSize: 2, hexColor: 1 }, { fontSize: 3, hexColor: 1 });
  assert.equal(r.ok, false);
  assert.deepEqual(r.worse, ["fontSize"]);
});

test("equal or lower passes, and lower is reported as improved", () => {
  const r = compare({ fontSize: 2, hexColor: 2 }, { fontSize: 2, hexColor: 1 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.better, ["hexColor"]);
});

test("a new violation in a file that already has one raises the count", () => {
  const before = countFiles({ "components/a.tsx": '<p className="text-[12px]">' });
  const after = countFiles({ "components/a.tsx": '<p className="text-[12px] text-[13px]">' });
  assert.ok(after.fontSize > before.fontSize);
});

test("big hand-picked sizes are counted too", () => {
  const c = countFiles({ "components/a.tsx": '<p className="text-[58px] text-[34px] text-[12.5px]">' });
  assert.equal(c.fontSize, 3);
});

test("hand-picked colors on a side or a variant are counted too", () => {
  const c = countFiles({ "components/a.tsx": '<p className="border-l-[#17191C] data-active:border-b-[#fff] accent-[#000]">' });
  assert.equal(c.hexColor, 3);
});

test("colour rules: Tailwind palette, plain white/black and colour values in code", () => {
  const c = countFiles({
    "components/e.tsx": [
      '<p className="bg-emerald-100 text-red-700 dark:bg-amber-950 hover:border-slate-200/40">x</p>',
      '<p className="text-white bg-black/45 hover:bg-white/10 bg-surface text-on-dark/60">x</p>',
      'const a = { color: "#1C2733", bg: "rgba(0,0,0,0.2)" }',
      '<b className="shadow-[0_8px_24px_-12px_rgba(28,39,51,0.20)]" />',
      "// #7A8698 in a comment does not count",
      "{/* neither does #A5AFBE here */}",
      '<i className="bg-ink-muted text-whitelist" />',
    ].join("\n"),
    "lib/design/tokens.ts": 'export const X = "#ffffff"',
  });
  assert.equal(c.paletteClass, 4);
  assert.equal(c.whiteBlack, 3);
  assert.equal(c.colorValue, 3);
});

test("stripComments keeps strings that look like comments", () => {
  assert.equal(stripComments('const u = "http://x" // note'), 'const u = "http://x" ');
});

test("a themed fill may only hover to its own -hover colour", () => {
  const bad = countFiles({
    "components/a.tsx": '<a className="bg-action hover:bg-action" /><a className="hover:bg-rail-ink/10 data-active:hover:bg-band-button/90" />',
  })
  assert.equal(bad.fillHover, 3)
  const good = countFiles({
    "components/a.tsx": '<a className="bg-action hover:bg-action-hover" /><a className="hover:bg-rail-hover data-active:hover:bg-rail-active-hover" />',
  })
  assert.equal(good.fillHover, 0)
})

test("solid status buttons need their own -hover colour", () => {
  const c = countFiles({ "components/a.tsx": '<a className="bg-danger hover:bg-danger" /><a className="bg-success enabled:hover:bg-success" />' })
  assert.equal(c.fillHover, 2)
  assert.equal(countFiles({ "components/a.tsx": '<a className="bg-danger hover:bg-danger-hover" />' }).fillHover, 0)
})

test("a status colour never hovers to a different status colour", () => {
  const c = countFiles({
    "components/a.tsx": '<a className="text-danger hover:bg-warning-tint" /><a className="hover:bg-danger-line text-warning" />',
  })
  assert.equal(c.toneHover, 2)
  assert.equal(countFiles({ "components/a.tsx": '<a className="text-danger hover:bg-danger-tint" />' }).toneHover, 0)
})
