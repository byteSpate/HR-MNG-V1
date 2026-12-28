# Step guides

A new person should not have to learn the whole app at one time. Three kinds of guide help them. All
words are in English and Bangla. Button names stay in English, because that is what is on the screen.
A guide never starts by itself.

| Kind | Where | What it does |
|---|---|---|
| **Page guide** | Every page, `?` in the header | Lights the important parts of the page, one after the other, and says what each is for. It only explains. Nothing can be pressed or saved by mistake. |
| **First pages** | The first page of each role, and the Sales Overview | A list of 4 to 6 pages to see first. **Show me** opens the page and runs its page guide. |
| **Step list** | The KPI pages | Real work, step by step. A step gets its tick when the work is done. |

Until a person has used the page guide once, the header says "How this page works" in words. After
that, only the `?` stays. **Skip** also makes it small, but the page gets no tick in the first list.

## Page guides

- **Words:** `client/lib/guides/pages.ts`. One entry has its `paths` (the role is in the path, so each
  role can get its own words), a name, and 2 to 5 stops. The first stop is always `title`.
- **Places** need no change on the page: `title`, `stats`, `table`, `tabs`, `section`,
  `button:<words on it>`, `label:<its label>` and `panel:<title of the box>`. See
  `client/components/guide/places.ts`. A place that is not on the page now is left out.
- **A new page** needs an entry, and its id in `server/src/modules/guide/guide.steps.ts`.
  `pages.test.ts` fails if a page has no guide, if a button in the words does not exist, or if a
  sentence is too long.
- **When you rename a button**, change its guide too. The test finds most of these.

## First pages

`client/lib/guides/first-lists.ts`. Keep each list short: every other page explains itself.

## Step lists (KPI)

Each KPI page has a short list of first steps for the person who reads it. **Show me** lights the real
place on the page and says what to do. A step gets its tick when the work is really done, with or
without the guide. **Not now** puts the list away, and the `?` in the header brings it back. The words
are in English and Bangla. Button names stay in English, because that is what is on the screen.

- **Lists:** `client/lib/guides/guides.ts`. A guide is only data: steps, and for each step the places
  (`at`) with their words. A stop with `press` waits until the next place opens or the work is saved.
- **Places:** `data-guide="name"` on the element. **Rules:** `client/lib/guides/run.ts`.
  **Which steps can be shown now:** `client/lib/guides/kpi-states.ts`.
- **Saved work:** a form calls `useGuide()?.done("step")` after the server accepted it.
- **Server:** `server/src/modules/guide/`, table `GuideMark` (one row for each finished step) and
  `GuideSetting` (the language). Step names must be the same on both sides; a client test checks it.
- **A new feature** needs a new list, the same step names on the server, `data-guide` names, and
  `<StartHere guide="..." />` on its page. It needs no new guide code.
