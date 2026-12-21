import { describe, expect, it } from "vitest"
import { deliverySchema } from "../opportunities/line.delivery"
import { addChangeSchema, updateProjectSchema } from "./project.validators"

const message = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.success ? null : result.error!.issues[0].message

describe("part 2 forms answer in easy English", () => {
  it("names a wrong date plainly", () => {
    const plain = "Choose a real date, like 2026-12-31."
    expect(message(updateProjectSchema.safeParse({ goLiveOn: "2026-02-30" }))).toBe(plain)
    expect(message(updateProjectSchema.safeParse({ supportEndsOn: "soon" }))).toBe(plain)
    expect(message(deliverySchema.safeParse({ deliveredOn: "2026-02-30" }))).toBe(plain)
    expect(message(deliverySchema.safeParse({ warrantyEndsOn: "next year" }))).toBe(plain)
    expect(message(addChangeSchema.safeParse({ title: "Reports", askedOn: "2026-13-01" }))).toBe(plain)
  })

  it("asks for a change title and whole extra days", () => {
    expect(message(addChangeSchema.safeParse({ title: " ", askedOn: "2026-01-01" }))).toBe("Write what the customer asked for.")
    expect(message(addChangeSchema.safeParse({ title: "Reports", askedOn: "2026-01-01", extraDays: -1 })))
      .toBe("Extra days must be a whole number, 0 or more.")
    expect(message(addChangeSchema.safeParse({ title: "Reports", askedOn: "2026-01-01", extraDays: 1.5 })))
      .toBe("Extra days must be a whole number, 0 or more.")
  })
})
