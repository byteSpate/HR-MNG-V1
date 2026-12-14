---
name: byteSpate
description: Single-organization HR & payroll system of record; the recorded visual world is the Advice Form that governs its transactional email surface.
colors:
  ink: "#1c2430"
  muted: "#5b6470"
  hair: "#d9d6cd"
  desk: "#eceae4"
  paper: "#ffffff"
  footstrip: "#faf9f6"
  stamp-approved: "#1a7f4b"
  stamp-declined: "#b3261e"
  stamp-action: "#9a6b00"
  dark-desk: "#14161a"
  dark-card: "#1d2026"
  dark-footstrip: "#1a1d22"
  dark-ink: "#e8e6df"
  dark-muted: "#9aa0aa"
  dark-hair: "#3a3f47"
  dark-stamp-approved: "#4cc38a"
  dark-stamp-declined: "#ff8a80"
  dark-stamp-action: "#e5b567"
typography:
  display:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.35
  lead:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 700
    letterSpacing: "0.22em"
  stamp-label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    letterSpacing: "0.14em"
  small:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.55
  footnote:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  card: "4px"
  box: "6px"
  stamp: "2px"
spacing:
  xs: "4px"
  sm: "9px"
  md: "14px"
  lg: "22px"
  xl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "#ffffff"
    rounded: "{rounded.box}"
    padding: "11px 22px"
  button-primary-dark:
    backgroundColor: "{colors.dark-ink}"
    textColor: "{colors.dark-card}"
  card-email:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.card}"
    padding: "30px 36px 34px 36px"
    width: "600px"
  card-email-dark:
    backgroundColor: "{colors.dark-card}"
---

# Design System: byteSpate

## Overview

**Creative North Star: "The Advice Form"**

