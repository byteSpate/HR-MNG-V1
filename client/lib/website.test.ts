import assert from "node:assert/strict"
import { test } from "node:test"

import { mapsHref, websiteHref } from "./website"

test("a typed web address becomes a link, and anything else does not", () => {
  assert.equal(websiteHref("https://example.com/a"), "https://example.com/a")
  assert.equal(websiteHref("www.example.com"), "https://www.example.com/")
  assert.equal(websiteHref(" example.com "), "https://example.com/")
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "none", "ask Rahim", ""]) assert.equal(websiteHref(bad), null, bad)
})

test("an address opens as a search on the map", () => {
  assert.equal(mapsHref("Road 17, Banani & Co"), "https://www.google.com/maps/search/?api=1&query=Road%2017%2C%20Banani%20%26%20Co")
})
