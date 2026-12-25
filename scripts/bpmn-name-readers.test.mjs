// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * The BPMN name reader (`readBpmnNames`, `parseBpmnNames`, `bpmnProcessNameOf`) has two copies:
 * pulse-ui's, which its `./bpmn` entry exports for the diagram and every page, and widget-shell's
 * protocol, which its `/server` exports (its server half imports no pulse-ui, and the protocol
 * imports nothing). Both packages are leaves that share it through no third package, so each keeps
 * its file, and this guard holds the two to the same bytes: one reader, whichever copy a surface
 * reads ("named by ONE reader", packages/connectors/engine/engine-connector/AGENTS.md, Views). The
 * board builder's `ElementNames`, the names the screens' builder and the editors' core read, decodes
 * a name in a third leaf: its `attribute-text.ts`, whose rules allow no comment and one class a
 * file, is the reader's text from `ENTITIES` to the end of `AttributeText`, which the board's copy
 * exports, so the Camunda Modeler's `&#38;` reads as `&` on every surface.
 */

const COPIES = [
  "packages/core/ui/src/bpmn/bpmn-names.ts",
  "packages/core/widget-shell/src/protocol/bpmn-names.ts",
]

const BOARD_DECODING = "packages/core/board/src/builder/attribute-text.ts"

const read = (file) => readFileSync(join(REPO_ROOT, file), "utf8")

/**
 * The reader's decoding of a name in `text`: from `const ENTITIES` to the brace that closes
 * `class AttributeText`, exported or not, or undefined where the text holds none.
 * @param {string} text
 */
function decodingOf(text) {
  const start = text.search(/^const ENTITIES = /m)
  const reader = text.search(/^(?:export )?class AttributeText \{$/m)
  const end = text.indexOf("\n}\n", reader)
  if (start === -1 || reader < start || end === -1) return undefined
  return text.slice(start, end + 3).replace(/^export class AttributeText /m, "class AttributeText ")
}

describe("the BPMN name reader's two copies", () => {
  it("are the same text", () => {
    const [ui, shell] = COPIES.map(read)
    assert.ok(ui.includes("export function readBpmnNames("), "pulse-ui's copy holds the reader")
    assert.equal(shell, ui, `${COPIES[1]} differs from ${COPIES[0]}`)
  })
})

describe("the board builder's decoding of a name", () => {
  const ui = read(COPIES[0])
  const board = read(BOARD_DECODING)

  it("is the reader's text, the whole of its file", () => {
    const decoding = decodingOf(ui)
    assert.ok(decoding?.includes("String.fromCodePoint"), "pulse-ui's copy holds the decoding")
    assert.equal(decodingOf(board), decoding, `${BOARD_DECODING} decodes unlike ${COPIES[0]}`)
    assert.equal(board.replace("export class", "class"), decoding, `${BOARD_DECODING} holds more`)
  })

  it("fails on a decoding changed in one copy, or gone from it", () => {
    const changed = board.replace("x[0-9a-f]+|", "")
    assert.notEqual(changed, board)
    assert.notEqual(decodingOf(changed), decodingOf(ui))
    assert.equal(decodingOf(ui.replace("class AttributeText {", "class Decoding {")), undefined)
  })
})
