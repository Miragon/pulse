import type { IncidentId, InstanceId } from "../../../model/ids.js"
import type { InstanceDetail, Variable } from "../../../model/read-models.js"
import type { IncidentRetries, VariableChanges } from "../../../ports/process-commands.js"
import { Ensure } from "../ensure.js"
import {
  INCIDENT_RETRY_CASE,
  VARIABLE_CHANGE_CASE,
  type CommandConformanceCase,
  type CommandHarness,
  type IncidentRetryWorld,
  type VariableChangeWorld,
} from "../command-harness.js"
import { type VariableChangeAlias, WORLD_BEYOND_DOUBLE } from "../world/world.js"

interface Instances<Alias extends string> {
  readonly instanceIds: Readonly<Record<Alias, InstanceId>>
}

const PAGE = { limit: 50 } as const
const ADDRESS = '{"city":"Munich","zip":"80331"}'

class CommandSteps {
  static async openIncidents<Alias extends string>(
    harness: CommandHarness<unknown, Instances<Alias>>,
    alias: Alias,
  ): Promise<IncidentId[]> {
    const page = await harness.runtime.searchIncidents(
      { instanceId: harness.world.instanceIds[alias] },
      PAGE,
    )
    return page.items.map((incident) => incident.id)
  }

  static async onlyIncidentOf<Alias extends string>(
    harness: CommandHarness<unknown, Instances<Alias>>,
    alias: Alias,
    law: string,
  ): Promise<IncidentId> {
    const [first, ...more] = await CommandSteps.openIncidents(harness, alias)
    Ensure.that(more.length === 0, law, `${alias} has ${more.length + 1} open incidents`)
    return Ensure.defined(first, law, `${alias} has no open incident`)
  }

  static async detailOf(
    harness: CommandHarness<unknown, VariableChangeWorld>,
    alias: VariableChangeAlias,
    law: string,
  ): Promise<InstanceDetail> {
    const detail = await harness.runtime.getInstanceDetail(harness.world.instanceIds[alias])
    return Ensure.defined(detail, law, `no detail for ${alias}`)
  }

  static ownVariable(
    detail: InstanceDetail,
    name: string,
    law: string,
    alias: VariableChangeAlias,
  ): Variable {
    const variable = detail.variables.find(
      (candidate) => candidate.name === name && candidate.scope.kind === "instance",
    )
    return Ensure.defined(variable, law, `${alias} has no variable ${name}`)
  }

  static async variableOf(
    harness: CommandHarness<unknown, VariableChangeWorld>,
    name: string,
    law: string,
  ): Promise<Variable> {
    const detail = await CommandSteps.detailOf(harness, "CMD-EDIT", law)
    return CommandSteps.ownVariable(detail, name, law, "CMD-EDIT")
  }

  static async change(
    harness: CommandHarness<VariableChanges, VariableChangeWorld>,
    name: string,
    valueJson: string,
  ): Promise<void> {
    const before = await CommandSteps.variableOf(harness, name, "change").catch(() => undefined)
    await harness.commands.setVariable(harness.world.instanceIds["CMD-EDIT"], {
      name,
      valueJson,
      ...(before?.type === undefined ? {} : { type: before.type }),
    })
  }

  static sameJson(left: string, right: string): boolean {
    return JSON.stringify(JSON.parse(left)) === JSON.stringify(JSON.parse(right))
  }
}

const retryClosesIncident: CommandConformanceCase<IncidentRetries, IncidentRetryWorld> = {
  name: INCIDENT_RETRY_CASE.retryClosesIncident,
  async run(harness) {
    const retried = await CommandSteps.onlyIncidentOf(harness, "CMD-RETRY", this.name)
    const kept = await CommandSteps.onlyIncidentOf(harness, "CMD-KEEP", this.name)
    await harness.commands.retryIncident(retried)
    await Ensure.eventually(async () => {
      const stillOpen = await CommandSteps.openIncidents(harness, "CMD-RETRY")
      Ensure.that(!stillOpen.includes(retried), this.name, "the retried incident is still open")
      const others = await CommandSteps.openIncidents(harness, "CMD-KEEP")
      Ensure.that(
        others.includes(kept),
        this.name,
        "the incident of another instance was closed too",
      )
    }, harness.writeVisibility)
  },
}

