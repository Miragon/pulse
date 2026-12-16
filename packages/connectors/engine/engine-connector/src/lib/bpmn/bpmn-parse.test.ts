import { describe, expect, it } from "vitest"
import {
  bpmnActivityIds,
  bpmnCallActivityIds,
  bpmnCamundaUserTaskIds,
  bpmnProcessEndEventIds,
  bpmnTagsById,
  bpmnUserTaskIds,
} from "./bpmn-parse.js"

describe("bpmnActivityIds", () => {
  it("lists tasks, gateways, events, sub-processes, and call activities", () => {
    const xml = `
      <bpmn:startEvent id="S" />
      <bpmn:userTask id="U1" name="Review" />
      <bpmn:serviceTask id="S1" />
      <bpmn:exclusiveGateway id="G1" />
      <bpmn:subProcess id="SP" />
      <bpmn:callActivity id="CA" />
      <bpmn:endEvent id="E" />
      <bpmn:sequenceFlow id="F1" sourceRef="S" targetRef="U1" />
      <bpmn:timerEventDefinition id="T1" />
      <bpmndi:BPMNShape id="U1_di" bpmnElement="U1" />
    `
    expect(bpmnActivityIds(xml)).toEqual(["S", "U1", "S1", "G1", "SP", "CA", "E"])
  })

  it("lists an ad-hoc sub-process, a plain task and a transaction, under any prefix", () => {
    const xml =
      '<bpmn2:process id="p"><bpmn2:adHocSubProcess id="agent"><bpmn2:serviceTask id="search"/>' +
      '</bpmn2:adHocSubProcess><bpmn2:task id="note"/><bpmn2:transaction id="tx">' +
      "<bpmn2:intermediateCatchEvent id='wait'><bpmn2:messageEventDefinition id=\"M1\"/>" +
      '</bpmn2:intermediateCatchEvent></bpmn2:transaction><semantic:task id="signavio"/>' +
      '<task id="bare"/></bpmn2:process>'
    expect(bpmnActivityIds(xml)).toEqual([
      "agent",
      "search",
      "note",
      "tx",
      "wait",
      "signavio",
      "bare",
    ])
  })

  it("reads a tag whole and the diagram's own tags alone, never a comment's or an extension's", () => {
    const xml =
      '<bpmn:process id="p"><bpmn:userTask id = "U1" name="a > b" data-id="x">' +
      "<bpmn:extensionElements><zeebe:userTask/></bpmn:extensionElements></bpmn:userTask>" +
      '<!-- <bpmn:serviceTask id="gone"/> --><bpmn:taskX id="NotOne"/>' +
      '<bpmn:script><![CDATA[<bpmn:task id="inScript"/>]]></bpmn:script></bpmn:process>'
    expect(bpmnActivityIds(xml)).toEqual(["U1"])
  })

  it("returns no ids on input without recognised elements", () => {
    expect(bpmnActivityIds("<bpmn:definitions />")).toEqual([])
    expect(bpmnActivityIds("")).toEqual([])
  })
})

describe("bpmnCallActivityIds", () => {
  it("lists the call activities alone, with or without a prefix, a digit in it too", () => {
    const xml = `
      <bpmn:serviceTask id="S1" />
      <bpmn:callActivity id="CA" calledElement="check" />
      <callActivity id="CB"/>
      <bpmn2:callActivity id='CC'/>
      <bpmn:callActivityX id="NotOne" />
      <bpmndi:BPMNShape id="CA_di" bpmnElement="CA" />
    `
    expect(bpmnCallActivityIds(xml)).toEqual(["CA", "CB", "CC"])
  })

  it("returns no ids on a diagram without call activities", () => {
    expect(bpmnCallActivityIds('<bpmn:serviceTask id="S1" />')).toEqual([])
    expect(bpmnCallActivityIds("")).toEqual([])
  })
})

describe("bpmnUserTaskIds", () => {
  it("lists the user tasks of any prefix, a digit in it too", () => {
    const xml =
      '<bpmn:process id="p"><bpmn:userTask id="review" name="Review"/><serviceTask id="charge"/>' +
      '<userTask id="approve"></userTask><bpmn:userTaskX id="NotOne"/>' +
      "<bpmn2:userTask id='check'/></bpmn:process>"
    expect(bpmnUserTaskIds(xml)).toEqual(["review", "approve", "check"])
  })
})

