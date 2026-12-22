import type { NextFunction, Request, Response } from "express"

import { lineEvidence } from "./kpi.evidence.service"
import { addEntry, decideEntry, listEntries, removeEntry } from "./kpi.entry.service"
import { checkMonth, getReview, listReviews, makeFinal, reopenFinal, replyToReview } from "./kpi.review.service"
import { KPI_METRICS } from "./kpi.metrics"
import { createPeriod, deletePeriod, listPeriods, updatePeriod } from "./kpi.period.service"
import {
  createScorecard,
  deleteScorecard,
  getScorecard,
  saveLines,
  startScorecard,
} from "./kpi.setup.service"
import { listScorecards, myScorecards, scorecardResult, teamPeriods, teamScorecards } from "./kpi.results.service"
import {
  checkMonthSchema,
  createScorecardSchema,
  decideEntrySchema,
  finalSchema,
  listScorecardsQuery,
  newEntrySchema,
  periodSchema,
  reopenSchema,
  replySchema,
  saveLinesSchema,
  startSchema,
} from "./kpi.validators"

type RequestWithId = Request<{ id: string }>

export function listMetricsHandler(_req: Request, res: Response) {
  return res.json(KPI_METRICS)
}

export async function listPeriodsHandler(_req: Request, res: Response, next: NextFunction) {
  try {
    return res.json(await listPeriods())
  } catch (err) {
    return next(err)
  }
}

export async function createPeriodHandler(req: Request, res: Response, next: NextFunction) {
  try {
    return res.status(201).json(await createPeriod(periodSchema.parse(req.body), req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function updatePeriodHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.json(await updatePeriod(req.params.id, periodSchema.parse(req.body), req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function deletePeriodHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    await deletePeriod(req.params.id, req.user!)
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
}

export async function listScorecardsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    return res.json(await listScorecards(listScorecardsQuery.parse(req.query).periodId, req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function getScorecardHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.json(await getScorecard(req.params.id, req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function createScorecardHandler(req: Request, res: Response, next: NextFunction) {
  try {
    return res.status(201).json(await createScorecard(createScorecardSchema.parse(req.body), req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function saveLinesHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.json(await saveLines(req.params.id, saveLinesSchema.parse(req.body), req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function startScorecardHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.json(await startScorecard(req.params.id, startSchema.parse(req.body).revision, req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function deleteScorecardHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    await deleteScorecard(req.params.id, req.user!)
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
}

export async function myScorecardsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    return res.json(await myScorecards(req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function scorecardResultHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.json(await scorecardResult(req.params.id, req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function lineEvidenceHandler(req: Request<{ id: string; lineId: string }>, res: Response, next: NextFunction) {
  try {
    return res.json(await lineEvidence(req.params.id, req.params.lineId, req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function listEntriesHandler(req: Request<{ id: string; lineId: string }>, res: Response, next: NextFunction) {
  try {
    return res.json(await listEntries(req.params.id, req.params.lineId, req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function addEntryHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.status(201).json(await addEntry(req.params.id, newEntrySchema.parse(req.body), req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function decideEntryHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.json(await decideEntry(req.params.id, decideEntrySchema.parse(req.body), req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function removeEntryHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    await removeEntry(req.params.id, req.user!)
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
}

export async function listReviewsHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.json(await listReviews(req.params.id, req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function checkMonthHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.status(201).json(await checkMonth(req.params.id, checkMonthSchema.parse(req.body), req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function makeFinalHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.status(201).json(await makeFinal(req.params.id, finalSchema.parse(req.body), req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function reopenFinalHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    await reopenFinal(req.params.id, reopenSchema.parse(req.body).reason, req.user!)
    return res.json({ ok: true })
  } catch (err) {
    return next(err)
  }
}

export async function getReviewHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.json(await getReview(req.params.id, req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function replyToReviewHandler(req: RequestWithId, res: Response, next: NextFunction) {
  try {
    return res.json(await replyToReview(req.params.id, replySchema.parse(req.body), req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function teamPeriodsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    return res.json(await teamPeriods(req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function teamScorecardsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    return res.json(await teamScorecards(listScorecardsQuery.parse(req.query).periodId, req.user!))
  } catch (err) {
    return next(err)
  }
}
