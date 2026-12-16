/**
 * Where the latest diagram puts each element the counts name (`placeOnDiagram`), on both dialects:
 * its name, and whether the diagram draws it (`inDiagram`, false where only an older version has
 * it, null where the diagram is unread). The diagram draws every flow node of any prefix, an ad-hoc
 * sub-process, a plain task and a transaction among them (#941), so none of them reads as an older
 * version's alone.
 */

import { describe, expect, it } from "vitest"
import { placeOnDiagram } from "./activity-diagram.js"

/** Each element's place on `xml`, by its id. */
const placesOn = (xml: string | null, ids: readonly string[]) => {
  const place = placeOnDiagram(xml)
  return Object.fromEntries(ids.map((id) => [id, place(id)]))
}

describe("placeOnDiagram", () => {
  it("draws an ad-hoc sub-process, a plain task and a transaction, under any prefix", () => {
    const agent =
      '<bpmn:process id="claims"><bpmn:adHocSubProcess id="agent" name="Agent">' +
      '<bpmn:serviceTask id="search" name="Search"/></bpmn:adHocSubProcess>' +
      '<bpmn:task id="note" name="Note"/></bpmn:process>'
    const prefixed =
      '<bpmn2:process id="claims"><bpmn2:transaction id="book" name="Book">' +
      '<bpmn2:userTask id="review" name="Review"/></bpmn2:transaction></bpmn2:process>'

    expect(placesOn(agent, ["agent", "search", "note", "gone"])).toEqual({
      agent: { activityName: "Agent", inDiagram: true },
      search: { activityName: "Search", inDiagram: true },
      note: { activityName: "Note", inDiagram: true },
      gone: { activityName: null, inDiagram: false },
    })
    expect(placesOn(prefixed, ["book", "review"])).toEqual({
      book: { activityName: "Book", inDiagram: true },
      review: { activityName: "Review", inDiagram: true },
    })
  })

  it("tells nothing where the diagram is unread", () => {
    expect(placesOn(null, ["agent"])).toEqual({ agent: { activityName: null, inDiagram: null } })
  })
})
