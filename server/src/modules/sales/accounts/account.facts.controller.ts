import type { NextFunction, Request, Response } from "express"

import { accountListFacts } from "./account.facts"
import { accountOverview } from "./account.overview"

export async function listAccountFactsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const scope = req.query.scope === "all" ? "all" : "mine"
    return res.status(200).json(await accountListFacts(req.user!, scope))
  } catch (err) {
    return next(err)
  }
}

export async function accountOverviewHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try {
    return res.status(200).json(await accountOverview(req.params.id, req.user!))
  } catch (err) {
    return next(err)
  }
}
