import assert from "node:assert/strict"
import test from "node:test"

/** A browser history small enough to read: entries, a place in them, and a later `popstate`. */
function fakeWindow(start: string) {
  const entries = [{ url: start, state: { __NA: true } as Record<string, unknown> | null }]
  let at = 0
  const listeners: ((e: PopStateEvent) => void)[] = []
  const go = (n: number) => void setTimeout(() => {
    at += n
    for (const l of listeners) l({ stopImmediatePropagation() {} } as PopStateEvent)
  }, 0)
  const full = (url?: string | URL | null) => (url ? new URL(url, entries[at].url).href : entries[at].url)
  return {
    entries,
    address: () => entries[at].url,
    window: {
      setTimeout, clearTimeout,
      addEventListener: (_: string, l: (e: PopStateEvent) => void) => listeners.push(l),
      get location() { return new URL(entries[at].url) },
      history: {
        get state() { return entries[at].state },
        pushState(state: Record<string, unknown> | null, _: string, url?: string | URL) {
          entries.splice(at + 1, Infinity, { url: full(url), state })
          at += 1
        },
        replaceState(state: Record<string, unknown> | null, _: string, url?: string | URL) { entries[at] = { url: full(url), state } },
        go, back: () => go(-1),
      },
    },
  }
}
const wait = () => new Promise((done) => setTimeout(done, 10))
const PAGE = "https://app.test/sales/opportunities"

async function setup() {
  const fake = fakeWindow(PAGE)
  Object.assign(globalThis, { window: fake.window })
  return { fake, nav: await import("./window-back") }
}

test("what was chosen in a window stays in the address, however it closes", async () => {
  const { fake, nav } = await setup()
  let closed = 0
  // Closed with its own button.
  const close = nav.addWindowStep(() => (closed += 1))
  await wait()
  nav.replaceAddress(new URL(`${PAGE}?stage=POC`))
  close()
  await wait()
  assert.equal(fake.address(), `${PAGE}?stage=POC`)
  assert.equal(closed, 0)

  // Closed with the phone's Back.
  nav.addWindowStep(() => (closed += 1))
  await wait()
  nav.replaceAddress(new URL(`${PAGE}?stage=POC&mine=true`))
  fake.window.history.back()
  await wait()
  assert.equal(fake.address(), `${PAGE}?stage=POC&mine=true`)
  assert.equal(closed, 1)
  assert.equal(fake.window.history.state?.__window, undefined)
})

test("a page opened while the window closes keeps its own address", async () => {
  const { fake, nav } = await setup()
  const close = nav.addWindowStep(() => {})
  await wait()
  nav.replaceAddress(new URL(`${PAGE}?stage=POC`))
  fake.window.history.pushState({ __NA: true }, "", "/sales/accounts/1")
  close()
  await wait()
  assert.equal(fake.address(), "https://app.test/sales/accounts/1")
})
