---
name: frontend-design
description: Design rules and picture check for this app's web pages. Use before making or changing anything a person sees in client/ (a page, a form, a dialog, a table, a component, CSS), and again after the change to photograph the real page at phone, tablet and desktop size, check alignment, white space, visual order and mobile layout, and fix what is wrong. Also use when asked to "check the design", "make it look right" or "fix the layout".
---

# Design a page, then check the real page

## Before you write code

1. **Read `DESIGN.md` at the root of the repo.** All of it, once in each session. It has the spacing
   steps, page shapes, text sizes, heights and corners.
2. Read the "Design system" part of `docs/features/ui.md` for the shared pieces, and use them:
   `PageHeader`, `PanelTable`, `AppDialog`, `Heading`, `Button`, `Input`.
3. Choose the page shape (list, list and detail, or main and side panel) and the one main button.
4. Open the page as it is now and take a picture, so you can compare.

Never pick a number by hand. If no step fits, the layout is wrong, not the scale.

## After the change

1. In `client/`: `npm run lint`. The design check in it names each file and line that breaks a rule.
2. Start the app with the `verify` skill. It uses a throwaway database, never the real one.
3. From the root of the repo, check every page you changed. If you changed a shared piece, also check
   three or four pages that use it.

   ```bash
   node .claude/skills/frontend-design/check.mjs --user hr@demo.com /hr/employees /hr/leave
   ```

   `--click "Add employee"` opens a dialog first. `--user` takes an email or a staff ID. Leave it out
   for the sign-in pages. The other settings are at the top of `check.mjs`.
4. **Open the pictures in `.design-check/` and look at every one.** Passing is not enough. Ask:
   - **Lines:** do the title, filters and cards start on one line? Do numbers line up on the right?
   - **White space:** is related stuff closer together than unrelated stuff? Is there a big hole, or
     a part stuck to an edge?
   - **Order:** what do you see first? Is it what the person came for? Is there one main button?
   - **Phone:** can you do the whole job with a thumb? Is text cut off? Is there a box inside a box?
   - **Empty, loading and broken:** do they look different from each other?
5. **Fix every "error". Look at every "look" item** and fix it, or be able to say why it is right.
   Fix the shared piece, not the one page, when the same problem shows in many places.
6. Run it again until it passes. Then tell the person which pages and sizes you looked at, and what
   you did not look at. If you could not open the app, say the change was not seen.

## What the checker measures

| Rule | Meaning |
|---|---|
| `sideways-scroll`, `off-screen` | Something is wider than the screen |
| `space-off-scale`, `corner-off-scale`, `text-size-off-scale` | A value that is not in `tokens.ts` |
| `row-heights-differ` | A button and a field side by side have different heights |
| `left-edge` | A main block does not start on the page's left line |
| `cards-overlap`, `card-padding-differs`, `card-heights-differ`, `box-has-no-background` | Cards that do not match |
| `page-title`, `heading-order`, `heading-skips-a-level` | Not one page title, or a heading bigger than it |
| `text-cut-off`, `long-lines` | Text you cannot read, or lines that are too long |
| `too-small-to-tap`, `smaller-than-44`, `phone-zooms-in` | Hard to use on a phone |
| `sent-elsewhere`, `browser-errors` | The page did not open, or it threw an error |

A 401 in `browser-errors` on the sign-in page is normal.

## Good to know

- Run at most 4 checkers at the same time. More makes the Mac slow and the results wrong.
- Two reminders run by themselves (`remind.mjs`, set up in `.claude/settings.json`): one before the
  first change to a page, and one if you stop before checking it. They see the Edit and Write tools
  only. After changing pages with a script, run the checker without being told.
