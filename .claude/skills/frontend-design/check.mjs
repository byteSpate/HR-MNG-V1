// Opens real pages at phone, tablet and desktop width, takes a picture of each, and
// measures the layout against client/lib/design/tokens.ts.
//
//   node .claude/skills/frontend-design/check.mjs --user hr@demo.com /hr /hr/employees
//
//   --user <email or staff ID>   who signs in. Leave out for pages with no sign-in.
//   --widths 390,768,1440        other widths (this is the default)
//   --out <folder>               where pictures and report.json go (default .design-check)
//   --click "<button text>"      click this before measuring, for example to open a dialog
//
// CHECK_PASSWORD is the password (default: the public demo one). CHECK_BASE is the app
// (default http://localhost:3100, the app that the `verify` skill starts).
// Exit code 1 means at least one error. "Look" items need a person's eye.
import { createRequire } from "node:module"
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

process.removeAllListeners("warning") // Node talks about how it loads tokens.ts. It loads fine.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")
const tokens = await import(pathToFileURL(join(ROOT, "client/lib/design/tokens.ts")))
// Puppeteer is already a server dependency (it makes the PDFs), so nothing new is installed.
const puppeteer = createRequire(join(ROOT, "server/package.json"))("puppeteer")

const args = process.argv.slice(2)
const take = (name, fallback) => {
  const i = args.indexOf(name)
  return i < 0 ? fallback : args.splice(i, 2)[1]
}
const user = take("--user")
const click = take("--click")
const widths = take("--widths", "390,768,1440").split(",").map(Number)
const out = resolve(ROOT, take("--out", ".design-check"))
const base = process.env.CHECK_BASE ?? "http://localhost:3100"
const password = process.env.CHECK_PASSWORD ?? "Demo@12345"
const pages = args
if (!pages.length || pages.some((p) => !p.startsWith("/"))) {
  console.error("Give at least one page that starts with /, for example /hr/employees")
  process.exit(2)
}
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) {
  console.error("CHECK_BASE must be this computer. This tool signs in and clicks, so it never opens the live app.")
  process.exit(2)
}

