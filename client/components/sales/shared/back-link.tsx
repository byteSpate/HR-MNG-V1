"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useSyncExternalStore } from "react"

import { hasInAppPageBehind } from "@/lib/nav/in-app-back"

/*
 * The "←" link at the top of a record (owner, 2026-12-10). It used to always
 * go to one list (All Accounts), even for someone who came from My Accounts or
 * the funnel. Now it goes back to the page you came from, at the same place on
 * that page. Opened from a shared link, there is no page behind, so it goes to
 * `href` instead.
 */
const noSubscribe = () => () => {}

export function BackLink({ href, label }: { href: string; label: string }) {
  const router = useRouter()
  // False on the server, which cannot know the visitor's history.
  const goBack = useSyncExternalStore(noSubscribe, hasInAppPageBehind, () => false)
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (!goBack || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        router.back()
      }}
      className="text-caption font-semibold text-ink-muted hover:underline"
    >
      {goBack ? "← Back" : `← ${label}`}
    </Link>
  )
}
