/**
 * Loopback engines for the output and error-path goldens (src/cli/goldens/): real sockets reached
 * through the real `fetch`, so a golden pins what the CLI does on the wire, the network codes of a
 * refused port, a self-signed certificate and an unresolvable host included. Each engine records
 * the request line as sent (the raw target) and its Authorization, and answers like the Tomcat
 * CIB seven runs in: a status line without a reason phrase. The MCP server's goldens keep their
 * own copy (apps never share code); the answers of the cases are error-cases.ts's.
 */

import { generateKeyPairSync, sign } from "node:crypto"
import { once } from "node:events"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { createServer as createTlsServer } from "node:https"
import type { AddressInfo } from "node:net"

export interface SentRequest {
  readonly method: string
  /** The request target as it reached the socket: `/engine-rest//x` stays `/engine-rest//x`. */
  readonly target: string
  readonly authorization?: string
  /** The body as sent, which a cluster's search carries; absent for none. */
  readonly body?: string
}

export interface EngineReply {
  readonly status?: number
  /** JSON unless `raw`, which goes out byte for byte (an integer beyond 2^53, a stacktrace). */
  readonly body?: unknown
  readonly raw?: string
  /** Default: application/json for a `body`, none for a `raw` text or no body. */
  readonly contentType?: string
  readonly headers?: Readonly<Record<string, string>>
}

/** Answers a request by its method and target; `undefined` is a 404 NotFoundException. */
export type EngineAnswer = (request: SentRequest) => EngineReply | undefined

export interface LoopbackEngine {
  /** `http(s)://127.0.0.1:<port>`: the REST root is `${origin}/engine-rest`. */
  readonly origin: string
  readonly requests: SentRequest[]
  /**
   * Starts a probe: forgets the requests so far and answers none before `round` have arrived
   * (0: each at once), so a read that fails cannot end the command before a parallel read of the
   * same round went out. `round` is the number of reads the command starts before any answer, and
   * each of `later` the number it starts once the round before is answered, before any further
   * answer (a cluster's status: its topology, then the reads that wait for it).
   */
  begin(round: number, ...later: readonly number[]): void
  /** After a probe: how many requests of a round never filled had come when the brake answered. */
  shortRound(): number | undefined
  close(): Promise<void>
}

const NOT_FOUND: EngineReply = {
  status: 404,
  body: { type: "NotFoundException", message: "RESTEASY003210: Could not find resource" },
}

function reply(res: ServerResponse, answer: EngineReply | undefined): void {
  const { status = 200, body, raw, headers } = answer ?? NOT_FOUND
  const contentType = answer?.contentType ?? (body === undefined ? undefined : "application/json")
  res.writeHead(status, "", { ...(contentType ? { "Content-Type": contentType } : {}), ...headers })
  res.end(raw ?? (body === undefined ? undefined : JSON.stringify(body)))
}

/** The body of `req` once it is read, as part of the request recorded. */
async function bodyOf(req: IncomingMessage): Promise<Pick<SentRequest, "body">> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return chunks.length === 0 ? {} : { body: Buffer.concat(chunks).toString("utf8") }
}

function recorded(req: IncomingMessage): SentRequest {
  const { authorization } = req.headers
  return {
    method: req.method ?? "",
    target: req.url ?? "",
    ...(authorization === undefined ? {} : { authorization }),
  }
}

/** How long a held round waits for its missing requests before the engine answers anyway. */
const BRAKE_MS = 2_000

/** A round of the barrier: the requests it waits for, those that came and the answers it holds. */
interface Round {
  readonly size: number
  arrived: number
  complete: boolean
  readonly held: (() => void)[]
}

/** The round of `size` requests; none (each answered at once) for 0 or no round left. */
const roundOf = (size: number | undefined): Round | undefined =>
  size === undefined || size === 0 ? undefined : { size, arrived: 0, complete: false, held: [] }

/**
 * The barrier behind `begin`: the answers of a round wait until it is complete, or the brake ends
 * it and every later round.
 */
function barrier() {
  let filling: Round | undefined
  let later: number[] = []
  let brake: ReturnType<typeof setTimeout> | undefined
  let short: number | undefined
  const release = (round: Round): void => {
    clearTimeout(brake)
    brake = undefined
    round.complete = true
    for (const send of round.held.splice(0)) send()
  }
  return {
    begin(requests: number, ...next: readonly number[]): void {
      if (filling !== undefined) release(filling)
      filling = roundOf(requests)
      later = [...next]
      short = undefined
    },
    /** Counts a request in the round filling: the round its answer waits for, if any. */
    arrive(): Round | undefined {
      const round = filling
      if (round === undefined) return undefined
      round.arrived += 1
      if (round.arrived < round.size) return round
      filling = roundOf(later.shift())
      release(round)
      return undefined
    },
    answer(round: Round | undefined, send: () => void): void {
      if (round === undefined || round.complete) {
        send()
        return
      }
      round.held.push(send)
      brake ??= setTimeout(() => {
        short = round.arrived
        filling = undefined
        later = []
        release(round)
      }, BRAKE_MS)
    },
    short: (): number | undefined => short,
  }
}

