import type { Variable } from "../../../model/read-models.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import { Ensure } from "../ensure.js"
import type { ConformanceHarness } from "../harness.js"
import {
  WORLD_INSTANCES,
  WORLD_LOCAL_VARIABLE,
  type InstanceAlias,
  type WorldInstance,
  type WorldValue,
} from "../world/world.js"

const ENDED: InstanceAlias = "ORD-1003"
const NAMED: InstanceAlias = "ORD-1002"
const UNKNOWN_NAME = "pulseNoSuchVariable"
const NAME_OF_ANOTHER_INSTANCE = "amount"

class OwnVariables {
  static async of(
    harness: ConformanceHarness,
    alias: InstanceAlias,
    law: string,
    name?: string,
  ): Promise<readonly Variable[]> {
    const variables = await harness.runtime.getInstanceVariables(
      harness.world.instanceIds[alias],
      name,
    )
    const asked = name === undefined ? "" : ` by the name ${name}`
    return Ensure.defined(variables, law, `no variables of ${alias}${asked}`)
  }

  static expectWorlds(variables: readonly Variable[], instance: WorldInstance, law: string): void {
    Ensure.sameSet(
      variables.map(({ name }) => name),
      Object.keys(instance.variables),
      `${law} (${instance.businessKey})`,
    )
    for (const variable of variables) {
      OwnVariables.expectWhole(variable, instance, law)
    }
  }

  static expectWhole(variable: Variable, instance: WorldInstance, law: string): void {
    const expected = OwnVariables.jsonOf(instance.variables[variable.name])
    Ensure.that(
      variable.scope.kind === "instance" &&
        !variable.truncated &&
        (expected === undefined || variable.valueJson === expected),
      law,
      `${instance.businessKey} holds ${Ensure.describe(variable)}, not whole in its own scope`,
    )
  }

  static async expectAlone(
    harness: ConformanceHarness,
    instance: WorldInstance,
    listed: Variable,
    law: string,
  ): Promise<void> {
    const found = await OwnVariables.of(harness, instance.businessKey, law, listed.name)
    const [named] = found
    Ensure.that(
      found.length === 1 &&
        named?.name === listed.name &&
        named.valueJson === listed.valueJson &&
        named.kind === listed.kind &&
        named.type === listed.type,
      law,
      `${instance.businessKey} by the name ${listed.name}: ${Ensure.describe(found)}, listed ${Ensure.describe(listed)}`,
    )
    OwnVariables.expectWhole(named, instance, law)
  }

  static async expectNone(
    harness: ConformanceHarness,
    alias: InstanceAlias,
    name: string,
    law: string,
  ): Promise<void> {
    const found = await OwnVariables.of(harness, alias, law, name)
    Ensure.that(found.length === 0, law, `${alias} by the name ${name}: ${Ensure.describe(found)}`)
  }

  static instance(alias: InstanceAlias): WorldInstance {
    const instance = WORLD_INSTANCES.find(({ businessKey }) => businessKey === alias)
    if (instance === undefined) {
      throw new Error(`the world has no instance ${alias}`)
    }
    return instance
  }

  private static jsonOf(value: WorldValue | undefined): string | undefined {
    return value === undefined || (typeof value === "object" && value !== null)
      ? undefined
      : JSON.stringify(value)
  }
}

const variablesOwnScope: ConformanceCase = {
  name: CASE.variablesOwnScope,
  async run(harness) {
    for (const instance of WORLD_INSTANCES.filter(({ businessKey }) => businessKey !== ENDED)) {
      const variables = await OwnVariables.of(harness, instance.businessKey, this.name)
      OwnVariables.expectWorlds(variables, instance, this.name)
    }
  },
}

const variablesOfEndedInstance: ConformanceCase = {
  name: CASE.variablesOfEndedInstance,
  async run(harness) {
    const ended = OwnVariables.instance(ENDED)
    const listed = await OwnVariables.of(harness, ENDED, this.name)
    OwnVariables.expectWorlds(listed, ended, this.name)
    for (const variable of listed) {
      await OwnVariables.expectAlone(harness, ended, variable, this.name)
    }
  },
}

const variablesOneByName: ConformanceCase = {
  name: CASE.variablesOneByName,
  async run(harness) {
    const instance = OwnVariables.instance(NAMED)
    for (const variable of await OwnVariables.of(harness, NAMED, this.name)) {
      await OwnVariables.expectAlone(harness, instance, variable, this.name)
    }
    const local = WORLD_LOCAL_VARIABLE
    await OwnVariables.expectNone(harness, NAMED, UNKNOWN_NAME, this.name)
    await OwnVariables.expectNone(harness, local.instance, local.name, this.name)
    await OwnVariables.expectNone(harness, local.instance, NAME_OF_ANOTHER_INSTANCE, this.name)
  },
}

const variablesOfUnknownInstance: ConformanceCase = {
  name: CASE.variablesOfUnknownInstance,
  async run(harness) {
    const { instanceId } = harness.world.unknown
    const [whole, named] = await Promise.all([
      harness.runtime.getInstanceVariables(instanceId),
      harness.runtime.getInstanceVariables(instanceId, "route"),
    ])
    Ensure.that(
      whole === undefined && named === undefined,
      this.name,
      `an unknown instance answered ${Ensure.describe(whole)}, by a name ${Ensure.describe(named)}`,
    )
  },
}

export const INSTANCE_VARIABLE_LAWS: readonly ConformanceCase[] = [
  variablesOwnScope,
  variablesOfEndedInstance,
  variablesOneByName,
  variablesOfUnknownInstance,
]
