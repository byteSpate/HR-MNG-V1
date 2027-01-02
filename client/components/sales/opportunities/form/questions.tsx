"use client"

import type { ReactNode } from "react"

import type { BriefCurrentTool, BriefPlatform, BriefReplaceKind, BriefWorkKind } from "@/lib/api/types"
import { Field } from "@/components/dashboard/record-kit"
import { ChoiceChips, type Choice } from "@/components/sales/shared/choice-chips"
import { Input } from "@/components/ui/input"
import type { BriefFields } from "./form-state"

const UNKNOWN = "UNKNOWN"
const NOT_KNOWN = { value: UNKNOWN, label: "Not known yet" } as const

export const REPLACE_CHOICES: Choice<BriefReplaceKind>[] = [{ value: "NEW", label: "New" }, { value: "REPLACING", label: "Replacing old" }, { value: "ADDING", label: "Adding to old" }]
export const WORK_CHOICES: Choice<BriefWorkKind>[] = [{ value: "NEW_APP", label: "New app" }, { value: "CHANGE_APP", label: "Change an app they have" }, { value: "REPLACE_APP", label: "Replace an old one" }]
export const TOOL_CHOICES: Choice<BriefCurrentTool>[] = [{ value: "PAPER_OR_EXCEL", label: "Paper or Excel" }, { value: "OTHER_SOFTWARE", label: "Another software" }, { value: "NOTHING", label: "Nothing" }]
export const PLATFORM_CHOICES: Choice<BriefPlatform>[] = [{ value: "WEB", label: "Web" }, { value: "MOBILE", label: "Mobile" }, { value: "BOTH", label: "Both" }]
const YES_NO: Choice<"YES" | "NO">[] = [{ value: "YES", label: "Yes" }, { value: "NO", label: "No" }]

/** Every question can stay "Not known yet", so nobody has to guess. */
function Question<T extends string>({ label, hint, choices, value, onChange }: { label: string; hint?: ReactNode; choices: Choice<T>[]; value: T | null; onChange: (next: T | null) => void }) {
  return (
    <Field label={label} hint={hint}>
      <ChoiceChips<T | typeof UNKNOWN> label={label} choices={[...choices, NOT_KNOWN]} value={value ?? UNKNOWN} onChange={(v) => onChange(v === UNKNOWN ? null : v)} />
    </Field>
  )
}

function YesNo({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean | null; onChange: (next: boolean | null) => void }) {
  return <Question label={label} hint={hint} choices={YES_NO} value={value === null ? null : value ? "YES" : "NO"} onChange={(v) => onChange(v === null ? null : v === "YES")} />
}

interface Props {
  brief: BriefFields
  set: (change: Partial<BriefFields>) => void
}

export function NetworkingQuestions({ brief, set }: Props) {
  return (
    <>
      <Question label="New, or replacing old?" choices={REPLACE_CHOICES} value={brief.replaceKind} onChange={(replaceKind) => set({ replaceKind })} />
      <YesNo label="Must we install it?" hint="It helps when you mark it Won: products only, or a solution." value={brief.mustInstall} onChange={(mustInstall) => set({ mustInstall })} />
      <Field label="Brand they want" htmlFor="opp-brand" hint="Optional.">
        <Input id="opp-brand" maxLength={120} value={brief.brandWanted} onChange={(e) => set({ brandWanted: e.target.value })} placeholder="Dell, or any" />
      </Field>
    </>
  )
}

/** `said` is what the account's own profile already answers, so nobody asks the customer twice. */
export function SoftwareQuestions({ brief, set, said }: Props & { said: { inUse: string | null; wanted: string | null } }) {
  return (
    <>
      {said.wanted ? <Said title="They told us they want">{said.wanted}</Said> : null}
      <Question label="What kind of work?" choices={WORK_CHOICES} value={brief.workKind} onChange={(workKind) => set({ workKind })} />
      {said.inUse ? <Said title="They told us they use">{said.inUse}</Said> : null}
      <Question label="What do they use now?" choices={TOOL_CHOICES} value={brief.currentTool} onChange={(currentTool) => set({ currentTool })} />
      <Field label="How many people will use it?" htmlFor="opp-user-count" hint="Optional.">
        <Input id="opp-user-count" inputMode="numeric" value={brief.userCount} onChange={(e) => set({ userCount: e.target.value })} placeholder="25" className="sm:max-w-48" />
      </Field>
      <Question label="Where will they use it?" choices={PLATFORM_CHOICES} value={brief.platform} onChange={(platform) => set({ platform })} />
      <YesNo label="Must it connect to another system?" value={brief.mustConnect} onChange={(mustConnect) => set({ mustConnect })} />
      {brief.mustConnect ? (
        <Field label="Which system?" htmlFor="opp-connect" hint="Optional.">
          <Input id="opp-connect" maxLength={200} value={brief.connectTo} onChange={(e) => set({ connectTo: e.target.value })} placeholder="Tally, or the HR app" />
        </Field>
      ) : null}
    </>
  )
}

function Said({ title, children }: { title: string; children: string }) {
  return (
    <p className="rounded-md bg-surface-subtle px-3 py-2 text-caption leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
      <span className="font-bold">{title}: </span>
      {children}
    </p>
  )
}
