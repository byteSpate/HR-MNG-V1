/**
 * The collaborator changes waiting in the Edit Sales Account box. Nothing is
 * sent until Save changes is pressed (owner, 2026-12-20). Before, each change
 * saved at once and said nothing, and a person who was picked but not added was
 * silently left out.
 */

export interface DraftPerson {
  id: string
  fullName: string
}

export interface CollaboratorDraft {
  add: DraftPerson[]
  /** Employee ids. */
  remove: string[]
}

export const EMPTY_DRAFT: CollaboratorDraft = { add: [], remove: [] }

/** What Save sends, or undefined for no change. A picked person counts as added. */
export function changesFor(
  draft: CollaboratorDraft,
  picked: DraftPerson | null
): { add: string[]; remove: string[] } | undefined {
  const add = [...new Set([...draft.add.map((p) => p.id), ...(picked ? [picked.id] : [])])]
  return add.length + draft.remove.length > 0 ? { add, remove: draft.remove } : undefined
}

const listed = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
const was = (names: string[]) => (names.length === 1 ? "was" : "were")

/** "Saved. Rahim was added." The names come from the server: they are what really happened. */
export function savedMessage(changes: { added: string[]; removed: string[]; requested: string[] }): string {
  const { added, removed, requested } = changes
  return [
    "Saved.",
    added.length > 0 ? `${listed(added)} ${was(added)} added.` : null,
    removed.length > 0 ? `${listed(removed)} ${was(removed)} removed.` : null,
    requested.length > 0 ? `We asked a Sales Admin to remove ${listed(requested)}.` : null,
  ]
    .filter(Boolean)
    .join(" ")
}
