/**
 * bpmn-js needs a real SVG engine happy-dom lacks: a stand-in viewer that records what the diagram
 * asks of it, over the elements its drawing holds. A suite mocks `bpmn-js/lib/NavigatedViewer`
 * with it.
 */
export class FakeViewer {
  static instances: FakeViewer[] = []
  static elements: Array<{ id: string; type: string }> = []
  markers: Array<[string, string]> = []
  overlays: Array<{ id: string; position: object }> = []
  destroyed = false
  constructor(private readonly opts: { container: HTMLElement }) {
    FakeViewer.instances.push(this)
    opts.container.innerHTML = '<div class="djs-container"><svg tabindex="0"></svg></div>'
  }
  private known(id: string) {
    if (!FakeViewer.elements.some((element) => element.id === id)) {
      throw new Error(`no element ${id}`)
    }
  }
  importXML(xml: string): Promise<{ warnings: string[] }> {
    return xml.includes("invalid")
      ? Promise.reject(new Error("unparsable BPMN"))
      : Promise.resolve({ warnings: [] })
  }
  get(service: string): unknown {
    if (service === "canvas") {
      return {
        addMarker: (id: string, marker: string) => {
          this.known(id)
          this.markers.push([id, marker])
        },
        viewbox: () => ({ x: 0, y: 0, width: 600, height: 300, scale: 1 }),
        zoom: () => 1,
        resized: () => {},
        getContainer: () => this.opts.container,
        scroll: () => {},
      }
    }
    if (service === "overlays") {
      return {
        add: (id: string, overlay: { position: object; html: HTMLElement }) => {
          this.known(id)
          this.opts.container.querySelector(".djs-container")?.appendChild(overlay.html)
          this.overlays.push({ id, position: overlay.position })
        },
      }
    }
    if (service === "elementRegistry") return { getAll: () => FakeViewer.elements }
    return { on: () => {}, off: () => {} }
  }
  destroy() {
    this.destroyed = true
  }
}
