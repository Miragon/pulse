import { describe, expect, test } from "vitest"
import { DefinitionRows } from "../../src/status/definition-rows.js"
import { processOf } from "../support/status-rows.js"

describe("the processes of a cluster's status", () => {
  test("show a process's latest version and its counts, what a cluster cannot read null", () => {
    expect(
      DefinitionRows.of(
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
      ),
    ).toStrictEqual([
      {
        key: "pulse-label",
        tenantId: "tenant-a",
        latestVersion: 1,
        versions: null,
        instances: 1,
        failedJobs: null,
        incidents: 10_000,
        incidentsAtLeast: true,
      },
      {
        key: "pulse-order",
        name: "Order",
        latestVersion: 2,
        versions: null,
        instances: 3,
        failedJobs: null,
        incidents: 2,
      },
    ])
  })

  test("leave out a process with neither instances nor incidents unless it is named", () => {
    const quiet = processOf("pulse-quiet")
    const named = processOf("pulse-named")

    expect(
      DefinitionRows.of(
        [quiet, named, processOf("pulse-running", { running: 1 })],
        ["pulse-named"],
      ).map(({ key }) => key),
    ).toEqual(["pulse-running", "pulse-named"])
  })

  test("order the most incidents first, then the most instances, then by key and tenant", () => {
    const rows = DefinitionRows.of(
      [
        processOf("b", { running: 1 }),
        processOf("a", { running: 1, tenantId: "t" }),
        processOf("a", { running: 1 }),
        processOf("c", { running: 5 }),
        processOf("d", { running: 1, incidents: 1 }),
      ],
      [],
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
