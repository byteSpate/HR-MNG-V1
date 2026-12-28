import type { NextFunction, Request, Response } from "express"

import { addMarks, myGuides, setLanguage } from "./guide.service"
import { languageSchema, marksSchema } from "./guide.validators"

export async function myGuidesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    return res.json(await myGuides(req.user!.sub))
  } catch (err) {
    return next(err)
  }
}

export async function addMarksHandler(req: Request<{ guide: string }>, res: Response, next: NextFunction) {
  try {
    await addMarks(req.user!.sub, req.params.guide, marksSchema.parse(req.body).steps)
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
}

export async function setLanguageHandler(req: Request, res: Response, next: NextFunction) {
  try {
    await setLanguage(req.user!.sub, languageSchema.parse(req.body).language)
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
}
