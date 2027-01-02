"use client"

import type { OpportunityBrief, OpportunityDetail } from "@/lib/api/types"
import { dayText } from "@/lib/day"
import { Panel, PanelHeading } from "@/components/sales/shared/panel"
import { Button } from "@/components/ui/button"
import { PLATFORM_CHOICES, REPLACE_CHOICES, TOOL_CHOICES, WORK_CHOICES } from "./form/questions"

const word = <T extends string>(choices: readonly { value: T; label: string }[], value: T | null) => choices.find((c) => c.value === value)?.label ?? null
const yesNo = (value: boolean | null) => (value === null ? null : value ? "Yes" : "No")

function answersOf(track: OpportunityDetail["track"], b: OpportunityBrief): [string, string | null][] {
  return track === "NETWORKING"
    ? [["New, or replacing old", word(REPLACE_CHOICES, b.replaceKind)], ["We must install it", yesNo(b.mustInstall)], ["Brand they want", b.brandWanted]]
    : [
        ["Kind of work", word(WORK_CHOICES, b.workKind)], ["They use now", word(TOOL_CHOICES, b.currentTool)], ["People who will use it", b.userCount === null ? null : String(b.userCount)],
        ["Where they will use it", word(PLATFORM_CHOICES, b.platform)], ["Connects to another system", b.mustConnect && b.connectTo ? b.connectTo : yesNo(b.mustConnect)], ["Must go live by", b.goLiveOn ? dayText(b.goLiveOn) : null],
      ]
}

/** What we know about the job, and who we are talking to. What nobody knows yet is one short line. */
export function OpportunityAboutPanel({ deal, onEdit }: { deal: OpportunityDetail; onEdit?: () => void }) {
  const answers = answersOf(deal.track, deal.brief)
  const known = answers.filter(([, value]) => value !== null)
  const unknown = answers.filter(([, value]) => value === null).map(([label]) => label.toLowerCase())
  return (
    <Panel>
      <PanelHeading title="About this Opportunity" action={onEdit ? <Button type="button" variant="outline" onClick={onEdit} className="h-8 px-3 text-caption font-bold">Edit</Button> : undefined} />
      <dl className="grid gap-x-6 gap-y-3 text-body-sm sm:grid-cols-2 lg:grid-cols-3">
        {known.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-caption text-ink-muted">{label}</dt>
            <dd className="font-semibold [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
        <div className="min-w-0 sm:col-span-full">
          <dt className="text-caption text-ink-muted">Who we are talking to</dt>
          <dd>
            {deal.contacts.length === 0 ? <span className="text-ink-muted">Nobody chosen yet</span> : (
              <ul className="mt-1 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {deal.contacts.map((c) => (
                  <li key={c.id} className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="font-semibold">{c.name}</span>
                    <span className="block text-caption text-ink-muted">
                      {[c.designation, c.isChampion ? "Champion" : null, c.isEconomicBuyer ? "Economic Buyer" : null].filter(Boolean).join(" · ")}
                      {c.phone ? <>{" "}<a href={`tel:${c.phone}`} className="font-semibold whitespace-nowrap text-action-ink underline underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">{c.phone}</a></> : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
      </dl>
      {unknown.length > 0 ? <p className="mt-3 text-caption text-ink-muted">Not known yet: {unknown.join(", ")}.</p> : null}
    </Panel>
  )
}
