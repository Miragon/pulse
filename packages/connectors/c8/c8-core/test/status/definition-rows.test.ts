import { describe, expect, test } from "vitest"
import { DefinitionRows } from "../../src/status/definition-rows.js"
import { processOf } from "../support/status-rows.js"

describe("the processes of a cluster's status", () => {
  test("show a process's latest version and its counts, its jobs without retries as counted, what a cluster cannot read null", () => {
    const listed = DefinitionRows.listed(
      [
        processOf("pulse-order", { running: 3, incidents: 2, name: "Order", version: 2 }),
        processOf("pulse-label", {
          running: 1,
          incidents: 10_000,
          incidentsAtLeast: true,
          tenantId: "tenant-a",
        }),
      ],
      [],
    )

    expect(
      DefinitionRows.of(listed, [{ count: 10_000, atLeast: true }, { count: 2 }]),
    ).toStrictEqual([
      {
        key: "pulse-label",
        tenantId: "tenant-a",
        latestVersion: 1,
        versions: null,
        instances: 1,
        failedJobs: 10_000,
        failedJobsAtLeast: true,
        incidents: 10_000,
        incidentsAtLeast: true,
      },
      {
        key: "pulse-order",
        name: "Order",
        latestVersion: 2,
        versions: null,
        instances: 3,
        failedJobs: 2,
        incidents: 2,
      },
    ])
  })

  test("leave each process's jobs without retries unknown where their count was not read, never 0", () => {
    const rows = DefinitionRows.of([processOf("pulse-order", { running: 1, incidents: 1 })], null)

    expect(rows).toMatchObject([{ key: "pulse-order", failedJobs: null }])
    expect(rows[0]).not.toHaveProperty("failedJobsAtLeast")
  })

  test("leave the jobs without retries unknown of every row past those counted", () => {
    const listed = [
      processOf("pulse-order", { running: 1, incidents: 2 }),
      processOf("pulse-label", { running: 1, incidents: 1 }),
    ]

    expect(
      DefinitionRows.of(listed, [{ count: 2 }]).map(({ key, failedJobs }) => [key, failedJobs]),
    ).toEqual([
      ["pulse-order", 2],
      ["pulse-label", null],
    ])
  })

  test("leave out a process with neither instances nor incidents unless it is named", () => {
    const quiet = processOf("pulse-quiet")
    const named = processOf("pulse-named")

    expect(
      DefinitionRows.listed(
        [quiet, named, processOf("pulse-running", { running: 1 })],
        ["pulse-named"],
      ).map(({ latest }) => latest.bpmnProcessId),
    ).toEqual(["pulse-running", "pulse-named"])
  })

  test("order the most incidents first, then the most instances, then by key and tenant", () => {
    const rows = DefinitionRows.of(
      DefinitionRows.listed(
        [
          processOf("b", { running: 1 }),
          processOf("a", { running: 1, tenantId: "t" }),
          processOf("a", { running: 1 }),
          processOf("c", { running: 5 }),
          processOf("d", { running: 1, incidents: 1 }),
        ],
        [],
      ),
      null,
    )

    expect(rows.map(({ key, tenantId }) => `${key}${tenantId ?? ""}`)).toEqual([
      "d",
      "c",
      "a",
      "at",
      "b",
    ])
  })
})
