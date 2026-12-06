/**
 * The honest-numbers table's case of an instance that ended (#574): the runtime answers its record
 * and tree with 404 and its variables with 500 NullValueException, so the view reads it from its
 * history. There its history record and its historic variables are PRIMARY with every runtime
 * read: each failure fails the view, never an ended instance with nothing in it. An id its history
 * records no end of is an unknown id, the runtime's failure.
 */

import { buildInstanceDetailData } from "./instance-detail-data.js"
import { WORLD } from "../tools/test-support/engine-world.js"
import type { FakeReply, RecordedRequest } from "../tools/test-support/fake-engine.js"
import type { Case } from "./honest-numbers.test-support.js"

const MISSING: FakeReply = {
  status: 404,
  body: { type: "InvalidRequestException", message: "not found" },
}
const INSTANCE = `/process-instance/${WORLD.instanceId}`
const HISTORY = `/history/process-instance/${WORLD.instanceId}`

/** The world once the instance ended: the runtime holds none of it, its history its end. */
const ENDED: Readonly<Record<string, FakeReply>> = {
  [INSTANCE]: MISSING,
  [`${INSTANCE}/activity-instances`]: MISSING,
  [`${INSTANCE}/variables`]: {
    status: 500,
    body: { type: "NullValueException", message: "execution is null" },
  },
  // The engine deletes its open incidents and tasks with it.
  "/incident": { body: [] },
  "/incident/count": { body: { count: 0 } },
  "/task": { body: [] },
  "/task/count": { body: { count: 0 } },
  [HISTORY]: {
    body: {
      id: WORLD.instanceId,
      processDefinitionId: WORLD.instanceDefinitionId,
      businessKey: "B-1",
      startTime: "2026-10-10T07:55:00.000+0200",
      endTime: "2026-10-10T08:30:00.000+0200",
      state: "COMPLETED",
    },
  },
  "/history/variable-instance": {
    body: [{ name: "amount", type: "Long", value: 42, activityInstanceId: WORLD.instanceId }],
  },
}

const ended = (request: RecordedRequest): FakeReply | undefined => ENDED[request.path]

export const ENDED_CASES: Record<string, Case> = {
  "buildInstanceDetailData (an instance that ended)": {
    run: (client) =>
      buildInstanceDetailData(client, "fake", { processInstanceId: WORLD.instanceId }),
    world: ended,
    unknown: { read: `GET ${HISTORY}`, reply: MISSING },
    enrichment: {
      // The diagram, which names the process.
      [`GET /process-definition/${WORLD.instanceDefinitionId}/xml`]: (data: {
        diagramDefinitionId: unknown
      }) => data.diagramDefinitionId,
    },
  },
}
