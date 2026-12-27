// Two reminders for Claude Code, set up in .claude/settings.json:
//   before  the first time a session changes a page, says to read DESIGN.md
//   stop    if a page changed after the last page check, asks for the check (once)
// It never blocks a person's work: any problem in here ends quietly.
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")
const DIR = join(ROOT, ".design-check")

/** A file that changes what a person sees in the web app. */
export const isPageFile = (file) =>
  /^client\/(?:(?:app|components)\/.+\.(?:tsx|css)|lib\/design\/.+\.ts)$/.test(file.replaceAll("\\", "/")) && !/\.test\.tsx?$/.test(file)

try {
  const input = JSON.parse(readFileSync(0, "utf8"))
  const note = join(DIR, `session-${String(input.session_id).replace(/[^\w-]/g, "")}`)
  const time = (path) => {
    try {
      return statSync(path).mtimeMs
    } catch {
      return 0
    }
  }

  if (process.argv[2] === "before") {
    const file = relative(ROOT, resolve(input.cwd ?? ROOT, input.tool_input?.file_path ?? ""))
    if (isPageFile(file)) {
      const first = !time(note)
      mkdirSync(DIR, { recursive: true })
      writeFileSync(note, file)
      if (first)
        console.log(JSON.stringify({
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            additionalContext: "This changes a web page. If you have not read DESIGN.md (root of the repo) in this session, read it now and make this change follow it. After the change, use the frontend-design skill: take pictures of the real page at 390, 768 and 1440 px, look at them, and fix what is wrong.",
          },
        }))
    }
  } else if (process.argv[2] === "stop" && !input.stop_hook_active && time(note) > time(join(DIR, "last-run"))) {
    console.log(JSON.stringify({
      decision: "block",
      reason: "A web page changed after the last page check. Use the frontend-design skill now: run check.mjs on the changed pages, look at the pictures, and fix what is wrong. If the app cannot be opened here, or the change cannot be seen on screen, say that plainly instead.",
    }))
  }
} catch {
  // A reminder that fails must not stop the work.
}
