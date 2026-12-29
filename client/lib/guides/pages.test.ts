import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import test from "node:test"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

import { FIRST_LISTS, listPages } from "./first-lists"
import { GUIDES } from "./guides"
import { PAGE_GUIDES, pageGuideAt, PAGES_WITHOUT_GUIDE, type PageGuideId } from "./pages"
import { NEWS, NEWS_ID } from "./whats-new"
import { backStop, nextStop, type Stop } from "./run"

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]))

const routes = ["app/(dashboard)", "app/(sales)"]
  .flatMap(files)
  .filter((file) => file.endsWith("page.tsx"))
  .map((file) => file.replace(/^app\/\([a-z]+\)/, "").replace(/\/page\.tsx$/, ""))

test("every page has a guide, or a reason to have none", () => {
  const missing = routes.filter((route) => !pageGuideAt(route.replace(/\[\w+\]/g, "x1")) && !PAGES_WITHOUT_GUIDE.some((re) => re.test(route)))
  assert.deepEqual(missing, [])
})

test("every guide belongs to a page that exists", () => {
  const known = new Set(routes.map((route) => route.replace(/\[\w+\]/g, "*")))
  for (const [id, guide] of Object.entries(PAGE_GUIDES)) for (const path of guide.paths) assert.ok(known.has(path), `${id}: ${path}`)
})

test("a fixed page wins over a page with an id", () => {
  assert.equal(pageGuideAt("/sales/meetings/minutes"), "sales-minutes")
  assert.equal(pageGuideAt("/sales/meetings/minutes/abc"), "sales-minutes-write")
  assert.equal(pageGuideAt("/admin/accounting/journals/new"), "journal-write")
  assert.equal(pageGuideAt("/nowhere"), null)
})

test("the same address means another guide for another role", () => {
  assert.equal(pageGuideAt("/employee/leave"), "leave-me")
  assert.equal(pageGuideAt("/hr/leave"), "leave-decide")
  assert.equal(pageGuideAt("/finance/leave"), "leave-read")
})

test("every button and label in a page guide is really in the app", () => {
  const source = files("components").filter((file) => /\.tsx?$/.test(file) && !file.includes("test")).map((file) => readFileSync(file, "utf8")).join("\n")
  for (const [id, guide] of Object.entries(PAGE_GUIDES)) {
    for (const { at, say } of guide.stops) {
      const [kind, words] = at.split(/:(.*)/)
      if (words) assert.ok(source.includes(words.replaceAll("'", "&apos;")) || source.includes(words), `${id}: ${at}`)
      else assert.ok(["title", "stats", "table", "tabs", "section"].includes(kind), `${id}: ${at}`)
      // A button has the same name in both languages, because that is what is on the screen.
      if (kind === "button" && say.en.includes(words)) assert.ok(say.bn.includes(words), `${id}: ${words}`)
    }
  }
})

test("page guides are short and in both languages", () => {
  for (const [id, guide] of Object.entries(PAGE_GUIDES)) {
    assert.equal(guide.stops[0].at, "title", id)
    assert.ok(guide.stops.length >= 2 && guide.stops.length <= 5, id)
    for (const text of [guide.name, guide.about, ...guide.stops.map((stop) => stop.say)]) {
      assert.ok(text.en && /[\u0980-\u09ff]/.test(text.bn), `${id}: ${text.en}`)
      assert.ok(!/[—–]/.test(text.en + text.bn), text.en)
      for (const sentence of text.en.split(/[.?!] /)) assert.ok(sentence.split(" ").length <= 20, sentence)
    }
  }
})

test("a first list has three to six pages, and each one opens for that role", () => {
  for (const [id, list] of Object.entries(FIRST_LISTS)) {
    const pages = listPages(id as keyof typeof FIRST_LISTS)
    assert.ok(pages.length >= 3 && pages.length <= 6, id)
    for (const page of pages) assert.equal(pageGuideAt(page.href), page.id, `${id}: ${page.id}`)
    assert.ok(list.root)
  }
})

test("the server knows every page guide and list", async () => {
  const { GUIDE_STEPS } = await import(pathToFileURL(resolve(process.cwd(), "../server/src/modules/guide/guide.steps.ts")).href)
  const mine = [...Object.keys(GUIDES), ...Object.keys(PAGE_GUIDES), ...Object.keys(FIRST_LISTS), NEWS]
  assert.deepEqual(Object.keys(GUIDE_STEPS).sort(), mine.sort())
  for (const id of Object.keys(PAGE_GUIDES) as PageGuideId[]) assert.deepEqual(GUIDE_STEPS[id], ["look"])
  assert.ok(GUIDE_STEPS[NEWS].includes(NEWS_ID))
})

test("a guide jumps over a place that is not on the page", () => {
  const stops = ["title", "stats", "table"].map((at): Stop => ({ at, say: { en: at, bn: at } }))
  const on = (...places: string[]) => (at: string) => places.includes(at)
  assert.equal(nextStop(stops, 0, on("title", "table")), 2)
  assert.equal(nextStop(stops, 0, on("title")), null)
  assert.equal(nextStop(stops, 2, on("title", "stats", "table")), null)
  assert.equal(backStop(stops, 2, on("title", "table")), 0)
  assert.equal(backStop(stops, 2, on("title", "stats", "table")), 1)
  assert.equal(backStop(stops, 0, on("title")), null)
})
