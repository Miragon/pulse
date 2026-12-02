import { readFileSync } from "node:fs"
import path from "node:path"
import { recordingFindings } from "@miragon/pulse-widget-shell/testing"
import { afterAll, describe, expect, it } from "vitest"
import { removeCopies } from "./page-copy.ts"
import {
  desksEnv,
  KEY,
  record,
  SECOND_DESK,
  SECOND_KEY,
  SECOND_TOKEN,
  secondAnswer,
  startDesks,
  TWO_DESKS,
  twoDeskCopy,
  writtenIn,
} from "./two-desks.ts"

/**
 * `pnpm record` of a page over two connectors (test/two-desks.ts: the `connector` page with a
 * second support desk of CONNECTORS beside its own): each connector's reads recorded under its
 * name with its server's tool list, each call taking it (`recordingFindings`), the second's
 * credentials (MCP_TOKEN_<ID>, MCP_HEADER_<ID>__<NAME>) sent to its server alone
 * and held in no recording, a tool that is not read-only on either connector refused before any
 * call, and the recording recorded again from itself (`--from`) without a server. The replay of
 * such a recording is test/connector-two-servers.replay.test.tsx's, the copy's own bar
 * test/connector-two-servers.bar.test.ts'.
 */

afterAll(removeCopies)

/** The text of the copy's recording of the key: the example's until a run writes another. */
const recordingText = (dir: string) =>
  readFileSync(path.join(dir, "fixtures", `${KEY}.json`), "utf8")

describe.runIf(TWO_DESKS)("pnpm record of a page over two connectors", () => {
  it("records each connector's reads under its name, each server signed in by its own variables", async () => {
    const desks = await startDesks()
    const dir = twoDeskCopy()
    try {
      const { code, printed } = await record(dir, [], desksEnv(desks))
      expect(code, printed).toBe(0)
      expect(printed).toContain(`Recorded 2 calls of ${KEY} (`)
      const text = recordingText(dir)
      expect(text).not.toContain(SECOND_TOKEN)
      expect(text).not.toContain(SECOND_KEY)
      const { calls, toolLists } = writtenIn(dir)
      // One tool on two connectors: the page's own first, naming none, then the second's.
      expect(calls.map((call) => [call.tool, call.connector])).toEqual([
        ["desk_tickets_per_day", undefined],
        ["desk_tickets_per_day", SECOND_DESK.name],
      ])
      // Each server's list of the page's tools on it, under its connector, each call taking it.
      expect(
        toolLists?.map((list) => [list.connector, list.tools.map(({ name }) => name)]),
      ).toEqual([
        [undefined, ["desk_tickets_per_day"]],
        [SECOND_DESK.name, ["desk_tickets_per_day"]],
      ])
      expect(recordingFindings(writtenIn(dir))).toEqual([])
      const opened = calls.map((call) => (call.result.structuredContent as { open: number }).open)
      expect(opened).toEqual([37, 12])
      // Each answer kept as the page reads it: a field it does not read is left out on both (the
      // desk's tool list names it, as its output schema does).
      expect(JSON.stringify(writtenIn(dir).calls)).not.toContain("escalated")
      // The second's credentials reached the second server alone.
      expect(desks.own.calls).toHaveLength(1)
      expect(desks.own.calls[0]?.headers).not.toHaveProperty("authorization")
      expect(desks.own.calls[0]?.headers).not.toHaveProperty("x-api-key")
      expect(desks.second.calls).toHaveLength(1)
      expect(desks.second.calls[0]?.headers).toMatchObject({
        authorization: `Bearer ${SECOND_TOKEN}`,
        "x-api-key": SECOND_KEY,
      })
      // Recorded again from itself, without a server, it holds the same calls.
      const again = await record(dir, ["--from", `fixtures/${KEY}.json`], {})
      expect(again.code, again.printed).toBe(0)
      expect(writtenIn(dir).calls).toEqual(calls)
      expect(writtenIn(dir).toolLists).toEqual(toolLists)
    } finally {
      await desks.close()
    }
  })

  it("refuses before any call where the second connector's server does not mark its tool read-only", async () => {
    const desks = await startDesks({ writes: SECOND_DESK.tools })
    const dir = twoDeskCopy()
    const before = recordingText(dir)
    try {
      const { code, printed } = await record(dir, [], desksEnv(desks))
      expect(code, printed).toBe(1)
      expect(printed).toContain(`does not serve ${SECOND_DESK.name}'s tools as a page reads them:`)
      expect(printed).toContain("desk_tickets_per_day is not marked read-only")
      expect([desks.own.calls, desks.second.calls]).toEqual([[], []])
      expect(recordingText(dir)).toBe(before)
    } finally {
      await desks.close()
    }
  })

  it("writes nothing where the second server sends its credential back, naming the connector, never the value", async () => {
    const desks = await startDesks({
      answer: (args, headers) => ({ ...secondAnswer(args), queueName: headers["x-api-key"] }),
    })
    const dir = twoDeskCopy()
    const before = recordingText(dir)
    try {
      const { code, printed } = await record(dir, [], desksEnv(desks))
      expect(code, printed).toBe(1)
      expect(printed).toContain(
        `  desk_tickets_per_day on ${SECOND_DESK.name}, structuredContent.queueName: ` +
          "MCP_HEADER_SECOND__X_API_KEY",
      )
      expect(printed).not.toContain(SECOND_KEY)
      expect(printed).not.toContain(SECOND_TOKEN)
      expect(recordingText(dir)).toBe(before)
    } finally {
      await desks.close()
    }
  })

  it("refuses a second connector without its address, naming its variable", async () => {
    const desks = await startDesks()
    const dir = twoDeskCopy()
    try {
      const { code, printed } = await record(dir, [], { ...desksEnv(desks), MCP_URL_SECOND: "" })
      expect(code, printed).toBe(1)
      expect(printed).toContain(
        "MCP_URL_SECOND is not set: set it to the address of the MCP server the page reads as " +
          SECOND_DESK.name,
      )
      expect(printed).not.toContain(SECOND_TOKEN)
      expect([desks.own.calls, desks.second.calls]).toEqual([[], []])
    } finally {
      await desks.close()
    }
  })
})
