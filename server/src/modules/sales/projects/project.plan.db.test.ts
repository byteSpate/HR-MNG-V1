import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { SalesRole } from "../../../generated/prisma/client"
import { call, emptyDatabase, person, race, type Person } from "../../../test/db.testkit"
import { formatDateOnly } from "../../../utils/dates"
import { officeToday } from "../../attendance/attendance.time"

/** The Project plan as people use it (owner, 2026-12-24): real routes on a real database. */
let manager: Person
let member: Person
let outsider: Person
let admin: Person
let projectId: string
let opportunityId: string
let lineId: string
let milestoneId: string
let serial = 0

const S = "/api/sales"
const day = (d: string) => new Date(`${d}T00:00:00.000Z`)

beforeEach(async () => {
  await emptyDatabase()
  manager = await person("EMPLOYEE", { salesRole: SalesRole.SALES_USER })
  member = await person("EMPLOYEE", { salesRole: SalesRole.SALES_USER })
  outsider = await person("EMPLOYEE", { salesRole: SalesRole.SALES_USER })
  admin = await person("EMPLOYEE", { salesRole: SalesRole.SALES_ADMIN })
  const account = await prisma.salesAccount.create({
    data: { name: "Rising Group", ownerEmployeeId: manager.employeeId, assignments: { create: { employeeId: member.employeeId, assignedBy: manager.userId } } },
  })
  const opp = await prisma.opportunity.create({
    data: {
      serial: `BS-OPP-P${++serial}`, salesAccountId: account.id, name: "App", track: "SOFTWARE_DEVELOPMENT", stage: "ON_DECK", status: "WON",
      saleType: "PROJECT", ownerEmployeeId: manager.employeeId, lines: { create: { product: "Login" } },
    },
    include: { lines: true },
  })
  opportunityId = opp.id
  lineId = opp.lines[0].id
  const project = await prisma.project.create({
    data: {
      serial: `BS-PRJ-P${serial}`, name: "App", opportunityId, salesAccountId: account.id, managerEmployeeId: manager.employeeId,
      team: { create: { employeeId: member.employeeId } }, milestones: { create: { title: "Design", dueOn: day("2027-01-10") } },
    },
    include: { milestones: true },
  })
  projectId = project.id
  milestoneId = project.milestones[0].id
})
afterAll(() => prisma.$disconnect())

const addTask = async (over: object = {}) =>
  (await call("post", `${S}/projects/${projectId}/tasks`, manager, { title: "Draw", dueOn: "2027-01-08", milestoneId, assigneeEmployeeId: member.employeeId, ...over })).body
const read = async () => (await call("get", `${S}/projects/${projectId}`, manager)).body
const activity = async (): Promise<Array<{ text: string; byName: string }>> => (await call("get", `${S}/projects/${projectId}/activity`, manager)).body

