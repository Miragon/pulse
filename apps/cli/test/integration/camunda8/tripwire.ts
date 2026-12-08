/**
 * A tripwire in front of the cluster: a loopback HTTP server that forwards every request to the
 * cluster as it came and records its method and path, so a test sees what a run sent there, as the
 * cluster would have seen it, whatever the CLI's own trace says.
 */

import { createServer, request as forward } from "node:http"
import type { AddressInfo } from "node:net"

export interface Tripwire {
  /** The cluster's REST root, behind the tripwire. */
  readonly url: string
  /** `METHOD path` of every request that reached the tripwire, in order. */
  readonly sent: readonly string[]
  close(): Promise<void>
}

/** Starts a tripwire in front of the cluster at `clusterUrl` (its REST root). */
export async function tripwireBefore(clusterUrl: string): Promise<Tripwire> {
  const target = new URL(clusterUrl)
  const sent: string[] = []
  const server = createServer((incoming, answer) => {
    sent.push(`${incoming.method ?? ""} ${incoming.url ?? ""}`)
    const outgoing = forward(
      {
        host: target.hostname.replace(/^\[(.*)\]$/, "$1"),
        port: target.port,
        method: incoming.method,
        path: incoming.url,
        headers: { ...incoming.headers, host: target.host },
      },
      (reply) => {
        answer.writeHead(reply.statusCode ?? 502, reply.headers)
        reply.pipe(answer)
      },
    )
    outgoing.on("error", () => answer.destroy())
    incoming.pipe(outgoing)
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${String(port)}${target.pathname}`,
    sent,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => {
          resolve()
        })
      }),
  }
}
