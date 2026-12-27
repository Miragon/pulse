# Unattended agents

An agent that runs on a schedule, with no person beside it, gets a Pulse server of its own, which
signs in to the engine as a user of its own. That user's rights say which processes the agent
reaches and what it may write there. This is enough to run it. A gateway in front is optional and
narrows the agent down further.

| Limit                                   | Who sets it                                                    |
| --------------------------------------- | -------------------------------------------------------------- |
| Which agent may call                    | Your identity provider and the server's list of clients        |
| Which processes, and which writes there | The engine, by the rights of the server's user                 |
| Which tools and variables, how often    | An [agent gateway](#with-an-agent-gateway), where you want one |

Nobody checks why an incident happened, since a retry names its id alone: that belongs in the
agent's instructions.

## The engine user

Give this server an engine user of its own (`ENGINE_USERNAME`,
[Operations](operations.md#environment-variables)). Camunda 7, CIB seven and Operaton check rights
only with authorization on (`camunda.bpm.authorization.enabled`, on Operaton
`operaton.bpm.authorization.enabled`) and REST authentication, where CIB seven Run's default
`pseudo` checks nobody: set `camunda.bpm.run.auth.authentication` to `basic`. Grant the user each
process by its key:

```bash
curl -u admin:… -H 'content-type: application/json' https://engine.example.com/engine-rest/authorization/create -d '{
  "type": 1, "userId": "pulseagent", "resourceType": 6, "resourceId": "payment",
  "permissions": ["READ", "READ_INSTANCE", "RETRY_JOB", "UPDATE_INSTANCE_VARIABLE"] }'
```

- A user's id holds letters and digits only, unless the engine is configured otherwise.
- The retry of an external task needs `UPDATE_INSTANCE`, which also covers correlating messages and
  resolving incidents.
- A failed job of a batch belongs to no process, so every user sees it and can retry it.
- What the user may not read is missing from lists and counts, and a write to it answers that the
  incident is not open or the instance not running.

A Camunda 8 client gets its [permissions](camunda8.md#one-client-per-server) per process id instead
of `*`.

## The server

The agent signs in with client credentials, as a client of its own whose tokens carry
`<MCP_URL>/mcp` in `aud` ([Keycloak's audience mapper](identity-providers.md#keycloak)). Use the
generic variables for Keycloak too, since `MCP_OAUTH_KEYCLOAK_*` accept people only:

```bash
MCP_URL=https://agents.example.com
MCP_OAUTH_OIDC_ISSUER=https://sso.example.com/realms/ops
MCP_OAUTH_OIDC_CLIENT_IDS=nightly-agent
```

The agent may call every tool of the server's [toolset](reference.md#toolsets), and the engine
refuses what the user has no right to. An agent that only reads gets
`MCP_ACTIVE_MODULES=engine:read-only`. The server's log names the agent in the line of each write.

## With an agent gateway

A gateway adds what the engine cannot say: which tools the agent sees, which variables it changes,
to which values and how often. This is the configuration for
[agentgateway](https://agentgateway.dev). Let only the gateway reach the server, whose tools the
agent's token opens without these limits, and name the host it calls the server by in
`MCP_ALLOWED_HOSTS` (`pulse`).

```yaml
frontendPolicies:
  accessLog:
    add:
      client: jwt.azp
      incident: mcp.tool.arguments.incidentId
      variable: mcp.tool.arguments.variableName
mcp:
  port: 3000
  targets:
    - name: pulse
      mcp: { host: "http://pulse:8400/mcp" }
  policies:
    mcpAuthentication:
      issuer: https://sso.example.com/realms/ops
      audiences: ["https://agents.example.com/mcp"]
      provider: { keycloak: {} }
      resourceMetadata: { resource: "https://agents.example.com/mcp" }
    backendAuth: { passthrough: {} } # the server checks the token too
    mcpAuthorization:
      rules:
        - >-
          jwt.azp == "nightly-agent" && mcp.tool.name in [
          "engine_status", "engine_list_incidents", "engine_get_process_instance_variables",
          "engine_retry_incident", "engine_change_variable"]
    mcpGuardrails:
      processors:
        - kind: expression
          methods: { "tools/call": request }
          condition: >-
            mcp.params.name == "engine_change_variable" &&
            !(mcp.params.arguments.variableName in ["countryCode"])
          reject: This agent may change the variable countryCode only.
    localRateLimit:
      - { maxTokens: 60, tokensPerFill: 60, fillInterval: 60s }
```

Set `SESSION_KEY` (`openssl rand -hex 32`), put TLS in front, and keep the gateway up to date. The
rule on a variable's name can check its value (`valueJson`) too.

The gateway starts even with a mistake that opens it: without a rule every tool is allowed, and a
mistyped method never runs its check. So test with real calls: without a token, a tool off the list,
another variable, an incident of another process.

## Microsoft Entra ID

The server takes no Entra ID token of an application yet, so such an agent needs the gateway, which
alone checks the token (`provider: { entra: {} }`, the tenant's `/v2.0` issuer, the API's client id
in `audiences`, v2 tokens as for [people](identity-providers.md#microsoft-entra-id), no
`backendAuth`). The server runs without `MCP_OAUTH_*`, with `MCP_ACTIVE_MODULES=engine:operations`
and `MCP_ALLOW_UNAUTHENTICATED_WRITES=true`, where only the gateway reaches it. Its audit line then
names no caller, and a Camunda 8 cluster stays read-only. This has not run on a real tenant yet.

Checked with Keycloak 26.8, CIB seven 3.0, Operaton 2.1 and agentgateway 1.8.1, not with Camunda 8.
