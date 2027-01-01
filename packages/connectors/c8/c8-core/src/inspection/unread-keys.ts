import type {
  InspectedChild,
  InspectedHead,
  InspectedStep,
  InspectedWait,
} from "./inspection-view.js"

export interface ShownParts extends Pick<InspectedHead, "state" | "parentId"> {
  readonly waitingAt: readonly InspectedWait[]
  readonly children?: readonly InspectedChild[]
  readonly timeline?: readonly InspectedStep[]
}

type Lacks = (wait: InspectedWait) => boolean

const MAY_WAIT_FOR_A_TIMER = ["EVENT_BASED_GATEWAY", "INTERMEDIATE_CATCH_EVENT"]
const WAIT_FOR_AN_EVENT = [...MAY_WAIT_FOR_A_TIMER, "RECEIVE_TASK"]

const OF_A_CHILD = ["children.version", "children.businessKey"]
const OF_A_STEP = [
  "timeline.activityType",
  "timeline.assignee",
  "timeline.calledProcessInstanceId",
  "timeline.incidents",
]

export class UnreadKeys {
  private static readonly OF_A_WAIT: readonly (readonly [string, Lacks])[] = [
    ["waitingAt.activityType", () => true],
    ["waitingAt.since", ({ since }) => since === undefined],
    ["waitingAt.taskId", ({ taskId }) => taskId === null],
    ["waitingAt.jobId", ({ jobId }) => jobId === null],
    ["waitingAt.workerId", ({ kind }) => kind === "workerTask"],
    ["waitingAt.lockExpirationTime", ({ kind }) => kind === "workerTask"],
    ["waitingAt.errorMessage", ({ kind }) => kind === "workerTask"],
    [
      "waitingAt.dueDate",
      (wait) =>
        wait.kind === "timer"
          ? wait.dueDate === undefined
          : UnreadKeys.isUntold(wait, MAY_WAIT_FOR_A_TIMER),
    ],
    [
      "waitingAt.eventName",
      (wait) => wait.eventName === undefined && UnreadKeys.waitsForAnEvent(wait),
    ],
    ["waitingAt.eventSubscriptionId", (wait) => UnreadKeys.waitsForAnEvent(wait)],
  ]

  static of({ state, parentId, waitingAt, children = [], timeline = [] }: ShownParts): string[] {
    return [
      ...UnreadKeys.where(parentId !== undefined, ["rootId"]),
      ...UnreadKeys.where(state === "TERMINATED", ["deleteReason"]),
      ...UnreadKeys.ofWaits(waitingAt),
      ...UnreadKeys.where(children.length > 0, OF_A_CHILD),
      ...UnreadKeys.where(timeline.length > 0, OF_A_STEP),
    ]
  }

  private static ofWaits(waits: readonly InspectedWait[]): string[] {
    return UnreadKeys.OF_A_WAIT.filter(([, lacks]) => waits.some((wait) => lacks(wait))).map(
      ([key]) => key,
    )
  }

  private static waitsForAnEvent(wait: InspectedWait): boolean {
    const { kind } = wait
    return kind === "message" || kind === "signal" || UnreadKeys.isUntold(wait, WAIT_FOR_AN_EVENT)
  }

  private static isUntold(
    { kind, description = "" }: InspectedWait,
    elementTypes: readonly string[],
  ): boolean {
    return kind === "other" && elementTypes.includes(description)
  }

  private static where(applies: boolean, keys: readonly string[]): readonly string[] {
    return applies ? keys : []
  }
}
