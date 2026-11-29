# CLAUDE.md (apps/orca)

Guidance for agents working on Pulse for Orca: the Orca plugin `pulse-cockpit`
(`@miragon/pulse-orca`), the runtime view of Pulse for VS Code inside Orca. It is an interface
app of the Pulse monorepo and the second editor host of the runtime view
(`packages/core/runtime-view`) and the adapters (`packages/connectors/c7/c7-adapter`,
`packages/connectors/c8/c8-adapter`).
The repository's package rules hold here (the root `CLAUDE.md`), and so do the rules of
`apps/vscode/CLAUDE.md` for everything both hosts share (the house rules, the ADRs in
`apps/vscode/docs/adr/`); this file adds what is Orca's.

## Commands

The commands and what `test:orca` and `test:kit` need: [CONTRIBUTING.md](CONTRIBUTING.md#development).

`apps/orca/scripts/orca.mjs` runs the Orca CLI of the installed app (`/Applications/Orca.app`), or of the
release whose resources folder `ORCA_RESOURCES` names: CI extracts the pinned Orca .deb and runs
its CLI on plain Node. `types/` holds Orca's plugin typings as `orca plugin types` writes them for
that release; bump them together with `ORCA_VERSION` and `ORCA_DEB_SHA256` in
`.github/workflows/ci.yml` and `.github/workflows/publish-orca-plugin.yml`. The kit tests
(`test/kit/*.orca.test.ts`, `vitest.kit.config.ts`) resolve `orca` and `orca/testing` to that
release's own runtime files, so a panel test draws with Orca's components and a worker test
answers through Orca's mock host, which refuses what Orca refuses. `test:smoke` approves the
fingerprint of the plugin it just built, the developer's own folder, and needs the sandbox up.

To try the plugin in Orca, against the sandbox engines of the VS Code extension
(`pnpm --fail-if-no-match --filter pulse-cockpit run sandbox:up`):

```sh
O=/Applications/Orca.app/Contents/Resources/bin/orca
$O plugin dev load apps/orca/dist                 # prints the approval command with its fingerprint
$O plugin dev load apps/orca/dist --approve <fingerprint>
$O plugin dev request apps/orca/dist engines.setProjectFile \
  --data "{\"path\":\"$PWD/apps/vscode/sandbox/.pulse.json\"}"
$O plugin open local.pulse-cockpit
```

After a rebuild, `$O plugin dev reload apps/orca/dist` remounts open tabs; tabs and the panel
reconnect after `$O plugin restart local.pulse-cockpit`.

## Product shots

The cover and the screenshots in `apps/orca/images/` are the plugin's page in Orca's directory
(`cover`, `screenshots` in `orca-plugin.json`) and the pictures of `README.md`. The skill
`miragon-brand:product-shots` makes them from `.miragon/product-shots.yaml`: Orca in a Linux
container, the demo workspace `apps/orca/demo/` (a project file, a model and the tabs it opens) against the
sandbox's shop-dev, reached as `dev.shop.example`. With the sandbox up and the plugin built, from
the repository root:

```sh
podman run --rm --init -v "$PWD":/work -w /work -v "$PLUGIN":/plugin:ro \
  -v orca-cache:/orca-cache -e ORCA_CACHE=/orca-cache -e ORCA_VERSION=1.4.252 \
  --add-host dev.shop.example:host-gateway mcr.microsoft.com/playwright:v1.56.1-noble \
  bash -c 'npm i --silent --prefix /tmp/pw playwright-core@1.56.1 &&
    PLAYWRIGHT_CORE=/tmp/pw/node_modules/playwright-core xvfb-run -a -s "-screen 0 1920x1200x24" \
    node /plugin/skills/product-shots/scripts/listing.mjs --product pulse-orca'
```

`$PLUGIN` is the `miragon-brand` plugin folder. Make them again after a visible change of the
tabs or the panel and after an update of the skill (the version the config names), and copy the two light
screenshots to `docs/assets/orca/`. The released skill (1.32.0) still ignores the config's `files`
and `panel` (a patch on Miragon/corporate-identity#78): without it the demo folder has no project
file and the panel stays closed, so a local copy of the plugin copies those files into the demo
folder and opens the panel (`orca plugin open <key>`) before the window shots. The run leaves
root-owned core files in the repository root and `apps/orca/dist/.orca`: remove both.

## Where code goes

| You want to…                                                 | Put it in                                                                      | Never                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------ | ---------------------------------------------- |
| Anything both editor hosts show or decide                    | the runtime view or the adapter (`apps/vscode/CLAUDE.md`, "Where code goes")   | a copy here                                    |
| Wire the runtime view into Orca (requests, events, settings) | `apps/orca/src/worker`                                                         | business rules, the panel runtime `orca`       |
| The Pulse panel (engines tree, prompts, login, boards)       | `apps/orca/src/panel`, Orca's components                                       | `orca/worker`, the runtime view's code         |
| The frames of the custom editors (views, boards)             | `apps/orca/src/editor` (`bridge.ts` posts the webview's intents to the worker) | logic: the frame holds the webview bundle only |
| A message between the worker, the panel and the frames       | `apps/orca/src/protocol.ts` (`PluginRequests`, `PluginPanelEvents`)            | an untyped request name                        |
| A contribution (command, setting, editor, capability)        | `apps/orca/orca-plugin.json`                                                   | a capability the plugin does not use           |
| The engines and the model reader                             | `apps/orca/src/worker/composition-root.ts`, the one place that knows them      | an adapter import anywhere else                |

The dependency rules are closed-world (`apps/orca/.dependency-cruiser.cjs`):
`pnpm lint:architecture:orca` says where an import belongs, and each named rule why it forbids its
edge (no dialect's core, `plugin-is-dialect-neutral`; the transport only through the adapters'
wires, the repository's `http-consumers`).

The frames show the runtime view's webview (D9, `apps/vscode/docs/adr/ui-foundation.md`) in
Orca's readable build (`apps/orca/scripts/build.mjs` over the webview's build options of a build
that ships, the runtime view's README). The frames' bridge (`apps/orca/src/editor/bridge.ts`) sets
`data-cd-theme` and never `data-cd-kontrast` (why: D9's point 3 in
`apps/vscode/docs/adr/ui-foundation.md`).

The project file `.pulse.json` and the CLI's user config are read by the host kit's rules, which
Pulse for VS Code runs too (`apps/vscode/docs/adr/architecture.md`: `TargetsParser`, `TargetMerge`,
the former name, logins keyed by the file a profile comes from). Only the composition root finds
the user config, from the worker's environment, home folder and platform
(`CompositionRoot.userConfig`), and `UserConfigWatch` follows it; the worker's unit tests point it
at a folder of each test's own, and the unit tests, the kit tests and `orca plugin check` (through
`apps/orca/scripts/orca.mjs`) read a temporary config home with `PULSE_CLI_CONFIG` blank
(`apps/orca/test/architecture/user-config-isolation.test.ts`). With `PULSE_CLI_CONFIG` set, the
registry lists no project file (the settings beside it still classify the engines), the panel names
the variable's file as the source and the gear opens that file. `test:smoke` runs in your own Orca,
whose environment it cannot set, so it stops when your CLI config at the default location names a
profile of the sandbox.

## Rules

- The house rules of the editor hosts hold here (`apps/vscode/CLAUDE.md`, Rules): no comments,
  classes, the budgets, strict TypeScript, English UI text in sentence case, ratchets one way.
- The plugin's own texts (worker, panel, editor frames) and its manifest run the extension's
  brand gates and promise scan (`apps/orca/test/architecture/brand-gates.test.ts`;
  `apps/orca/test/architecture/support/promise-words.ts`, a copy it holds word for word to the
  extension's, whose file `apps/orca/turbo.json` names as an input of the tests).
- Writes follow the extension's policy (`WritePolicy`, `ConfirmationPolicy` and the confirmation
  and audit rules of `WriteConfirmations`, all of the host kit; `worker/write-dialogs.ts` only
  shows them as prompt cards). A confirmation waits in the Pulse panel and only a request from the panel
  (`PanelCaller { surface: "panel", contributionId: "engines" }`, set by Orca) settles it; a tab's
  request is refused and logged. A card leaves the panel once its view closes or is rebound
  (`Prompts.ask`'s withdrawal, from the host kit's `AskingPanel`). Every answer lands in the write
  audit (`orca plugin logs`), a dropped one as `answer=dropped`.
- A frame never holds authority: it posts the webview's intents, and what it does itself (open a
  URL, copy) comes back from the worker as an action within the user's gesture.
- A request a frame or the panel holds open (a watch) answers within Orca's request timeout and
  ends when Orca aborts it: Orca has no close event, and `orca plugin check` waits for every
  request in flight.
- Commit messages are Conventional Commits with the scope `orca`. The catalog's release notes
  take the changelog lines of the scopes `orca`, `runtime-view`, `c7-adapter`, `c7-core`,
  `c8-adapter` and `c8-core` (`apps/orca/scripts/release-notes.mjs`).
- A release publishes `dist` into `Miragon/orca-plugins` as `plugins/pulse-cockpit`, listed as
  `miragon.pulse-cockpit` (`.github/workflows/publish-orca-plugin.yml`; while it is off,
  [CONTRIBUTING.md](CONTRIBUTING.md#release)). The id is that repository's `sources.json` entry
  and every installation's key: a new id is a new plugin.
- `engines.orca` in the manifest names the Orca release CI pins, the oldest one tested.
- The plugin folder ships `LICENSE` and `THIRD_PARTY_LICENSES.txt` (the root's Contracts;
  `PLUGIN_FILES` of `apps/orca/scripts/build.mjs`, and the release's folder check in
  `.github/workflows/publish-orca-plugin.yml` names both), read from the metafiles of the four
  builds (`pluginBuilds`: the worker, the panel, the frames' bridge and the webview) and from what
  the webview's Tailwind step inlines (`inlinedStylesheets`).
  `apps/orca/test/third-party-licenses.test.ts` fails while it misses a work or lists one the
  bundles hold no more: a bump of a bundled package runs
  `pnpm --fail-if-no-match --filter @miragon/pulse-orca third-party-licenses` in its pull request.
