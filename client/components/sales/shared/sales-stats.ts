/**
 * The numbers on the small stat tiles at the top of a Sales list.
 *
 * Every one is counted from the rows the page already loaded, so a tile can
 * never disagree with the table under it and never needs a request of its own.
 */

export function taskStats(
  list: Array<{ status: string; dueOn: string; overdue: boolean; origin: string }>,
  today: string,
) {
  const pending = list.filter((t) => t.status === "PENDING")
  return {
    pending: pending.length,
    overdue: pending.filter((t) => t.overdue).length,
    dueToday: pending.filter((t) => t.dueOn === today).length,
    done: list.filter((t) => t.status === "DONE").length,
    // Work handed out on a Project, still to do.
    fromProject: pending.filter((t) => t.origin === "PROJECT").length,
  }
}
