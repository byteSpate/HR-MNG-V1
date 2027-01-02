"use client"

import { AddModulesDialog, SaveTemplateDialog } from "@/components/sales/opportunities/modules-dialogs"
import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiAddLine } from "@remixicon/react"

import {
  addOpportunityLine, deleteOpportunityLine, reorderOpportunityLines,
  suggestOpportunityLineValues, updateOpportunity, updateOpportunityLine,
} from "@/lib/api/sales/opportunities"
import { opportunityWriteKeys, salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { OpportunityLineSummary, OpportunitySummary } from "@/lib/api/types"
import {
  ConfirmDeleteDialog, Field, FormError, PanelAlert, PanelNotice, RowActions, TONE, toMessage,
} from "@/components/dashboard/record-kit"
import { taka } from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { AppDialogBody, AppDialogFooter, AppDialogForm, AppDialogFrame, AppDialogHeader, AppDialogRoot } from "@/components/ds/app-dialog"
import { RowMenu } from "@/components/sales/shared/inline-box"
import { MoreDetails } from "@/components/sales/shared/more-details"
import { FILL } from "@/lib/design/fills"
import { cn } from "@/lib/utils"
import { lineQuantity, lineTotal } from "@/lib/line-total"
import { Panel, PanelHeading } from "@/components/sales/shared/panel"
import { SupplierPicker } from "@/components/sales/opportunities/supplier-picker"

export function onDate(value: string | null): string {
  if (!value) return "—"
  const [year, month, day] = value.slice(0, 10).split("-")
  return `${day}/${month}/${year}`
}

/* -------------------------------------------------------------------------- */
/* Lines                                                                       */
/* -------------------------------------------------------------------------- */

/** Settles on a value once typing pauses, so a suggestion request is not sent per keystroke. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

/**
 * Values already used on deals this viewer can see, offered through the
 * browser's own suggestion list. Free text stays allowed: a new product is
 * typed once and suggested from then on.
 *
 * A failed request leaves the list empty and nothing else. Suggestions are an
 * aid to typing, not a record, and the field works the same without them.
 */
function SuggestionList({ id, field, q }: { id: string; field: "product" | "brand" | "model"; q: string }) {
  const { accessToken } = useSession()
  const term = useDebounced(q.trim(), 250)
  const query = useQuery({
    queryKey: salesKeys.lineSuggestions(field, term),
    queryFn: () => suggestOpportunityLineValues(accessToken!, field, term),
    enabled: !!accessToken,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  })
  return (
    <datalist id={id}>
      {(query.data ?? []).map((value) => (
        <option key={value} value={value} />
      ))}
    </datalist>
  )
}

/** A margin in taka as a person says it: a loss is named, not printed with a minus sign. */
export function marginWords(amount: string): string {
  const value = Number(amount)
  return value < 0 ? `a loss of ${taka(String(-value))}` : taka(amount)
}

/**
 * What a typed margin comes to, while typing. Shown, never sent: the server
 * works the margin out from the Total price it stores.
 */
export function marginPreview(totalPrice: string, percent: string): string | null {
  const rate = Number(percent.trim())
  if (!percent.trim() || !Number.isFinite(rate) || Math.abs(rate) > 100) return null
  const value = Number(totalPrice.replace(/[,\s]/g, ""))
  // No price yet means no Total, so the margin has nothing to be a percentage of.
  if (!totalPrice.trim() || !Number.isFinite(value)) return "Add a price to see it in taka."
  const margin = Math.round(value * rate) / 100
  return margin < 0 ? `A loss of ${taka(String(-margin))}.` : `${taka(String(margin))} on this product.`
}

const HEAD_BUTTON = "h-8 gap-1 rounded-md border border-line bg-surface px-3 text-caption font-bold text-ink hover:bg-surface-subtle"

export function LinesPanel({ deal, canManage }: { deal: OpportunitySummary; canManage: boolean }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const [dialog, setDialog] = useState<"many" | "template" | null>(null)
  const [product, setProduct] = useState("")
  const [oemBrand, setOemBrand] = useState("")
  const [model, setModel] = useState("")
  const [partNo, setPartNo] = useState("")
  const [quantity, setQuantity] = useState("1")
  const [unitValue, setUnitValue] = useState("")
  const [lineValue, setLineValue] = useState("")
  const [marginPercent, setMarginPercent] = useState("")
  const [description, setDescription] = useState("")
  const [supplierId, setSupplierId] = useState("")
  const [editing, setEditing] = useState<OpportunityLineSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<OpportunityLineSummary | null>(null)

  const clearLineForm = () => {
    setEditing(null); setProduct(""); setOemBrand(""); setModel(""); setPartNo("")
    setQuantity("1"); setUnitValue(""); setLineValue(""); setMarginPercent(""); setDescription("")
    setSupplierId(""); setError(null)
  }

  const closeLine = () => {
    setAdding(false)
    clearLineForm()
  }
  const submitLine = () => {
    setError(null)
    if (!product.trim()) return setError("Write the name first.")
    saveLine.mutate()
  }

  const invalidate = () => {
    for (const key of opportunityWriteKeys()) {
      queryClient.invalidateQueries({ queryKey: key })
    }
  }

  const saveLine = useMutation({
    mutationFn: () =>
      editing
        ? updateOpportunityLine(accessToken!, editing.id, {
            product: product.trim(), oemBrand: oemBrand.trim() || null,
            model: model.trim() || null, partNo: partNo.trim() || null,
            quantity: lineQuantity(modules, quantity),
            unitValue: unitValue.trim() || null,
            // A module's Price is typed. A product's Total is worked out by the server.
            ...(modules ? { lineValue: lineValue.trim() || null } : {}),
            marginPercent: marginPercent.trim() || null,
            description: description.trim() || null,
            supplierId: supplierId || null,
          })
        : addOpportunityLine(accessToken!, deal.id, {
            product: product.trim(), oemBrand: oemBrand.trim() || undefined,
            model: model.trim() || undefined, partNo: partNo.trim() || undefined,
            quantity: lineQuantity(modules, quantity) ?? undefined,
            unitValue: unitValue.trim() || undefined,
            ...(modules ? { lineValue: lineValue.trim() || undefined } : {}),
            marginPercent: marginPercent.trim() || undefined,
            description: description.trim() || undefined,
            supplierId: supplierId || undefined,
          }),
    onSuccess: () => {
      setAdding(false)
      clearLineForm()
      invalidate()
      // A new product or brand is suggested from now on.
      queryClient.invalidateQueries({ queryKey: ["sales", "suggestions"] })
    },
    onError: (err) => setError(toMessage(err)),
  })

  const reorder = useMutation({
    mutationFn: (lineIds: string[]) => reorderOpportunityLines(accessToken!, deal.id, lineIds),
    onSuccess: invalidate,
    onError: (err) => setError(toMessage(err)),
  })

  const beginEdit = (line: OpportunityLineSummary) => {
    setEditing(line); setAdding(true); setProduct(line.product); setOemBrand(line.oemBrand ?? "")
    setModel(line.model ?? ""); setPartNo(line.partNo ?? ""); setQuantity(line.quantity?.toString() ?? "1")
    setUnitValue(line.unitValue ?? ""); setLineValue(line.lineValue ?? ""); setDescription(line.description ?? "")
    setSupplierId(line.supplier?.id ?? "")
    // "12.00" from the server reads as 12 in the field.
    setMarginPercent(line.marginPercent ? String(Number(line.marginPercent)) : "")
  }

  const move = (index: number, delta: -1 | 1) => {
    const next = deal.lines.map((line) => line.id)
    const destination = index + delta
    if (destination < 0 || destination >= next.length) return
    ;[next[index], next[destination]] = [next[destination], next[index]]
    reorder.mutate(next)
  }

  const remove = useMutation({
    mutationFn: (lineId: string) => deleteOpportunityLine(accessToken!, lineId),
    onSuccess: () => {
      setRemoving(null)
      invalidate()
    },
    onError: (err) => setError(toMessage(err)),
  })

  // The deal value is the figure everything else reads. The line total sits
  // beside it as detail and is never written into it automatically — pressing
  // the button below is a person's decision, not the interface tidying up.
  const reconcile = useMutation({
    mutationFn: () => updateOpportunity(accessToken!, deal.id, { amount: deal.lineTotal }),
    onSuccess: invalidate,
    onError: (err) => setError(toMessage(err)),
  })

  // A Software Opportunity's lines are Modules: a name, what it covers and a
  // price. The OEM, model, quantity, unit price, margin and supplier fields
  // are for bought goods, and a control that cannot be used is a defect.
  const modules = deal.track === "SOFTWARE_DEVELOPMENT"
  // What the server will store as the Total, shown while typing.
  const productTotal = lineTotal(quantity, unitValue)

  return (
    <Panel>
      <PanelHeading
        title={modules ? "Modules" : "Products"}
        action={
          canManage ? (
            <span className="flex flex-wrap justify-end gap-2">
              {modules && deal.lines.length > 0 ? (
                <Button type="button" onClick={() => setDialog("template")} className={HEAD_BUTTON}>Save as template</Button>
              ) : null}
              {modules ? (
                <Button type="button" onClick={() => setDialog("many")} className={HEAD_BUTTON}>Add many</Button>
              ) : null}
              <Button type="button" onClick={() => { clearLineForm(); setAdding(true) }} className={HEAD_BUTTON}>
                <RiAddLine className="size-3.5" aria-hidden />
                {modules ? "Add module" : "Add"}
              </Button>
            </span>
          ) : undefined
        }
      />

      {error && !adding ? <PanelAlert>{error}</PanelAlert> : null}
      {dialog === "many" ? <AddModulesDialog deal={deal} onClose={() => setDialog(null)} onAdded={invalidate} /> : null}
      {dialog === "template" ? <SaveTemplateDialog deal={deal} onClose={() => setDialog(null)} /> : null}

      {/* Stated plainly, with one button and no automatic write. Two numbers
          that disagree is a fact worth showing; silently making them agree
          would destroy whichever one was right. */}
      {deal.amountDiffersFromLines ? (
        <PanelNotice>
          <span className="flex flex-wrap items-center gap-2">
            <span>
              The Opportunity value is {taka(deal.amount)}, but the {modules ? "modules" : "products"} add up to {taka(deal.lineTotal)}.
            </span>
            {/* Once quoted, the value is the latest quote: a new quote changes it, not this. */}
            {deal.quotes.length > 0 ? (
              <span>To change the value, add a new quote.</span>
            ) : canManage ? (
              <Button
                type="button"
                variant="link"
                disabled={reconcile.isPending}
                onClick={() => reconcile.mutate()}
                className="h-auto p-0 text-caption font-bold text-warning underline"
              >
                Use the {modules ? "modules" : "products"} total as the Opportunity value
              </Button>
            ) : null}
          </span>
        </PanelNotice>
      ) : null}

      {deal.lines.length === 0 ? (
        <p className={`text-caption ${TONE.muted}`}>
          {modules
            ? "No modules yet. Add each part of the software, with its price."
            : "No products yet. An Opportunity can have several products, each with its own quantity and price. The Opportunity value stays the figure the funnel reads."}
        </p>
      ) : (
        <ul>
          {deal.lines.map((line, index) => (
            <li key={line.id} className="border-b border-surface-sunken py-3 last:border-b-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-body-sm font-semibold [overflow-wrap:anywhere]">{line.product}</div>
                  <div className={`text-caption ${TONE.muted}`}>
                    {[
                      line.oemBrand,
                      line.model,
                      line.partNo ? `Part no ${line.partNo}` : null,
                      line.quantity !== null ? `Qty ${line.quantity}` : null,
                      line.supplier ? `Supplier: ${line.supplier.name}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || (line.description ? null : "No further detail")}
                  </div>
                  {line.description ? <div className={`mt-0.5 text-caption whitespace-pre-line ${TONE.muted}`}>{line.description}</div> : null}
                </div>
                <div className="text-right">
                  {/* No price yet, never ৳0 — a product nobody has priced is not a
                      product being given away. */}
                  <div
                    className={line.lineValue === null ? `text-caption ${TONE.muted}` : "text-body-sm"}
                  >
                    {taka(line.lineValue)}
                  </div>
                  {line.marginPercent !== null ? (
                    <div className={`text-caption ${TONE.muted}`}>
                      Margin {Number(line.marginPercent)}%
                      {line.marginAmount !== null ? ` · ${marginWords(line.marginAmount)}` : ", no total price yet"}
                    </div>
                  ) : null}
                  {canManage ? (
                    <>
                      <div className="md:hidden">
                        <RowMenu
                          label={`More for ${line.product}`}
                          choices={[
                            { label: "Edit", onSelect: () => beginEdit(line) },
                            ...(index > 0 ? [{ label: "Move up", onSelect: () => move(index, -1) }] : []),
                            ...(index < deal.lines.length - 1 ? [{ label: "Move down", onSelect: () => move(index, 1) }] : []),
                            { label: "Remove", danger: true, onSelect: () => setRemoving(line) },
                          ]}
                        />
                      </div>
                      <div className="hidden md:block">
                      <RowActions
                        actions={[
                          { kind: "edit", label: "Edit", onClick: () => beginEdit(line) },
                          { kind: "delete", label: "Remove", onClick: () => setRemoving(line) },
                        ]}
                      />
                      <div className="mt-1 flex justify-end gap-1">
                        <Button type="button" variant="link" disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)} className="h-auto p-0 text-caption pointer-coarse:min-w-11">Up</Button>
                        <Button type="button" variant="link" disabled={index === deal.lines.length - 1 || reorder.isPending} onClick={() => move(index, 1)} className="h-auto p-0 text-caption pointer-coarse:min-w-11">Down</Button>
                      </div>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {deal.lines.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-3">
          <span className={`text-caption ${TONE.muted}`}>
            {modules ? "Modules total" : "Products total"}
            {/* The excluded count is stated rather than folded in as zero. */}
            {deal.unpricedLineCount > 0
              ? `, not counting ${deal.unpricedLineCount} with no price yet`
              : ""}
          </span>
          <span className="text-body-sm font-bold">{taka(deal.lineTotal)}</span>
        </div>
      ) : null}

      {deal.lines.length > 0 && !modules ? (
        <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
          <span className={`text-caption ${TONE.muted}`}>
            Margin total
            {/* The excluded count is stated rather than folded in as zero. */}
            {deal.unmarginedLineCount > 0
              ? `, not counting ${deal.unmarginedLineCount} with no margin yet`
              : ""}
          </span>
          <span className={deal.marginAmount === null ? `text-body-sm ${TONE.muted}` : "text-body-sm font-bold"}>
            {deal.marginAmount === null ? "No margin yet" : marginWords(deal.marginAmount)}
          </span>
        </div>
      ) : null}

      <AppDialogRoot open={adding} onOpenChange={(open) => { if (!open) closeLine() }}>
        <AppDialogFrame>
          <AppDialogHeader title={`${editing ? "Edit" : "Add"} a ${modules ? "module" : "product"}`} />
          <AppDialogForm onSubmit={submitLine}>
            <AppDialogBody>
              <div className="grid gap-4">
          <Field label={modules ? "Module name" : "Product"} htmlFor="line-product">
            <Input id="line-product" list="line-product-suggestions" autoComplete="off" value={product} onChange={(e) => setProduct(e.target.value)} />
            <SuggestionList id="line-product-suggestions" field="product" q={product} />
          </Field>
          {modules ? (
            <>
              <Field label="Price" htmlFor="line-value" hint="Optional." help="The price of this module. Leave it empty if there is no price yet.">
                <Input id="line-value" inputMode="decimal" value={lineValue} onChange={(e) => setLineValue(e.target.value)} />
              </Field>
          <Field label="Description" htmlFor="line-description" hint="Optional." help={modules ? "What this part of the software does." : "What this product is, and anything else about it."}>
            <Textarea id="line-description" rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
            </>
          ) : (
            <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quantity" htmlFor="line-qty" hint="Starts at 1." help="How many. A service, like installation, is 1.">
              <Input
                id="line-qty"
                inputMode="numeric"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </Field>
            <Field label="Price per unit" htmlFor="line-unit-value" hint="Optional." help="The price of one piece. Total price is Quantity × Price per unit. Leave it empty if there is no price yet.">
              <Input id="line-unit-value" inputMode="decimal" value={unitValue} onChange={(e) => setUnitValue(e.target.value)} />
            </Field>
              <Field label="Total price" htmlFor="line-total" help="Quantity × Price per unit. It is worked out for you.">
                <output
                  id="line-total"
                  className={`flex h-9 items-center rounded-md border border-line bg-surface-subtle px-3 text-body-sm ${productTotal === null ? TONE.muted : "font-semibold"}`}
                >
                  {/* Exact, paisa included: the server stores 3001.50, so the form must not say 3,002. */}
                  {productTotal === null
                    ? "Not set"
                    : `৳${productTotal.toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </output>
              </Field>
            <Field
              label="Margin (%)"
              htmlFor="line-margin"
              hint={["Optional.", marginPreview(productTotal === null ? "" : String(productTotal), marginPercent)].filter(Boolean).join(" ")}
              help="The profit on this product, as a percentage of its Total price. Type a minus sign for a product sold at a loss, like -5. The Opportunity's margin is its products' margins added up."
            >
              <Input
                id="line-margin"
                inputMode="decimal"
                value={marginPercent}
                onChange={(e) => setMarginPercent(e.target.value)}
              />
            </Field>
          </div>
            <Field label="Supplier" htmlFor="line-supplier" hint="Optional for now." help="Who we buy this product from. Every product needs one before the Opportunity can be marked Won.">
              <SupplierPicker value={supplierId} onChange={setSupplierId} />
            </Field>
            <MoreDetails key={editing?.id ?? "new"} startOpen={!!editing}>
            <Field label="OEM brand" htmlFor="line-brand" hint="Optional." help="The maker, like Cisco or Fortinet. Names you have used before are suggested.">
              <Input id="line-brand" list="line-brand-suggestions" autoComplete="off" value={oemBrand} onChange={(e) => setOemBrand(e.target.value)} />
              <SuggestionList id="line-brand-suggestions" field="brand" q={oemBrand} />
            </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Model" htmlFor="line-model" hint="Optional." help="The exact model, like FortiGate 100F.">
              <Input id="line-model" list="line-model-suggestions" autoComplete="off" value={model} onChange={(e) => setModel(e.target.value)} />
              <SuggestionList id="line-model-suggestions" field="model" q={model} />
            </Field>
            <Field label="Part no" htmlFor="line-part-no" hint="Optional." help="The maker's part number, like FG-100F-BDL. It tells two options of the same model apart.">
              <Input id="line-part-no" autoComplete="off" value={partNo} onChange={(e) => setPartNo(e.target.value)} maxLength={80} />
            </Field>
          </div>
          <Field label="Description" htmlFor="line-description" hint="Optional." help={modules ? "What this part of the software does." : "What this product is, and anything else about it."}>
            <Textarea id="line-description" rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
            </MoreDetails>
            </>
          )}
          {error ? <FormError>{error}</FormError> : null}
              </div>
            </AppDialogBody>
            <AppDialogFooter>
              <Button type="button" variant="outline" disabled={saveLine.isPending} onClick={closeLine} className="h-9 px-3 text-caption font-bold">Cancel</Button>
              <Button type="submit" disabled={saveLine.isPending} className={cn("h-9 px-3 text-caption font-bold", FILL.action)}>
                {saveLine.isPending ? "Saving…" : editing ? "Save changes" : modules ? "Add module" : "Add product"}
              </Button>
            </AppDialogFooter>
          </AppDialogForm>
        </AppDialogFrame>
      </AppDialogRoot>

      <ConfirmDeleteDialog
        open={!!removing}
        what={removing ? `the "${removing.product}" product` : "this product"}
        pending={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id)}
      />
    </Panel>
  )
}
