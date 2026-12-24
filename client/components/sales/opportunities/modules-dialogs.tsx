"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { addModules, deleteModuleTemplate, listModuleTemplates, saveModuleTemplate } from "@/lib/api/sales/opportunities"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { OpportunitySummary } from "@/lib/api/types"
import { moduleLinesText, readModuleLines, repeatedModule } from "@/lib/project-plan"
import { AppDialog } from "@/components/ds/app-dialog"
import { ConfirmDeleteDialog, DialogActions, Field, FormError, TONE, toMessage } from "@/components/dashboard/record-kit"
import { RetryNote } from "@/components/sales/shared/panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

const SELECT = "h-9 w-full rounded-md border border-line bg-surface px-2 text-body-sm focus:outline-none focus:ring-2 focus:ring-ink/20"

/** Many modules from a pasted list or a saved template. Prices are typed later, one by one. */
export function AddModulesDialog({ deal, onClose, onAdded }: { deal: OpportunitySummary; onClose: () => void; onAdded: () => void }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [text, setText] = useState("")
  const [templateId, setTemplateId] = useState("")
  const [deleting, setDeleting] = useState(false)
  const templates = useQuery({ queryKey: salesKeys.moduleTemplates(), queryFn: () => listModuleTemplates(accessToken!), enabled: !!accessToken })
  const template = templates.data?.find((t) => t.id === templateId)
  const refresh = () => queryClient.invalidateQueries({ queryKey: salesKeys.moduleTemplates() })

  const modules = readModuleLines(text)
  const repeated = repeatedModule(modules.map((m) => m.name), deal.lines.map((l) => l.product))
  const add = useMutation({ mutationFn: () => addModules(accessToken!, deal.id, modules), onSuccess: () => { onClose(); onAdded() } })
  const update = useMutation({
    mutationFn: () => saveModuleTemplate(accessToken!, { name: template!.name, modules }, template!.id),
    onSuccess: async (t) => { toast.success(`Template ${t.name} saved.`); await refresh() },
  })
  const remove = useMutation({
    mutationFn: () => deleteModuleTemplate(accessToken!, templateId),
    onSuccess: async () => { setTemplateId(""); await refresh() },
    onSettled: () => setDeleting(false),
  })
  const error = [add, update, remove].find((m) => m.isError)?.error
  const changed = !!template && modules.length > 0 && moduleLinesText(template.modules) !== moduleLinesText(modules)

  return (
    <AppDialog
      open
      size="lg"
      onOpenChange={(open) => { if (!open) onClose() }}
      title="Add many modules"
      description="Paste a list, or start from a saved template. Add prices later."
      footer={
        <DialogActions
          pending={add.isPending}
          disabled={modules.length === 0 || modules.length > 100 || repeated !== null}
          submitLabel={modules.length === 0 ? "Add modules" : `Add ${modules.length} ${modules.length === 1 ? "module" : "modules"}`}
          onCancel={onClose}
          onSubmit={() => add.mutate()}
        />
      }
    >
      <div className="grid gap-4">
        {templates.isError ? <RetryNote onRetry={() => templates.refetch()}>The templates did not load.</RetryNote> : null}
        {templates.data && templates.data.length > 0 ? (
          <Field label="Template" htmlFor="modules-template" hint="Choosing one replaces the list below. You can then change it.">
            <select
              id="modules-template"
              className={SELECT}
              value={templateId}
              onChange={(e) => {
                setTemplateId(e.target.value)
                const next = templates.data.find((t) => t.id === e.target.value)
                if (next) setText(moduleLinesText(next.modules))
              }}
            >
              <option value="">No template</option>
              {templates.data.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.modules.length})</option>)}
            </select>
          </Field>
        ) : templates.isSuccess ? (
          <p className={`text-caption ${TONE.muted}`}>No templates yet. Add modules here, then use Save as template on the Modules tab.</p>
        ) : null}
        {template?.canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" disabled={!changed || update.isPending} onClick={() => update.mutate()} className="h-8 text-caption font-bold">
              {update.isPending ? "Saving…" : "Save changes to the template"}
            </Button>
            <Button type="button" variant="link" onClick={() => setDeleting(true)} className="h-auto p-0 text-caption font-bold text-danger">Delete template</Button>
          </div>
        ) : null}
        <Field
          label="Modules, one on each line"
          htmlFor="modules-text"
          hint={'To say what a module covers, put a | sign after its name: Reports | Monthly and yearly reports.'}
        >
          <Textarea id="modules-text" className="min-h-48" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Login\nReports | Monthly and yearly reports\nAdmin panel"} />
        </Field>
        {repeated ? <FormError>{`${repeated} is on the list two times, or is already on this Opportunity. Take it off the list.`}</FormError> : null}
        {modules.length > 100 ? <FormError>You can add 100 modules at one time. Make the list shorter.</FormError> : null}
        {error ? <FormError>{toMessage(error)}</FormError> : null}
      </div>
      <ConfirmDeleteDialog
        open={deleting}
        what={template ? `the template ${template.name}` : "this template"}
        detail="Modules already added from it stay."
        pending={remove.isPending}
        onCancel={() => setDeleting(false)}
        onConfirm={() => remove.mutate()}
      />
    </AppDialog>
  )
}

/** Keeps this Opportunity's modules as a set to use again. Prices are not saved. */
export function SaveTemplateDialog({ deal, onClose }: { deal: OpportunitySummary; onClose: () => void }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [name, setName] = useState("")
  const save = useMutation({
    mutationFn: () => saveModuleTemplate(accessToken!, {
      name: name.trim(), modules: deal.lines.map((l) => ({ name: l.product, description: l.description })),
    }),
    onSuccess: async (t) => {
      toast.success(`Template ${t.name} saved.`)
      onClose()
      await queryClient.invalidateQueries({ queryKey: salesKeys.moduleTemplates() })
    },
  })
  return (
    <AppDialog
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      title="Save as template"
      description={`Saves the names of these ${deal.lines.length} modules and what they cover. Prices are not saved. Everyone in sales can use it.`}
      footer={<DialogActions pending={save.isPending} disabled={name.trim().length < 2} submitLabel="Save template" onCancel={onClose} onSubmit={() => save.mutate()} />}
    >
      <div className="grid gap-3">
        <Field label="Template name" htmlFor="template-name">
          <Input id="template-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Online shop" />
        </Field>
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}
