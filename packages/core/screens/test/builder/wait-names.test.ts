import { ElementId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { InstanceScreen, ScreenJson } from "../../src/builder/index.js"
import { Instances } from "./support/instances.js"

const DIAGRAM = `<definitions><process id="order">
<userTask id="Activity_Wait" name="Approve each" camunda:asyncBefore="true">
<multiInstanceLoopCharacteristics/></userTask>
<task id="Activity_Unnamed"/>
</process></definitions>`

function waitsOf(
  waitStates: ReturnType<typeof Instances.wait>[],
  diagramXml: string | undefined,
  chain = false,
) {
  const detail = Instances.detail({ ...(chain ? Instances.chain() : {}), waitStates })
  return ScreenJson.instance(InstanceScreen.of(Instances.facts(detail, { diagramXml }))).waits
}

describe("the names of an instance's waits", () => {
  test("come from its diagram where the engine names none, as at a multi-instance body", () => {
    expect(waitsOf([Instances.wait()], DIAGRAM)).toEqual([
      expect.objectContaining({ elementId: "Activity_Wait", elementName: "Approve each" }),
    ])
  })

  test("keep the name the engine gave, decoded, over the diagram's", () => {
    const named = Instances.wait({ elementName: "Approve items (old)" })
    expect(waitsOf([named], DIAGRAM)[0]?.elementName).toBe("Approve items (old)")
  })

  test("read a name the Camunda Modeler escaped as the engine does", () => {
    const escaped = DIAGRAM.replace("Approve each", "Prüfen &#38; Freigeben")
    expect(waitsOf([Instances.wait()], escaped)[0]?.elementName).toBe("Prüfen & Freigeben")
    const named = Instances.wait({ elementName: "Prüfen & Freigeben" })
    expect(waitsOf([named], escaped)[0]?.elementName).toBe("Prüfen & Freigeben")
  })

  test("keep the engine's name where the diagram names none or was not read", () => {
    const unnamed = Instances.wait({
      elementId: ElementId("Activity_Unnamed"),
      elementName: "Engine name",
    })
    expect(waitsOf([unnamed], DIAGRAM)[0]?.elementName).toBe("Engine name")
    expect(
      waitsOf([Instances.wait()], DIAGRAM.replace(' name="Approve each"', ""))[0],
    ).not.toHaveProperty("elementName")
    expect(waitsOf([Instances.wait({ elementName: "Engine name" })], undefined)[0]).toMatchObject({
      elementName: "Engine name",
    })
  })

  test("of a called instance keep its own name, since its diagram is another version's", () => {
    const called = Instances.wait({ instanceId: Instances.CHILD, elementName: "Child step" })
    expect(waitsOf([called], DIAGRAM, true)[0]).toMatchObject({
      elementId: "Activity_Wait",
      elementName: "Child step",
      liesIn: { instanceId: Instances.CHILD },
    })
    const unnamed = Instances.wait({ instanceId: Instances.CHILD })
    expect(waitsOf([unnamed], DIAGRAM, true)[0]).not.toHaveProperty("elementName")
  })
})
