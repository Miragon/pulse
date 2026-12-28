/**
 * The variable names a process screen's condition dialog offers, over the engine a call resolved,
 * in any dialect: the engine contract's `listVariableNames` of one version (on Camunda 7 the names
 * the history keeps for its newest instances) and the kinds of condition the engine refuses
 * (`refusedVariableConditions`, Camunda 8: an ordering and a date), which the dialog offers
 * disabled with their reason. The names load the engine's history, so a version's stand on the
 * floor of 30 s per caller (`floor`), which they keep through a write, as the screen they are
 * offered on.
 */

import { DefinitionId } from "@miragon/pulse-engine-core"
import type { VariableConditionKindCode } from "@miragon/pulse-screens"
import { floor } from "../../lib/engine/floor.js"

/** The feed's answer: the version, the names its instances' variables go by and the refused kinds. */
export interface VariableNamesFeedData {
  readonly definitionId: string
  readonly names: readonly string[]
  readonly refused: readonly VariableConditionKindCode[]
}

/** The variable names of a version by its id: one read in the floor's 30 s. */
export const buildVariableNamesData = floor(
  async ({ runtime }, definitionId: string): Promise<VariableNamesFeedData> => ({
    definitionId,
    names: [...(await runtime.listVariableNames(DefinitionId(definitionId)))],
    refused: [...(runtime.refusedVariableConditions?.() ?? [])],
  }),
  { outlivesWrites: true },
)
