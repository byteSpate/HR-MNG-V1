import { z } from "zod"

const text = z
  .string()
  .trim()
  .min(3, "Write what problem the customer has.")
  .max(500, "Keep the challenge under 500 letters.")

export const createChallengeSchema = z.object({
  text,
  opportunityId: z.string().uuid().nullable().optional(),
})
export type CreateChallengeBody = z.infer<typeof createChallengeSchema>

export const updateChallengeSchema = z
  .object({
    text: text.optional(),
    /** Null takes the Opportunity off it. */
    opportunityId: z.string().uuid().nullable().optional(),
    solved: z.boolean().optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), "Nothing was changed.")
export type UpdateChallengeBody = z.infer<typeof updateChallengeSchema>