An email from the employer is an official record, not a marketing notification. Every byteSpate email is rendered as one document: a white paper card (600px) lying on a quiet desk (#eceae4), carrying a serial number top-right, a bold `Subject:` line, the facts in hairline-ruled rows, and a state stamp overlapping the rule — one ink (#1c2430) for every word, rule, and button, with state color confined to the stamp. The world refuses the SaaS logo-header-plus-button arrangement outright: there is no logo, no image, no webfont; identity is carried entirely by ruling, letterspacing, and numerals. The whole system lives in `server/src/templates/email.ts`, whose `renderEmail()` is the only sanctioned way to produce a send (world seed key `36d1a78b`, grounded form candidate 7 of 7).

**Scope of this file.** This world is established for the **email surface only** and is the only recorded world in the repository so far. The web client currently runs the unmodified shadcn/ui scaffold theme (`base-nova` style, `neutral` base) — per PRODUCT.md that scaffold default is **not** a committed brand decision, and nothing about it is recorded or normative here. New web screens must not cite this file as their authority until a web world is chosen and documented.

The personality is quiet, dense, administrative — a form filled in by the system on behalf of the company. Every email answers four questions in order: what is the state (stamp), what are the facts (ruled rows), what is the number (serial), and — at most — what is the one thing to do (action box).

**Key Characteristics:**
- One ink (#1c2430) carries all text, all rules, and the button fill.
- State color exists only inside the stamp's double border.
- Identity by ruling, not logo: letterspaced-caps wordmark over a 3px double rule.
- Every email is numbered (`PC-XX-…`) and stamped (approved / declined / action / notice / issued).
- Facts live in ruled rows with right-aligned tabular numerals.
- At most one call to action per email, boxed.
- Flat paper: no shadows, no images, no webfonts; depth is paper-on-desk tonality.

## Colors

A warm paper-and-desk neutral field ruled in a single cool ink; color arrives only as rubber-stamp state.

### Primary
- **Ink** (#1c2430): the single voice of the document. All body text, the wordmark, the subject line, fact values, money figures, the masthead double rule, the net-row rule, the notice signature, and the primary button fill. In dark mode it flips to **Warm Paper Ink** (#e8e6df).

### Secondary (state inks — stamp-only)
- **Approved Green** (#1a7f4b): the `approved` tone. Dark mode #4cc38a.
- **Declined Red** (#b3261e): the `declined` and `notice` tones. Dark mode #ff8a80.
- **Action Amber** (#9a6b00): the `action` tone. Dark mode #e5b567.
- **Issued** uses Ink itself (#1c2430 / dark #e8e6df) — issuance is not a state, it is the document speaking.

### Neutral
- **Muted** (#5b6470): labels, the serial, action-box notes, the notice paragraph and dash, the via-line, footer text. Dark mode #9aa0aa.
- **Hairline** (#d9d6cd): 1px separators under ruled rows, the card edge, the action box border, the footstrip's top rule. Dark-mode class override #3a3f47 (see Dark Flip Rule).
- **Desk** (#eceae4): the page background the paper rests on. Dark mode #14161a.
- **Paper** (#ffffff): the card itself. Dark mode **Charcoal Card** #1d2026.
- **Footstrip** (#faf9f6): the slightly darker second-sheet strip below the signature block. Dark mode #1a1d22.

### Dark mode strategy
Light styles are inline defaults; dark mode is a `<style>` block keyed to `prefers-color-scheme: dark`, declared alongside `<meta name="color-scheme" content="light dark">`. **The Dark Flip Rule.** Only elements carrying a flip class change in dark clients — `.desk`/`.bodybg`, `.card`, `.ink`, `.muted`, `.hair`, `.footstrip`, `.stamp-*`, and `.btn`. Everything styled purely inline keeps its light value: the masthead's 3px double rule, the ruled-row hairlines, the net-row's 2px ink rule, the action box border, and the notice dash stay light-toned on the charcoal card, which is how the shipped template actually renders. The button alone inverts completely (#e8e6df fill, #1d2026 text).

### Named Rules
**The One Ink Rule.** There is exactly one structural ink (#1c2430). It writes every word, draws every emphasis rule, and fills the button. Nothing else may act as structure color.

**The Stamp-Confinement Rule.** State color never leaves the stamp. No green/red/amber appears in text, links, rules, or backgrounds anywhere else in the document.

## Typography

**Display Font:** system stack — `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`
**Body Font:** same stack (one family everywhere)
**Label/Mono Font:** none distinct

**Character:** the machine's own voice — the email reads as a form typed on whatever device opens it. No webfonts are loaded (email-client constraint); hierarchy comes from size, weight, letterspacing, and tabular numerals instead.

### Hierarchy
- **Display / Subject line** (700, 20px, 1.35): the literal `Subject: …` sentence — the largest type in the document, always prefixed with the word "Subject:".
- **Lead / Intro** (400, 15px, 1.6): greeting or the one-sentence statement of what happened.
- **Body / Prose** (400, 14px, 1.6): ordinary paragraphs; fact values share the 14px size at weight 600, values right-aligned.
- **Net money figure** (700, 16px): the only 16px type, reserved for a table's bottom-line total.
- **Wordmark label** (700, 13px, 0.22em tracking, caps): `BYTESPATE`, top-left of the masthead.
- **Stamp label** (700, 12px, 0.14em tracking, caps, nowrap): the state word inside the stamp.
- **Small print** (400, 13px, 1.55–1.5): action notes (1.5) and the security/correction notice (1.55).
- **Footnote** (400, 12px, 1.5): serial ("Ref …"), the via-line, and the footstrip footer.

### Named Rules
**The Tabular Numerals Rule.** Every figure — serials, fact values, money rows, totals — renders with `font-variant-numeric: tabular-nums`, so columns of numbers align like a ledger.

**The Letterspaced-Caps Rule.** Capital letters with wide tracking appear in exactly two places: the wordmark (0.22em) and the stamp (0.14em). Nowhere else.

## Layout

One fixed-width sheet on an open desk. A full-width outer table paints the desk (#eceae4) and centers the card with 28px vertical / 12px side padding. The card is a 600px table (max-width 600px, so it shrinks naturally on phones) with inner padding 30px 36px 34px 36px. Everything below the masthead is a single column.

Vertical rhythm steps up with importance: the base unit is 14px (facts/money tables sit 14px below the intro; prose paragraphs breathe 14px above / 12px below); the subject row rises 18px off the masthead rule; a 20px spacer closes the header block before the body; the notice sits 20px down, the action box 22px down, and the signature 26px down — the document ends on its widest breath. Ruled rows pad 9px vertically (money rows 8px); the net row adds 12px above its rule. The facts label column is fixed at 42% width, values take the remaining right edge. The footstrip runs full card width with 14px 36px padding beneath a hairline. Layout is table-based throughout (`role="presentation"`, zeroed cellpadding/cellspacing) because that is what email clients require; a hidden preheader span precedes the card as the inbox list's second line.

## Elevation & Depth

No shadows exist anywhere in the system — not on cards, buttons, stamps, or boxes. Depth is tonal layering, read as paper on a desk: the white card against the darker desk field, separated by a 1px hairline edge; the footstrip's #faf9f6 strip reads as a second sheet tucked under the page; the stamp sits "on" the paper by rotation and its heavier double border, not by any drop shadow.

### Named Rules
**The Flat Paper Rule.** Depth comes from material contrast (paper vs. desk vs. strip) plus hairline edges. Never add a box-shadow; if something needs to lift, give it a rule or a lighter ground.

## Shapes

Corners are quiet and small: the card rounds at 4px, boxes and buttons at 6px, and the stamp at 2px — nearly square, like a physical stamp pressed on an angle. The stamp alone carries rotation (−2°) and degrades deliberately: where transforms are ignored it renders as a straight bordered box, and the 3px double border plus tone ink carry its identity either way.

Ruling is the real shape language — three line weights mean three things:

### Named Rules
**The Ruled-Line Grammar.** 1px hairline = separation between peer facts; 2px solid = emphasis or total (the money net-row rule in ink, the 28px notice dash in muted); 3px double ink = the document's identity line, used once, under the masthead. Choose the weight by meaning, not decoration.

## Components

Every send is assembled from the parts below by `renderEmail()` — nothing hand-builds markup for an email. Parts compose in order: preheader → masthead → subject + stamp → intro → facts → money → prose → action → notice → signature → footstrip.

### Buttons
- **Shape:** soft rectangle (6px radius)
- **Primary:** Ink fill (#1c2430), white 14px/600 label, padding 11px 22px, no underline; rendered as a nested table cell with `bgcolor`
- **Hover / Focus:** none defined — email clients, not web pages; the link is styled dead-flat by intent
- **Dark variant:** fill #e8e6df, label #1d2026
- Buttons exist only inside the Action Box; there is never a bare or secondary button.

### Cards / Containers
- **Corner Style:** 4px radius
- **Background:** Paper #ffffff (dark #1d2026)
- **Shadow Strategy:** none — see Elevation & Depth
- **Border:** 1px solid Hairline #d9d6cd (retained in dark mode, as shipped)
- **Internal Padding:** 30px 36px 34px 36px; the footstrip strip (#faf9f6 / dark #1a1d22) pads 14px 36px under its own hairline

### Masthead (signature component)
Two cells sharing one bottom border: wordmark left (`BYTESPATE`, 13px/700/0.22em caps), serial right (`Ref PC-LV-3F2A81B4`, 12px muted, tabular, nowrap), both padded 14px below baseline and closed by the 3px double ink rule — the document's identity line. Serial grammar: `PC-{KIND}-{SUFFIX}`, where KIND is a two-letter code (PR password reset, PW password changed, CR credentials, EC/EW email-change code/warning, AT attendance digest, MC missing checkout, PS payslip, LV leave requested/decided, EX expense decided, PY payroll submitted, AS asset request decided, ST settlement statement) and SUFFIX is the first 8 chars of the entity id when the email is about a record, else `YYYYMMDD`.

### State Stamp (signature component)
A 3px double border in the tone ink, 2px radius, padding 6px 14px, rotated −2°, holding a nowrap caps label (12px/700/0.14em). Tones: approved #1a7f4b, declined/notice #b3261e, action #9a6b00, issued = ink; dark counterparts #4cc38a / #ff8a80 / #e5b567 / #e8e6df flip via classes. It overlaps the masthead area beside the subject line, top-right — the first thing read after "Subject:".

### Ruled Facts Table
The fact record: label left (42% column, 14px Muted), value right-aligned (14px, 600, Ink, tabular), each row closed by a 1px hairline, 9px vertical padding. No zebra, no backgrounds — ruling only.

### Money Table
Same grammar at 8px row padding for amounts. Terminates in the net row: a 2px solid ink rule on top, net label at 14px/700, net value at 16px/700 — the document's only 16px type, marking money that matters.

### Action Box
The single call to action, boxed: full-width container with 1px hairline border, 6px radius, 22px above, 18px internal padding, holding the primary button and optionally a 13px muted note explaining why or under what condition. **The One Action Box Rule.** An email asks for at most one thing; if there is nothing to do, the box is omitted entirely and the document stands as pure record.

### Notice
Security and correction small-print: a short 28px-wide 2px muted dash, then a 13px/1.55 muted paragraph, 20px below the content. As shipped, neither the dash nor this paragraph carries a flip class, so both keep their light values in dark clients.

### Signature Block
Company name from env at 14px Ink, 26px below content; beneath it the 12px muted via-line: "via byteSpate — {company}'s HR & payroll system". This, not a logo, is how the sender signs.

### Footstrip
Full-width strip closing the card: hairline top border, #faf9f6 ground (dark #1a1d22), 12px/1.5 muted footer explaining why the reader got this.

## Do's and Don'ts

### Do:
- **Do** route every send through `renderEmail()` — it is the only sanctioned renderer; extend it, never fork it.
- **Do** escape every dynamic string with `esc()` before interpolation, attributes included.
- **Do** issue a serial for every email via `serialFor()` — entity-traceable (`PC-LV-3F2A81B4`) when a record exists, dated (`PC-LV-20260824`) otherwise; add new kinds to `KIND_CODES`.
- **Do** set a stamp on every email, choosing the honest tone (approved / declined / action / notice / issued) — issuance itself stamps in ink.
- **Do** keep numbers tabular and right-aligned in ruled rows; end money tables with the 2px-rule net row.
- **Do** keep the dark `<style>` overrides in sync with any new class you introduce — a class without a dark entry breaks the Dark Flip Rule.

### Don't:
- **Don't** load webfonts, images, or logos — type, ruling, and numerals carry everything.
- **Don't** add shadows, gradients, or decorative color; depth is tonal, color is state.
- **Don't** use the SaaS arrangement — no logo-header, no banner, no button-first opening; the masthead rule and Subject line come first.
- **Don't** place more than one action box, or any button outside one.
- **Don't** let stamp tones bleed into text, links, rules, or backgrounds — state color lives in the stamp.
- **Don't** rely on rotation for the stamp — it must read as a straight double-bordered box where transforms are dropped.
