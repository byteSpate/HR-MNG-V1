# Design guide for the web app

Read this before you make or change a page in `client/`. After the change, check the real page with
the `frontend-design` skill (`.claude/skills/frontend-design/`). Emails have their own guide:
`docs/features/email-design.md`.

The values here live in code, in `client/lib/design/tokens.ts` and `client/app/globals.css`. If this
file and the code differ, the code is right and this file must be fixed.

## 1. The system we use, and why

**Atlassian's spacing scale and 12-column grid, drawn with byteSpate's own colors, fonts and parts.**

Who uses the app decides this. HR, finance and managers sit at a desk with long tables and forms.
Employees open it on a phone for one quick job. So the app must be dense but calm on a big screen,
and easy to tap on a small one.

We read six official guides on 2026-12-27 and measured all 4,471 spacing values in the app.

| Guide | Spacing already on its scale | Steps | Fit for this app |
|---|---|---|---|
| **Atlassian** | 86% | 14 | **Chosen.** Made for work tools with many pages. It says which step is for what. |
| Fluent 2 | 94% | 17 | So many close steps (8, 10, 12) that pages still drift apart. |
| Carbon | 71% | 13 | Good for dense pages, but has no 6 or 20, which this app uses a lot. |
| Ant Design | 40% (8 px only) | - | 24 columns are more than these pages need. |
| Material 3 | - | - | A strong guide for page shapes, but a look of its own. |
| Apple HIG | - | - | Principles for Apple devices, not a web scale. |

One system owns the numbers. From the others we take **rules only**, never numbers that compete:

- **Apple:** the most important thing goes top left. Lay out by the space you have, not by device.
- **Material 3:** three page shapes: a list of cards, list and detail, main and side panel.
- **Fluent 2 and Apple:** anything you tap is at least 44 px.
- **Carbon:** the parent sets the space between its children (`gap`), not each child's margin.
- **Ant Design:** the menu keeps its width and the page takes the rest.

## 2. Spacing

Only these steps exist. The Tailwind number is px divided by 4.

| px | 0 | 2 | 4 | 6 | 8 | 12 | 16 | 20 | 24 | 32 | 40 | 48 | 64 | 80 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| step | 0 | 0.5 | 1 | 1.5 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 16 | 20 |

| Use | Step |
|---|---|
| Icon and its word | `gap-1.5` |
| Label and its field | `mb-1.5` or `gap-1.5` |
| Buttons in a row, filters in a row | `gap-2` |
| Fields in a form | `gap-3` down, `gap-4` across |
| Table cell, up and down | `py-3` |
| Inside a card | `px-4 py-4`, then `sm:px-5 sm:py-5` |
| Between cards in a row | `gap-4` |
| Between a card's title and its content | `mb-2` to `mb-4` |
| Between sections of a page | `space-y-6` |
| Sides of the page | `px-4 sm:px-6 lg:px-8` |
| Empty screen inside a card | `py-10` |

- **Near means related.** The space inside a group is smaller than the space around it.
- **More space means more important.** Do not fill space because it is there.
- **Dense inside, calm outside.** A table may be tight. The space around the table may not.
- `pl-7`, `pl-9`, `pr-7` and `pr-9` are allowed only to make room for an icon in a field, or to line
  text up under a label with a checkbox.
- Never `p-2.5`, `gap-3.5`, `mt-[18px]`. The check stops them.

## 3. Grid and page width

- The page has 12 columns with a 16 px gutter (`gap-4`). Use whole parts: 3 + 9, 4 + 8, 6 + 6, or
  equal cards.
- Only the big blocks of a page sit on the grid. Small parts inside a card use the spacing steps.
- Page width: `max-w-page` (1296 px), and `max-w-page-wide` (1600 px) on very wide screens and in the
  Sales Hub. The shell sets it. A page never sets its own.
- Long text is never wider than about 68 letters: `max-w-[68ch]`.
- The menu is 236 px and does not grow.

**Three page shapes.** Pick one before you start.

| Shape | For | Phone and tablet | From 1024 px |
|---|---|---|---|
| List | Employees, assets, bills | One block for each row | Full table |
| List and detail | Record pages | The record opens as its own page, with Back | The same, or both side by side |
| Main and side panel | Dashboards, settings | Side panel goes under the main part | About two thirds and one third |

## 4. Screen sizes

Tailwind's own names. Write the phone layout first, then add to it.

| Name | From | What changes |
|---|---|---|
| (none) | 0 | One column. Menu behind a button. Tables become blocks. Page sides 16 px. |
| `sm` | 640 | Two columns for forms and small cards. Page sides 24 px. |
| `md` | 768 | Tables show as tables. Text in fields goes from 16 px to 14 px. |
| `lg` | 1024 | The menu is always open. Page sides 32 px. |
| `xl` | 1280 | Four or five cards in a row. |
| `2xl` | 1536 | The page may grow to 1600 px. |

- Every job must be possible on every size. Move things, do not remove them.
- A card that can sit in a narrow or a wide place uses a container query (`@container`).
- Nothing makes the page scroll sideways. A wide table scrolls inside `ScrollTable`.
- Text can grow. A label may go to two lines. Do not cut it with "…" when it is the only
  place that says what a number is.

## 5. Text and visual order

Fonts: **Sora** for headings, **Public Sans** for everything else, Noto Sans Bengali for Bangla.

