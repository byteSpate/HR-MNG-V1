"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiAddLine, RiExternalLinkLine, RiFileLine } from "@remixicon/react"

import {
  addDocumentFile, addDocumentLink, listDocumentLinks, openDocument, removeDocumentLink, updateDocument,
} from "@/lib/api/sales/opportunities"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { DocumentLinkSummary, DocumentSharing, SalesDocumentType } from "@/lib/api/types"
import { dayOfMoment } from "@/lib/day"
import { documentFamilies } from "@/lib/project-plan"
import { AppDialog } from "@/components/ds/app-dialog"
import { ConfirmDeleteDialog, DialogActions, Field, FormError, PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { STAGE_LABEL } from "@/components/sales/shared/sales-shared"
import { Panel, PanelHeading } from "@/components/sales/shared/panel"
import { Button } from "@/components/ui/button"
import { DOCUMENT_MAX_BYTES, FileUpload } from "@/components/ui/file-upload"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"

const TYPE_LABEL: Record<SalesDocumentType, string> = {
  PROPOSAL: "Proposal", SRS: "SRS", DESIGN: "Design", CONTRACT: "Contract", MEETING_NOTES: "Meeting notes",
  TEST_REPORT: "Test report", USER_GUIDE: "User guide", OTHER: "Other",
}
const SHARING_LABEL: Record<DocumentSharing, string> = { INTERNAL: "Internal", CLIENT: "Can be shared with client" }
const FILE_KINDS = ["pdf", "doc", "docx", "xls", "xlsx", "jpg", "jpeg", "png"]
const SELECT = "h-9 w-full rounded-md border border-line bg-surface px-2 text-body-sm focus:outline-none focus:ring-2 focus:ring-ink/20"
const LINK = "h-auto p-0 text-caption font-bold pointer-coarse:py-2"

const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

/**
 * The files and links of one Opportunity (spec 2026-09-28 §1.5, and the
 * owner's list of 2026-12-24). The Opportunity and its Project show this same
 * panel, so there is one list. Every version stays in it.
 */
export function DocumentsPanel({
  opportunityId, canManage, canRemoveLinks = true,
}: {
  opportunityId: string
  canManage: boolean
  /** A Sales Admin can switch removing documents off for Sales Users. For looks only. */
  canRemoveLinks?: boolean
}) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  // `true` adds a new document. A document adds its next version.
  const [adding, setAdding] = useState<DocumentLinkSummary | true | null>(null)
  const [changing, setChanging] = useState<DocumentLinkSummary | null>(null)
  const [removing, setRemoving] = useState<DocumentLinkSummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  const key = salesKeys.opportunityDocuments(opportunityId)
  const query = useQuery({ queryKey: key, queryFn: () => listDocumentLinks(accessToken!, opportunityId), enabled: !!accessToken })
  const saved = () => { setAdding(null); setChanging(null); setError(null); void queryClient.invalidateQueries({ queryKey: key }); void queryClient.invalidateQueries({ queryKey: salesKeys.opportunityOverview(opportunityId) }) }

  const remove = useMutation({
    mutationFn: (id: string) => removeDocumentLink(accessToken!, id),
    onSuccess: saved,
    onError: (err) => setError(toMessage(err)),
    onSettled: () => setRemoving(null),
  })
  const open = useMutation({
    mutationFn: async (doc: DocumentLinkSummary) => {
      // Opened before the wait, or the browser stops it as a pop-up.
      const tab = window.open("", "_blank")
      try {
        const { url } = await openDocument(accessToken!, doc.id)
        if (!tab) { window.location.assign(url); return }
        tab.opener = null
        tab.location.href = url
      } catch (err) {
        tab?.close()
        throw err
      }
    },
    onSuccess: () => setError(null),
    onError: (err) => setError(toMessage(err)),
  })

  const name = (d: DocumentLinkSummary) => {
    const look = "inline-flex h-auto min-w-0 items-center justify-start gap-1 p-0 text-left text-body-sm font-semibold whitespace-normal hover:underline [overflow-wrap:anywhere]"
    if (d.file) {
      return (
        <Button type="button" variant="link" disabled={open.isPending} onClick={() => open.mutate(d)} className={`${look} text-ink`}>
          {d.name} <RiFileLine className="size-3.5 shrink-0" aria-hidden />
        </Button>
      )
    }
    if (d.url) {
      return (
        <a href={d.url} target="_blank" rel="noopener noreferrer" className={look}>
          {d.name} <RiExternalLinkLine className="size-3.5 shrink-0" aria-hidden />
        </a>
      )
    }
    return <span className="text-body-sm font-semibold">{d.name} <span className={`font-normal ${TONE.muted}`}>(only admins can open this)</span></span>
  }
  const facts = (d: DocumentLinkSummary) => (
    <span className={`text-caption [overflow-wrap:anywhere] ${TONE.muted}`}>
      {[
        `Version ${d.version}`,
        d.file ? `${d.file.format.toUpperCase()}, ${sizeText(d.file.bytes)}` : "Link",
        d.createdByName ?? "Someone", dayOfMoment(d.createdAt), STAGE_LABEL[d.stage],
      ].join(" · ")}
    </span>
  )
  const removeButton = (d: DocumentLinkSummary) =>
    d.canRemove && canRemoveLinks ? (
      <Button type="button" variant="link" onClick={() => setRemoving(d)} className={`${LINK} text-danger`}>Remove</Button>
    ) : null

  return (
    <Panel>
      <PanelHeading
        title="Documents"
        action={canManage ? (
          <Button type="button" variant="outline" onClick={() => setAdding(true)} className="h-8 gap-1 text-caption font-bold">
            <RiAddLine className="size-3.5" aria-hidden /> Add document
          </Button>
        ) : undefined}
      />
      {error ? <PanelAlert>{error}</PanelAlert> : null}

      {query.isPending ? (
        <div className="space-y-2"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
      ) : query.isError ? (
        <PanelAlert>{toMessage(query.error)}</PanelAlert>
      ) : query.data.length === 0 ? (
        <p className={`text-caption ${TONE.muted}`}>No documents yet. Add a file or a link, such as an SRS or a proposal.</p>
      ) : (
        <ul className="divide-y divide-line">
          {documentFamilies(query.data).map(({ latest: d, older }) => (
            <li key={d.familyId} className="grid gap-1 py-3">
              <div className="flex flex-wrap items-center gap-2">
                {name(d)}
                {d.kind === "GENERAL" ? (
                  <>
                    <Tag label={TYPE_LABEL[d.docType]} tone="neutral" />
                    <Tag label={SHARING_LABEL[d.sharing]} tone={d.sharing === "CLIENT" ? "green" : "neutral"} />
                  </>
                ) : <Tag label="Costing and BOQ" tone="neutral" />}
              </div>
              {facts(d)}
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {canManage && d.kind === "GENERAL" ? (
                  <>
                    <Button type="button" variant="link" onClick={() => setAdding(d)} className={LINK}>Add new version</Button>
                    <Button type="button" variant="link" onClick={() => setChanging(d)} className={LINK}>Change type or sharing</Button>
                  </>
                ) : null}
                {removeButton(d)}
              </div>
              {older.length > 0 ? (
                <details>
                  <summary className="cursor-pointer text-caption font-bold text-ink-muted">Older versions ({older.length})</summary>
                  <ul className="mt-1 divide-y divide-line border-l-2 border-line pl-3">
                    {older.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">{name(o)}{facts(o)}{removeButton(o)}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <AddDocumentDialog opportunityId={opportunityId} previous={adding === true ? null : adding} onClose={() => setAdding(null)} onSaved={saved} />
      ) : null}
      {changing ? <ChangeDocumentDialog doc={changing} onClose={() => setChanging(null)} onSaved={saved} /> : null}
      <ConfirmDeleteDialog
        open={removing !== null}
        what={removing ? `${removing.name}, version ${removing.version}` : "this document"}
        detail="Other versions stay."
        pending={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id)}
      />
    </Panel>
  )
}

function TypeAndSharing({
  docType, sharing, onChange,
}: {
  docType: SalesDocumentType
  sharing: DocumentSharing
  onChange: (next: { docType?: SalesDocumentType; sharing?: DocumentSharing }) => void
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Type" htmlFor="doc-type">
        <select id="doc-type" className={SELECT} value={docType} onChange={(e) => onChange({ docType: e.target.value as SalesDocumentType })}>
          {Object.entries(TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Field>
      <Field label="Who is it for?" htmlFor="doc-sharing" help="This is a label for our team. The app does not send the file to the client.">
        <select id="doc-sharing" className={SELECT} value={sharing} onChange={(e) => onChange({ sharing: e.target.value as DocumentSharing })}>
          {Object.entries(SHARING_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Field>
    </div>
  )
}

function AddDocumentDialog({
  opportunityId, previous, onClose, onSaved,
}: {
  opportunityId: string
  /** Set when this is the next version of a document already here. */
  previous: DocumentLinkSummary | null
  onClose: () => void
  onSaved: () => void
}) {
  const { accessToken } = useSession()
  const [how, setHow] = useState<"file" | "link">("file")
  const [file, setFile] = useState<File | null>(null)
  const [draft, setDraft] = useState({
    name: previous?.name ?? "", url: "", docType: previous?.docType ?? ("OTHER" as const), sharing: previous?.sharing ?? ("INTERNAL" as const),
  } as { name: string; url: string; docType: SalesDocumentType; sharing: DocumentSharing })
  const set = (next: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...next }))
  const url = draft.url.trim()

  const save = useMutation({
    mutationFn: () => {
      // A new version keeps the type and sharing of the document it follows.
      const details = {
        name: draft.name.trim(),
        ...(previous ? { newVersionOf: previous.id } : { docType: draft.docType, sharing: draft.sharing }),
      }
      return how === "file"
        ? addDocumentFile(accessToken!, opportunityId, file!, details)
        : addDocumentLink(accessToken!, opportunityId, { ...details, url })
    },
    onSuccess: onSaved,
  })
  const ready = draft.name.trim() !== "" && (how === "file" ? file !== null : url.startsWith("https://"))

  return (
    <AppDialog
      open
      onOpenChange={(open) => { if (!open && !save.isPending) onClose() }}
      title={previous ? `Add a new version of ${previous.name}` : "Add document"}
      description={previous ? "The old version is kept." : undefined}
      footer={<DialogActions pending={save.isPending} disabled={!ready} submitLabel="Save document" onCancel={onClose} onSubmit={() => save.mutate()} />}
    >
      <div className="grid gap-3">
        <div role="radiogroup" aria-label="File or link" className="flex gap-4 text-body-sm">
          {(["file", "link"] as const).map((value) => (
            <label key={value} className="flex items-center gap-2 py-1">
              <input type="radio" name="doc-how" checked={how === value} onChange={() => { save.reset(); setHow(value) }} />
              {value === "file" ? "Upload a file" : "Add a link"}
            </label>
          ))}
        </div>
        {how === "file" ? (
          <Field label="File" hint="PDF, Word, Excel, JPG or PNG, up to 10 MB.">
            <FileUpload
              accept={FILE_KINDS}
              maxBytes={DOCUMENT_MAX_BYTES}
              label={file ? "Choose another file" : "Choose file"}
              onSelect={(chosen) => {
                setFile(chosen)
                if (!draft.name.trim()) set({ name: chosen.name.replace(/\.[^.]+$/, "").slice(0, 120) })
              }}
            />
            {file ? <p className="text-body-sm font-semibold [overflow-wrap:anywhere]">{file.name} ({sizeText(file.size)})</p> : null}
          </Field>
        ) : (
          <Field label="Web address" htmlFor="doc-url">
            <Input id="doc-url" value={draft.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://drive.google.com/..." />
            {url !== "" && !url.startsWith("https://") ? <FormError>The web address must start with https://</FormError> : null}
          </Field>
        )}
        <Field label="Name" htmlFor="doc-name">
          <Input id="doc-name" maxLength={120} value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="SRS" />
        </Field>
        {previous ? null : <TypeAndSharing docType={draft.docType} sharing={draft.sharing} onChange={set} />}
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}

function ChangeDocumentDialog({ doc, onClose, onSaved }: { doc: DocumentLinkSummary; onClose: () => void; onSaved: () => void }) {
  const { accessToken } = useSession()
  const [draft, setDraft] = useState({ docType: doc.docType, sharing: doc.sharing })
  const save = useMutation({ mutationFn: () => updateDocument(accessToken!, doc.id, draft), onSuccess: onSaved })
  return (
    <AppDialog
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      title={`Change ${doc.name}`}
      description="This changes every version."
      footer={
        <DialogActions
          pending={save.isPending}
          disabled={draft.docType === doc.docType && draft.sharing === doc.sharing}
          submitLabel="Save" onCancel={onClose} onSubmit={() => save.mutate()}
        />
      }
    >
      <div className="grid gap-3">
        <TypeAndSharing docType={draft.docType} sharing={draft.sharing} onChange={(next) => setDraft((d) => ({ ...d, ...next }))} />
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}
