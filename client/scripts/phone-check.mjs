// Opens pages, tabs and windows on phone widths and looks for the problems a phone user hits:
// the page or a box inside it scrolls sideways, or something is too small for a thumb.
//
//   node scripts/phone-check.mjs views.json [--user <id>] [--out <folder>] [--widths 390,360,320]
//
// views.json is a list of { "name", "path", "click": ["button words", ...] }. `click` is pressed
// in order, for example to open a window. Start the app first with the `verify` skill.
import { createRequire } from "node:module"
import { mkdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const puppeteer = createRequire(join(ROOT, "server/package.json"))("puppeteer")
const args = process.argv.slice(2)
const take = (name, fallback) => {
  const i = args.indexOf(name)
  return i < 0 ? fallback : args.splice(i, 2)[1]
}
const user = take("--user")
const out = resolve(take("--out", join(ROOT, ".design-check/phone")))
const widths = take("--widths", "390,360,320").split(",").map(Number)
const views = JSON.parse(readFileSync(args[0], "utf8"))
const base = process.env.CHECK_BASE ?? "http://localhost:3100"
const password = process.env.CHECK_PASSWORD ?? "Demo@12345"
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) {
  console.error("CHECK_BASE must be this computer. This tool signs in and clicks, so it never opens the live app.")
  process.exit(2)
}
mkdirSync(out, { recursive: true })
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

/** Runs in the page. */
function measure() {
  const problems = []
  const vw = document.documentElement.clientWidth
  const name = (el) => `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.innerText || el.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 40)}"`
  const seen = (el) => {
    const r = el.getBoundingClientRect()
    return r.width > 1 && r.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest("nextjs-portal,.sr-only,[data-sonner-toaster],[aria-hidden=true],[inert]")
  }
  if (document.documentElement.scrollWidth > vw + 1) problems.push(`page is ${document.documentElement.scrollWidth - vw}px too wide`)
  for (const el of [...document.querySelectorAll("body *")].filter(seen)) {
    const s = getComputedStyle(el)
    if (/(auto|scroll)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1 && !el.matches("input,textarea")) problems.push(`box scrolls sideways: ${name(el)}`)
    const r = el.getBoundingClientRect()
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (hasText && (r.right > vw + 1 || r.left < -1)) problems.push(`goes off the screen: ${name(el)}`)
    if (!el.matches("a[href],button,select,input:not([type=hidden]),textarea,[role=tab],[role=checkbox],[role=combobox]")) continue
    if (el.tagName === "A" && s.display === "inline") continue
    if (el.matches("[type=checkbox],[type=radio],[role=checkbox]") && (el.closest("label") || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)))) continue
    const after = getComputedStyle(el, "::after")
    const isGrown = after.content !== "none" && after.position === "absolute"
    const h = Math.max(r.height, isGrown ? parseFloat(after.height) || 0 : 0)
    const w = Math.max(r.width, isGrown ? parseFloat(after.width) || 0 : 0)
    if (h < 43.5 || w < 43.5) problems.push(`small to press, ${Math.round(w)}x${Math.round(h)}: ${name(el)}`)
  }
  return [...new Set(problems)]
}

const browser = await puppeteer.launch({ args: ["--no-sandbox", "--hide-scrollbars"] })

/** Each worker has its own sign-in: two tabs that renew one sign-in end each other's session. */
async function worker(queue, results) {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  let noise = []
  page.on("pageerror", (e) => noise.push(`page error: ${String(e.message ?? e).slice(0, 200)}`))
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && noise.push(`console: ${m.text().slice(0, 200)}`))
  page.on("response", (r) => r.status() >= 400 && !/\/auth\//.test(r.url()) && noise.push(`${r.status()} ${new URL(r.url()).pathname}`))
  const settle = async () => {
    await page.waitForNetworkIdle({ idleTime: 400, concurrency: 1, timeout: 15_000 }).catch(() => {})
    await page.waitForFunction(() => !document.querySelector('[data-slot="skeleton"], .animate-pulse'), { timeout: 10_000 }).catch(() => {})
    await wait(350)
  }
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  if (user) {
    await page.goto(`${base}/login`, { waitUntil: "domcontentloaded", timeout: 60_000 })
    await settle()
    if (user.includes("@")) {
      await page.locator("[role=tab]::-p-text(Administrator)").click()
      await wait(500)
    }
    const id = await page.$("form input:not([type=password]):not([type=checkbox]):not([type=hidden])")
    const pw = await page.$('form input[type="password"]')
    await id.type(user)
    await pw.type(password)
    await pw.press("Enter")
    await page.waitForFunction(() => !location.pathname.startsWith("/login"), { timeout: 30_000 })
    await settle()
  }
  for (let view = queue.shift(); view; view = queue.shift()) {
    noise = []
    const problems = []
    try {
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
      await page.goto(base + view.path, { waitUntil: "domcontentloaded", timeout: 60_000 })
      await settle()
      for (const words of ["OK, got it"]) {
        // One-time boxes, such as "What is new", cover the page.
        await page.evaluate((w) => [...document.querySelectorAll("[role=dialog] button")].find((b) => b.innerText.trim() === w)?.click(), words)
      }
      for (const words of view.click ?? []) {
        const hit = await page.evaluate((w) => {
          // The window on top first, then the page, then the bar at the top.
          const scopes = [[...document.querySelectorAll("[role=menu],[role=listbox],[role=dialog]")].at(-1), document.querySelector("main"), document.body].filter(Boolean)
          const all = scopes.flatMap((scope) => [...scope.querySelectorAll("button,a,[role=menuitem],[role=tab],[role=option]")]).filter((b) => b.checkVisibility() && b.getBoundingClientRect().width > 0)
          const say = (b) => [(b.getAttribute("aria-label") ?? "").trim(), b.innerText.trim().replace(/\s+/g, " ")]
          const found = all.find((b) => say(b).includes(w)) ?? all.find((b) => say(b).some((t) => t.startsWith(w)))
          found?.click()
          return !!found
        }, words)
        if (!hit) problems.push(`no button "${words}"`)
        await settle()
      }
      await page.screenshot({ path: join(out, `${view.name}.png`), fullPage: !view.click })
      for (const width of widths) {
        if (width !== 390) {
          await page.setViewport({ width, height: 740, isMobile: true, hasTouch: true })
          await wait(350)
        }
        for (const p of await page.evaluate(measure)) problems.push(`${width}: ${p}`)
      }
    } catch (e) {
      problems.push(`could not open: ${e.message.slice(0, 160)}`)
    }
    results.push({ name: view.name, problems: [...problems, ...new Set(noise)] })
  }
}

const results = []
const queue = [...views]
await Promise.all(Array.from({ length: Math.min(4, views.length) }, () => worker(queue, results)))
await browser.close()
for (const { name, problems } of results.sort((a, b) => a.name.localeCompare(b.name))) {
  console.log(`${problems.length ? "LOOK" : "ok  "} ${name}`)
  for (const p of problems.slice(0, 12)) console.log(`       ${p}`)
}
console.log(`\n${results.filter((r) => !r.problems.length).length} of ${results.length} views are clean. Pictures: ${out}`)
process.exit(results.some((r) => r.problems.length) ? 1 : 0)