describe("editing a task", () => {
  it("lets the manager change the name, date, person, milestone and module, and tells the new person", async () => {
    const task = await addTask()
    const res = await call("patch", `${S}/project-tasks/${task.id}`, admin, {
      title: "Draw all screens", dueOn: "2027-01-09", assigneeEmployeeId: manager.employeeId, milestoneId: null, moduleId: lineId,
    })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ title: "Draw all screens", dueOn: "2027-01-09", assignedToEmployeeId: manager.employeeId, milestoneId: null, moduleId: lineId })
    const waiting = await prisma.notification.findMany({ where: { entityId: task.id, closedAt: null, tab: "IMPORTANT" } })
    expect(waiting.map((n) => n.userId)).toEqual([manager.userId])
    expect((await activity())[0].text).toBe(
      "Task changed: Draw all screens (name Draw to Draw all screens, date 08/01/2027 to 09/01/2027, person Test Person 2 to Test Person 1, milestone Design to none, module none to Login)"
        .replace("Test Person 2", await nameOf(member)).replace("Test Person 1", await nameOf(manager)),
    )
  })

  it("lets a member put their own name and date right, and nothing more", async () => {
    const mine = await addTask()
    const managers = await addTask({ assigneeEmployeeId: manager.employeeId })
    expect((await call("patch", `${S}/project-tasks/${mine.id}`, member, { dueOn: "2027-01-20" })).status).toBe(200)
    expect((await call("patch", `${S}/project-tasks/${mine.id}`, member, { assigneeEmployeeId: manager.employeeId })).status).toBe(403)
    expect((await call("patch", `${S}/project-tasks/${mine.id}`, member, { milestoneId: null })).status).toBe(403)
    expect((await call("patch", `${S}/project-tasks/${managers.id}`, member, { title: "Mine now" })).status).toBe(403)
    expect((await call("patch", `${S}/project-tasks/${mine.id}`, outsider, { title: "Not mine" })).status).toBe(404)
  })

  it("refuses a person outside the team, another project's milestone, and a finished task", async () => {
    const task = await addTask()
    expect((await call("patch", `${S}/project-tasks/${task.id}`, manager, { assigneeEmployeeId: outsider.employeeId })).status).toBe(400)
    expect((await call("patch", `${S}/project-tasks/${task.id}`, manager, { milestoneId: projectId })).status).toBe(400)
    await prisma.salesTask.update({ where: { id: task.id }, data: { status: "DONE", completedAt: new Date() } })
    expect((await call("patch", `${S}/project-tasks/${task.id}`, manager, { title: "Late change" })).status).toBe(409)
  })
})

const nameOf = async (who: Person) => (await prisma.employee.findUniqueOrThrow({ where: { id: who.employeeId } })).fullName

describe("deleting a task", () => {
  it("is for the manager, keeps done work, and leaves its name in Activity", async () => {
    const task = await addTask({ title: "By mistake" })
    expect((await call("delete", `${S}/project-tasks/${task.id}`, member)).status).toBe(403)
    expect((await call("delete", `${S}/project-tasks/${task.id}`, manager)).status).toBe(204)
    expect(await prisma.salesTask.count()).toBe(0)
    expect(await prisma.notification.count({ where: { entityId: task.id, closedAt: null } })).toBe(0)
    expect((await activity())[0].text).toBe("Task deleted: By mistake")

    const done = await addTask()
    await prisma.salesTask.update({ where: { id: done.id }, data: { status: "DONE" } })
    expect((await call("delete", `${S}/project-tasks/${done.id}`, manager)).status).toBe(409)
  })

  it("never touches a task that is not on a project", async () => {
    const own = await prisma.salesTask.create({ data: { origin: "SELF", title: "Call", dueOn: day("2027-01-01"), assignedToEmployeeId: manager.employeeId } })
    expect((await call("delete", `${S}/project-tasks/${own.id}`, manager)).status).toBe(404)
    expect((await call("patch", `${S}/project-tasks/${own.id}`, manager, { title: "Changed" })).status).toBe(404)
  })
})

describe("many tasks at once", () => {
  const many = (tasks: object[], who = manager) => call("post", `${S}/projects/${projectId}/tasks/many`, who, { tasks })

  it("adds them all, shows them in Activity, and tells each person once", async () => {
    const tasks = Array.from({ length: 40 }, (_, i) => ({ title: `Task ${i + 1}`, dueOn: "2027-01-08", milestoneId, moduleId: lineId, assigneeEmployeeId: member.employeeId }))
    expect(await many(tasks)).toMatchObject({ status: 201, body: { added: 40 } })
    expect(await prisma.salesTask.count({ where: { projectId, milestoneId, opportunityLineId: lineId } })).toBe(40)
    expect(await prisma.notification.count({ where: { userId: member.userId } })).toBe(1)
    expect((await activity()).filter((a) => a.text.startsWith("Task added:"))).toHaveLength(40)
  })

  it("adds none when one is wrong, and says which", async () => {
    const res = await many([
      { title: "Good", dueOn: "2027-01-08", assigneeEmployeeId: member.employeeId },
      { title: "Bad", dueOn: "2027-01-08", assigneeEmployeeId: outsider.employeeId },
    ])
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/^Task 2 \(Bad\): .*team first\. Nothing was added\.$/)
    expect(await prisma.salesTask.count()).toBe(0)
    expect((await many([{ title: "Yours", dueOn: "2027-01-08", assigneeEmployeeId: manager.employeeId }], member)).status).toBe(403)
  })
})

