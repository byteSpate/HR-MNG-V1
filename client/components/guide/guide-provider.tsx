"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { Spotlight } from "@/components/guide/spotlight"
import { addGuideMarks, getMyGuides, setGuideLanguage, type MyGuides } from "@/lib/api/guides"
import { useSession } from "@/lib/auth/session-context"
import type { FirstListId } from "@/lib/guides/first-lists"
import { guideOf, HIDDEN, isGuide, UI, type GuideId } from "@/lib/guides/guides"
import { LOOK, pageGuideAt, pageGuideOf, type PageGuideId } from "@/lib/guides/pages"
import { firstStop, inWords, type GuideLanguage, type GuideStep } from "@/lib/guides/run"
import { isPlaceThere } from "@/components/guide/places"

/** One entry for each person: a session can end by itself, and the next person signs in in the same tab. */
const guidesKey = (userId: string | undefined) => ["guides", userId]

/** Every guide that is saved under a name. */
export type AnyGuideId = GuideId | PageGuideId | FirstListId

interface GuideContext {
  /** The list of steps on the page that is open. */
  guide: GuideId | FirstListId | null
  setGuide: (guide: GuideId | FirstListId | null) => void
  /** The short look at the page that is open. */
  page: PageGuideId | null
  /** Undefined until the server has answered. Then nothing of the guide is drawn. */
  mine: MyGuides | undefined
  language: GuideLanguage
  setLanguage: (language: GuideLanguage) => void
  /** The person asked for the steps with the `?`, after putting them away. */
  asked: boolean
  setAsked: (asked: boolean) => void
  mark: (guide: AnyGuideId, steps: string[]) => void
  /** The work of one step was really done, with or without the guide. */
  done: (step: string) => void
  show: (guide: GuideId, step: string) => void
  /** Opens the page if it is another one, then explains it. */
  look: (page: PageGuideId, href: string) => void
}

const lookStep = (id: PageGuideId): GuideStep => ({ id: LOOK, ...pageGuideOf(id), isLook: true })

const Context = createContext<GuideContext | null>(null)

