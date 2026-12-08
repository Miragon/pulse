/**
 * The method the request log starts a line with (request-log.ts): the request's JSON-RPC method,
 * else its HTTP method. Either is the caller's choice, so only a method a list names is written as
 * it is, any other cut, cleaned and quoted: no request starts a line with a text of its own, such as
 * another log's line (the write audit line of write-audit.ts).
 */
import { METHODS } from "node:http"
import type { ClientRequest } from "@modelcontextprotocol/server"
import { cut, sanitize } from "./log-text.js"

/**
 * The requests a client sends an MCP server, as the SDK lists them: a method the SDK adds fails the
 * type check until it is named here.
 */
const MCP_METHODS: Readonly<Record<ClientRequest["method"], true>> = {
  ping: true,
  initialize: true,
  "server/discover": true,
  "completion/complete": true,
  "logging/setLevel": true,
  "prompts/get": true,
  "prompts/list": true,
  "resources/list": true,
  "resources/templates/list": true,
  "resources/read": true,
  "resources/subscribe": true,
  "resources/unsubscribe": true,
  "subscriptions/listen": true,
  "tools/call": true,
  "tools/list": true,
}

const METHOD_MAX = 80

/** A method no list names, as the line starts with it: cut, cleaned and quoted. */
const quotedMethod = (method: string) => JSON.stringify(sanitize(cut(method, METHOD_MAX)))

/** A JSON-RPC method: one MCP names as it is, any other quoted. */
export const loggedMethod = (method: string) =>
  Object.hasOwn(MCP_METHODS, method) ? method : quotedMethod(method)

/** An HTTP method: one Node's parser names as it is, any other quoted. */
export const loggedHttpMethod = (method: string) =>
  METHODS.includes(method) ? method : quotedMethod(method)