describe("moving a milestone", () => {
  it("moves only its open tasks, by the same number of days, when asked", async () => {
    const open = await addTask()
    const done = await addTask()
    const other = await addTask({ milestoneId: undefined })
    await prisma.salesTask.update({ where: { id: done.id }, data: { status: "DONE" } })
    const move = (body: object) => call("patch", `${S}/project-milestones/${milestoneId}`, manager, body)
    expect((await move({ dueOn: "2027-01-15", moveTasks: true })).status).toBe(200)
    const due = async (id: string) => formatDateOnly((await prisma.salesTask.findUniqueOrThrow({ where: { id } })).dueOn)
    expect([await due(open.id), await due(done.id), await due(other.id)]).toEqual(["2027-01-13", "2027-01-08", "2027-01-08"])
    expect((await activity())[0].text).toBe("Milestone changed: Design (date 10/01/2027 to 15/01/2027, 1 open task moved too)")
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: open.id, action: "UPDATE" } })
    expect([audit.before, audit.after]).toEqual([{ dueOn: "2027-01-08" }, { dueOn: "2027-01-13" }])

    await move({ dueOn: "2027-01-20" })
    expect(await due(open.id)).toBe("2027-01-13")
    expect((await move({ title: "Design 2", moveTasks: true })).status).toBe(400)
  })
})

describe("the promised date", () => {
  const promise = (body: object, who = manager) => call("post", `${S}/projects/${projectId}/promises`, who, body)

  it("keeps every date, needs a reason to change, and waits for the client", async () => {
    expect((await promise({ promisedOn: "2027-02-01" })).body).toMatchObject({ promisedOn: "2027-02-01", promises: [{ isChange: false }] })
    expect((await promise({ promisedOn: "2027-02-15" })).body.error).toBe("Say why the promised date changes.")
    const changed = (await promise({ promisedOn: "2027-02-15", reason: "Two more modules" })).body
    expect(changed).toMatchObject({ promisedOn: "2027-02-15", dueOn: null })
    expect(changed.promises).toMatchObject([{ promisedOn: "2027-02-15", isChange: true, approvedBy: null }, { promisedOn: "2027-02-01" }])

    const approve = (id: string) => call("patch", `${S}/project-promises/${id}`, manager, { approvedBy: "Mr Hasan", approvedOn: formatDateOnly(officeToday()) })
    expect((await approve(changed.promises[1].id)).status).toBe(409)
    expect((await approve(changed.promises[0].id)).body.promises[0]).toMatchObject({ approvedBy: "Mr Hasan" })
    expect((await promise({ promisedOn: "2027-03-01", reason: "No" }, member)).status).toBe(403)
  })

  it("does not let two people save the same change twice", async () => {
    const body = { promisedOn: "2027-02-01" }
    const { first, second, overlapped } = await race("Project", [projectId], () => promise(body), () => promise(body, admin))
    expect(overlapped).toBe(2)
    expect([first.status, second.status]).toEqual([201, 400])
    expect(await prisma.projectPromise.count()).toBe(1)
  })
})

it("follows what we wait for from the client", async () => {
  const added = (await call("post", `${S}/projects/${projectId}/client-items`, manager, { item: "Logo files", neededOn: "2020-01-01" })).body
  expect(added.clientItems).toMatchObject([{ item: "Logo files", receivedOn: null, late: true }])
  const path = `${S}/project-client-items/${added.clientItems[0].id}`
  const today = formatDateOnly(officeToday())
  expect((await call("patch", path, member, { receivedOn: today })).status).toBe(403)
  expect((await call("patch", path, manager, { receivedOn: "2099-01-01" })).status).toBe(400)
  expect((await call("patch", path, manager, { receivedOn: today })).body.clientItems).toMatchObject([{ receivedOn: today, late: false }])
  expect((await activity())[0].text).toBe("Received from client: Logo files")
  expect((await call("delete", path, manager)).body.clientItems).toEqual([])
})

