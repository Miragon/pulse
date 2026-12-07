import { describe, expect, it } from "vitest"
import { namesApart, shortId } from "./index.js"

// Two failed jobs of one multi-instance activity in one instance, beside a job of another activity:
// a list names each row after its activity, so the two would read alike (#838).
const JOBS = [
  { id: "5f0ce78e-0d6a-11ef-9c1a-0242ac120002", activity: "Charge card" },
  { id: "6a7b2c1d-0d6a-11ef-9c1a-0242ac120002", activity: "Charge card" },
  { id: "7c8d9e0f-0d6a-11ef-9c1a-0242ac120002", activity: "Ship order" },
]

const nameOf = (job: (typeof JOBS)[number]) => `Job at ${job.activity}`
const apartOf = (job: (typeof JOBS)[number]) => `Job ${shortId(job.id)} at ${job.activity}`

describe("namesApart", () => {
  it("tells apart only the rows that share a name, each by its own words", () => {
    expect(JOBS.map(namesApart(JOBS, nameOf, apartOf))).toEqual([
      "Job 5f0ce78e… at Charge card",
      "Job 6a7b2c1d… at Charge card",
      "Job at Ship order",
    ])
  })

  it("tells apart every row of a name, however many share it and wherever they stand", () => {
    const rows = ["a1", "b1", "a2", "c1", "a3"]
    const named = namesApart(
      rows,
      (row) => row.charAt(0),
      (row) => `${row.charAt(0)} ${row.charAt(1)}`,
    )
    expect(rows.map(named)).toEqual(["a 1", "b", "a 2", "c", "a 3"])
  })

  it("leaves a list whose names differ as it was, and names a row of another list by its own", () => {
    const named = namesApart(JOBS.slice(1), nameOf, apartOf)
    expect(JOBS.slice(1).map(named)).toEqual(["Job at Charge card", "Job at Ship order"])
    expect(namesApart([], nameOf, apartOf)(JOBS[0])).toBe("Job at Charge card")
  })
})