type Barrier = ReturnType<typeof barrier>

function handler(answer: EngineAnswer, requests: SentRequest[], gate: Barrier) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const request = recorded(req)
    requests.push(request)
    const round = gate.arrive()
    void bodyOf(req).then((body) => {
      gate.answer(round, () => {
        reply(res, answer({ ...request, ...body }))
      })
    })
  }
}

async function listening(
  server: Server,
  scheme: string,
  requests: SentRequest[],
  gate: Barrier = barrier(),
): Promise<LoopbackEngine> {
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const { port } = server.address() as AddressInfo
  return {
    origin: `${scheme}://127.0.0.1:${String(port)}`,
    requests,
    begin(round, ...later) {
      requests.length = 0
      gate.begin(round, ...later)
    },
    shortRound: gate.short,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve()
        })
        server.closeAllConnections()
      }),
  }
}

/** A plain HTTP engine answering through `answer`, behind the barrier of `begin`. */
export function startEngine(answer: EngineAnswer): Promise<LoopbackEngine> {
  const requests: SentRequest[] = []
  const gate = barrier()
  return listening(createServer(handler(answer, requests, gate)), "http", requests, gate)
}

/** An engine that takes every request and never answers: only a deadline ends the call. */
export function startSilentEngine(): Promise<LoopbackEngine> {
  const requests: SentRequest[] = []
  const server = createServer((req) => {
    requests.push(recorded(req))
  })
  return listening(server, "http", requests)
}

/** DER of one ASN.1 element; lengths up to 64 KiB are all a certificate needs here. */
function der(tag: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts)
  const n = body.length
  const head = n < 0x80 ? [tag, n] : n < 0x100 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 0xff]
  return Buffer.concat([Buffer.from(head), body])
}

const sequence = (...parts: Buffer[]) => der(0x30, ...parts)
const objectId = (...bytes: number[]) => der(0x06, Buffer.from(bytes))
const ECDSA_SHA256 = sequence(objectId(0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02))
const COMMON_NAME = objectId(0x55, 0x04, 0x03)
const time = (value: string) => der(0x17, Buffer.from(value))

/**
 * A self-signed certificate for 127.0.0.1 (X.509 v3, P-256), made at test time so the repo holds
 * no key: a client that trusts only the system's CAs refuses it with DEPTH_ZERO_SELF_SIGNED_CERT.
 */
function selfSigned(): { key: string; cert: string } {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" })
  const name = sequence(der(0x31, sequence(COMMON_NAME, der(0x0c, Buffer.from("127.0.0.1")))))
  const tbs = sequence(
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, Buffer.from([1])),
    ECDSA_SHA256,
    name,
    sequence(time("200101000000Z"), time("491231235959Z")),
    name,
    publicKey.export({ type: "spki", format: "der" }),
  )
  const signature = der(0x03, Buffer.from([0]), sign("sha256", tbs, privateKey))
  const base64 = sequence(tbs, ECDSA_SHA256, signature).toString("base64")
  return {
    key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    cert: `-----BEGIN CERTIFICATE-----\n${base64.replace(/.{64}/g, "$&\n")}\n-----END CERTIFICATE-----\n`,
  }
}

/** An HTTPS engine behind a self-signed certificate: the TLS handshake fails before any request. */
export function startTlsEngine(answer: EngineAnswer): Promise<LoopbackEngine> {
  const requests: SentRequest[] = []
  const gate = barrier()
  const server = createTlsServer(selfSigned(), handler(answer, requests, gate))
  return listening(server, "https", requests, gate)
}

/**
 * A host under .invalid (RFC 6761): a resolver that answers it with NXDOMAIN fails the lookup
 * (ENOTFOUND). Offline the lookup fails with EAI_AGAIN instead, and a resolver that rewrites
 * NXDOMAIN reaches a real host: the dns-failure goldens assume neither.
 */
export const UNRESOLVABLE_ORIGIN = "http://engine.pulse-golden.invalid"

/** Ports vary per run: every `127.0.0.1:<n>` in a golden reads `127.0.0.1:<port>`. */
export function withoutPorts<T>(value: T): T {
  return JSON.parse(JSON.stringify(value).replace(/127\.0\.0\.1:\d+/g, "127.0.0.1:<port>")) as T
}

/**
 * The requests an engine saw as `METHOD target [Authorization]`, sorted: every command here that
 * sends more than one request starts reads in parallel, and those arrive in any order.
 */
export function sentLines(requests: readonly SentRequest[]): string[] {
  return requests
    .map(({ method, target, authorization }) =>
      authorization === undefined
        ? `${method} ${target}`
        : `${method} ${target} [${authorization}]`,
    )
    .sort()
}
