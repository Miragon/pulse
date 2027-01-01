import { RuntimeError } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { KnownElements } from "../../src/waiting/known-elements.js"
import { calls, definition, WatchedCluster } from "../support/watched-cluster.js"

const ORDER = definition("1", "order")
const LABEL = definition("2", "label")

const calling = (process: string, ...elementIds: readonly string[]) =>
  `<process id="${process}">${elementIds.map((id) => `<callActivity id="${id}"/>`).join("")}</process>`

describe("KnownElements", () => {
  it("lists the elements of the processes and of those they call, each read once", async () => {
    const cluster = new WatchedCluster()
    cluster.diagrams.set("1", calling("order", "Label", "Again"))
    cluster.diagrams.set("2", calling("label", "Order"))
    cluster.calledProcesses.set("1", [calls("Label", LABEL), calls("Again", LABEL)])
    cluster.calledProcesses.set("2", [calls("Order", ORDER)])
    expect(await KnownElements.of(cluster, [ORDER])).toStrictEqual({
      bpmnProcessIds: ["order", "label"],
      elementIds: new Set(["order", "Label", "Again", "label", "Order"]),
    })
    expect(cluster.asked).toStrictEqual(["diagram 1", "calls 1", "diagram 2", "calls 2"])
  })

  it("names a process once for its versions", async () => {
    const cluster = new WatchedCluster()
    cluster.diagrams.set("1", '<process id="order"/>')
    cluster.diagrams.set("3", '<process id="order"><task id="New"/></process>')
    expect(await KnownElements.of(cluster, [ORDER, definition("3", "order")])).toStrictEqual({
      bpmnProcessIds: ["order"],
      elementIds: new Set(["order", "New"]),
    })
  })

  it("cannot tell without a diagram, or where a call names no version", async () => {
    const cluster = new WatchedCluster()
    expect(await KnownElements.of(cluster, [ORDER])).toBeUndefined()
    cluster.diagrams.set("1", calling("order", "Label", "Dynamic"))
    cluster.calledProcesses.set("1", [calls("Label", LABEL)])
    cluster.diagrams.set("2", '<process id="label"/>')
    expect(await KnownElements.of(cluster, [ORDER])).toBeUndefined()
    cluster.calledProcesses.set("1", [calls("Label", LABEL), calls("Dynamic")])
    cluster.asked.length = 0
    expect(await KnownElements.of(cluster, [ORDER])).toBeUndefined()
    expect(cluster.asked).toStrictEqual(["diagram 1", "calls 1"])
  })

  it("reads 10 versions, and cannot tell past them", async () => {
    const cluster = new WatchedCluster()
    const versions = Array.from({ length: 11 }, (_, n) => definition(String(n), `p${n}`))
    for (const { id } of versions) cluster.diagrams.set(id, `<process id="p${id}"/>`)
    const ten = await KnownElements.of(cluster, versions.slice(0, 10))
    expect(ten?.elementIds.size).toBe(10)
    cluster.asked.length = 0
    expect(await KnownElements.of(cluster, versions)).toBeUndefined()
    expect(cluster.asked).toStrictEqual([])
  })

  it("cannot tell where the cluster refuses a diagram, and hides no other error", async () => {
    const cluster = new WatchedCluster()
    cluster.getDiagramXml = () => Promise.reject(new RuntimeError("forbidden", "no"))
    expect(await KnownElements.of(cluster, [ORDER])).toBeUndefined()
    cluster.getDiagramXml = () => Promise.reject(new TypeError("a bug"))
    await expect(KnownElements.of(cluster, [ORDER])).rejects.toThrow("a bug")
  })
})