describe("bpmnCamundaUserTaskIds", () => {
  it("lists the user tasks holding a zeebe:userTask, never a job-worker one, a comment or a lookalike", () => {
    const xml =
      '<bpmn:process id="p"><bpmn:userTask id="check"><bpmn:extensionElements><zeebe:userTask />' +
      '</bpmn:extensionElements></bpmn:userTask><bpmn:userTask id="approve"><bpmn:extensionElements>' +
      '<zeebe:assignmentDefinition assignee="demo"/></bpmn:extensionElements></bpmn:userTask>' +
      '<userTask id="own"><extensionElements><z:userTask></z:userTask></extensionElements></userTask>' +
      '<bpmn:userTask id="record"/><bpmn:serviceTask id="charge"><zeebe:userTask/></bpmn:serviceTask>' +
      '<bpmn:userTask id="noted"><!-- <zeebe:userTask/> --></bpmn:userTask></bpmn:process>'
    expect(bpmnCamundaUserTaskIds(xml)).toEqual(["check", "own"])
    expect(bpmnUserTaskIds(xml)).toEqual(["check", "approve", "own", "record", "noted"])
    expect(bpmnCamundaUserTaskIds("")).toEqual([])
  })
})

describe("bpmnTagsById", () => {
  it("names each element by its id with its tag, of any tag and prefix, never a comment's", () => {
    const xml =
      '<bpmn2:process id="p"><bpmn2:adHocSubProcess id="agent"><bpmn2:task id="note"/>' +
      '</bpmn2:adHocSubProcess><userTask id="check"><zeebe:userTask/></userTask>' +
      "<!-- <bpmn:serviceTask id=\"gone\"/> --><bpmn:serviceTask id='pay'/>" +
      '<bpmndi:BPMNShape id="pay_di" bpmnElement="pay"/><bpmn:task id="pay"/></bpmn2:process>'
    expect(Object.fromEntries(bpmnTagsById(xml))).toStrictEqual({
      p: "process",
      agent: "adHocSubProcess",
      note: "task",
      check: "userTask",
      pay: "serviceTask",
      pay_di: "BPMNShape",
    })
    expect(bpmnTagsById("").size).toBe(0)
  })
})

describe("bpmnProcessEndEventIds", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL">
  <bpmn:collaboration id="c"><bpmn:participant id="pool" processRef="order"/></bpmn:collaboration>
  <bpmn:process id="order" isExecutable="true">
    <bpmn:startEvent id="start"/>
    <bpmn:endEvent id="done" name="Done"><bpmn:incoming>f1</bpmn:incoming></bpmn:endEvent>
    <bpmn:subProcess id="sub">
      <bpmn:endEvent id="subDone"/>
    </bpmn:subProcess>
    <bpmn:subProcess id="onError" triggeredByEvent="true">
      <bpmn:endEvent id="errorHandled"><bpmn:incoming>f2</bpmn:incoming></bpmn:endEvent>
    </bpmn:subProcess>
    <!-- <bpmn:endEvent id="commented"/> -->
    <bpmn:documentation><![CDATA[<bpmn:endEvent id="inText"/>]]></bpmn:documentation>
    <bpmn:endEvent id='rejected' name="a > b" />
  </bpmn:process>
  <bpmn:process id="other"><bpmn:endEvent id="otherDone"/></bpmn:process>
</bpmn:definitions>`

  it("lists the end events directly in the process, never a subprocess's or another process's", () => {
    expect(bpmnProcessEndEventIds(xml, "order")).toEqual(["done", "rejected"])
    expect(bpmnProcessEndEventIds(xml, "other")).toEqual(["otherDone"])
  })

  it("finds none for a process the diagram lacks, or a document that is no BPMN", () => {
    expect(bpmnProcessEndEventIds(xml, "missing")).toEqual([])
    expect(bpmnProcessEndEventIds("not xml", "order")).toEqual([])
    expect(bpmnProcessEndEventIds('<process id="order"><!-- open', "order")).toEqual([])
  })
})
