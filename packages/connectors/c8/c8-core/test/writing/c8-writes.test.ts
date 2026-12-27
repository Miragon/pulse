import { RuntimeError, type RuntimeFailure } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { C8Words, C8WordsOf } from "../../src/c8-failures.js"
import type { CamundaFailure } from "../../src/port/camunda-failure.js"
import type { CamundaTransport, CamundaWriteMethod } from "../../src/port/camunda-transport.js"
import { C8WriteError } from "../../src/writing/c8-write-error.js"
import { type C8Write, C8Writes } from "../../src/writing/c8-writes.js"
import { FailedRequest } from "../support/fake-transport.js"

interface SentWrite {
  readonly method: CamundaWriteMethod
  readonly path: string
  readonly bodyText: string | undefined
}

class WritingTransport implements CamundaTransport {
  readonly sent: SentWrite[] = []
  readonly reads: string[] = []

  constructor(private readonly answer: unknown) {}

  write(method: CamundaWriteMethod, path: string, bodyText?: string): Promise<unknown> {
    this.sent.push({ method, path, bodyText })
    return this.answer instanceof FailedRequest
      ? Promise.reject(this.answer)
      : Promise.resolve(this.answer)
  }

  get(path: string): Promise<unknown> {
    this.reads.push(path)
    return Promise.resolve(undefined)
  }

  post(path: string): Promise<unknown> {
    this.reads.push(path)
    return Promise.resolve(undefined)
  }

  text(path: string): Promise<string> {
    this.reads.push(path)
    return Promise.resolve("")
  }

  failure(error: unknown): CamundaFailure | undefined {
    return error instanceof FailedRequest ? error.failure : undefined
  }
}

const RETRIES = '{"changeset":{"retries":1},"operationReference":9007199254740993}'
const WRITE: C8Write = {
  method: "PATCH",
  path: "/jobs/2251799813685249",
  bodyText: RETRIES,
  permission: "UPDATE_PROCESS_INSTANCE",
}
const GRANT =
  "This change needs the permission UPDATE_PROCESS_INSTANCE on the cluster: grant it to the user or client Pulse signs in with."
const ROOT_HINT = "The profile's url must be the REST root of the cluster and end in /v2."
const MAY_HAVE_APPLIED =
  "The cluster may have applied the change, so check its state before you try again."

function answered(status: number, title?: string): FailedRequest {
  return new FailedRequest({ kind: "answered", status, title, detail: undefined, redirect: false })
}

function writesOver(
  transport: CamundaTransport,
  words: C8Words = { message: "the surface's words" },
) {
  const asked: RuntimeFailure[] = []
  const wordsOf: C8WordsOf = (_error, kind) => {
    asked.push(kind)
    return words
  }
  return { asked, writes: new C8Writes(transport, wordsOf) }
}

async function refusal(send: Promise<unknown>): Promise<C8WriteError> {
  const error: unknown = await send.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  expect(error).toBeInstanceOf(C8WriteError)
  return error as C8WriteError
}

describe("a write a cluster takes", () => {
  test("leaves once, its method, path and body text as written, every digit of a long kept", async () => {
    const transport = new WritingTransport(undefined)
    await expect(writesOver(transport).writes.send(WRITE)).resolves.toBeUndefined()
    expect(transport.sent).toEqual([
      { method: "PATCH", path: "/jobs/2251799813685249", bodyText: RETRIES },
    ])
    expect(transport.reads).toEqual([])
  })

  test("leaves without a body where it takes none, and resolves what the cluster answered", async () => {
    const transport = new WritingTransport({ batchOperationKey: "2251799813685300" })
    const send = writesOver(transport).writes.send({
      method: "POST",
      path: "/process-instances/2251799813685251/incident-resolution",
      permission: "UPDATE_PROCESS_INSTANCE",
    })
    await expect(send).resolves.toEqual({ batchOperationKey: "2251799813685300" })
    expect(transport.sent.map(({ bodyText }) => bodyText)).toEqual([undefined])
  })
})

