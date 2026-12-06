# Boards

A board keeps the operational questions your team asks again and again in one view: how many
orders wait for payment, which processes have incidents, which instances run at a step. A
board is a JSON file in your repository, so it is versioned and shared like the code. It only
reads; it never writes to an engine.

![A board across three engines, one of them unreachable](../assets/vscode/11-board-across-engines.png)

## A board file

Pulse reads every `.pulse/boards/*.board.json` in the workspace and lists it in the **Boards** view
with its count of problems, or of notes (keys it does not know, a `$schema` that is no text).
**Pulse: New Board…** writes a starter board with your engines. Editing the file gives completion
and checks from the board schema; Pulse reloads an open board when you save. Your own tools read a
board as Pulse does: [`@miragon/pulse-board`](https://www.npmjs.com/package/@miragon/pulse-board) on
npm holds the format, its schema and the builder of a board's numbers. The
[MCP server](../mcp/boards.md) shows board files from a directory of its own with the same tiles.

```json
{
  "schemaVersion": 1,
  "title": "Shop operations",
  "engines": ["shop-dev", "shop-test"],
  "rows": [
    {
      "row": [
        {
          "widget": "counter",
          "props": {
            "title": "Waiting for payment",
            "filter": { "process": "order-fulfillment", "activeElement": "Activity_AwaitPayment" },
            "warnAbove": 5
          }
        },
        { "widget": "incidentSummary", "props": { "groupBy": "process" } }
      ]
    },
    {
      "row": [
        { "widget": "instanceList", "props": { "filter": { "process": "order-fulfillment" } } }
      ]
    }
  ]
}
```

`engines` names profiles of `.pulse.json` or your CLI config, which a widget's `engines` narrows.

| Widget            | Shows                                                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `counter`         | How many instances match, per engine and in total; `warnAbove` warns per engine                                                                                                                                                      |
| `instanceList`    | The first 50 matching instances of each engine with the total of each, in one table                                                                                                                                                  |
| `incidentSummary` | Instances with an open incident, `groupBy` engine or process                                                                                                                                                                         |
| `processDiagram`  | The deployed diagram of one engine (`process`, latest version, a `tenant`'s if named) with its counts per element; one over 4 Mi characters gets a note, since a collapsed subprocess may then lack the count of what runs inside it |
| `incidentList`    | The first 50 open incidents of each engine with element and message, optionally of one `process`                                                                                                                                     |

The `filter` takes `process` (BPMN process ID, every version), `activeElement` (needs
`process`, its multi-instance body included), `state` (`running`, the default, or `ended`),
`withIncident` (an open incident now, so `true` never with `ended`) and `businessKey`. A board with
`tenants` shows no numbers: Pulse has no tenant filter. Columns are `engine`, `process`,
`version`, `businessKey`, `state`, `startedAt`, `endedAt` and `incident`.

## Let Claude Code write a board

The Claude Code plugin `pulse-boards`, beside the [CLI's](../cli/agents.md#claude-code-plugin),
brings a skill that writes a board from your BPMN models and profiles and checks it as Pulse does:

```text
/plugin marketplace add Miragon/pulse
/plugin install pulse-boards@pulse
```

## Several engines

Every row and every number keeps the engine it came from, and a click opens the instance or the
process on that engine. An engine that cannot be read, answers nothing within 15 seconds or is not
in your `.pulse.json` or CLI config gets one strip on top and "not read" in its cells; a total then
says how many engines it counts. A click on a count in a diagram opens the process filtered to that
element. A broken widget lists its problems in its place, a broken file over its last valid version.
