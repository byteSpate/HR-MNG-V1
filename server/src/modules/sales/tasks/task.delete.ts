import type { SalesTask } from "../../../generated/prisma/client"

type Deletable = Pick<SalesTask, "origin" | "status" | "loggedDone" | "firstDueOn" | "dueOn">

export type DeleteRule = { can: true } | { can: false; why: string }

const no = (why: string): DeleteRule => ({ can: false, why })

/**
 * What a person may delete from their own list (owner, 2027-01-02). Late work
 * cannot be deleted, or "Follow-ups on time" could be made to look better than
 * it was. It reads the first due day, so moving a late task does not help.
 */
export function taskDeleteRule(task: Deletable, today: Date): DeleteRule {
  if (task.origin === "PROJECT") return no("This task belongs to a Project. Ask the Project Manager to delete it there.")
  if (task.origin !== "SELF") return no("A manager gave you this, so you cannot delete it. Finish it, or cancel it and say why.")
  if (task.loggedDone) return { can: true }
  if (task.status === "DONE") return no("This task is finished, so it stays in your log. You can still edit it.")
  if ((task.firstDueOn ?? task.dueOn).getTime() < today.getTime()) {
    return no("This task is late, so it cannot be deleted. Finish it, or cancel it and say why.")
  }
  return { can: true }
}
