"use client"

/**
 * The Formatted text box in the minutes (the owner's change, 2026-09-15): a
 * Word-style toolbar over Tiptap.
 *
 * It saves Tiptap's JSON, which the server checks against the same fixed list
 * of tools this toolbar offers (server/src/modules/sales/minutes.content.ts)
 * and turns into the PDF itself. The palette and the link rule below are that
 * file's, copied by hand, as every client and server pair here is.
 */

import { useState } from "react"
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import TextAlign from "@tiptap/extension-text-align"
import { Highlight } from "@tiptap/extension-highlight"
import { TableKit } from "@tiptap/extension-table"
import {
  RiAlignCenter,
  RiAlignJustify,
  RiAlignLeft,
  RiAlignRight,
  RiArrowGoBackLine,
  RiArrowGoForwardLine,
  RiBold,
  RiDeleteColumn,
  RiDeleteRow,
  RiFormatClear,
  RiH3,
  RiH4,
  RiIndentDecrease,
  RiIndentIncrease,
  RiInsertColumnRight,
  RiInsertRowBottom,
  RiItalic,
  RiLink,
  RiLinkUnlink,
  RiListOrdered,
  RiListUnordered,
  RiMarkPenLine,
  RiSeparator,
  RiStrikethrough,
  RiTable2,
  RiUnderline,
} from "@remixicon/react"

import type { RichDoc } from "@/lib/api/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { HIGHLIGHT_LABEL, RICH_HIGHLIGHTS, SAFE_LINK } from "@/components/sales/minutes/rich-text-doc"

// ── the editor ───────────────────────────────────────────────────────────────

/**
 * How the text looks while typing, close to the PDF. Tailwind's reset takes
 * list markers away, so they are put back here.
 */
const CONTENT =
  "min-h-28 px-3 py-2 text-body-sm leading-relaxed text-ink-body outline-none " +
  "[&_p]:my-1 [&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:text-body [&_h3]:font-bold [&_h4]:mt-2 [&_h4]:mb-1 [&_h4]:text-body-sm [&_h4]:font-bold " +
  "[&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul_ul]:list-[circle] [&_ol_ol]:list-[lower-alpha] [&_li_p]:my-0 " +
  "[&_a]:text-info-ink [&_a]:underline [&_hr]:my-3 [&_hr]:border-line-strong [&_mark]:rounded-sm [&_mark]:px-0.5 " +
  "[&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-line-strong [&_td]:px-2 [&_td]:py-1 [&_td]:align-top " +
  "[&_th]:border [&_th]:border-line-strong [&_th]:bg-surface-hover [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:align-top [&_td_p]:my-0 [&_th_p]:my-0 " +
  "[&_.selectedCell]:bg-info-tint"

type Panel = "link" | "highlight" | null

export function RichTextEditor({
  value,
  onChange,
  label,
}: {
  value: RichDoc
  onChange: (next: RichDoc) => void
  /** What a screen reader calls the box. */
  label: string
}) {
  const editor = useEditor({
    // The page renders on the server first; the editor must wait for the browser.
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [3, 4] },
        // Not on the toolbar, so not in the document: the server would refuse them.
        code: false,
        codeBlock: false,
        blockquote: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Highlight.configure({ multicolor: true }),
      TableKit.configure({ table: { resizable: false } }),
    ],
    content: value,
    editorProps: { attributes: { "aria-label": label, class: CONTENT } },
    onUpdate: ({ editor: next }) => onChange(next.getJSON() as RichDoc),
  })

  return (
    <div className="rounded-md border border-line-strong bg-surface focus-within:border-ink/40 focus-within:ring-2 focus-within:ring-ink/10">
      {editor ? <Toolbar editor={editor} /> : <div className="h-9 border-b border-surface-sunken bg-surface-subtle" />}
      <EditorContent editor={editor} />
    </div>
  )
}

