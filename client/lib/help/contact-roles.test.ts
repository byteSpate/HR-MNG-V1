import assert from "node:assert/strict"
import test from "node:test"

import { CONTACT_ROLE_HELP, roleLabels } from "./contact-roles"

test("roleLabels names the roles a person has, Champion first", () => {
  assert.deepEqual(roleLabels({ isChampion: false, isEconomicBuyer: false }), [])
  assert.deepEqual(roleLabels({ isChampion: true, isEconomicBuyer: false }), ["Champion"])
  assert.deepEqual(roleLabels({ isChampion: false, isEconomicBuyer: true }), ["Economic Buyer"])
  assert.deepEqual(roleLabels({ isChampion: true, isEconomicBuyer: true }), ["Champion", "Economic Buyer"])
})

test("the short lines say what each role is", () => {
  assert.equal(CONTACT_ROLE_HELP.CHAMPION.short, "Supports us inside the company and helps us win.")
  assert.equal(CONTACT_ROLE_HELP.ECONOMIC_BUYER.short, "Has the final say on spending the money.")
})

test("no help text uses an em-dash", () => {
  for (const help of Object.values(CONTACT_ROLE_HELP)) {
    for (const value of Object.values(help)) assert.ok(!value.includes("\u2014"), value)
  }
})
