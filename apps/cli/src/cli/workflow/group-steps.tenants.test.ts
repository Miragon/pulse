import { describe, expect, it } from "vitest"
import { commandLineChecker } from "../../../test/support/command-lines.js"
import { commandWords } from "../../docs/text.js"
import { groupCommand, stepNote } from "../../workflow/next-text.js"
import { GLOBAL_OPTIONS } from "../globals.js"

/**
 * The next step of a tenant's incident group (owner decision 2026-11-28, W2-5 of #689): a group is
 * a key in one tenant, so its incidents list narrows to that tenant; `pulse retry` takes no tenant,
 * so its retry by key notes beside the line, never in it, that it spans every tenant of the key: the
 * line runs in any shell, zsh without `interactivecomments` and cmd.exe included.
 */

const { checkCommandLine } = commandLineChecker(GLOBAL_OPTIONS)

const at = { processDefinitionKey: "label", activityId: "render" }

/** `line`, checked against the catalog whole. */
function checked(line: string): string {
  checkCommandLine(commandWords(line))
  return line
}

describe("the next step of a tenant's incident group", () => {
  it("lists the incidents at its activity in its tenant alone, every tenant's without one", () => {
    const own = groupCommand({ action: "listIncidentsAtActivity", ...at, tenantId: "pulse-north" })
    expect(checked(own)).toBe(own)
    expect(own).toBe(
      "pulse incident list --process-definition-key-in label --activity-id render --tenant-id-in pulse-north",
    )
    expect(groupCommand({ action: "listIncidentsAtActivity", ...at })).toBe(
      "pulse incident list --process-definition-key-in label --activity-id render",
    )
  })

  it("previews the retry by key, a plain line whose note says it spans every tenant", () => {
    const step = { action: "retryActivity", ...at, tenantId: "pulse-south" } as const
    const retry = groupCommand(step)
    expect(checked(retry)).toBe(
      "pulse retry --process-definition-key label --activity-id render --dry-run",
    )
    expect(retry).not.toContain("#")
    expect(stepNote(step)).toBe("spans every tenant of the key")
    expect(groupCommand({ action: "retryActivity", ...at })).toBe(retry)
    expect(stepNote({ action: "retryActivity", ...at })).toBeUndefined()
    expect(stepNote({ action: "listIncidentsAtActivity", ...at, tenantId: "pulse-south" })).toBe(
      undefined,
    )
  })

  it("quotes a tenant id the shell would split", () => {
    expect(
      groupCommand({ action: "listIncidentsAtActivity", ...at, tenantId: "north east" }),
    ).toMatch(/ --tenant-id-in 'north east'$/)
  })
})
