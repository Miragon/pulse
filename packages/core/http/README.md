# @miragon/pulse-http

[![npm](https://img.shields.io/npm/v/@miragon/pulse-http?style=flat-square)](https://www.npmjs.com/package/@miragon/pulse-http)
[![CI](https://img.shields.io/github/actions/workflow/status/Miragon/pulse/ci.yml?style=flat-square&label=ci)](https://github.com/Miragon/pulse/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-miragon.github.io%2Fpulse-335DE5?style=flat-square)](https://miragon.github.io/pulse/)

One HTTP transport for the engines Pulse reaches: the MCP server's engine connector, the
[Pulse CLI](https://www.npmjs.com/package/@miragon/pulse-cli) and the C7 and C8 adapters of Pulse
for VS Code and Pulse for Orca, and the OAuth client protocol they share with the MCP server's web
sign-in under `/app` in `@miragon/pulse-widget-shell` (`./oauth`). It holds the wire's rules once,
so every client keeps them alike: a deadline to the last byte, never a redirect, a size cap, one
credential seam with one retry after a 401 when the credential renewed, failure reasons as data,
lossless JSON and the request's secrets masked in each error answer, failure and trace.

## What it is not

No runtime dependency and no Node built-in: it runs over the `fetch` you hand it (Node's own, the
VS Code extension host's, which carries the editor's proxy and certificates, a fake in a test) on
the web platform's globals alone (only the test engine of `./testing/loopback` uses Node).
Building requests, reading a dialect's error answers, finding the secrets and every word a person
reads stay with the client that uses it.

## Install

```sh
npm install @miragon/pulse-http
```

## Use

```ts
import {
  basicCredential,
  createHttp,
  encodePathValue,
  HttpFailure,
  joinUrl,
} from "@miragon/pulse-http"

const http = createHttp(
  {
    url: "https://engine.example.com/engine-rest",
    credential: basicCredential("demo", process.env.ENGINE_PASSWORD ?? ""),
    timeoutMs: 30_000,
  },
  { fetch: globalThis.fetch, now: Date.now },
)

try {
  const url = joinUrl(http.root, `/process-instance/${encodePathValue(id)}`)
  const instance = await http.json({ method: "GET", url, intent: "read" }, "string")
} catch (error) {
  if (error instanceof HttpFailure) console.error(error.reason, error.mayHaveApplied)
}
```

`send` answers every status, `call` fails one from 400 on, `json` reads the body as JSON, and
`asFetch` hands a generated SDK (hey-api) a `fetch` that keeps the same rules on the wire. It gets
the URL the SDK's `Request` resolved already, so a path value `.` or `..` is gone by then: check
the path values before the URL is built, in the SDK's `requestValidator` with `pathValueProblem`.

| Rule            | What it means                                                                                                                                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deadline        | `timeoutMs` holds from sending to the last byte of the answer, even where a `fetch` does not hand its signal on to the body.                                                                                                                                        |
| No redirect     | A 3xx fails (`redirect`), naming where it pointed without its query: a followed 302 turns a write into a GET of a login page.                                                                                                                                       |
| Size cap        | 64 MiB by default (`MAX_ANSWER_BYTES`, `maxAnswerBytes`): an announced length fails before the first byte, a streamed body as it crosses the cap, never read whole.                                                                                                 |
| Credential      | `noCredential`, `basicCredential` (RFC 7617 with UTF-8), `bearerCredential` over `staticToken`, `callerToken` (passthrough) or a source of your own that renews.                                                                                                    |
| One retry       | After a 401, exactly one second attempt, and only when the credential is renewable and says it renewed.                                                                                                                                                             |
| Intent          | Each request says whether it reads, never guessed from the method; any other counts as a write: a read-only connection refuses it before sending, and only it can carry `mayHaveApplied`.                                                                           |
| Reasons as data | `HttpFailure.reason` (see `FAILURE_REASONS`) with the status, the system code, the redirect target and what an error body states (`problemOf`).                                                                                                                     |
| Masking         | Every secret of a request (its credential, the headers you name in `secretHeaders`) reads `***` in an error answer, a failure and the trace; an Authorization's scheme stays (`Basic ***`), and JSON stays JSON (a number holding a secret reads `"***"`).          |
| Trace           | `trace` gets each request with its headers as you wrote them, secrets masked, and each answer, a 3xx included; only `revealSecrets: true` shows a request as sent, for a person who asked on this run (the CLI's `--show-secrets`). What a trace throws is dropped. |
| Lossless JSON   | `parseJson` keeps an integer beyond 2^53 as an exact-digit string, a BigInt or a raw JSON number; `stringifyJson` writes a BigInt back digit for digit.                                                                                                             |
| Path values     | `pathValueProblem` and `encodePathValue` refuse `""`, `.` and `..`, which the URL parser would resolve into another resource; `send` refuses such a URL as well, and one with a user or a password.                                                                 |

## OAuth

`@miragon/pulse-http/oauth` holds the OAuth client protocol of every Pulse surface, on the same
wire: the deadline to the last byte, never a redirect, a 1 MiB cap on an answer by default, every
secret of a request (the client's, by `basic` or `post`, and the grant's) masked in a trace and in
an error answer, and a URL with a user or a password refused before sending (a `RangeError`).
Three kinds of client use it: the CLI's login (a public or confidential client with PKCE on a
loopback redirect, its refresh and revocation), the C8 adapter's client credentials, and the MCP
server's web sign-in under `/app` (`@miragon/pulse-widget-shell`, a confidential client that names
the resource its tokens are for, RFC 8707, revokes its refresh token and ends the session at the
authorization server, OpenID Connect RP-Initiated Logout 1.0).

| Part           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token endpoint | `requestToken` for the code, refresh token and client credentials grants (the code and refresh token grants with the resources they name, RFC 8707, each sent as given, and every grant with the scopes it names as one `scope`, which Microsoft Entra ID asks for at the code and the refresh) and `revokeToken` (RFC 7009), the client authenticated by `basic`, `post` or as a public client. An answer is checked (a b64token by `isAccessToken`, a Bearer type); the refresh token's lifetime is Keycloak's `refresh_expires_in`, else ADFS's `refresh_token_expires_in`; a refusal is a `TokenFailure`: its kind, the server's `error` as sent and a hold.                                                     |
| Renewal        | `EXPIRY`, one policy for every surface: renew `min(60 s, a tenth of the lifetime)` before expiry, at least 5 s before; a token of unknown lifetime only after a 401 (client credentials assume 300 s); after a 401 only a token at least 30 s old (`refreshAt`, `isDue`, `renewsAfterRefusal`). A token has expired from its expiry on, one of unknown lifetime never (`isExpired`); a refresh token renews while there is one, the server did not refuse it and it has not expired (`canRefresh`).                                                                                                                                                                                                                  |
| Token sources  | `clientCredentialsTokens` (one request at a time; a refusal fails the request and holds a minute; a failure holds 5 s, a rate limit as long as its `Retry-After` asks or a minute when it names none, and the still valid token goes out meanwhile), `refreshingTokens` (a login renewed under its store's lock), `commandTokens` (a command's token). Each is a `TokenSource` for `bearerCredential`.                                                                                                                                                                                                                                                                                                               |
| Store          | `TokenStore` (read, write, a lock per key), `memoryTokenStore` and `tokenKey`, the SHA-256 of what a token is kept for, so no secret stands in clear as a key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Login          | `discover` and `serverMetadata` (the issuer exactly, PKCE S256, endpoints on https or on a host the caller's `isLoopback` accepts, a remote issuer's never on one its `reachesThisMachine` names; `oauthUrlProblem` says why a URL cannot serve as one), `createPkce`, `authorizationUrl` (with the resources a token is for, RFC 8707, each sent as given), `callbackResult` (the state in constant time, then `iss` by RFC 9207). `serverMetadata` drops a revocation or end-session endpoint that fails the URL rule; `endSessionUrl` builds the logout at the end-session endpoint (RP-Initiated Logout: the ID token hint, the client, the post-logout redirect URI, the state), the endpoint's own query kept. |
| Key set        | `keyMetadata`, what a resource server verifies tokens by, checked apart from `serverMetadata`, so a sign-in's needs never block it: the issuer exactly, `jwks_uri` by the same URL rule and on a host the caller's `reachesThisMachine` names only when the issuer is on one, so a remote document cannot point the verifier at the server's own machine, and `access_token_issuer` (MS-OIDCE, ADFS), only compared and so kept with plain http. Its problems are data (`no-jwks`, `jwks-insecure`, `jwks-loopback`).                                                                                                                                                                                                |
| JWT            | `jwtClaims`: expiry, subject, user, issuer and audience, without checking the signature; `decodeBase64Url` decodes one of its base64url segments as text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

`refreshingTokens` keeps the refresh token in the store only: under the lock it takes over a newer
token another process got, sends the stored refresh token (never one from memory, a replay that
Keycloak ends the session for), keeps a rotated one and records a refused one, so nothing asks with
it again; a renewal that fails for a passing reason (no answer, a 5xx, a rate limit, a busy lock)
keeps a token that is still valid. So does `clientCredentialsTokens`: that token goes out until it
expires (over a store the stored one when it lives longer, as when another source renewed it), and
the endpoint is asked again once the hold ends (5 s, a rate limit as long as its `Retry-After` asks,
a minute when it names none); a refusal (`invalid_client` and the like) fails the request at once,
and so does any failure once the token expired. Neither sends the kept token before its renewal
failed: the read that started the renewal and every read meanwhile wait for its answer, for an
endpoint that does not answer up to the request's deadline (`timeoutMs`, 30 s by default).
`clientCredentialsTokens` alone assumes a lifetime, 300 s, for a token whose answer names none,
since it asks for a token by itself; a login would spend its refresh token early (and a refusal of
it would end a login whose access token may still hold) and a command would run for nothing, so
`refreshingTokens` and `commandTokens` renew such a token only after a 401. `commandTokens` runs its
command once for every caller at a time: parallel reads, and the 401s they get, wait for one run and
send its token; a run that fails fails each of them once, and the next read runs it anew instead of
sending the token a 401 refused. After a 401 a token source renews once, and the token it got goes
out with the second attempt even when the policy finds it due at once (a lifetime of 5 s or less),
with one attempt only: after parallel 401s the others renew such a token again, as for any request.
Where tokens are kept, how a person logs in and every word a person reads stay with the surface.

## The conformance cases

`@miragon/pulse-http/testing` exports `TRANSPORT_CASES`: each a connection, one request, the
engine's answers and what every wiring of the transport must observe. Run each case your client can
express (`casesFor(["basic", "bearer", …])`, and name the rest in your test) against the recording
engine of `@miragon/pulse-http/testing/loopback` (`startCaseEngine(kase)`: real sockets on
127.0.0.1, a self-signed certificate made at test time, Node only), map what your client got onto an
`Observed` and assert that `caseFindings` finds nothing. Where a case is also one of the error-path
goldens of the Pulse clients, it carries that golden's name. The same entry replays recorded
answers, `startRecordedEngine(answers)`: each request gets the JSON recorded for its method, its
decoded path, its query as a set of parameters and its JSON body, or the text recorded with its
content type (`text` and `contentType` instead of `answer`: a diagram's XML, as Camunda 8 serves
it), in whatever order a client sends them, and one nothing was recorded for gets a 500 that names
it and is listed in `unanswered`. For
unit tests without sockets, `recordingFetch(script)` records each request and answers it with the
script's next entry: a `Response`, a function of the request, `{ fail: "ECONNREFUSED" }` or
`{ hang: "headers" }`.

## Credits

Built and maintained by [Miragon](https://miragon.io/), a consultancy for process automation and software architecture.

Looking for more? See [Miragon AI](https://miragon.ai/) for our other AI tools, or [all our tools](https://miragon.io/tools/).

## License

MIT
