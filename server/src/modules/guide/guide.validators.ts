import { z } from "zod"

import { GuideLanguage } from "../../generated/prisma/client"

export const marksSchema = z.object({ steps: z.array(z.string()).min(1, "Say which step is finished.").max(20) })

export const languageSchema = z.object({
  language: z.nativeEnum(GuideLanguage, { error: "Guides are in English or Bangla. Choose one of them." }),
})