it("works out a module's progress from its own tasks and its milestone's", async () => {
  await call("patch", `${S}/project-milestones/${milestoneId}`, manager, { moduleId: lineId })
  const direct = await addTask({ milestoneId: undefined, moduleId: lineId })
  await addTask()
  await prisma.salesTask.update({ where: { id: direct.id }, data: { status: "DONE" } })
  expect((await read()).lines[0].taskProgress).toEqual({ done: 1, total: 2, percent: 50 })
  // Removing the module keeps the work.
  await call("delete", `${S}/lines/${lineId}`, manager)
  expect(await prisma.salesTask.count({ where: { projectId, opportunityLineId: null } })).toBe(2)
})

describe("the start date", () => {
  const start = () => call("patch", `${S}/projects/${projectId}/status`, manager, { status: "IN_PROGRESS" })
  it("fills in on the first day of work", async () => {
    expect((await start()).body.startOn).toBe(formatDateOnly(officeToday()))
  })
  it("never changes a date somebody typed", async () => {
    await prisma.project.update({ where: { id: projectId }, data: { startOn: day("2026-11-01") } })
    expect((await start()).body.startOn).toBe("2026-11-01")
  })
})

describe("adding modules", () => {
  const add = (names: string[]) => call("post", `${S}/opportunities/${opportunityId}/modules`, manager, { modules: names.map((name) => ({ name })) })

  it("adds a list after the ones already there, and none when a name repeats", async () => {
    expect((await add(["Reports", "Admin"])).body).toEqual({ added: 2 })
    const lines = await prisma.opportunityLine.findMany({ where: { opportunityId }, orderBy: { order: "asc" } })
    expect(lines.map((l) => l.product)).toEqual(["Login", "Reports", "Admin"])
    expect((await add(["New", "login"])).status).toBe(400)
    expect((await add(["New", "NEW"])).status).toBe(400)
    expect(await prisma.opportunityLine.count({ where: { opportunityId } })).toBe(3)
  })

  it("saves a template that only its maker or a Sales Admin changes", async () => {
    const body = { name: "Shop", modules: [{ name: "Cart", description: "Buying" }, { name: "Orders" }] }
    const saved = await call("post", `${S}/module-templates`, manager, body)
    expect(saved.status).toBe(201)
    expect((await call("post", `${S}/module-templates`, member, body)).status).toBe(409)
    expect((await call("get", `${S}/module-templates`, member)).body).toMatchObject([{ name: "Shop", canManage: false, modules: [{ name: "Cart" }, { name: "Orders" }] }])
    const path = `${S}/module-templates/${saved.body.id}`
    expect((await call("put", path, member, body)).status).toBe(403)
    expect((await call("put", path, admin, { ...body, modules: [{ name: "Cart" }] })).body.modules).toHaveLength(1)
    expect((await call("delete", path, member)).status).toBe(403)
    expect((await call("delete", path, manager)).status).toBe(204)
  })
})

describe("what stops deleting an Opportunity", () => {
  it("is a promise or a client item in its project, and any document", async () => {
    const remove = () => call("delete", `${S}/opportunities/${opportunityId}`, admin)
    await prisma.projectTeamMember.deleteMany()
    const link = await prisma.opportunityDocumentLink.create({ data: { opportunityId, name: "SRS", url: "https://x.test", stage: "ON_DECK", createdBy: manager.userId } })
    expect((await remove()).body.error).toMatch(/remove the documents first/)
    await prisma.opportunityDocumentLink.delete({ where: { id: link.id } })
    const item = await prisma.projectClientItem.create({ data: { projectId, item: "Logo", neededOn: day("2027-01-01"), createdBy: manager.userId } })
    expect((await remove()).status).toBe(409)
    await prisma.projectClientItem.delete({ where: { id: item.id } })
    expect((await remove()).status).toBe(204)
  })
})
