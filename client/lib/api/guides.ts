import { apiFetch } from "@/lib/api/client"
import type { GuideLanguage } from "@/lib/guides/run"

export interface MyGuides {
  language: GuideLanguage
  /** Finished steps by guide. `hidden` in the list means the person put the guide away. */
  marks: Partial<Record<string, string[]>>
}

export const getMyGuides = (accessToken: string) => apiFetch<MyGuides>("/api/guides", { accessToken })

export const addGuideMarks = (accessToken: string, guide: string, steps: string[]) =>
  apiFetch<void>(`/api/guides/${guide}/marks`, { method: "POST", accessToken, body: JSON.stringify({ steps }) })

export const setGuideLanguage = (accessToken: string, language: GuideLanguage) =>
  apiFetch<void>("/api/guides/language", { method: "PUT", accessToken, body: JSON.stringify({ language }) })
