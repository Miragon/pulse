/**
 * The notes of a write: what the log of writes (src/cli/write-log.ts) is told of a write request
 * right before it leaves, its credential in hand, and again once its outcome is known. Never a
 * body, a query, a header or an answer: the target is origin and path, with the request's secrets
 * masked as the transport masks them in its own.
 */

import { type Credential, maskSecrets, secretForms } from "@miragon/pulse-http"
import type { AuthProvider } from "../auth/types.js"
import { PulseCliError } from "../errors.js"
import { isOutcomeOpen } from "./errors.js"
import type { HttpRequest, HttpResponse } from "./types.js"

/** What became of a write; one that never reached the engine failed. */
interface Outcome {
  readonly state: "done" | "failed" | "may-have-applied"
  /** The engine's status, once it answered. */
  readonly status?: number | undefined
}

/** A write on its way (`sent`) or settled. */
interface WriteNote {
  readonly state: "sent" | Outcome["state"]
  readonly status?: number | undefined
  readonly method: string
  /** Origin and path. */
  readonly target: string
  /** The command of the request, as the hints name it. */
  readonly command?: string | undefined
  /** Whom the credential signs in as, where it says so. */
  readonly user?: string | undefined
}

/** Keeps the notes of one write; never rejects, so the write ends as it would without it. */
export type NoteWrite = (note: WriteNote) => Promise<void>

/** A write request, whom it goes out as, and what keeps its notes. */
export interface NotedWrite {
  readonly request: HttpRequest
  readonly auth: AuthProvider
  readonly command: string | undefined
  /** By the profile format's one rule, as in `ClientOptions`. */
  readonly isSecretHeader: (name: string) => boolean
  readonly note: NoteWrite
}

/** The secret headers' values, each also without a leading word (a scheme), as the transport's. */
function headerSecrets({ request, isSecretHeader }: NotedWrite): string[] {
  return Object.entries(request.headers)
    .filter(([name]) => isSecretHeader(name))
    .flatMap(([, value]) => [value, value.replace(/^\S+\s+/, "")])
}

/** Origin and path of the request, which the transport has checked before it asks for a credential. */
function targetOf(write: NotedWrite, secrets: readonly string[]): string {
  const { origin, pathname } = new URL(write.request.url)
  return maskSecrets(`${origin}${pathname}`, secretForms([...headerSecrets(write), ...secrets]))
}

function outcomeOfAnswer(answer: HttpResponse): Outcome {
  const { status } = answer
  if (status < 400) return { state: "done", status }
  return { state: isOutcomeOpen(answer) ? "may-have-applied" : "failed", status }
}

function outcomeOfError(error: unknown): Outcome {
  const { mayHaveApplied, status } = error instanceof PulseCliError ? error.details : {}
  return { state: mayHaveApplied === true ? "may-have-applied" : "failed", status }
}

/**
 * Sends a write through `deliver` with notes of it. `deliver` sends with the credential it is
 * handed, the provider's own: the transport asks for it right before the request leaves, which is
 * when the first note is kept, once for the write (a 401 that renewed the credential asks again).
 * A write that fails before that, such as one without a login, sent nothing and leaves no note.
 */
export async function noted(
  write: NotedWrite,
  deliver: (credential: Credential) => Promise<HttpResponse>,
): Promise<HttpResponse> {
  const { request, auth, command, note } = write
  let target: string | undefined
  const keep = async (state: Outcome | { readonly state: "sent" }) => {
    if (target === undefined) return
    await note({ ...state, method: request.method, target, command, user: auth.principal?.user })
  }
  const credential: Credential = {
    scheme: auth.credential.scheme,
    renewable: auth.credential.renewable,
    authorization: async () => {
      const authorization = await auth.credential.authorization()
      if (target === undefined) {
        target = targetOf(write, authorization?.secrets ?? [])
        await keep({ state: "sent" })
      }
      return authorization
    },
    rejected: (sent) => auth.credential.rejected(sent),
  }
  let answer: HttpResponse
  try {
    answer = await deliver(credential)
  } catch (error) {
    await keep(outcomeOfError(error))
    throw error
  }
  await keep(outcomeOfAnswer(answer))
  return answer
}