| Class | px | For |
|---|---|---|
| `text-caption` | 12 | Labels, table heads, hints. The smallest size there is. |
| `text-body-sm` | 13 | Table text, form text |
| `text-body` | 14 | Normal text |
| `text-lead` | 15 | Card titles |
| `text-title-sm` | 16 | Dialog titles, fields on a phone |
| `text-title` | 18 | Section titles, page title on a phone |
| `text-heading` | 22 | Page title, the number on a card |
| `text-display` | 28 | Dashboard welcome |

`text-stat`, `text-hero-sm`, `text-hero` and `text-giant` are for sign-in, the clock, the landing page
and the 404 page only.

- Use `<Heading level="page | section | card | label">`. One `page` heading on each page. Nothing is
  bigger than it, except numbers on cards.
- **One main button in each view.** It is filled (`bg-action`). The others are outlined or plain.
- Show order with size and weight first, then space. Color is for meaning (good, waiting, wrong).
- Letter space: only `tracking-tight`, `tracking-wide` and Tailwind's other names.

## 6. Lining things up

- Everything on a page starts on the same left line: title, filters, cards.
- The top bar and the page use the same side padding, so they line up too.
- Text is on the left. Money and counts are on the right, with `tabular-nums`. Use `Amount`.
- Icons are in the middle of their button and of their line of text.
- Cards in a row have the same height and the same inside space.
- Buttons and fields in a row have the same height.
- Actions for the whole page are at the top right. On a phone they go under the title.

## 7. Buttons and fields

| Height | Class | For |
|---|---|---|
| 24 | `h-6` | Tiny icon button inside a field |
| 28 | `h-7`, `size="sm"` | Actions in a table row |
| 32 | `h-8` | Tight rows |
| **36** | `h-9` | **The normal height** for every button, field and list |
| 44 | `h-11`, `size="lg"` | Sign-in |
| 44 | automatic | Every one of these on a touch screen |

- Use `Button`, `Input`, `Select` and `Textarea` from `components/ui/`. They already have the height,
  the corner and the 44 px touch size. If you must write a plain `<button>`, add
  `pointer-coarse:min-h-11`.
- Never set a height with padding (`h-auto py-2`). That is how rows stop lining up.
- Icons: 14 (`size-3.5`), 16 (`size-4`), 20 (`size-5`), 24 (`size-6`).
- A field is 16 px text on a phone, or the phone zooms in. `Input` does this.

## 8. Corners, lines and shadows

| Class | px | For |
|---|---|---|
| `rounded-sm` | 4 | Tags, small parts inside a control |
| `rounded-md` | 6 | Buttons, fields, cards, panels |
| `rounded-lg` | 8 | Menus and popovers |
| `rounded-xl` | 12 | Dialogs |
| `rounded-2xl` | 16 | Photos in the big viewer |
| `rounded-full` | - | Avatars, dots, chips, the two round buttons |

- A card is `rounded-md border border-line bg-surface`. It always has the white background. Without it
  the grey page shows through.
- **No box inside a box.** Split rows in a card with a line (`divide-y divide-line`).
- `shadow-card` is for a small lift, `shadow-lift` for a card you can press or that sits over
  something, `shadow-float` for things over the page. Most cards have no shadow.

## 9. Color

Use the names in `globals.css`: `text-ink`, `text-ink-muted`, `border-line`, `bg-surface`,
`bg-surface-subtle`, `bg-action`, and `success`, `warning`, `danger`, `info` with their `-tint` and
`-line`. Every pair in `TEXT_ON_SURFACE_PAIRS` has a contrast of at least 4.5 to 1. A person can pick
one of three themes, so a color picked by hand looks wrong in the other two. There is no dark mode.

**Charts.** One color always means one thing. These are fills only, never text. Write the number beside
the bar too, so nobody has to read the color.

| Meaning | Color |
|---|---|
| Money won, Networking | `info` |
| Software | `chart-software` |
| Won / lost / cancelled or not checked | `success` / `chart-lost` / `ink-faint` |
| Forecast: Pipeline / Best Case / Commit | `chart-early` / `chart-likely` / `info-ink` |
| The plan / missed before and added | `ink-faint` / `chart-carried` |
| Late money: not due / 1 to 30 / 31 to 60 / over 60 days | `chart-likely` / `chart-carried` / `chart-software` / `danger` |

The shared pieces are in `components/sales/dashboard/charts.tsx`.

## 10. Before you say it is done

1. `npm run lint` in `client/`. It also runs the design check, which must stay at 0.
2. Run the page checker at 390, 768 and 1440 px.
3. Open the pictures and look. The checker cannot see everything.
4. Fix what you find, and run it again.

What stops mistakes: ESLint, `client/tools/design-ratchet.mjs`, the tests next to `tokens.ts`, and
the page checker. To add a new step, size or corner, change `tokens.ts`, `globals.css`, the check and
this file in one commit, and say why. "It looked better" is not a reason.

## Sources

Apple HIG, Layout: https://developer.apple.com/design/human-interface-guidelines/layout ·
Material 3, Canonical layouts: https://m3.material.io/foundations/layout/canonical-examples/overview ·
Fluent 2, Layout: https://fluent2.microsoft.design/layout ·
Carbon, Spacing: https://carbondesignsystem.com/building-blocks/foundations/spacing/overview ·
Atlassian, Spacing: https://atlassian.design/foundations/spacing/ and Grid: https://atlassian.design/foundations/grid-beta/ ·
Ant Design, Layout: https://ant.design/docs/spec/layout/
