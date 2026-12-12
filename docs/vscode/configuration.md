# Configuration

## Engines

Pulse reads your engines as profiles of the [Pulse CLI](../cli/configuration.md), so the extension
and the CLI see the same engines. They live in two files:

| File                                               | Holds                       | Read by                                                  |
| -------------------------------------------------- | --------------------------- | -------------------------------------------------------- |
| `.pulse.json` in your workspace, the project file  | the engines of a repository | your team, through the repository                        |
| `~/.config/pulse-cli/config.json`, your CLI config | your own engines            | every VS Code window, Pulse for Orca and the CLI for you |

```json
{
  "profiles": {
    "dev": {
      "url": "https://dev.example.com/engine-rest",
      "flavor": "operaton",
      "auth": { "type": "basic" },
      "cockpitUrl": "https://dev.example.com/operaton/app/cockpit/default/"
    }
  }
}
```

Pulse reads `url`, `flavor` (`camunda7`, `cibseven` or `operaton`, `camunda7` when absent, or
[`camunda8`](./camunda8.md)), `engine` (the default engine only), `auth.type` (`none`, `basic`,
`clientCredentials` and, beyond Camunda 8 [SaaS](./camunda8.md#signing-in-as-a-person), `oauth`;
without a type a `username` means `basic`), `cockpitUrl` and `readOnly` (no writes from
Pulse either), by the rules of the CLI and the MCP server: one profile format,
`@miragon/pulse-profile`. URLs lose trailing slashes. Pulse
reads profile by profile: a profile that sets `headers`, uses a key or value the format refuses, the
auth type `bearer` or `passthrough`, lacks its `url` (Pulse reads no `PULSE_CLI_*` variable but
`PULSE_CLI_CONFIG`) or, in a project file, names a credential (a password, a token or the variable
that holds one) shows up as a problem in the Engines view instead of connecting, and the problem
says what to change: never one that breaks a profile for the CLI or the MCP server, nor, as with
signing in and _Set Credentials…_, a login Pulse refuses over plain http beyond this machine; the
file's other profiles still list engines. A profile with `oauth` (an `issuer`, or both endpoints,
and a `clientId`) signs you in from Pulse: _Pulse: Sign In…_, or _Set Credentials…_ on such an
engine, opens the login page in your browser and takes its answer on
`http://127.0.0.1:<port>/callback` (`redirectPort`, else any free port), as `pulse auth login` does.
Pulse signs in as a public client with PKCE, keeps the tokens in VS Code's secret storage apart from
the CLI's, renews them before they expire, and _Pulse: Sign Out…_ ends the sign-in. A sign-in holds
for the engine it was made for: once `url` names another host, Pulse asks you to check the change
and sign in again. A signed-in person may write beyond this machine, as with Basic auth. Pulse
applies `timeout` to each call and reads `environment` (below), not `output`, yet a value of
`output` the format refuses is a problem too.

Your CLI config sits where the CLI looks for it (`$XDG_CONFIG_HOME/pulse-cli/` for an absolute
`XDG_CONFIG_HOME`, `%APPDATA%\pulse-cli\` on Windows); a remote window (SSH, WSL, Dev Container)
reads the remote machine's. Pulse lists the profiles of every `.pulse.json` first, the first file
winning a name, then those of your CLI config, whose profile wins a name clash as a whole, as in the
CLI, even one Pulse can't use. With `PULSE_CLI_CONFIG` set, Pulse reads only the file it names by
its full path, like the CLI, and the Engines view says so. Without any profile it lists one engine
on `localhost:8080`. A file Pulse can't read, a missing file `PULSE_CLI_CONFIG` names, or a folder
that holds the project file only under its former name, `.pulse-cli.json`, shows as a problem and
lists no engine, not even that one. The CLI up to 0.27 refuses a whole file with a `camunda8`
profile, up to 0.36 that profile, and a newer one reads its cluster with `pulse ping` and
`pulse status` alone.

_Pulse: Add Engine…_ (the `+` of the Engines view) adds a [Camunda 8](./camunda8.md#a-profile)
cluster to `.pulse.json` step by step, and for the Camunda 7 family opens _Pulse: Configure Engines_
(the gear): with a folder open the file you pick, this project's or your CLI config; without one
your CLI config, created readable by you only (mode `0600`) with a profile to fill in. _Pulse: Set
Credentials…_ asks for a login (a username and password, or a client's ID and secret) and keeps it
in VS Code's secret storage, per profile and file; Pulse reads no credential of your CLI config.

## Settings

| Setting              | Values                                                                       | Default                                                                    |
| -------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `pulse.environments` | per profile: `local`, `test`, `production`                                   | loopback hosts are `local`, unless the profile names another `environment` |
| `pulse.writes`       | `localOnly`, `enabled`, `disabled`                                           | `localOnly`                                                                |
| `pulse.liveUpdates`  | per environment (`local`, `test`, `production`, `unclassified`): `on`, `off` | local and test on                                                          |

Production engines show in red, and only by configuration:
`"pulse.environments": { "prod-eu": "production" }`, or `environment` `production` in the profile,
which only raises, like a workspace value: `test` makes an engine on this machine test, any other
id but `local` (`prod-eu`) unclassified, never local. `pulse.writes` and `pulse.liveUpdates` count
only in your user settings: a workspace or a dev container cannot turn them on. With `enabled`,
production and unclassified engines ask you to type their host before a write.

Open views read the engine again while they are visible and VS Code has focus: local engines every
5–30 s, test engines every 15–60 s, production and unclassified every 30–120 s once you turn them
on. They pause after 15 minutes without activity and keep what you set when the engines reload.

## Open in Cockpit

With `cockpitUrl`, the definition and instance panels get an _Open in Cockpit_ button. Pulse
never guesses this URL. It must be an `http` or `https` URL without credentials:

| Engine                                   | `cockpitUrl`                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------- |
| Camunda 7, Operaton, CIB seven (Cockpit) | ends in `/app/cockpit/<engine name>/`                                              |
| CIB seven webclient                      | ends in `/webapp/`                                                                 |
| Camunda 8 (_Open in Operate_)            | ends in `/operate`, on SaaS `https://<region>.api.camunda.io/<cluster id>/operate` |

## Proxy and certificates

Pulse calls the engine's REST API from the extension host with VS Code's network settings
(`http.proxy`, `http.systemCertificates`, `http.proxyStrictSSL`), through `@miragon/pulse-http`,
the transport the CLI and the MCP server send through too. It never follows a redirect, reads at
most 64 MiB of an answer, gives up on a call after the profile's `timeout` (60 s without one) and
shows a password, client secret or token the engine echoes in an error as `***` (four characters or
more). A certificate VS Code does not trust and a host name that does not resolve each say so, with
what to check.
