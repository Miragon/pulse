import type { InstanceId } from "../../../model/ids.js"
import type { InstanceState } from "../../../model/read-models.js"
import { RuntimeError } from "../../../model/runtime-error.js"
import type { InstanceCancellations } from "../../../ports/process-commands.js"
import { Ensure } from "../ensure.js"
import {
  INSTANCE_CANCELLATION_CASE,
  type CommandConformanceCase,
  type CommandHarness,
  type InstanceCancelWorld,
} from "../command-harness.js"

type CancelHarness = CommandHarness<InstanceCancellations, InstanceCancelWorld>

const REASON = "The order was withdrawn."
const PAGE = { limit: 50 } as const

class CancelSteps {
  static async stateOf(harness: CancelHarness, instanceId: InstanceId, law: string) {
    const detail = await harness.runtime.getInstanceDetail(instanceId)
    return Ensure.defined(detail, law, `no detail for ${instanceId}`).instance.state
  }

  static async ensureState(
    harness: CancelHarness,
    instanceId: InstanceId,
    expected: InstanceState,
    law: string,
  ): Promise<void> {
    const state = await CancelSteps.stateOf(harness, instanceId, law)
    Ensure.that(state === expected, law, `${instanceId} reads ${state}, expected ${expected}`)
  }

  static async openIncidents(harness: CancelHarness, instanceId: InstanceId): Promise<number> {
    const page = await harness.runtime.searchIncidents({ instanceId }, PAGE)
    return page.items.length
  }

  static async calledBy(
    harness: CancelHarness,
    callerId: InstanceId,
    law: string,
  ): Promise<InstanceId> {
    const detail = Ensure.defined(
      await harness.runtime.getInstanceDetail(callerId),
      law,
      `no detail for ${callerId}`,
    )
    const [called] = detail.calledInstances
    return Ensure.defined(called, law, `${callerId} called no instance`).id
  }

  static async refusal(attempt: Promise<void>, law: string, what: string): Promise<RuntimeError> {
    const error = await attempt.then(
      () => undefined,
      (failure: unknown) => failure,
    )
    const failure = RuntimeError.is(error) ? error.failure : Ensure.describe(error)
    Ensure.that(failure === "rejected", law, `${what}: expected "rejected", got ${failure}`)
    return error as RuntimeError
  }
}

const cancelEnds: CommandConformanceCase<InstanceCancellations, InstanceCancelWorld> = {
  name: INSTANCE_CANCELLATION_CASE.cancelEnds,
  async run(harness) {
    const { instanceIds } = harness.world
    const cancelled = instanceIds["CMD-CANCEL"]
    const before = await CancelSteps.openIncidents(harness, cancelled)
    Ensure.that(before > 0, this.name, "CMD-CANCEL has no open incident before its cancel")
    await harness.commands.cancelInstance(cancelled, REASON)
    await Ensure.eventually(async () => {
      await CancelSteps.ensureState(harness, cancelled, "terminated", this.name)
      const open = await CancelSteps.openIncidents(harness, cancelled)
      Ensure.that(open === 0, this.name, `CMD-CANCEL keeps ${open} open incidents`)
      await CancelSteps.ensureState(harness, instanceIds["CMD-CALLER"], "running", this.name)
    }, harness.writeVisibility)
  },
}

const cancelEndsCalled: CommandConformanceCase<InstanceCancellations, InstanceCancelWorld> = {
  name: INSTANCE_CANCELLATION_CASE.cancelEndsCalled,
  async run(harness) {
    const chain = harness.world.instanceIds["CMD-CHAIN"]
    const called = await CancelSteps.calledBy(harness, chain, this.name)
    await CancelSteps.ensureState(harness, called, "running", this.name)
    await harness.commands.cancelInstance(chain, REASON)
    await Ensure.eventually(async () => {
      await CancelSteps.ensureState(harness, chain, "terminated", this.name)
      await CancelSteps.ensureState(harness, called, "terminated", this.name)
    }, harness.writeVisibility)
  },
}

const cancelRefusesCalled: CommandConformanceCase<InstanceCancellations, InstanceCancelWorld> = {
  name: INSTANCE_CANCELLATION_CASE.cancelRefusesCalled,
  async run(harness) {
    const callerId = harness.world.instanceIds["CMD-CALLER"]
    const called = await CancelSteps.calledBy(harness, callerId, this.name)
    const refused = await CancelSteps.refusal(
      harness.commands.cancelInstance(called, REASON),
      this.name,
      "a called instance",
    )
    Ensure.that(
      refused.message.includes(callerId),
      this.name,
      `the refusal names no root ${callerId}: ${refused.message}`,
    )
    await CancelSteps.ensureState(harness, called, "running", this.name)
    await CancelSteps.ensureState(harness, callerId, "running", this.name)
  },
}

const cancelRejected: CommandConformanceCase<InstanceCancellations, InstanceCancelWorld> = {
  name: INSTANCE_CANCELLATION_CASE.cancelRejected,
  async run(harness) {
    const { instanceIds, unknown } = harness.world
    await Ensure.rejected(
      harness.commands.cancelInstance(unknown.instanceId, REASON),
      this.name,
      "an unknown instance",
    )
    await Ensure.rejected(
      harness.commands.cancelInstance(instanceIds["CMD-DONE"], REASON),
      this.name,
      "an ended instance",
    )
    await Ensure.rejected(
      harness.commands.cancelInstance(instanceIds["CMD-CALLER"], " "),
      this.name,
      "a blank reason",
    )
    await CancelSteps.ensureState(harness, instanceIds["CMD-CALLER"], "running", this.name)
  },
}

export const INSTANCE_CANCELLATION_LAWS: readonly CommandConformanceCase<
  InstanceCancellations,
  InstanceCancelWorld
>[] = [cancelEnds, cancelEndsCalled, cancelRefusesCalled, cancelRejected]
