import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BIG_SCALE, BREAKPOINTS, CONTROL, PAGE_WIDTH, PALETTE, RADIUS, SHADOWS, SPACE, THEMES, THEME_OVERRIDES, TYPE_SCALE, TEXT_ON_SURFACE_PAIRS, contrast, themePalette } from "./tokens";

const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");

test("no type size is under 12 px", () => {
  for (const [name, px] of Object.entries(TYPE_SCALE)) assert.ok(px >= 12, `${name} is ${px}px`);
});

test("there are at most 8 sizes", () => {
  assert.ok(Object.keys(TYPE_SCALE).length <= 8);
});

test("every name in PALETTE exists as a CSS variable in globals.css", () => {
  for (const [name, hex] of Object.entries(PALETTE)) {
    const re = new RegExp(`--color-${name}:\\s*${hex}`, "i");
    assert.match(css, re, `--color-${name}: ${hex} missing`);
  }
});

test("every type size exists as a CSS variable in globals.css", () => {
  for (const [name, px] of Object.entries(TYPE_SCALE)) {
    assert.match(css, new RegExp(`--text-${name}:\\s*${px}px`), `--text-${name} missing`);
  }
});

test("the big marketing sizes are 30px and up, and exist as CSS variables", () => {
  for (const [name, px] of Object.entries(BIG_SCALE)) {
    assert.ok(px >= 30, `${name} is ${px}px`);
    assert.match(css, new RegExp(`--text-${name}:\\s*${px}px`), `--text-${name} missing`);
  }
});

test("every text and background pair used together passes WCAG AA (4.5 to 1)", () => {
  for (const [fg, bg] of TEXT_ON_SURFACE_PAIRS) {
    const ratio = contrast(PALETTE[fg], PALETTE[bg]);
    assert.ok(ratio >= 4.5, `${fg} on ${bg} is ${ratio.toFixed(2)} to 1`);
  }
});

test("contrast of black on white is 21 to 1", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
});

test("each theme's colours match its block in globals.css", () => {
  for (const [attr, colours] of Object.entries(THEME_OVERRIDES)) {
    const start = css.indexOf(`:root[data-theme="${attr}"] {`);
    assert.ok(start >= 0, `no CSS block for ${attr}`);
    const block = css.slice(start, css.indexOf("}", start));
    for (const [name, hex] of Object.entries(colours)) {
      assert.match(block, new RegExp(`--color-${name}:\\s*${hex};`, "i"), `${attr}: --color-${name}: ${hex} missing`);
    }
  }
});

test("every theme passes WCAG AA for every text and background pair", () => {
  for (const { attr } of THEMES) {
    const palette = themePalette(attr);
    for (const [fg, bg] of TEXT_ON_SURFACE_PAIRS) {
      const ratio = contrast(palette[fg], palette[bg]);
      assert.ok(ratio >= 4.5, `${attr}: ${fg} on ${bg} is ${ratio.toFixed(2)} to 1`);
    }
  }
});

test("corners, page widths and shadows exist as CSS variables with the same values", () => {
  for (const [name, px] of Object.entries(RADIUS)) assert.match(css, new RegExp(`--radius-${name}: ${px}px;`), name);
  for (const [name, px] of Object.entries(PAGE_WIDTH)) assert.match(css, new RegExp(`--container-${name}: ${px}px;`), name);
  for (const name of SHADOWS) assert.match(css, new RegExp(`--shadow-${name}: `), name);
});

test("space goes up in even steps, and every control height sits on the 4px grid", () => {
  SPACE.forEach((px, i) => {
    assert.equal(px % 2, 0, `${px}px`);
    if (i) assert.ok(px > SPACE[i - 1]);
  });
  for (const [name, px] of Object.entries(CONTROL)) assert.equal(px % 4, 0, name);
  assert.ok(CONTROL.touch >= 44);
});

test("the app uses Tailwind's own breakpoints, so globals.css must not change them", () => {
  assert.deepEqual(Object.values(BREAKPOINTS), [640, 768, 1024, 1280, 1536]);
  assert.doesNotMatch(css, /--breakpoint-/);
});
