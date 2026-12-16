import { describe, expect, test } from "vitest"
import { BpmnText } from "../../src/mapping/bpmn-text.js"

const TASKS =
  '<bpmn:process id="p"><bpmn:userTask id="check"><bpmn:extensionElements><zeebe:userTask />' +
  '</bpmn:extensionElements></bpmn:userTask><bpmn:userTask id="approve"><bpmn:extensionElements>' +
  '<zeebe:assignmentDefinition assignee="demo"/></bpmn:extensionElements></bpmn:userTask>' +
  '<userTask id="own"><extensionElements><z:userTask></z:userTask></extensionElements></userTask>' +
  '<bpmn:userTask id="record"/><bpmn:serviceTask id="charge"><zeebe:userTask/></bpmn:serviceTask>' +
  '<bpmn:userTask id="noted"><!-- <zeebe:userTask/> --></bpmn:userTask>' +
  '<bpmn:userTask name="Nameless"><zeebe:userTask/></bpmn:userTask></bpmn:process>'

const TAGS =
  '<bpmn2:process id="p"><bpmn2:adHocSubProcess id="agent"><bpmn2:task id="note"/>' +
  '</bpmn2:adHocSubProcess><userTask id="check"><zeebe:userTask/></userTask>' +
  "<!-- <bpmn:serviceTask id=\"gone\"/> --><bpmn:serviceTask id='pay'/>" +
  '<bpmndi:BPMNShape id="pay_di" bpmnElement="pay"/><bpmn:task id="pay"/>' +
  '<bpmn:task id="R&amp;D"/></bpmn2:process>'

describe("the BPMN text reader's user tasks", () => {
  test("lists the user tasks holding a zeebe:userTask, never a job-worker one, a comment or another element's", () => {
    expect(BpmnText.camundaUserTaskIds(TASKS)).toEqual(["check", "own"])
  })

  test("lists none of an empty text or of a user task never closed", () => {
    expect(BpmnText.camundaUserTaskIds("")).toEqual([])
    expect(BpmnText.camundaUserTaskIds("<bpmn:userTask id='a'><zeebe:userTask/>")).toEqual([])
  })

  test("names each element by its id with its tag, of any tag and prefix, the first of an id, never a comment's", () => {
    expect(Object.fromEntries(BpmnText.tagsById(TAGS))).toStrictEqual({
      p: "process",
      agent: "adHocSubProcess",
      note: "task",
      check: "userTask",
      pay: "serviceTask",
      pay_di: "BPMNShape",
      "R&D": "task",
    })
  })

  test("names no element of an empty text, nor a closing tag's", () => {
    expect(BpmnText.tagsById("").size).toBe(0)
    expect(BpmnText.tagsById('</bpmn:task id="closing">').size).toBe(0)
  })
})
