/**
 * What "Champion" and "Economic Buyer" mean. The ideas come from MEDDPICC.
 * One file, so every screen says the same thing.
 */

export type ContactRoleKey = "CHAMPION" | "ECONOMIC_BUYER"

export interface ContactRoleHelp {
  label: string
  short: string
  howToKnow: string
  example: string
  mistake: string
  askYourself: string
}

export const CONTACT_ROLE_HELP: Record<ContactRoleKey, ContactRoleHelp> = {
  CHAMPION: {
    label: "Champion",
    short: "Supports us inside the company and helps us win.",
    howToKnow: "They have influence, they gain if we win, and they speak for us when we are not in the room.",
    example:
      "The IT Manager wants our firewall. He tells his director why it is the best choice, and tells us what the director worries about.",
    mistake:
      "A friendly person is not always a Champion. If they have no influence, or do not act for us, do not mark them.",
    askYourself: "\"Has this person done something to help us win?\"",
  },
  ECONOMIC_BUYER: {
    label: "Economic Buyer",
    short: "Has the final say on spending the money.",
    howToKnow: "They can say yes when others say no, and they can release the budget.",
    example:
      "The Managing Director or CFO who approves the purchase. The IT Manager likes our offer, but cannot buy without them.",
    mistake:
      "The person who sends the purchase order is often not the Economic Buyer. They may only do the paperwork.",
    askYourself: "\"Who can approve this money without asking anybody else?\"",
  },
}

export function roleLabels(c: { isChampion: boolean; isEconomicBuyer: boolean }): string[] {
  return [
    ...(c.isChampion ? [CONTACT_ROLE_HELP.CHAMPION.label] : []),
    ...(c.isEconomicBuyer ? [CONTACT_ROLE_HELP.ECONOMIC_BUYER.label] : []),
  ]
}