/** Runs inside the page. Returns { errors, looks }, each { rule: [examples] }. */
function measure(t) {
  const errors = {}
  const looks = {}
  const add = (bag, rule, text) => {
    const list = (bag[rule] ??= [])
    if (!list.includes(text)) list.push(text)
  }
  const vw = document.documentElement.clientWidth
  const phone = vw < t.md
  const css = new Map()
  const style = (el) => css.get(el) ?? css.set(el, getComputedStyle(el)).get(el)
  const box = (el) => el.getBoundingClientRect()
  const visible = (el) => {
    const r = box(el)
    return r.width > 1 && r.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest("nextjs-portal,.sr-only,[data-sonner-toaster]")
  }
  const name = (el) => {
    const words = (el.getAttribute("aria-label") || el.innerText || el.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 32)
    const cls = typeof el.className === "string" ? el.className.split(/\s+/).slice(0, 6).join(".") : ""
    return `${el.tagName.toLowerCase()}${words ? ` "${words}"` : ""}${cls ? ` .${cls}` : ""}`
  }
  const all = [...document.querySelectorAll("body *")].filter((el) => !el.closest("svg") || el.tagName === "svg").filter(visible)
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
  const near = (list, v) => list.some((s) => Math.abs(s - v) < 0.3)

  // 1. Nothing goes past the side of the screen, unless it is inside a box that scrolls.
  const scrolls = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
      if (/(auto|scroll)/.test(style(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true
    return false
  }
  if (document.documentElement.scrollWidth > vw + 1) add(errors, "sideways-scroll", `the page is ${document.documentElement.scrollWidth - vw}px too wide`)
  for (const el of all) {
    if (!ownText(el) && !el.matches("button,input,select,textarea,img")) continue
    const r = box(el)
    if ((r.right > vw + 1 || r.left < -1) && style(el).position !== "fixed" && !scrolls(el)) add(errors, "off-screen", `${name(el)} ends at ${Math.round(r.right)} of ${vw}`)
  }

  // 2. Every space, corner and letter size comes from the scale.
  for (const el of all) {
    if (el.tagName === "svg" || el.tagName === "OPTION") continue
    const s = style(el)
    for (const side of ["paddingTop", "paddingBottom", "paddingLeft", "paddingRight", "marginTop", "marginBottom", "rowGap", "columnGap"]) {
      const v = Math.abs(parseFloat(s[side]))
      if (!(v > 1) || near(t.space, v)) continue // 1px is a hairline, not space
      if (/Left|Right/.test(side) && near(t.inset, v)) continue
      if (/margin/.test(side) && (s.display === "inline" || /auto/.test(el.style[side]) || /(^|\s)(m|my|mt|mb)-auto/.test(el.className))) continue
      add(errors, "space-off-scale", `${side} ${v}px on ${name(el)}`)
    }
    const radius = parseFloat(s.borderTopLeftRadius)
    if (radius && !s.borderTopLeftRadius.includes("%")) {
      const r = box(el)
      const pill = radius >= Math.min(r.width, r.height) / 2 - 0.5
      if (!pill && !near(t.radius, radius)) add(errors, "corner-off-scale", `${radius}px on ${name(el)}`)
    }
    if (ownText(el) && !near(t.type, parseFloat(s.fontSize)) && !(phone && el.matches("input,select,textarea"))) add(errors, "text-size-off-scale", `${s.fontSize} on ${name(el)}`)
  }

  // 3. Buttons and fields that stand next to each other have the same height.
  const CONTROL = "button,select,input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]),[role=combobox]"
  const framed = (el) => {
    const s = style(el)
    return parseFloat(s.borderTopWidth) > 0 && s.borderTopColor !== "rgba(0, 0, 0, 0)" || s.backgroundColor !== "rgba(0, 0, 0, 0)"
  }
  const controls = all.filter((el) => el.matches(CONTROL) && framed(el) && !el.matches("[role=tab],[role=switch],[role=checkbox]") && !el.parentElement.closest(CONTROL))
  const rows = new Map()
  for (const c of controls) {
    // The row is the closest flex or grid box with more than one child.
    let p = c.parentElement
    while (p && !(/(flex|grid)/.test(style(p).display) && p.childElementCount > 1)) p = p.parentElement
    if (p) rows.set(p, [...(rows.get(p) ?? []), c])
  }
  for (const list of rows.values())
    for (let i = 1; i < list.length; i++) {
      const a = box(list[i - 1]), b = box(list[i])
      const sameRow = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) * 0.6
      if (sameRow && a.height < 60 && b.height < 60 && Math.abs(a.height - b.height) > 1) add(errors, "row-heights-differ", `${name(list[i - 1])} is ${Math.round(a.height)}px, ${name(list[i])} is ${Math.round(b.height)}px`)
    }

  // 4. The main blocks of the page start on one line on the left, and end on one on the right.
  let root = document.querySelector("main")
  const kids = (el) => [...el.children].filter((k) => visible(k) && !/(absolute|fixed)/.test(style(k).position))
  while (root && kids(root).length === 1) root = kids(root)[0]
  if (root && !/(flex|grid)/.test(style(root).display) || root && style(root).flexDirection === "column") {
    const blocks = kids(root).filter((k) => box(k).width > vw * 0.3)
    const lefts = blocks.map((k) => Math.round(box(k).left))
    const usual = lefts.toSorted((a, b) => lefts.filter((v) => v === b).length - lefts.filter((v) => v === a).length)[0]
    blocks.forEach((k, i) => Math.abs(lefts[i] - usual) > 1 && add(errors, "left-edge", `${name(k)} starts at ${lefts[i]}, the others at ${usual}`))
  }

  // 5. Cards side by side have the same inside space, and do not touch or overlap.
  const isCard = (el) => framed(el) && parseFloat(style(el).borderTopLeftRadius) >= 4 && box(el).height > 60 && box(el).width > 120 && !el.matches("button,input,textarea,select")
  for (const p of all.filter((el) => /(flex|grid)/.test(style(el).display))) {
    const cards = kids(p).filter(isCard)
    for (let i = 1; i < cards.length; i++) {
      const [a, b] = [cards[i - 1], cards[i]]
      if (style(a).paddingLeft !== style(b).paddingLeft) add(looks, "card-padding-differs", `${style(a).paddingLeft} on ${name(a)}, ${style(b).paddingLeft} on ${name(b)}`)
      const [ra, rb] = [box(a), box(b)]
      const x = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), y = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
      if (x > 1 && y > 1) add(errors, "cards-overlap", `${name(a)} and ${name(b)}`)
    }
  }

  for (const p of all.filter((el) => style(el).display.includes("grid"))) {
    const cards = kids(p).map((k) => (isCard(k) ? k : k.firstElementChild && isCard(k.firstElementChild) ? k.firstElementChild : null)).filter(Boolean)
    for (let i = 1; i < cards.length; i++) {
      const [ra, rb] = [box(cards[i - 1]), box(cards[i])]
      if (Math.abs(ra.top - rb.top) < 2 && Math.abs(ra.height - rb.height) > 2) add(looks, "card-heights-differ", `${Math.round(ra.height)}px ${name(cards[i - 1])}, ${Math.round(rb.height)}px ${name(cards[i])}`)
    }
  }
  // A box with a line around it and no colour inside shows the grey page through it.
  const filled = (el) => style(el).backgroundColor !== "rgba(0, 0, 0, 0)" || style(el).backgroundImage !== "none"
  for (const el of all.filter((e) => e.closest("main") && isCard(e) && !filled(e) && style(e).borderTopStyle === "solid")) {
    let p = el.parentElement
    while (p && p.tagName !== "MAIN" && !filled(p)) p = p.parentElement
    if (p?.tagName === "MAIN") add(looks, "box-has-no-background", name(el))
  }

  // 6. One page title, and no heading is bigger than it.
  const heads = all.filter((el) => el.matches("h1,h2,h3,h4") && !el.closest("[role=dialog]"))
  const h1 = heads.filter((h) => h.tagName === "H1")
  if (h1.length !== 1) add(errors, "page-title", `${h1.length} h1 on this page, it must be 1`)
  else for (const h of heads) if (parseFloat(style(h).fontSize) > parseFloat(style(h1[0]).fontSize) + 0.5) add(errors, "heading-order", `${name(h)} is bigger than the page title`)
  heads.forEach((h, i) => i && +h.tagName[1] - +heads[i - 1].tagName[1] > 1 && add(looks, "heading-skips-a-level", `${heads[i - 1].tagName} then ${name(h)}`))

  // 7. Text is not cut off without a "…", and long text is not too wide to read.
  for (const el of all) {
    if (!ownText(el)) continue
    const s = style(el)
    if (/(hidden|clip)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== "ellipsis") add(errors, "text-cut-off", name(el))
    if (el.tagName === "P" && el.innerText.length > 160 && box(el).width / parseFloat(s.fontSize) > 60) add(looks, "long-lines", `${Math.round(box(el).width)}px wide: ${name(el)}`)
  }

  // 8. On a phone: a finger can hit every control, and fields do not make the phone zoom in.
  if (phone) {
    const TAP = "a[href],button,select,input:not([type=hidden]),textarea,[role=button],[role=tab],[role=switch],[role=checkbox],[role=combobox]"
    for (const el of all.filter((e) => e.matches(TAP) && !e.closest("[aria-hidden=true]"))) {
      const s = style(el)
      if (el.tagName === "A" && s.display === "inline") continue
      if (el.matches("input[type=checkbox],input[type=radio]") && el.closest("label")) continue
      const r = box(el)
      let [w, h] = [r.width, r.height]
      const after = getComputedStyle(el, "::after")
      if (after.content !== "none" && after.position === "absolute") [w, h] = [Math.max(w, parseFloat(after.width) || 0), Math.max(h, parseFloat(after.height) || 0)]
      const text = `${Math.round(w)}x${Math.round(h)} ${name(el)}`
      if (h < 24 || w < 24) add(errors, "too-small-to-tap", text)
      else if (h < t.touch - 0.5 || w < t.touch - 0.5) add(looks, "smaller-than-44", text)
      if (el.matches("input:not([type=checkbox]):not([type=radio]),select,textarea") && parseFloat(s.fontSize) < 16) add(errors, "phone-zooms-in", name(el))
    }
  }
  return { errors, looks }
}

