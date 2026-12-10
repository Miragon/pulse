/**
 * `engine_change_variable` on a Camunda 7 engine (#842 S9): the instance read running, the
 * variable read for the type it keeps, then the C7 adapter's rule of the body (c7-core's
 * `variableChangeBody`). Its refusals, which send no write, and its cluster branch are
 * `change-variable.test.ts`'s; every digit on the wire, the long-digits e2e's.
 */
import type { WriteCase } from "./write-cases.js"

const RUNNING = { body: { id: "pi-1", ended: false } }
const READ = { method: "GET", path: "/process-instance/pi-1" }
const RAW = { deserializeValue: "false" }

export const VARIABLE_WRITE_CASES: WriteCase[] = [
  {
    toolName: "engine_change_variable",
    title: "keeps the type the variable has",
    args: { processInstanceId: "pi-1", variableName: "amount", valueJson: "43" },
    routes: {
      "GET /process-instance/pi-1": RUNNING,
      "GET /process-instance/pi-1/variables/amount": { body: { value: 42, type: "Long" } },
    },
    wire: [
      READ,
      { method: "GET", path: "/process-instance/pi-1/variables/amount", query: RAW },
      {
        method: "PUT",
        path: "/process-instance/pi-1/variables/amount",
        body: { value: 43, type: "Long" },
      },
    ],
    result: { success: true, processInstanceId: "pi-1", variableName: "amount", type: "Long" },
  },
  {
    toolName: "engine_change_variable",
    title: "types a new variable by its JSON, an object as Json",
    args: { processInstanceId: "pi-1", variableName: "address", valueJson: '{"city":"Munich"}' },
    routes: {
      "GET /process-instance/pi-1": RUNNING,
      "GET /process-instance/pi-1/variables/address": {
        status: 404,
        body: { type: "InvalidRequestException", message: "variable address does not exist" },
      },
    },
    wire: [
      READ,
      { method: "GET", path: "/process-instance/pi-1/variables/address", query: RAW },
      {
        method: "PUT",
        path: "/process-instance/pi-1/variables/address",
        body: { value: '{"city":"Munich"}', type: "Json" },
      },
    ],
    result: { success: true, processInstanceId: "pi-1", variableName: "address", type: "Json" },
  },
  {
    toolName: "engine_change_variable",
    title: "keeps the type of a variable whose value is null, as the editors keep it",
    args: { processInstanceId: "pi-1", variableName: "amount", valueJson: "43" },
    routes: {
      "GET /process-instance/pi-1": RUNNING,
      "GET /process-instance/pi-1/variables/amount": { body: { value: null, type: "Long" } },
    },
    wire: [
      READ,
      { method: "GET", path: "/process-instance/pi-1/variables/amount", query: RAW },
      {
        method: "PUT",
        path: "/process-instance/pi-1/variables/amount",
        body: { value: 43, type: "Long" },
      },
    ],
  },
  {
    toolName: "engine_change_variable",
    title: "types a variable of type Null by its new JSON",
    args: { processInstanceId: "pi-1", variableName: "note", valueJson: '"second"' },
    routes: {
      "GET /process-instance/pi-1": RUNNING,
      "GET /process-instance/pi-1/variables/note": { body: { value: null, type: "Null" } },
    },
    wire: [
      READ,
      { method: "GET", path: "/process-instance/pi-1/variables/note", query: RAW },
      {
        method: "PUT",
        path: "/process-instance/pi-1/variables/note",
        body: { value: "second", type: "String" },
      },
    ],
  },
]
