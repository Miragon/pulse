// Regex over machine-generated XML to avoid `bpmn-moddle` server-side. Display names come
// from the kit's `readBpmnNames` so every module names elements alike. Each reader walks the
// diagram's tags by their local name, of any prefix (`bpmn:`, `bpmn2:`, none) outside comments
// and CDATA, and reads an `id` quoted either way.

/**
 * The flow nodes an element's counts can name, by their tag's local name: every task (a plain
 * `task` too), every sub-process (an ad-hoc one and a transaction too), a call activity, every
 * event and every gateway; never an event definition, a flow or a shape.
 */
const FLOW_NODE =
  /^(?:task|\w+Task|subProcess|adHocSubProcess|transaction|callActivity|\w+Event|\w+Gateway)$/

/**
 * The diagram's flow nodes, in its order: the "X / Y activities affected" hint counts both sides
 * over THIS set, so an older version's activity never inflates X, and an element absent from it
 * is one the diagram does not draw.
 */
export function bpmnActivityIds(bpmnXml: string): string[] {
  return idsOfTags(bpmnXml, (name) => FLOW_NODE.test(name))
}

/**
 * The diagram's call activities: the one kind of element where Camunda 7 holds a copy of a called
 * instance's incident, so where a count of root incidents has to tell the copies apart.
 */
export function bpmnCallActivityIds(bpmnXml: string): string[] {
  return idsOfTags(bpmnXml, (name) => name === "callActivity")
}

/** The diagram's user tasks: the one kind of element whose tokens wait as open tasks. */
export function bpmnUserTaskIds(bpmnXml: string): string[] {
  return idsOfTags(bpmnXml, (name) => name === "userTask")
}

/**
 * The user tasks a Camunda 8 diagram draws as Camunda user tasks: each holding a `zeebe:userTask`
 * among its extension elements, a `userTask` inside a user task whatever the prefixes. A user task
 * without one is a job-worker user task, which a cluster's task search never lists (#841 U2).
 */
export function bpmnCamundaUserTaskIds(bpmnXml: string): string[] {
  const ids = new Set<string>()
  const open: Array<{ readonly name: string; readonly id: string | undefined }> = []
  for (const [, closing, name, attributes] of withoutComments(bpmnXml).matchAll(TAG)) {
    if (closing === "/") {
      open.pop()
      continue
    }
    const task =
      name === "userTask" ? open.filter((tag) => tag.name === "userTask").at(-1) : undefined
    if (task?.id !== undefined) ids.add(task.id)
    if (attributes.trimEnd().endsWith("/")) continue
    const id = ID_ATTRIBUTE.exec(attributes)
    open.push({ name, id: id?.[1] ?? id?.[2] })
  }
  return [...ids]
}

/**
 * Each element the diagram names by its `id`, of any tag and any prefix (`bpmn2:` too) outside
 * comments, with its tag's local name, the first where two share one: an element named here is one
 * the diagram can tell, whatever its kind (an ad-hoc subprocess or a plain task too), and an
 * element absent is one it cannot.
 */
export function bpmnTagsById(bpmnXml: string): Map<string, string> {
  const tags = new Map<string, string>()
  for (const [, closing, name, attributes] of withoutComments(bpmnXml).matchAll(TAG)) {
    const id = closing === "/" ? null : ID_ATTRIBUTE.exec(attributes)
    const elementId = id?.[1] ?? id?.[2]
    if (elementId !== undefined && !tags.has(elementId)) tags.set(elementId, name)
  }
  return tags
}

/** The ids of the start and empty tags whose local name `kind` takes, in the diagram's order. */
function idsOfTags(bpmnXml: string, kind: (name: string) => boolean): string[] {
  const ids: string[] = []
  for (const [, closing, name, attributes] of withoutComments(bpmnXml).matchAll(TAG)) {
    if (closing === "/" || !kind(name)) continue
    const id = ID_ATTRIBUTE.exec(attributes)
    const elementId = id?.[1] ?? id?.[2]
    if (elementId) ids.push(elementId)
  }
  return ids
}

/** A start, end or empty tag of any prefix; a `>` inside a quoted value belongs to the tag. */
const TAG = /<(\/?)(?:[A-Za-z_][\w.-]*:)?([A-Za-z_][\w.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g

/** An `id` attribute's value, quoted either way. */
const ID_ATTRIBUTE = /(?:^|\s)id\s*=\s*(?:"([^"]*)"|'([^']*)')/

/** The XML without its comments and CDATA sections, in one pass; an unterminated one ends it. */
function withoutComments(xml: string): string {
  let out = ""
  let at = 0
  for (;;) {
    const comment = xml.indexOf("<!--", at)
    const cdata = xml.indexOf("<![CDATA[", at)
    const open = comment === -1 ? cdata : cdata === -1 ? comment : Math.min(comment, cdata)
    if (open === -1) return out + xml.slice(at)
    out += xml.slice(at, open)
    const close = open === comment ? "-->" : "]]>"
    const end = xml.indexOf(close, open + 4)
    if (end === -1) return out
    at = end + close.length
  }
}

/**
 * The end events directly in the process `processId` (its definition's key), never one inside a
 * subprocess, a transaction or an event subprocess: the ends an instance of the process finishes
 * at, in the diagram's order.
 */
export function bpmnProcessEndEventIds(bpmnXml: string, processId: string): string[] {
  const ids: string[] = []
  const open: string[] = []
  let processDepth = -1
  for (const [, closing, name, attributes] of withoutComments(bpmnXml).matchAll(TAG)) {
    if (closing === "/") {
      open.pop()
      if (open.length === processDepth) processDepth = -1
      continue
    }
    const empty = attributes.trimEnd().endsWith("/")
    const id = ID_ATTRIBUTE.exec(attributes)
    const elementId = id?.[1] ?? id?.[2]
    if (name === "process" && elementId === processId && !empty) {
      processDepth = open.length
    } else if (name === "endEvent" && processDepth >= 0 && open.length === processDepth + 1) {
      if (elementId) ids.push(elementId)
    }
    if (!empty) open.push(name)
  }
  return ids
}
