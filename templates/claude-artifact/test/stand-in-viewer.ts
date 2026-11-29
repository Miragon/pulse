/**
 * bpmn-js needs a real SVG engine happy-dom lacks: a stand-in viewer over the elements of the XML
 * it imports, so the diagram puts its counts on them as in a browser (the kit's own tests hold the
 * drawing). A page's test mocks bpmn-js's viewer with it (`vi.mock` of
 * "bpmn-js/lib/NavigatedViewer", its default this class, imported in the factory).
 */
export class StandInViewer {
  elements: { id: string; type: string }[] = []
  readonly opts: { container: HTMLElement }
  constructor(opts: { container: HTMLElement }) {
    this.opts = opts
    opts.container.innerHTML = '<div class="djs-container"><svg tabindex="0"></svg></div>'
  }
  private known(id: string) {
    if (!this.elements.some((element) => element.id === id)) throw new Error(`no element ${id}`)
  }
  importXML(xml: string): Promise<{ warnings: string[] }> {
    this.elements = [...xml.matchAll(/<bpmn:(\w+) id="([^"]+)"/g)].map(([, tag, id]) => ({
      id: id ?? "",
      type: `bpmn:${(tag ?? "").charAt(0).toUpperCase()}${(tag ?? "").slice(1)}`,
    }))
    return Promise.resolve({ warnings: [] })
  }
  get(service: string): unknown {
    if (service === "canvas") {
      return {
        addMarker: (id: string) => {
          this.known(id)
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
        add: (id: string, overlay: { html: HTMLElement }) => {
          this.known(id)
          this.opts.container.querySelector(".djs-container")?.appendChild(overlay.html)
        },
      }
    }
    if (service === "elementRegistry") return { getAll: () => this.elements }
    return { on: () => {}, off: () => {} }
  }
  destroy() {}
}
