/**
 * The invoice's open user tasks at an element (the process flow's "Running", #941): the two
 * instances the statistics hold at `approveInvoice`, the diagram's user task, each wait for its
 * task there, counted by the key and the element as `engine_activity_counts` counts them; none at
 * any other element. Null for every other request, a count without an element among them.
 */
export function invoiceTaskRoute(
  method: string,
  url: URL,
): { status: number; body: unknown } | null {
  const { pathname, searchParams } = url
  const element = searchParams.get("taskDefinitionKey")
  if (method !== "GET" || pathname !== "/engine-rest/task/count" || element === null) return null
  if (searchParams.get("processDefinitionKey") !== "invoice") return null
  return { status: 200, body: { count: element === "approveInvoice" ? 2 : 0 } }
}
