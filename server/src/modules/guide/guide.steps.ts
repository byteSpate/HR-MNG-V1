/**
 * Every in-app guide and its steps. The words and the places on the page are in the
 * client (`client/lib/guides/`), and its steps must be the same as these.
 * `hidden` is not a step: it says the person put the guide away.
 */
export const HIDDEN = "hidden"

const HR_STEPS = ["period", "person", "kpis", "start", "check"]

export const GUIDE_STEPS: Record<string, readonly string[]> = {
  "kpi-me": ["score", "proof", "add", "reply"],
  "kpi-hr": HR_STEPS,
  "kpi-admin": [...HR_STEPS, "again"],
  "kpi-team": ["team", "open"],
}