/** Holds the guide that runs, so it goes on when a step opens another page. */
export function GuideProvider({ children }: { children: ReactNode }) {
  const { accessToken, user } = useSession()
  const userId = user?.id
  const queryClient = useQueryClient()
  const pathname = usePathname()
  const router = useRouter()
  const page = pageGuideAt(pathname)
  const [guide, setGuide] = useState<GuideId | FirstListId | null>(null)
  const [asked, setAsked] = useState(false)
  const [tour, setTour] = useState<{ guide: GuideId; step: string; i: number } | null>(null)
  const [looking, setLooking] = useState<{ page: PageGuideId; from: string; href: string; i: number; hasArrived: boolean } | null>(null)
  // A look belongs to one page. It ends when the person goes somewhere else.
  if (looking && !looking.hasArrived && pathname === looking.href) setLooking({ ...looking, hasArrived: true })
  if (looking && pathname !== looking.href && (looking.hasArrived || pathname !== looking.from)) setLooking(null)

  const { data: mine } = useQuery({
    queryKey: guidesKey(userId),
    queryFn: () => getMyGuides(accessToken!),
    enabled: !!accessToken && !!userId && (guide !== null || page !== null),
    staleTime: Infinity,
  })
  const language = mine?.language ?? "EN"

  const mark = useCallback(
    (id: AnyGuideId, steps: string[]) => {
      const before = queryClient.getQueryData<MyGuides>(guidesKey(userId))
      const have = before?.marks[id] ?? []
      const fresh = steps.filter((step) => !have.includes(step))
      if (!before || !accessToken || fresh.length === 0) return
      queryClient.setQueryData<MyGuides>(guidesKey(userId), { ...before, marks: { ...before.marks, [id]: [...have, ...fresh] } })
      // A tick that is not saved only comes back as an open step after a reload. That needs no error on the page.
      addGuideMarks(accessToken, id, fresh).catch(() => {})
    },
    [accessToken, queryClient, userId]
  )

  const setLanguage = useCallback(
    (next: GuideLanguage) => {
      const before = queryClient.getQueryData<MyGuides>(guidesKey(userId))
      if (!before || !accessToken) return
      queryClient.setQueryData<MyGuides>(guidesKey(userId), { ...before, language: next })
      setGuideLanguage(accessToken, next).catch(() => {})
    },
    [accessToken, queryClient, userId]
  )

  const step = tour ? guideOf(tour.guide).steps.find((s) => s.id === tour.step) : undefined

  const finish = useCallback(() => {
    if (!tour || !step) return
    mark(tour.guide, [tour.step])
    setTour(null)
    toast.success(`${inWords(UI.finished, language)}: ${inWords(step.name, language)}`)
    // Back to the list, where the next step is.
    if (!document.querySelector('[role="dialog"]:not([data-guide-box])')) {
      document.querySelector("[data-start-here]")?.scrollIntoView({ block: "center", behavior: "instant" })
    }
  }, [tour, step, mark, language])

  const done = useCallback(
    (id: string) => {
      const running = tour?.step === id
      if (running && step && tour.i === step.stops.length - 1) return finish()
      const owner = running ? tour.guide : guide
      if (owner && isGuide(owner) && guideOf(owner).steps.some((s) => s.id === id)) mark(owner, [id])
    },
    [tour, step, guide, finish, mark]
  )

  const show = useCallback((id: GuideId, stepId: string) => {
    const stops = guideOf(id).steps.find((s) => s.id === stepId)?.stops ?? []
    const i = firstStop(stops, isPlaceThere)
    if (i < 0) return
    // The last message would lie over the place that is lit now.
    toast.dismiss()
    setTour({ guide: id, step: stepId, i })
  }, [])

  const look = useCallback(
    (id: PageGuideId, href: string) => {
      toast.dismiss()
      setLooking({ page: id, from: pathname, href, i: 0, hasArrived: false })
      if (href !== pathname) router.push(href)
    },
    [pathname, router]
  )

  const value = useMemo(
    () => ({ guide, setGuide, page, mine, language, setLanguage, asked, setAsked, mark, done, show, look }),
    [guide, page, mine, language, setLanguage, asked, mark, done, show, look]
  )

  return (
    <Context value={value}>
      {children}
      {tour && step ? (
        // The key makes a new layer for each stop. A layer made after a window opened is not
        // "outside" that window, so a press on Next does not close it.
        <Spotlight
          key={`${tour.step}-${tour.i}`}
          step={step}
          i={tour.i}
          language={language}
          onMove={(i) => setTour({ ...tour, i })}
          onFinish={finish}
          onClose={() => setTour(null)}
          onLanguage={setLanguage}
        />
      ) : null}
      {looking?.hasArrived ? (
        <Spotlight
          key={`${looking.page}-${looking.i}`}
          step={lookStep(looking.page)}
          i={looking.i}
          language={language}
          onMove={(i) => setLooking({ ...looking, i })}
          onFinish={() => { mark(looking.page, [LOOK]); setLooking(null) }}
          // Put away, but not learned: the words by the `?` go, and a first list shows no tick.
          onClose={() => { mark(looking.page, [HIDDEN]); setLooking(null) }}
          onLanguage={setLanguage}
        />
      ) : null}
    </Context>
  )
}

/** Null outside a dashboard, for example on a sign-in page. */
export const useGuide = () => useContext(Context)

/** Tells the guide which one belongs to this page, for as long as the page is open. */
export function useGuideOfPage(id: GuideId | FirstListId | null) {
  const setGuide = useGuide()?.setGuide
  useEffect(() => {
    if (!setGuide || !id) return
    setGuide(id)
    return () => setGuide(null)
  }, [setGuide, id])
}

export const isHidden = (mine: MyGuides | undefined, id: AnyGuideId) => mine?.marks[id]?.includes(HIDDEN) ?? false