function Toolbar({ editor }: { editor: Editor }) {
  const [panel, setPanel] = useState<Panel>(null)
  const [href, setHref] = useState("")
  const [linkError, setLinkError] = useState<string | null>(null)

  // Re-read on every change of selection, so each button shows what is under the cursor.
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      highlight: e.isActive("highlight"),
      link: e.isActive("link"),
      href: (e.getAttributes("link").href as string | undefined) ?? "",
      h3: e.isActive("heading", { level: 3 }),
      h4: e.isActive("heading", { level: 4 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      inList: e.isActive("listItem"),
      table: e.isActive("table"),
      align: (["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  })

  const chain = () => editor.chain().focus()

  function openLink() {
    setHref(s.href)
    setLinkError(null)
    setPanel(panel === "link" ? null : "link")
  }

  function applyLink() {
    const typed = href.trim()
    if (!typed) return
    // "www.example.com" means the website; anything with a scheme must be a web or mail address.
    const next = /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : typed.includes("@") ? `mailto:${typed}` : `https://${typed}`
    if (!SAFE_LINK.test(next)) {
      setLinkError("A link must be a web address or an email address.")
      return
    }
    chain().extendMarkRange("link").setLink({ href: next }).run()
    setPanel(null)
  }

  return (
    <div className="border-b border-surface-sunken bg-surface-subtle">
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 px-1.5 py-1">
        <Tool label="Undo" disabled={!s.canUndo} onClick={() => chain().undo().run()}>
          <RiArrowGoBackLine />
        </Tool>
        <Tool label="Redo" disabled={!s.canRedo} onClick={() => chain().redo().run()}>
          <RiArrowGoForwardLine />
        </Tool>
        <Divider />
        <Tool label="Bold" active={s.bold} onClick={() => chain().toggleBold().run()}>
          <RiBold />
        </Tool>
        <Tool label="Italic" active={s.italic} onClick={() => chain().toggleItalic().run()}>
          <RiItalic />
        </Tool>
        <Tool label="Underline" active={s.underline} onClick={() => chain().toggleUnderline().run()}>
          <RiUnderline />
        </Tool>
        <Tool label="Strikethrough" active={s.strike} onClick={() => chain().toggleStrike().run()}>
          <RiStrikethrough />
        </Tool>
        <Tool label="Highlight" active={s.highlight || panel === "highlight"} onClick={() => setPanel(panel === "highlight" ? null : "highlight")}>
          <RiMarkPenLine />
        </Tool>
        <Tool label="Link" active={s.link || panel === "link"} onClick={openLink}>
          <RiLink />
        </Tool>
        <Divider />
        <Tool label="Sub-heading" active={s.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
          <RiH3 />
        </Tool>
        <Tool label="Smaller sub-heading" active={s.h4} onClick={() => chain().toggleHeading({ level: 4 }).run()}>
          <RiH4 />
        </Tool>
        <Tool label="Bullet list" active={s.bullet} onClick={() => chain().toggleBulletList().run()}>
          <RiListUnordered />
        </Tool>
        <Tool label="Numbered list" active={s.ordered} onClick={() => chain().toggleOrderedList().run()}>
          <RiListOrdered />
        </Tool>
        <Tool label="Make it a sub-point" disabled={!s.inList} onClick={() => chain().sinkListItem("listItem").run()}>
          <RiIndentIncrease />
        </Tool>
        <Tool label="Move it back a level" disabled={!s.inList} onClick={() => chain().liftListItem("listItem").run()}>
          <RiIndentDecrease />
        </Tool>
        <Divider />
        <Tool label="Align left" active={s.align === "left"} onClick={() => chain().setTextAlign("left").run()}>
          <RiAlignLeft />
        </Tool>
        <Tool label="Centre" active={s.align === "center"} onClick={() => chain().setTextAlign("center").run()}>
          <RiAlignCenter />
        </Tool>
        <Tool label="Align right" active={s.align === "right"} onClick={() => chain().setTextAlign("right").run()}>
          <RiAlignRight />
        </Tool>
        <Tool label="Justify" active={s.align === "justify"} onClick={() => chain().setTextAlign("justify").run()}>
          <RiAlignJustify />
        </Tool>
        <Divider />
        <Tool label="Horizontal line" onClick={() => chain().setHorizontalRule().run()}>
          <RiSeparator />
        </Tool>
        <Tool
          label="Insert a table"
          disabled={s.table}
          onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        >
          <RiTable2 />
        </Tool>
        <Tool label="Clear formatting" onClick={() => chain().unsetAllMarks().clearNodes().run()}>
          <RiFormatClear />
        </Tool>
      </div>

      {/* Table tools, only while the cursor is in a table: elsewhere they could do nothing. */}
      {s.table ? (
        <div className="flex flex-wrap items-center gap-0.5 border-t border-surface-sunken px-1.5 py-1">
          <span className="px-1.5 text-caption font-semibold text-ink-muted">Table</span>
          <Tool label="Add a row below" onClick={() => chain().addRowAfter().run()}>
            <RiInsertRowBottom />
          </Tool>
          <Tool label="Add a column to the right" onClick={() => chain().addColumnAfter().run()}>
            <RiInsertColumnRight />
          </Tool>
          <Tool label="Delete this row" onClick={() => chain().deleteRow().run()}>
            <RiDeleteRow />
          </Tool>
          <Tool label="Delete this column" onClick={() => chain().deleteColumn().run()}>
            <RiDeleteColumn />
          </Tool>
          <Button
            type="button"
            variant="ghost"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => chain().deleteTable().run()}
            className="h-7 rounded-sm px-2 text-caption font-bold text-ink-muted hover:bg-danger-tint hover:text-danger"
          >
            Delete the table
          </Button>
        </div>
      ) : null}

      {panel === "highlight" ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-surface-sunken px-2 py-1.5">
          {(Object.keys(RICH_HIGHLIGHTS) as (keyof typeof RICH_HIGHLIGHTS)[]).map((name) => (
            <button
              key={name}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                chain().toggleHighlight({ color: RICH_HIGHLIGHTS[name] }).run()
                setPanel(null)
              }}
              className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-line-strong bg-surface px-2 text-caption font-semibold text-ink-body hover:bg-surface-hover"
            >
              <span className="size-3.5 rounded-sm border border-scrim/10" style={{ background: RICH_HIGHLIGHTS[name] }} aria-hidden />
              {HIGHLIGHT_LABEL[name]}
            </button>
          ))}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              chain().unsetHighlight().run()
              setPanel(null)
            }}
            className="inline-flex h-7 items-center rounded-sm px-2 text-caption font-semibold text-ink-muted hover:bg-surface-hover"
          >
            No highlight
          </button>
        </div>
      ) : null}

      {panel === "link" ? (
        <div className="grid gap-1 border-t border-surface-sunken px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              aria-label="Link address"
              placeholder="https://… or name@example.com"
              value={href}
              onChange={(e) => setHref(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  applyLink()
                }
              }}
              className="h-8 min-w-56 flex-1 bg-surface"
            />
            <Button
              type="button"
              onClick={applyLink}
              disabled={!href.trim()}
              className="h-8 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
            >
              {s.link ? "Change the link" : "Add the link"}
            </Button>
            {s.link ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  chain().extendMarkRange("link").unsetLink().run()
                  setPanel(null)
                }}
                className="h-8 rounded-md px-2 text-caption font-bold text-ink-muted hover:bg-surface-hover"
              >
                <RiLinkUnlink className="size-4" aria-hidden />
                Remove the link
              </Button>
            ) : null}
          </div>
          <p className="text-caption text-ink-muted">
            {linkError ?? "Select the words first. The link stays clickable in the PDF."}
          </p>
        </div>
      ) : null}
    </div>
  )
}

function Tool({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      // Keeps the selection in the text while the button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex size-7 items-center justify-center rounded-sm text-ink-soft transition-colors hover:bg-line disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-4",
        active && "bg-action text-on-dark hover:bg-action-hover"
      )}
    >
      {children}
    </button>
  )
}

function Divider() {
  return <span className="mx-1 h-5 w-px bg-line-strong" aria-hidden />
}
