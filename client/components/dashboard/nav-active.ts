/**
 * Whether a page sits at a menu link, or under it. The menu's own first page
 * (`rootHref`) holds only itself: every other page's address starts with it.
 */
export function isInside(pathname: string, href: string, rootHref: string): boolean {
  return pathname === href || (href !== rootHref && pathname.startsWith(`${href}/`))
}