const settings = {
  space: tokens.SPACE,
  inset: tokens.SPACE_INSET,
  radius: Object.values(tokens.RADIUS),
  type: [...Object.values(tokens.TYPE_SCALE), ...Object.values(tokens.BIG_SCALE)],
  touch: tokens.CONTROL.touch,
  md: tokens.BREAKPOINTS.md,
}

mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ args: ["--no-sandbox", "--hide-scrollbars"], ...(process.env.CHECK_CHROME && { executablePath: process.env.CHECK_CHROME }) })
let page
let noise = []
/** A new tab for each view. Changing the size of an open tab reloads it, and leaving a page
    while it renews the sign-in makes the server end the session. */
async function newTab(viewport) {
  const old = page
  page = await browser.newPage()
  await old?.close()
  await page.setViewport(viewport)
  noise = []
  page.on("pageerror", (e) => noise.push(String(e.message ?? e).slice(0, 160)))
  page.on("console", (m) => m.type() === "error" && noise.push(m.text().slice(0, 160)))
  page.on("response", (r) => r.status() >= 500 && noise.push(`${r.status()} ${new URL(r.url()).pathname}`))
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
async function settle() {
  // One request may stay open: the live notification stream never ends.
  await page.waitForNetworkIdle({ idleTime: 600, concurrency: 1, timeout: 30_000 }).catch(() => {})
  await page.waitForFunction(() => !document.querySelector('main [data-slot="skeleton"], main .animate-pulse'), { timeout: 20_000 }).catch(() => {})
  await page.evaluate(() => document.fonts.ready.then(() => null))
  await wait(500) // entrance motion is 300 ms or less
}

if (user) {
  await newTab({ width: 1280, height: 900 })
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded", timeout: 120_000 })
  await settle() // typing before the page is ready is lost
  const staff = !user.includes("@")
  for (let i = 0; !staff && i < 20; i++) {
    const on = await page.evaluate(() => {
      const tab = [...document.querySelectorAll("[role=tab]")].find((x) => x.innerText.trim() === "Administrator")
      tab?.click()
      return tab?.getAttribute("aria-selected") === "true"
    })
    if (on) break
    await wait(500)
  }
  await page.locator('input[type="password"]').wait()
  const [id, pw] = await Promise.all(["form input:not([type=password]):not([type=checkbox]):not([type=hidden])", 'form input[type="password"]'].map((q) => page.$(q)))
  await id.type(user)
  await pw.type(password)
  await pw.press("Enter")
  await page.waitForFunction(() => !location.pathname.startsWith("/login"), { timeout: 60_000 }).catch(async () => {
    await page.screenshot({ path: join(out, "sign-in-failed.png") })
    throw new Error(`Sign-in did not work. Check --user, CHECK_PASSWORD, and that the app is running. Picture: ${join(out, "sign-in-failed.png")}`)
  })
  await settle()
}

async function view(path, width) {
  const touch = width < tokens.BREAKPOINTS.lg
  await newTab({ width, height: touch ? 844 : 900, isMobile: touch, hasTouch: touch })
  await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 120_000 })
  await settle()
  // The one-time "choose your colours" box covers the page.
  if (await page.evaluate(() => /colou?rs/i.test(document.querySelector("[role=dialog]")?.innerText ?? ""))) {
    await page.keyboard.press("Escape")
    await wait(400)
  }
  if (click) {
    await page.locator(`::-p-text(${click})`).click()
    await settle()
  }
  const at = new URL(page.url()).pathname
  const found = await page.evaluate(measure, settings)
  if (at !== path.split("?")[0]) found.errors["sent-elsewhere"] = [`asked for ${path}, got ${at}`]
  if (noise.length) found.looks["browser-errors"] = [...new Set(noise)]
  const file = `${path.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-") || "home"}-${width}.png`
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  await page.screenshot({ path: join(out, file), clip: { x: 0, y: 0, width, height: Math.min(height, 2400) }, captureBeyondViewport: true })
  return { file, found }
}

