/**
 * The canvas's focus rings (F52, #696), from the kit's roles: `--focus` at `--focus-width`, so
 * 3 px in high contrast. bpmn-js makes the canvas's SVG a tab stop in a container that clips
 * whatever lies outside it, so the canvas draws its ring inside its edge; a count that is a button
 * takes the kit's ring outside its badge, as every kit control does. Under forced colours, where
 * the canvas paints in the system's palette itself, both rings are Highlight. `rings` stands at the
 * top level of the canvas's stylesheet, `forced` in its forced colours block.
 */
export function canvasFocusCss(canvas: string): {
  readonly rings: string
  readonly forced: string
} {
  const svg = `${canvas} .djs-container > svg:focus-visible`
  const count = ".badge-cluster__count:focus-visible"
  const ring = "outline: var(--focus-width) solid var(--focus);"
  return {
    rings: `${count} {
  ${ring}
  outline-offset: 2px;
}
${svg} {
  ${ring}
  outline-offset: calc(-1 * var(--focus-width));
}`,
    forced: `  ${svg}, ${canvas} ${count} {
    outline-color: Highlight;
  }`,
  }
}
