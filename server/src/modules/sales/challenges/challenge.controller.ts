import type { NextFunction, Request, Response } from "express"

import { createChallenge, deleteChallenge, listChallenges, updateChallenge } from "./challenge.service"
import { createChallengeSchema, updateChallengeSchema } from "./challenge.validators"

type WithId = Request<{ id: string }>

export async function listChallengesHandler(req: WithId, res: Response, next: NextFunction) {
  try { return res.status(200).json(await listChallenges(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

export async function createChallengeHandler(req: WithId, res: Response, next: NextFunction) {
  try { return res.status(201).json(await createChallenge(req.params.id, createChallengeSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function updateChallengeHandler(req: WithId, res: Response, next: NextFunction) {
  try { return res.status(200).json(await updateChallenge(req.params.id, updateChallengeSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function deleteChallengeHandler(req: WithId, res: Response, next: NextFunction) {
  try {
    await deleteChallenge(req.params.id, req.user!)
    return res.status(204).end()
  } catch (err) { return next(err) }
}
