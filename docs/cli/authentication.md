# Authentication

`pulse` supports [Basic auth](#basic-auth), [OAuth 2.0](#oauth) (authorization code flow with
PKCE, for Keycloak, Microsoft Entra ID, Auth0 or another OpenID Connect provider),
[bearer tokens](#bearer-tokens) you get elsewhere, [token commands](#token-commands) that fetch
one, a client's own token by [client credentials](#client-credentials), and
[headers](#other-headers) for other schemes. Every option: `pulse auth <command> --help`.

- The type comes from `--auth none|basic|oauth|bearer|clientCredentials`, `PULSE_CLI_AUTH` or the
  profile. Without one, a username selects `basic` and a token selects `bearer`. OAuth and client
  credentials are never implied.
- Each value resolves on its own: flag > environment variable > profile. A URL without `--profile`
  (`--url` or `PULSE_CLI_URL`) selects [no profile](configuration.md#profiles), so no profile's
  credentials or headers go along. Beside `--profile` either URL replaces the profile's URL, so its
  credentials and headers go there; a `--url` of another origin fails if your own profile holds one.
- Secrets are never plain flags and are masked (`***`) in output unless `--show-secrets`. In an
  engine's error text (`message`, `engineMessage`) they stay masked even then.

## Basic auth

For Camunda 7 Run with `camunda.bpm.run.auth.enabled=true`, CIB seven Run with
`camunda.bpm.run.auth.authentication=basic`, Operaton Run with `operaton.bpm.run.auth.enabled=true`,
or a filter or proxy in front of `/engine-rest`.

| Value    | Flag                    | Environment          | Profile (`auth` object)                     |
| -------- | ----------------------- | -------------------- | ------------------------------------------- |
| type     | `--auth <type>`         | `PULSE_CLI_AUTH`     | `type`: `none` or `basic`                   |
| username | `--auth-user <name>`    | `PULSE_CLI_USERNAME` | `username`                                  |
| password | `--auth-password-stdin` | `PULSE_CLI_PASSWORD` | `passwordEnv` (variable name) or `password` |

```sh
# per call: the password comes from stdin
printf '%s\n' "$CAMUNDA_PASSWORD" | pulse ping --auth basic --auth-user demo --auth-password-stdin
# per shell: read it without echo and without shell history
read -rs PULSE_CLI_PASSWORD && export PULSE_CLI_PASSWORD
pulse task list --assignee demo
# per profile: only the name of the variable is stored
pulse config set staging --url https://staging.example.com/engine-rest --auth basic --auth-user demo --auth-password-env CAMUNDA_PASSWORD
```

- In a profile, store the variable name with `--auth-password-env`; a literal `password` is plain
  text in the `0600` config file (`config set` warns). Pass the name, never the password.
- A missing username or password exits 3. A 401 (exit 4) names the rejected user or the reason
  no credentials were sent.
- Use `https://` beyond `localhost`: Basic auth sends the password readable.

## OAuth

A person logs in once with `pulse auth login` in a terminal, to an engine or a
[Camunda 8 cluster](#camunda-8); other commands use and refresh the cached tokens. Without a
usable login they fail with `LOGIN_REQUIRED` (exit 4) and name the command to run, so agents never
wait for a browser. The device flow is not supported; a client without a person signs in with
[client credentials](#client-credentials).

```sh
pulse config set sso --url https://camunda.example.com/engine-rest --auth oauth --oauth-issuer https://login.example.com/realms/camunda --oauth-client-id pulse-cli --oauth-audience engine-rest
```

```text
$ pulse auth login --profile sso
Open this URL in a browser to log in:
  https://login.example.com/realms/camunda/protocol/openid-connect/auth?response_type=code&client_id=pulse-cli&redirect_uri=...
Logged in as alice (profile "sso").

$ pulse process-instance list --profile sso
```

| Value         | Environment                                                                | `config set` option                                        |
| ------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------- |
| type          | `PULSE_CLI_AUTH=oauth`                                                     | `--auth oauth`                                             |
| issuer        | `PULSE_CLI_OAUTH_ISSUER`                                                   | `--oauth-issuer <url>` (endpoints from discovery)          |
| endpoints     | `PULSE_CLI_OAUTH_AUTHORIZATION_ENDPOINT`, `PULSE_CLI_OAUTH_TOKEN_ENDPOINT` | `--oauth-authorization-endpoint`, `--oauth-token-endpoint` |
| client id     | `PULSE_CLI_OAUTH_CLIENT_ID`                                                | `--oauth-client-id <id>`                                   |
| client secret | `PULSE_CLI_OAUTH_CLIENT_SECRET`                                            | `--oauth-client-secret-env <VAR>` (confidential client)    |
| scopes        | `PULSE_CLI_OAUTH_SCOPES`                                                   | `--oauth-scopes <scopes>`, default `openid offline_access` |
| audience      | `PULSE_CLI_OAUTH_AUDIENCE`                                                 | `--oauth-audience <audience>` (Auth0 style parameter)      |
| redirect port | `PULSE_CLI_OAUTH_REDIRECT_PORT`                                            | `--oauth-redirect-port <port>`, default 0 (any free port)  |

- An agent never runs `auth login` itself: on `LOGIN_REQUIRED` it asks the person to run the
  command of the hint in a terminal, then retries.
- `auth login [--no-browser] [--login-timeout <ms>]` prints the URL, opens the browser and waits
  on `127.0.0.1`. Over SSH: set `--oauth-redirect-port 8765`, run
  `ssh -L 8765:127.0.0.1:8765 host` and open the URL locally.
- `auth status` shows user, scopes and expiry without network access; exit 4 when a new login is
  needed. `auth logout` revokes the refresh token (if the provider supports it) and removes the
  login. A URL without `--profile` uses the login of the `PULSE_CLI_OAUTH_*` variables: give
  `auth login`, `status` and `logout` the same `--url`, or run them with the same `PULSE_CLI_URL`.
- Tokens are cached in `~/.config/pulse-cli/tokens` (mode `0600`). Changing issuer, client, audience
  or scopes needs a new login.
- A token is refreshed a tenth of its lifetime before it expires, at most 60 s and at least 5 s
  before; one of unknown lifetime only after a 401. After a 401 only a token at least 30 s old is
  refreshed and the request retried: a younger one was refused for its issuer, audience or clock.
- `UNAUTHORIZED` or `FORBIDDEN` after a successful login are gateway (issuer, audience, clock) or
  permission problems, not login problems: do not ask for a new login. The gateway must expect exactly the issuer URL the CLI
  logs in with (`localhost` and `127.0.0.1` differ).
- URLs must use `https://` (`http://` only for `localhost`, `127.0.0.1` or `[::1]`); a remote issuer's discovery names no endpoint on this machine, nor under `.localhost` or in 127.0.0.0/8.

### Shared logins

One `pulse auth login` serves every OAuth profile of the same origin that stores the same issuer
(or token endpoint), client id, audience and scopes, an engine's or a cluster's. A repository with
an engine per service needs one login, not one per profile.

- The origin is your config file, a file named by `--config` or `PULSE_CLI_CONFIG`, or the
  repository of a [project file](configuration.md#project-file), including all its worktrees.
  Separate clones and submodules are origins of their own.
- `auth login`, `status` and `logout` name the profiles a login serves; `logout` ends it for all.
- A login never serves another origin. Within its origin it goes wherever the profiles' URLs
  point: treat a project file like code.
- Run `auth logout` before you delete a repository whose login is still valid.

Client registration:

- **Keycloak**: a public client, Standard flow on, redirect URI `http://127.0.0.1/callback`, PKCE
  method `S256`. Users need `offline_access`. Keycloak ignores `audience`: add an Audience mapper.
- **Microsoft Entra ID**: a "Mobile and desktop applications" redirect URI
  `http://127.0.0.1/callback`, issuer `https://login.microsoftonline.com/<tenant-id>/v2.0`, and the
  API as a scope, e.g. `--oauth-scopes 'openid offline_access api://<app-id>/.default'`.
- **Auth0**: issuer `https://<tenant>.auth0.com/` with the trailing slash, the API identifier as
  `--oauth-audience`, redirect URI `http://127.0.0.1:8765/callback` with `--oauth-redirect-port 8765`.

## Bearer tokens

When you already get an access token elsewhere (SSO tooling, a CI secret, `az`, `gcloud`),
`--auth bearer` sends it as `Authorization: Bearer <token>`. No login, no refresh, no cache.

| Value | Flag                 | Environment       | Profile (`auth` object) / `config set` option         |
| ----- | -------------------- | ----------------- | ----------------------------------------------------- |
| type  | `--auth bearer`      | `PULSE_CLI_AUTH`  | `type: "bearer"` / `--auth bearer`                    |
| token | `--auth-token-stdin` | `PULSE_CLI_TOKEN` | `tokenEnv` (variable name) / `--auth-token-env <VAR>` |

```sh
# Microsoft Entra ID: a token for the API the engine's gateway expects
export PULSE_CLI_TOKEN=$(az account get-access-token --resource api://<engine-api-app-id> --query accessToken -o tsv)
pulse process-instance list
# Google Cloud
export PULSE_CLI_TOKEN=$(gcloud auth print-access-token)
# CI job: the profile stores only the variable name
pulse config set ci --url https://camunda.example.com/engine-rest --auth bearer --auth-token-env CI_ENGINE_TOKEN
```

- `PULSE_CLI_TOKEN` or `--auth-token-stdin` select `bearer` when no type is set. An explicit `basic`
  or `oauth` type wins: add `--auth bearer` or `PULSE_CLI_AUTH=bearer`.
- A JWT more than 30 s past its `exp` fails before any request with `TOKEN_EXPIRED` (exit 4). Fetch
  a new token, or use a [token command](#token-commands). Opaque tokens are sent as they are.
- `pulse auth status` shows the token's source and, for a JWT, its claims and expiry.

## Token commands

`PULSE_CLI_TOKEN_COMMAND` is a command line that prints a bearer token on the first line of its
stdout. The CLI runs it when it needs a token, which suits short-lived tokens such as a local
Keycloak dev realm. A repository sets it for agents in the `env` of its `.claude/settings.json`,
people in their shell or in direnv's `.envrc`.

```sh
export PULSE_CLI_TOKEN_COMMAND="$PWD/scripts/dev-token.sh"
pulse task list
```

- Token sources in order: `--auth-token-stdin`, `PULSE_CLI_TOKEN`, `PULSE_CLI_TOKEN_COMMAND`, then
  the profile's `tokenEnv` or `token`.
- It runs in the working directory with stdin closed and must print the token, not JSON (use e.g.
  `jq -r .access_token`); all reads under way at once share one run (`status` sends several). Use
  an absolute path or no path: a relative one runs the script of whatever directory the CLI runs in.
- A JWT is cached until due (like an OAuth token), also for later calls; an opaque token within its
  call until a 401. A 401 to a token at least 30 s old runs the command again and retries once.
- A failing command exits 4 with `LOGIN_FAILED` and the end of its stderr. `auth status` runs it
  and shows the claims, `auth logout` removes the cached token.

Only the environment sets a token command, never a profile or a
[project file](configuration.md#project-file): a project file cannot make the CLI run code.

## Other headers

Gateway headers such as API keys go into a profile's `--header`, `PULSE_CLI_HEADERS` or `-H` per
call, merged per name in that order. `Authorization` beside Basic auth, OAuth, a bearer token or
client credentials is a configuration error. A name with auth, cookie, credential, jwt, key, passwd, password, secret,
session or token marks a secret header, masked unless `--show-secrets`.

```sh
export PULSE_CLI_HEADERS='X-API-Key: k-7f3a...'
pulse config set prod --url https://camunda.example.com/engine-rest --header 'X-Tenant-Id: acme'
```

## Client credentials

An engine of the Camunda 7 REST API that accepts only bearer tokens (CIB seven, Operaton or
Camunda 7 as an OAuth2 resource server behind Microsoft Entra ID, say) and a
[Camunda 8 cluster](#camunda-8) take the token of an API client, the client credentials grant.

| Value            | Environment                                          | Profile (`auth` object)                             |
| ---------------- | ---------------------------------------------------- | --------------------------------------------------- |
| type             | `PULSE_CLI_AUTH`                                     | `type`: `clientCredentials`                         |
| token endpoint   | `PULSE_CLI_OAUTH_TOKEN_ENDPOINT`                     | `tokenEndpoint`                                     |
| client           | `PULSE_CLI_OAUTH_CLIENT_ID`                          | `clientId`                                          |
| secret           | `PULSE_CLI_OAUTH_CLIENT_SECRET`                      | `clientSecretEnv` (variable name) or `clientSecret` |
| audience, scopes | `PULSE_CLI_OAUTH_AUDIENCE`, `PULSE_CLI_OAUTH_SCOPES` | `audience`, `scopes` (none by default)              |

```text
pulse config set seven --url https://seven.example.com/engine-rest --flavor cibseven --auth clientCredentials --oauth-token-endpoint https://login.microsoftonline.com/<tenant>/oauth2/v2.0/token --oauth-client-id <client-id> --oauth-client-secret-env SEVEN_CLIENT_SECRET --oauth-scopes api://<app>/.default
pulse config set saas --url https://bru-2.api.camunda.io/<cluster-id>/v2 --flavor camunda8 --auth clientCredentials --oauth-token-endpoint https://login.cloud.camunda.io/oauth/token --oauth-client-id <client-id> --oauth-client-secret-env CAMUNDA_CLIENT_SECRET --oauth-audience zeebe.camunda.io
pulse ping --profile saas
```

- `pulse` asks the token endpoint (`https://` beyond `localhost`) with the client's id and secret
  in the form, as Pulse's MCP server does, and keeps the token in `~/.config/pulse-cli/tokens`
  (`client-<hash>.json`, mode `0600`) under a lock. Every run of the client sends it until shortly
  before it expires, so runs at once ask once: SaaS allows about one token request a second.
- A failed token request holds every run of the client: a refusal a minute, a 429 its
  `Retry-After` (else a minute, at most a day), no answer, a 5xx, a 408 or a 425 five seconds.
  Meanwhile a run fails the same way and asks nothing; after a 429, a 5xx, a 408, a 425 or no
  answer it sends a stored token that has not expired. The hold ends at its time, for another client, secret,
  audience or scopes, or with `pulse auth logout`.
- A refused client exits 4 (`UNAUTHORIZED`), a refused scope or grant 3, a 429, 408 or 425 8
  (`RETRY_LATER`), a 5xx 7, no answer 8.
- `pulse auth status` shows the client, the stored token's expiry and a hold, never the token, and
  exits as the next run would; `pulse auth logout` removes token and hold. `pulse auth login` is
  a person's.
- `--dry-run` shows the token request, the secret masked; `--verbose` traces it, the secret never
  shown, also with `--show-secrets`.
- Pulse's MCP server refuses a token over plain http beyond loopback; the CLI warns. The server
  takes client credentials on a cluster alone; Pulse for VS Code and Pulse for Orca on both.

## Camunda 8

A [Camunda 8 cluster](engines.md#camunda-8) takes none, Basic auth, a person's [OAuth](#oauth)
login, a bearer token from `PULSE_CLI_TOKEN`, a token command or `--auth-token-stdin` (a token of
your single sign-on, say), and [client credentials](#client-credentials).

A login needs a Self-Managed cluster with OIDC:

- Its identity provider gives the CLI a client, registered as for [OAuth](#oauth).
- The token carries an audience of the cluster's `camunda.security.authentication.oidc.audiences`;
  Keycloak needs an Audience mapper.
- The cluster takes the token as the user's: its client ID claim is one a person's token lacks (on
  Keycloak `client_id`, not `azp`). `prefer-username-claim`, which Camunda's guide for Entra ID
  sets, takes every token with a username as a user's, on Keycloak a service account's too.
- The user holds the authorizations of the reads. A user without them, or a token taken as a
  client's, gets empty lists, not an error.

Camunda 8 SaaS gives Pulse no client for a person's login: use client credentials there.
