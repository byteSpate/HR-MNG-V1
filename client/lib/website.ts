/** A link for a web address somebody typed, or null when it is not one. Only http and https ever open. */
export function websiteHref(typed: string): string | null {
  const text = typed.trim()
  if (!text || /\s/.test(text)) return null
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
    // "javascript:alert(1)" after https:// is a bad port or a name with no dot.
    return url.hostname.includes(".") ? url.href : null
  } catch {
    return null
  }
}

export function mapsHref(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}