describe("a write that fails", () => {
  test("on a wire that only reads, fails before anything leaves", async () => {
    const reads = new WritingTransport(undefined)
    const transport: CamundaTransport = {
      get: (path) => reads.get(path),
      post: (path) => reads.post(path),
      text: (path) => reads.text(path),
      failure: (error) => reads.failure(error),
    }
    const { asked, writes } = writesOver(transport)
    const error = await refusal(writes.send(WRITE))
    expect([error.failure, error.mayHaveApplied, error.message, error.hint]).toEqual([
      "unsupported",
      false,
      "This connection only reads the cluster, so the change was not sent.",
      undefined,
    ])
    expect([reads.reads, asked]).toEqual([[], []])
  })

  test("on a connection that only reads, is unsupported in the surface's words", async () => {
    const refused = new FailedRequest({
      kind: "transport",
      reason: "refused-write",
      code: undefined,
    })
    const { asked, writes } = writesOver(new WritingTransport(refused), {
      message: "refused: the connection only reads; nothing was sent",
    })
    const error = await refusal(writes.send(WRITE))
    expect([error.failure, error.mayHaveApplied, error.message]).toEqual([
      "unsupported",
      false,
      "refused: the connection only reads; nothing was sent",
    ])
    expect(asked).toEqual(["unsupported"])
    expect(RuntimeError.is(error)).toBe(true)
    expect(error.cause).toBe(refused)
  })

  test("refused for a missing permission, names the one the change needs", async () => {
    const { writes } = writesOver(new WritingTransport(answered(403, "FORBIDDEN")), {
      message: "[403 FORBIDDEN] Unauthorized to perform operation",
      hint: "the surface's hint for a read",
    })
    const error = await refusal(writes.send(WRITE))
    expect([error.failure, error.mayHaveApplied, error.hint]).toEqual(["forbidden", false, GRANT])
  })

  test("refused a token by the endpoint, keeps the surface's hint: nothing reached the cluster", async () => {
    const token = new FailedRequest({
      kind: "token",
      trouble: "forbidden",
      status: 403,
      code: undefined,
      problem: undefined,
      holdMs: 0,
      capBytes: undefined,
    })
    const transport = new WritingTransport(token)
    const { writes } = writesOver(transport, {
      message: "the token endpoint refused to issue a token to the client: HTTP 403",
      hint: "the surface's hint for the token endpoint",
    })
    const error = await refusal(writes.send(WRITE))
    expect([error.failure, error.mayHaveApplied, error.hint]).toEqual([
      "forbidden",
      false,
      "the surface's hint for the token endpoint",
    ])
  })

  test("rejected by the cluster, keeps the surface's words and hint", async () => {
    const { asked, writes } = writesOver(new WritingTransport(answered(409, "INVALID_STATE")), {
      message: "[409 INVALID_STATE] Please update the job retries",
      hint: "the surface's hint",
    })
    const error = await refusal(writes.send(WRITE))
    expect([error.failure, error.mayHaveApplied, error.message, error.hint]).toEqual([
      "rejected",
      false,
      "[409 INVALID_STATE] Please update the job retries",
      "the surface's hint",
    ])
    expect(asked).toEqual(["rejected"])
  })

  test("at a root that is not the cluster's, says where the root is", async () => {
    const error = await refusal(
      writesOver(new WritingTransport(answered(404, "Not Found"))).writes.send(WRITE),
    )
    expect([error.failure, error.hint]).toEqual(["misconfigured", ROOT_HINT])
  })

  test.each([
    [503, "RESOURCE_EXHAUSTED", false],
    [503, undefined, true],
    [504, undefined, true],
  ])(
    "with a %s %s, left once, never sent again: may have applied %s",
    async (status, title, may) => {
      const transport = new WritingTransport(answered(status, title))
      const error = await refusal(writesOver(transport).writes.send(WRITE))
      expect([error.failure, error.mayHaveApplied]).toEqual(["engineFailure", may])
      expect(transport.sent).toHaveLength(1)
    },
  )

  test("with an error the wire copies no fields of, may have applied in the surface's words", async () => {
    const transport = new WritingTransport(undefined)
    transport.write = () => Promise.reject(new TypeError("socket hang up"))
    const { asked, writes } = writesOver(transport, {
      message: "an answer the server cannot read",
      hint: "the surface's hint",
    })
    const error = await refusal(writes.send(WRITE))
    expect([error.failure, error.mayHaveApplied, error.hint]).toEqual([
      "unexpectedResponse",
      true,
      "the surface's hint",
    ])
    expect(asked).toEqual(["unexpectedResponse"])
  })

  test("cut after it left, may have applied as the wire says", async () => {
    const cut = new FailedRequest({
      kind: "transport",
      reason: "deadline",
      code: undefined,
      mayHaveApplied: true,
    })
    const transport = new WritingTransport(cut)
    const error = await refusal(writesOver(transport).writes.send(WRITE))
    expect([error.failure, error.mayHaveApplied]).toEqual(["unreachable", true])
    expect(transport.sent).toHaveLength(1)
  })
})

describe("a write that may have applied", () => {
  test.each<[string, Error, string, string]>([
    [
      "a 504",
      answered(504, "DEADLINE_EXCEEDED"),
      "HTTP 504: the gateway of 8.10.9 gave up",
      "HTTP 504: the gateway of 8.10.9 gave up.",
    ],
    ["a 500", answered(500), "HTTP 500: the cluster failed.", "HTTP 500: the cluster failed."],
    ["a 502", answered(502), "HTTP 502: is the gateway up?", "HTTP 502: is the gateway up?"],
    [
      "an error the wire copies no fields of",
      new TypeError("socket hang up"),
      "the socket hung up!",
      "the socket hung up!",
    ],
    [
      "a lost connection on a wire that says nothing of it",
      new FailedRequest({ kind: "transport", reason: "connection", code: "ECONNRESET" }),
      "the connection failed…",
      "the connection failed…",
    ],
  ])("says so after the surface's words, with %s", async (_about, thrown, words, sentence) => {
    const transport = new WritingTransport(undefined)
    transport.write = () => Promise.reject(thrown)
    const error = await refusal(writesOver(transport, { message: words }).writes.send(WRITE))
    expect([error.mayHaveApplied, error.message]).toEqual([true, `${sentence} ${MAY_HAVE_APPLIED}`])
  })

  test.each<[string, FailedRequest]>([
    [
      "a deadline the wire says may have applied, which its own words say",
      new FailedRequest({
        kind: "transport",
        reason: "deadline",
        code: undefined,
        mayHaveApplied: true,
      }),
    ],
    ["the cluster's own 503, which applied nothing", answered(503, "UNAVAILABLE")],
    ["a 409, which applied nothing", answered(409, "INVALID_STATE")],
  ])("keeps the surface's words alone, with %s", async (_about, answer) => {
    const { writes } = writesOver(new WritingTransport(answer), { message: "the surface's words" })
    expect((await refusal(writes.send(WRITE))).message).toBe("the surface's words")
  })
})
