import { describe, expect, it } from "vitest"
import { commandLineChecker } from "../../../test/support/command-lines.js"
import { commandWords } from "../../docs/text.js"
import { groupCommand } from "../../workflow/next-text.js"
import { GLOBAL_OPTIONS } from "../globals.js"

/**
 * The next step of a tenant's incident group (owner decision 2026-11-28, W2-5 and W2-6 of #689): a
 * group is a key in one tenant, so its incidents list and its retry narrow to that tenant, and the
 * retry of a group without one whose key is deployed in a tenant too to the key's versions without
 * a tenant; every line a plain command that runs in any shell, checked against the catalog.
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

  it("previews the retry of its process: in its tenant, without one, or by the key alone", () => {
    const own = groupCommand({ action: "retryActivity", ...at, tenantId: "pulse-south" })
    const none = groupCommand({ action: "retryActivity", ...at, withoutTenantId: true })
    const key = groupCommand({ action: "retryActivity", ...at })

    expect([own, none, key].map(checked)).toEqual([
      "pulse retry --process-definition-key label --activity-id render --tenant-id pulse-south --dry-run",
      "pulse retry --process-definition-key label --activity-id render --without-tenant-id --dry-run",
      "pulse retry --process-definition-key label --activity-id render --dry-run",
    ])
  })

  it("quotes a tenant id the shell would split", () => {
    expect(
      groupCommand({ action: "listIncidentsAtActivity", ...at, tenantId: "north east" }),
    ).toMatch(/ --tenant-id-in 'north east'$/)
    expect(groupCommand({ action: "retryActivity", ...at, tenantId: "north east" })).toMatch(
      / --tenant-id 'north east' --dry-run$/,
    )
  })
})
