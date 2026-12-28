# Developing Pulse for Orca

How the plugin is built, tested and released. Using it is on the
[docs site](https://miragon.github.io/pulse/orca/). Rules for contributors and coding agents,
where code goes and how to try the plugin against the sandbox engines: [AGENTS.md](AGENTS.md).

## Architecture

The plugin is the second editor host of the runtime view (`packages/core/runtime-view`) and the C7
and C8 adapters (`packages/connectors/c7/c7-adapter`, `packages/connectors/c8/c8-adapter`), next to
Pulse for VS Code. A trusted worker (`src/worker`) composes them, the Pulse panel (`src/panel`) is
built from Orca's components, and the webview runs in isolated custom-editor frames (`src/editor`).
What Orca does not offer yet:
[the architecture page](https://miragon.github.io/pulse/orca/architecture).

## Development

Run these from the repository root; the repository's bar (`pnpm check`) covers the plugin too.

| Command                                                      | What it does                                                                     |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `pnpm --filter @miragon/pulse-orca run build`                | the plugin folder `apps/orca/dist`, as Orca loads it                             |
| `pnpm --filter @miragon/pulse-orca test`                     | the worker against a fake Orca, with the coverage floors                         |
| `pnpm --filter @miragon/pulse-orca run typecheck`            | the app, then the worker and the frames with their own globals                   |
| `pnpm --filter @miragon/pulse-orca run lint`                 | ESLint with the house rules of the editor hosts                                  |
| `pnpm --filter @miragon/pulse-orca run test:orca`            | the typings against this Orca, then `orca plugin validate` and `check` on `dist` |
| `pnpm --filter @miragon/pulse-orca run test:kit`             | the panel and the worker on Orca's own test kit (`orca/testing`)                 |
| `pnpm --filter @miragon/pulse-orca run test:smoke`           | build, load into the running Orca, read the sandbox engines, open a view         |
| `pnpm --filter @miragon/pulse-orca run third-party-licenses` | writes `THIRD_PARTY_LICENSES.txt` again, after a bump of a bundled package       |
| `pnpm lint:architecture:orca`                                | the closed-world dependency rules                                                |

`test:orca` and `test:kit` need an installed Orca, or `ORCA_RESOURCES` naming the resources
folder of a release (CI extracts the pinned `.deb`); how they run, how to try the plugin in your
Orca and the product shots: [AGENTS.md](AGENTS.md#commands).

## Release

The plugin rides Pulse's release train: release-please bumps `apps/orca/package.json` and
`apps/orca/orca-plugin.json` with every Pulse release, and once someone approves the `release`
environment, `.github/workflows/publish-orca-plugin.yml` builds the plugin folder without
credentials and checks it.

Publishing it into [Miragon/orca-plugins](https://github.com/Miragon/orca-plugins), whose catalog
Orca reads, is off for now (`publish: false` in `.github/workflows/release-please.yml`), until that
repository lists `pulse-cockpit` in its `sources.json`. Once it is on, a job with a token of the
release-please app for that repository alone puts the folder into `plugins/pulse-cockpit` and lists
it in the catalog, both through pull requests. What every channel shares:
[the repository's AGENTS.md](../../AGENTS.md#releases).