const report = []
for (const path of pages)
  for (const width of widths) {
    const { file, found } = await view(path, width).catch((e) => {
      // The dev server can reload a page while it compiles another. Try that view once more.
      if (!/detached|context was destroyed|Target closed/i.test(e.message)) throw e
      return view(path, width)
    })
    report.push({ page: path, width, picture: file, ...found })
    const errors = Object.entries(found.errors), looks = Object.entries(found.looks)
    console.log(`\n${errors.length ? "FAIL" : "ok  "} ${path} at ${width}px  ${join(out, file)}`)
    for (const [bag, mark] of [[errors, "error"], [looks, "look "]])
      for (const [rule, list] of bag) {
        console.log(`  ${mark} ${rule} (${list.length})`)
        for (const line of list.slice(0, 4)) console.log(`         ${line}`)
      }
  }
await browser.close()
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2))
// remind.mjs reads this file: it says when a page was last checked.
mkdirSync(join(ROOT, ".design-check"), { recursive: true })
writeFileSync(join(ROOT, ".design-check/last-run"), new Date().toISOString())
const failed = report.filter((r) => Object.keys(r.errors).length)
console.log(`\n${report.length - failed.length} of ${report.length} views passed. Now open the pictures and look at them.`)
process.exit(failed.length ? 1 : 0)
