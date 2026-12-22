import { decodeText, type Http, type HttpAnswer, type Intent, joinUrl } from "@miragon/pulse-http"
import type { EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import { TokenFailure } from "@miragon/pulse-http/oauth"
import { LosslessJson } from "../views/lossless-json.js"
import { UnexpectedAnswerError } from "../views/unexpected-answer-error.js"
import { EngineRequestError } from "./engine-request-error.js"
import { EngineWire, type EngineWireOptions } from "./engine-wire.js"
import { type AnswerContext, ErrorAnswers } from "./error-answers.js"
import { HttpFailures } from "./http-failures.js"
import { SecretTexts } from "./secret-texts.js"
import { TokenFailures } from "./token-failures.js"

export type Query = Readonly<Record<string, string | undefined>>

export type EngineHttpOptions = EngineWireOptions

type Method = "GET" | "POST" | "PUT" | "DELETE"

interface EngineRequest {
  readonly method: Method
  readonly path: string
  readonly query: Query
  readonly intent: Intent
  readonly body?: string
  readonly accept?: string
}

export class EngineHttp {
  private readonly wire: Http | EngineRequestError
  private readonly context: AnswerContext
  private readonly tokenEndpoint: string | undefined
  private readonly secrets: SecretTexts

  constructor(options: EngineHttpOptions) {
    const { credentials } = options
    this.wire = EngineWire.of(options)
    this.secrets = SecretTexts.of(credentials)
    this.tokenEndpoint =
      credentials.kind === "clientCredentials" || credentials.kind === "signedIn"
        ? credentials.tokenEndpoint
        : undefined
    this.context = {
      loginSent: credentials.kind !== "none",
      ...EngineHttp.tokenOf(credentials),
      secrets: this.secrets,
    }
  }

  async read(path: string, query: Query = {}, body?: unknown): Promise<unknown> {
    if (body === undefined) {
      return this.json({ method: "GET", path, query, intent: "read" })
    }
    return this.json({ method: "POST", path, query, intent: "read", body: JSON.stringify(body) })
  }

  async find(path: string, query: Query = {}): Promise<unknown> {
    try {
      return await this.read(path, query)
    } catch (error: unknown) {
      if (EngineRequestError.isMissingResource(error)) {
        return undefined
      }
      throw error
    }
  }

  text(path: string): Promise<string> {
    return this.answer({ method: "GET", path, query: {}, intent: "read", accept: "text/plain" })
  }

  async write(
    method: Exclude<Method, "GET">,
    path: string,
    body?: string,
    query: Query = {},
  ): Promise<unknown> {
    return this.json({
      method,
      path,
      query,
      intent: "write",
      ...(body === undefined ? {} : { body }),
    })
  }

  private async json(request: EngineRequest): Promise<unknown> {
    const text = await this.answer(request)
    if (text === "") {
      return undefined
    }
    try {
      return LosslessJson.parse(text)
    } catch (error: unknown) {
      throw new UnexpectedAnswerError(`the engine answered no JSON: ${String(error)}`, {
        mayHaveApplied: request.intent === "write",
      })
    }
  }

  private async answer(request: EngineRequest): Promise<string> {
    const answer = await this.exchange(request)
    if (answer.status >= 400) {
      throw ErrorAnswers.errorOf(answer, { ...this.context, intent: request.intent })
    }
    return decodeText(answer)
  }

  private async exchange(request: EngineRequest): Promise<HttpAnswer> {
    const wire = this.wire
    if (wire instanceof EngineRequestError) {
      throw wire
    }
    try {
      return await wire.send({
        method: request.method,
        url: joinUrl(wire.root, request.path, request.query),
        intent: request.intent,
        headers: EngineHttp.headersOf(request),
        ...(request.body === undefined ? {} : { body: request.body }),
      })
    } catch (error: unknown) {
      throw this.failureOf(error)
    }
  }

  private failureOf(error: unknown): unknown {
    const tokenEndpoint = this.tokenEndpoint
    if (tokenEndpoint === undefined) {
      return HttpFailures.errorOf(error, this.context)
    }
    if (error instanceof TokenFailure) {
      return TokenFailures.errorOf(error, tokenEndpoint, this.secrets, this.context.tokenSent)
    }
    if (error instanceof RangeError) {
      return EngineRequestError.unusable(
        `The token endpoint URL cannot be used: ${error.message}`,
        {
          cause: error,
        },
      )
    }
    return HttpFailures.errorOf(error, this.context)
  }

  private static tokenOf(credentials: EngineCredentials): Pick<AnswerContext, "tokenSent"> {
    if (credentials.kind === "clientCredentials") {
      return { tokenSent: "client" }
    }
    return credentials.kind === "signedIn" ? { tokenSent: "signIn" } : {}
  }

  private static headersOf(request: EngineRequest): Record<string, string> {
    return {
      Accept: request.accept ?? "application/json",
      ...(request.body === undefined ? {} : { "Content-Type": "application/json" }),
    }
  }
}
