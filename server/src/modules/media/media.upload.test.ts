import { describe, expect, it } from "vitest"

import {
  AVATAR_LIMITS,
  DOCUMENT_LIMITS, SALES_DOCUMENT_LIMITS,
  SPREADSHEET_LIMITS,
  extensionOf,
} from "./media.upload"

describe("extensionOf", () => {
  it("lowercases the extension", () => {
    expect(extensionOf("Scan.PDF")).toBe("pdf")
  })

  it("takes the LAST dot, so a dotted name does not smuggle a format", () => {
    expect(extensionOf("contract.pdf.exe")).toBe("exe")
  })

  it("returns an empty string when there is no extension", () => {
    expect(extensionOf("noextension")).toBe("")
  })
})

describe("limits", () => {
  it("caps avatars at 5 MB and documents at 10 MB, the most the file store takes", () => {
    expect(AVATAR_LIMITS.maxBytes).toBe(5 * 1024 * 1024)
    expect(DOCUMENT_LIMITS.maxBytes).toBe(10 * 1024 * 1024)
  })

  it("caps sales documents at 10 MB, the most the file store takes", () => {
    expect(SALES_DOCUMENT_LIMITS.maxBytes).toBe(10 * 1024 * 1024)
  })

  it("allows only image formats for avatars", () => {
    expect(AVATAR_LIMITS.allowedFormats).toEqual(["jpg", "jpeg", "png", "webp"])
  })

  it("allows pdf for documents but not webp", () => {
    expect(DOCUMENT_LIMITS.allowedFormats).toContain("pdf")
    expect(DOCUMENT_LIMITS.allowedFormats).not.toContain("webp")
  })
})

describe("SPREADSHEET_LIMITS", () => {
  it("accepts the two formats parseSheet can actually read", () => {
    expect(SPREADSHEET_LIMITS.allowedFormats).toEqual(["xlsx", "csv"])
  })

  it("rejects document formats — an import is not a scanned contract", () => {
    // The bug this test exists for: the import routes were wired to
    // DOCUMENT_LIMITS, so multer refused every .xlsx before the parser ran.
    expect(SPREADSHEET_LIMITS.allowedFormats).not.toContain("pdf")
    expect(SPREADSHEET_LIMITS.allowedFormats).not.toContain("png")
  })

  it("caps at 15 MB, matching the client's SPREADSHEET_MAX_BYTES", () => {
    expect(SPREADSHEET_LIMITS.maxBytes).toBe(15 * 1024 * 1024)
  })
})
