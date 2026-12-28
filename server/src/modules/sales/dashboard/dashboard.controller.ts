import type { NextFunction, Request, Response } from "express"

import { getHeatmapOverview } from "./heatmap.dashboard"
import { getSalesDashboardPart, listSalesPeople } from "./dashboard.service"
import { salesDashboardPartSchema, salesDashboardSchema, salesWorkSchema } from "./dashboard.validators"
import { getWorkload, listWork } from "./work.dashboard"

export async function getHeatmapOverviewHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const query = salesDashboardSchema.parse(req.query)
    return res.status(200).json(await getHeatmapOverview(query, req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function listSalesPeopleHandler(req: Request, res: Response, next: NextFunction) {
  try {
    return res.status(200).json(await listSalesPeople(req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function getSalesDashboardHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const query = salesDashboardPartSchema.parse(req.query)
    return res.status(200).json(await getSalesDashboardPart(query, req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function listWorkHandler(req: Request, res: Response, next: NextFunction) {
  try {
    return res.status(200).json(await listWork(salesWorkSchema.parse(req.query), req.user!))
  } catch (err) {
    return next(err)
  }
}

export async function getWorkloadHandler(req: Request, res: Response, next: NextFunction) {
  try {
    return res.status(200).json(await getWorkload(req.user!))
  } catch (err) {
    return next(err)
  }
}