const retryRejected: CommandConformanceCase<IncidentRetries, IncidentRetryWorld> = {
  name: INCIDENT_RETRY_CASE.retryRejected,
  async run(harness) {
    await Ensure.rejected(
      harness.commands.retryIncident(harness.world.unknown.incidentId),
      this.name,
      "an unknown incident",
    )
    const incident = await CommandSteps.onlyIncidentOf(harness, "CMD-TWICE", this.name)
    await harness.commands.retryIncident(incident)
    await Ensure.rejected(
      harness.commands.retryIncident(incident),
      this.name,
      "an incident retried before",
    )
  },
}

const variableReadsBack: CommandConformanceCase<VariableChanges, VariableChangeWorld> = {
  name: VARIABLE_CHANGE_CASE.variableReadsBack,
  async run(harness) {
    const amountBefore = await CommandSteps.variableOf(harness, "amount", this.name)
    await CommandSteps.change(harness, "note", '"second"')
    await CommandSteps.change(harness, "amount", "43")
    await Ensure.eventually(async () => {
      const note = await CommandSteps.variableOf(harness, "note", this.name)
      const amount = await CommandSteps.variableOf(harness, "amount", this.name)
      Ensure.that(
        note.valueJson === '"second"' && note.kind === "string",
        this.name,
        `note reads ${Ensure.describe(note)}`,
      )
      Ensure.that(
        amount.valueJson === "43" && amount.kind === "integer" && amount.type === amountBefore.type,
        this.name,
        `amount reads ${Ensure.describe(amount)}, was ${Ensure.describe(amountBefore)}`,
      )
    }, harness.writeVisibility)
  },
}

const variableLossless: CommandConformanceCase<VariableChanges, VariableChangeWorld> = {
  name: VARIABLE_CHANGE_CASE.variableLossless,
  async run(harness) {
    await CommandSteps.change(harness, "ledger", WORLD_BEYOND_DOUBLE)
    await CommandSteps.change(harness, "address", ADDRESS)
    await Ensure.eventually(async () => {
      const ledger = await CommandSteps.variableOf(harness, "ledger", this.name)
      const address = await CommandSteps.variableOf(harness, "address", this.name)
      Ensure.that(
        ledger.valueJson === WORLD_BEYOND_DOUBLE && ledger.kind === "integer",
        this.name,
        `ledger reads ${Ensure.describe(ledger)}`,
      )
      Ensure.that(
        CommandSteps.sameJson(address.valueJson, ADDRESS) && address.kind === "json",
        this.name,
        `address reads ${Ensure.describe(address)}`,
      )
    }, harness.writeVisibility)
  },
}

const variableEndedLossless: CommandConformanceCase<VariableChanges, VariableChangeWorld> = {
  name: VARIABLE_CHANGE_CASE.variableEndedLossless,
  async run(harness) {
    await Ensure.rejected(
      harness.commands.setVariable(harness.world.instanceIds["CMD-ENDED"], {
        name: "ledger",
        valueJson: "1",
      }),
      this.name,
      "a change of the ended instance's ledger",
    )
    await Ensure.eventually(async () => {
      const detail = await CommandSteps.detailOf(harness, "CMD-ENDED", this.name)
      const { state } = detail.instance
      Ensure.that(state === "completed", this.name, `CMD-ENDED is ${state}`)
      const ledger = CommandSteps.ownVariable(detail, "ledger", this.name, "CMD-ENDED")
      Ensure.that(
        ledger.valueJson === WORLD_BEYOND_DOUBLE && ledger.kind === "integer",
        this.name,
        `the ledger of CMD-ENDED reads ${Ensure.describe(ledger)}`,
      )
    }, harness.writeVisibility)
  },
}

const variableRejected: CommandConformanceCase<VariableChanges, VariableChangeWorld> = {
  name: VARIABLE_CHANGE_CASE.variableRejected,
  async run(harness) {
    const change = { name: "note", valueJson: '"late"' }
    await Ensure.rejected(
      harness.commands.setVariable(harness.world.unknown.instanceId, change),
      this.name,
      "an unknown instance",
    )
    await Ensure.rejected(
      harness.commands.setVariable(harness.world.instanceIds["CMD-ENDED"], change),
      this.name,
      "an ended instance",
    )
  },
}

export const INCIDENT_RETRY_LAWS: readonly CommandConformanceCase<
  IncidentRetries,
  IncidentRetryWorld
>[] = [retryClosesIncident, retryRejected]

export const VARIABLE_CHANGE_LAWS: readonly CommandConformanceCase<
  VariableChanges,
  VariableChangeWorld
>[] = [variableReadsBack, variableLossless, variableEndedLossless, variableRejected]
