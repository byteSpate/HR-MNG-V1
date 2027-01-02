import assert from "node:assert/strict"
import test from "node:test"

import { addDays, dueWords, groupTasks, lateByPerson } from "./day-plan"

const task = (id: string, dueOn: string, who = "Rahim") => ({ id, dueOn, assignedToEmployeeId: who, assignedToName: who })
const ids = (today: string, ...tasks: ReturnType<typeof task>[]) =>
  Object.fromEntries(groupTasks(tasks, today).map((g) => [g.key, g.tasks.map((t) => t.id)]))

test("a task goes under Late, Today, This week or Later", () => {
  // Monday 4 January 2027. The week is Sunday to Thursday, and Friday ends it.
  assert.deepEqual(
    ids("2027-01-04", task("late", "2027-01-03"), task("today", "2027-01-04"), task("thu", "2027-01-07"), task("fri", "2027-01-08"), task("sat", "2027-01-09"), task("sun", "2027-01-10")),
    { late: ["late"], today: ["today"], week: ["thu", "fri"], later: ["sat", "sun"] }
  )
})

test("on Saturday the coming week is this week", () => {
  assert.deepEqual(ids("2027-01-09", task("fri", "2027-01-08"), task("sat", "2027-01-09"), task("sun", "2027-01-10"), task("next", "2027-01-17")), {
    late: ["fri"], today: ["sat"], week: ["sun"], later: ["next"],
  })
})

test("on Thursday, Friday is still this week and Saturday is not", () => {
  assert.deepEqual(ids("2027-01-07", task("fri", "2027-01-08"), task("sat", "2027-01-09")), { late: [], today: [], week: ["fri"], later: ["sat"] })
})

test("the soonest is first in each group", () => {
  assert.deepEqual(ids("2027-01-04", task("b", "2027-01-02"), task("a", "2027-01-01")).late, ["a", "b"])
})

test("who needs help: the most late first, and a person with nothing late is still there", () => {
  const people = lateByPerson([task("1", "2027-01-05", "Karim"), task("2", "2027-01-01"), task("3", "2027-01-02"), task("4", "2027-01-01", "Sumi")], "2027-01-04")
  assert.deepEqual(people.map((p) => [p.name, p.late, p.open]), [["Rahim", 2, 2], ["Sumi", 1, 1], ["Karim", 0, 1]])
})

test("days are counted on the calendar, across a year end", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01")
  assert.equal(addDays("2027-01-01", 7), "2027-01-08")
})

test("a due day in words", () => {
  const words = (day: string) => dueWords(day, "2027-01-04")
  assert.deepEqual(["2027-01-03", "2026-12-31", "2027-01-04", "2027-01-05", "2027-01-07"].map(words), ["1 day late", "4 days late", "Today", "Tomorrow", "Thu 7 Jan"])
  assert.match(words("2028-02-01"), /2028/)
})
