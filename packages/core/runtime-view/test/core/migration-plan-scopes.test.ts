import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import { MigrationPlanParser } from "@miragon/pulse-migration-plan"
import { describe, expect, test } from "vitest"
import { MigrationElements } from "../../src/core/views/migration-elements.js"
import { CHARGE, REVIEW, openPlan, planText, same } from "./support/plan-fixture.js"
import { WaitGate } from "./support/wait-gate.js"

const BODY = `${REVIEW}#multiInstanceBody`
const ROUTE = "Gateway_Route"
const RECEIVED = "Event_OrderReceived"

const TARGET_DEFINITION = FakeWorld.seed().world.definitionIds["order@2"]

function looping(runtime: ProcessRuntime): ProcessRuntime {
  return new PatchedRuntime(runtime, {
    getDiagramXml: async (definitionId) =>
      (await runtime.getDiagramXml(definitionId))?.replace(
        `name="Review order">`,
        `name="Review order"><bpmn:multiInstanceLoopCharacteristics />`,
      ),
  })
}

function sequentialInTarget(runtime: ProcessRuntime): ProcessRuntime {
  const parallel = looping(runtime)
  return new PatchedRuntime(parallel, {
    getDiagramXml: async (definitionId) => {
      const xml = await parallel.getDiagramXml(definitionId)
      return definitionId === TARGET_DEFINITION
        ? xml?.replace(
            "<bpmn:multiInstanceLoopCharacteristics />",
            `<bpmn:multiInstanceLoopCharacteristics isSequential="true" />`,
          )
        : xml
    },
  })
}

function loopsOf(review: string, approve: string): string {
  return `<bpmn:process id="p"><bpmn:userTask id="Review"><bpmn:multiInstanceLoopCharacteristics isSequential="${review}" /></bpmn:userTask><bpmn:userTask id="Approve"><bpmn:multiInstanceLoopCharacteristics isSequential="${approve}"></bpmn:multiInstanceLoopCharacteristics></bpmn:userTask></bpmn:process>`
}

function pairsOf(text: string | undefined): string[] {
  const parsed = MigrationPlanParser.parse(text ?? "")
  if ("problems" in parsed) {
    throw new Error("the editor wrote a plan the format refuses")
  }
  return parsed.plan.mappings.map((pair) => `${pair.sourceElementId}>${pair.targetElementId}`)
}

describe("the elements a migration plan maps, which the engine judges, not a list of kinds", () => {
  test("offer a multi-instance task's body as a row of its own, which an edit maps", async () => {
    const opened = await openPlan(planText(same(REVIEW, CHARGE)), looping)

    expect(opened.view().rows.find((row) => row.sourceElementId === BODY)).toMatchObject({
      sourceLabel: "Review order (multi-instance body)",
      candidates: [{ elementId: BODY, label: "Review order (multi-instance body)" }],
    })
    await opened.panel.handle({ type: "mapElement", sourceElementId: BODY, targetElementId: BODY })
    await WaitGate.settle()

    expect(pairsOf(opened.source.written.at(-1))).toEqual([
      `${CHARGE}>${CHARGE}`,
      `${REVIEW}>${REVIEW}`,
      `${BODY}>${BODY}`,
    ])
  })

  test("offer a gateway and a start event, which the engine takes in an instruction", async () => {
    const opened = await openPlan(planText(same(REVIEW, CHARGE)))
    const shown = opened.view().rows.map((row) => row.sourceElementId)

    expect(shown).toEqual(expect.arrayContaining([RECEIVED, ROUTE]))
    await opened.panel.handle({
      type: "mapElement",
      sourceElementId: ROUTE,
      targetElementId: ROUTE,
    })
    await WaitGate.settle()

    expect(pairsOf(opened.source.written.at(-1))).toContain(`${ROUTE}>${ROUTE}`)
  })

  test("map a body only to a body of the same kind, and an element's own row never to a body", () => {
    const xml = (loops: string) =>
      `<bpmn:process id="p"><bpmn:userTask id="A">${loops}</bpmn:userTask><bpmn:userTask id="B"><bpmn:multiInstanceLoopCharacteristics /></bpmn:userTask><bpmn:serviceTask id="S"><bpmn:multiInstanceLoopCharacteristics /></bpmn:serviceTask></bpmn:process>`
    const elements = new MigrationElements(
      xml("<bpmn:multiInstanceLoopCharacteristics />"),
      xml(""),
    )

    expect(elements.mappableSources()).toEqual([
      "A#multiInstanceBody",
      "A",
      "B#multiInstanceBody",
      "B",
      "S#multiInstanceBody",
      "S",
    ])
    expect(elements.candidatesFor("A#multiInstanceBody").map((pick) => pick.elementId)).toEqual([
      "B#multiInstanceBody",
    ])
    expect(elements.candidatesFor("A").map((pick) => pick.elementId)).toEqual(["A", "B"])
    expect(elements.candidatesFor("A#otherScope")).toEqual([])
  })

  test("map a body only to a body that runs its instances the same way, in parallel or one after another", () => {
    const elements = new MigrationElements(loopsOf("false", "true"), loopsOf("true", "true"))
    const review = "Review#multiInstanceBody"
    const approve = "Approve#multiInstanceBody"

    expect(elements.candidatesFor(review)).toEqual([])
    expect(elements.maps({ sourceElementId: review, targetElementId: review })).toBe(false)
    expect(elements.refusalOf({ sourceElementId: review, targetElementId: review })).toBe(
      "otherLoop",
    )
    expect(elements.candidatesFor(approve).map((pick) => pick.elementId)).toEqual([review, approve])
    expect(elements.refusalOf({ sourceElementId: approve, targetElementId: review })).toBe(
      undefined,
    )
    expect(elements.mappableSources()).toEqual(["Review", approve, "Approve"])
  })

  test("refuse a body pair whose target runs its instances otherwise, as the engine does", async () => {
    const opened = await openPlan(
      planText([...same(REVIEW, CHARGE), { sourceElementId: BODY, targetElementId: BODY }]),
      sequentialInTarget,
    )

    expect(opened.view().rows.find((row) => row.sourceElementId === BODY)).toMatchObject({
      candidates: [],
      refused:
        "Review order (multi-instance body) in v2 runs its instances one after another, in v1 in parallel.",
    })
  })

  test("refuse a body pair whose target element has no loop", async () => {
    const opened = await openPlan(
      planText([...same(REVIEW, CHARGE), { sourceElementId: BODY, targetElementId: BODY }]),
      (runtime) =>
        new PatchedRuntime(looping(runtime), {
          getDiagramXml: (definitionId) =>
            definitionId === TARGET_DEFINITION
              ? runtime.getDiagramXml(definitionId)
              : looping(runtime).getDiagramXml(definitionId),
        }),
    )

    expect(opened.view().rows.find((row) => row.sourceElementId === BODY)).toMatchObject({
      candidates: [],
      refused: `${BODY} names a scope that Review order in v2 doesn't have.`,
    })
  })
})
