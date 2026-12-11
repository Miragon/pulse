#!/usr/bin/env bash
set -euo pipefail

# Drift gate for the templates, templates/composed-server and
# templates/claude-artifact: builds the published libraries from THIS
# workspace, packs them into tarballs (pnpm pack rewrites workspace:* to real
# versions), points a throwaway copy of each template at the tarballs via pnpm
# overrides, and runs the template's full bar, then type-checks every program
# of the starter, its tests' too, under two stricter compiler flags. Catches
# "the template no longer compiles against the packages we are about to
# release" before the release train publishes to npm, and a file the bar writes
# that the template's own .gitignore misses. Runs a prebuilt module with its
# own HTML view through the starter's copy, then the Claude artifact's bar,
# whose tests hold its dist/ to the three files a page publishes, on its
# example, as a copy for another process, as a copy of its Camunda 8 variant
# and as a copy of its connector variant with every engine variant's source
# deleted. Run from anywhere; leaves the working tree untouched.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMPLATE="$ROOT/templates/composed-server"

# Every scratch directory goes when the script ends, green or red: each run
# installs two full starters, and left behind they fill a tmpfs's inodes.
SCRATCH=()
scratch_dir() {
  local dir
  dir="$(mktemp -d)"
  SCRATCH+=("$dir")
  REPLY="$dir"
}
trap 'rm -rf "${SCRATCH[@]}"' EXIT

scratch_dir
PACK_DIR="$REPLY"
scratch_dir
WORK="$REPLY/composed-server"

# The libraries a composed server builds on, from the workspace itself
# (scripts/workspace-packages.mjs: published to npm from packages/, the same
# predicate the release gate and the mirror workflow read): a package added,
# moved or made private changes this list through its manifest alone.
LIBRARIES="$(node "$ROOT/scripts/workspace-packages.mjs" libraries)"
PACKAGES=()
NAMES=()
while IFS=$'\t' read -r dir name; do
  PACKAGES+=("$dir")
  NAMES+=("$name")
done <<<"$LIBRARIES"
if ((${#PACKAGES[@]} == 0)); then
  echo "test-template: no library found under $ROOT/packages" >&2
  exit 1
fi

# The template's pins must equal the workspace's: the @miragon/pulse-* libraries
# (release-please bumps them via extra-files), react, react-dom, zod, lucide-react,
# @tanstack/react-query, prettier, prettier-plugin-tailwindcss and the
# @modelcontextprotocol/* packages (scripts/template-pins.mjs says why).
node "$ROOT/scripts/template-pins.mjs"

# Build what the tarballs ship (files: dist and src).
FILTERS=()
for name in "${NAMES[@]}"; do FILTERS+=("--filter" "$name"); done
pnpm --dir "$ROOT" exec turbo run build "${FILTERS[@]}"

for p in "${PACKAGES[@]}"; do
  base="$(basename "$p")"
  mkdir -p "$PACK_DIR/$base"
  (cd "$ROOT/$p" && pnpm pack --pack-destination "$PACK_DIR/$base" >/dev/null)
done

# What the tarballs ship: no tests, every entry, every relative import and every
# source a map names inside (scripts/pack-contents.mjs).
node "$ROOT/scripts/pack-contents.mjs" "$PACK_DIR"/*/*.tgz

rsync -a --exclude node_modules --exclude dist "$TEMPLATE/" "$WORK/"

# Overrides beat both the template's direct pins and the transitive
# @miragon/pulse-* ranges inside the packed packages.
library_overrides() {
  echo ""
  echo "overrides:"
  for i in "${!PACKAGES[@]}"; do
    base="$(basename "${PACKAGES[$i]}")"
    tgz=("$PACK_DIR/$base"/*.tgz)
    echo "  \"${NAMES[$i]}\": \"file:${tgz[0]}\""
  done
}
library_overrides >> "$WORK/pnpm-workspace.yaml"

# A starter repo has only the template's own .gitignore: the monorepo's root one
# hides generated files here that would dirty it. The copy (outside the
# monorepo) becomes a git repo of its own, its files staged before the bar; a
# file the bar leaves that is neither staged nor ignored fails below. The
# user's global excludes stay out, so a local run sees what CI sees.
git_work() { git -C "$WORK" -c core.excludesFile=/dev/null "$@"; }
git_work init -q
git_work add -A

cd "$WORK"
pnpm install --no-frozen-lockfile
pnpm build
pnpm typecheck
pnpm test

# A customer's stricter compiler flags check the customer's code alone: the server's UI program
# reads the engine module's ./widgets through the declarations its `types` names, never through
# the source its bundler compiles, which no flag of the starter's tsconfig may reach (a .ts file
# is no lib file, so skipLibCheck cannot skip it). Two common stricter flags, which every program
# of the starter holds, each tsconfig*.json of the server and of each module, its tests' too
# (owner decision 2026-12-10): a customer who turns them on finds the starter's code meeting them.
# Its tsconfigs leave them off, since they hold every line a customer writes later.
for config in server/tsconfig*.json modules/*/tsconfig*.json; do
  (cd "$(dirname "$config")" && pnpm exec tsc -p "$(basename "$config")" --noEmit \
    --noUncheckedIndexedAccess --exactOptionalPropertyTypes)
done

# The starter's own format check, after the bar so its output is in place: the
# copy lies outside the monorepo, so only the starter's .prettierrc.json and the
# Prettier and Tailwind plugin it installs reach its files. Each probe must then
# be flagged, or the check is an empty one: a semicolon (its config is read) and
# unsorted Tailwind classes (its plugin runs). The probe reads the check without
# colour: Prettier colours its `[warn]` prefix whenever CI is set, on a pipe too,
# and GitHub Actions sets CI.
pnpm format:check
format_probe() {
  printf '%s\n' "$2" >"$WORK/$1"
  local out
  out="$(NO_COLOR=1 pnpm format:check 2>&1 || true)"
  if ! grep -qxF "[warn] $1" <<<"$out"; then
    echo "test-template: the starter's pnpm format:check does not flag $1 ($3):" >&2
    echo "$out" >&2
    exit 1
  fi
  rm "$WORK/$1"
}
format_probe server/src/format-probe.ts "export const probe = 1;" "a semicolon"
format_probe server/src/format-probe.tsx 'export const probe = <i className="p-4 flex" />' \
  "Tailwind classes out of order"

# pnpm-lock.yaml is the one new file a starter repo commits (its Dockerfile
# installs with --frozen-lockfile).
LEFT="$(git_work ls-files --others --exclude-standard | grep -vx 'pnpm-lock.yaml' || true)"
if [[ -n "$LEFT" ]]; then
  echo "test-template: install, build, typecheck and test left files that templates/composed-server/.gitignore does not ignore, so a fresh starter repo shows them as changes:" >&2
  echo "$LEFT" >&2
  exit 1
fi

# The module author's path (the add-widget skill's "A finished HTML view"): a module built and
# packed on its own, its view one finished HTML document, installed into the starter copy from its
# tarball. After the starter's own bar, which ran without it: the bar runs again with the module
# composed, and prebuilt-module.test.ts adds what only this path shows: the built server boots,
# its document reaches the wire unchanged under its own CSP, the Vite bundle holds nothing of it.
FIXTURE="$ROOT/templates/fixtures/prebuilt-module"
scratch_dir
MODULE_WORK="$REPLY/prebuilt-module"
rsync -a --exclude node_modules --exclude dist --exclude starter "$FIXTURE/" "$MODULE_WORK/"
node "$ROOT/scripts/prebuilt-module.mjs" pin "$MODULE_WORK"
{
  echo 'packages: ["."]'
  library_overrides
} > "$MODULE_WORK/pnpm-workspace.yaml"
mkdir -p "$PACK_DIR/prebuilt-module"
(
  cd "$MODULE_WORK"
  pnpm install --no-frozen-lockfile
  pnpm run build
  pnpm pack --pack-destination "$PACK_DIR/prebuilt-module" >/dev/null
)
MODULE_TGZ=("$PACK_DIR/prebuilt-module"/*.tgz)

node "$ROOT/scripts/prebuilt-module.mjs" wire "$WORK" "${MODULE_TGZ[0]}"
cp "$FIXTURE/starter/prebuilt-module.test.ts" "$WORK/server/test/"
pnpm install --no-frozen-lockfile
pnpm build
pnpm typecheck
pnpm test

# The Claude artifact (templates/claude-artifact): a page, not a server, a single package with
# its own pnpm-workspace.yaml (packages: ["."]) and no overrides of its own, so the overrides
# append to it as to the starter's. Its bar needs no browser, no engine and no MCP server: the
# tests read the recorded fixtures, and `pnpm shot` (Playwright) stays out of it. Its `pnpm test`
# builds first (`vite build && vitest run`), and test/bundle.test.ts holds dist/ to exactly the
# three files a person publishes. The root's Prettier formats it in this repository; it ships no
# formatter of its own to check here.
ARTIFACT="$ROOT/templates/claude-artifact"
scratch_dir
ARTIFACT_WORK="$REPLY/claude-artifact"
rsync -a --exclude node_modules --exclude dist --exclude shots --exclude pnpm-lock.yaml \
  "$ARTIFACT/" "$ARTIFACT_WORK/"
library_overrides >> "$ARTIFACT_WORK/pnpm-workspace.yaml"
git_artifact() { git -C "$ARTIFACT_WORK" -c core.excludesFile=/dev/null "$@"; }
git_artifact init -q
git_artifact add -A
(
  cd "$ARTIFACT_WORK"
  pnpm install --no-frozen-lockfile
  pnpm typecheck
  pnpm test
)

# pnpm-lock.yaml is the one new file a copy commits, so the page it publishes builds from the
# packages its first install resolved: its .gitignore ignores the rest of what install, build and
# test write, and must not ignore the lockfile.
UNTRACKED="$(git_artifact ls-files --others --exclude-standard)"
if ! grep -qx 'pnpm-lock.yaml' <<<"$UNTRACKED"; then
  echo "test-template: templates/claude-artifact/.gitignore ignores pnpm-lock.yaml, which a copy commits" >&2
  exit 1
fi
LEFT="$(grep -vx 'pnpm-lock.yaml' <<<"$UNTRACKED" || true)"
if [[ -n "$LEFT" ]]; then
  echo "test-template: install, build, typecheck and test left files that templates/claude-artifact/.gitignore does not ignore, so a fresh copy shows them as changes:" >&2
  echo "$LEFT" >&2
  exit 1
fi

# A dashboard of another process, made as the README's "Your own process" makes one: its key
# (PAGE_KEY) and title set, its load recorded, the example's recording deleted, and the bar again,
# with no section edited. The recorder reads a load of the playground's assessCreditworthiness
# recorded against `pnpm play` (templates/fixtures/claude-artifact) in place of a server
# (`pnpm record -- --from`), so nothing of the template may hold the example's process; that load
# names its page by its process, as one made before the keys did, so a copy's older recording
# still records. When a read of the page or an answer of the server changes
# (scripts/artifact-tools.test.mjs says so), record it again as the template's own:
# `pnpm record -- --page assessCreditworthiness` in templates/claude-artifact against
# `pnpm play`, then move its fixtures/assessCreditworthiness.json to
# templates/fixtures/claude-artifact/.
OTHER="$ROOT/templates/fixtures/claude-artifact/assessCreditworthiness.json"
(
  cd "$ARTIFACT_WORK"
  node -e '
    const fs = require("node:fs")
    const set = (file, from, to) => {
      const text = fs.readFileSync(file, "utf8")
      if (!from.test(text)) throw new Error(`test-template: ${file} no longer matches ${from}`)
      fs.writeFileSync(file, text.replace(from, to))
    }
    set("src/page.config.ts", /PAGE_KEY = "[^"]*"/, "PAGE_KEY = \"assessCreditworthiness\"")
    set("src/page.html", /<title>[^<]*<\/title>/, "<title>Creditworthiness</title>")
  '
  pnpm record -- --from "$OTHER"
  rm fixtures/miraveloLeasing.json
  pnpm typecheck
  pnpm test
)

# The template's other variant, a process screen on a Camunda 8 cluster, made as the README's "On
# a Camunda 8 cluster" makes one: its variant, key and title set, its load recorded, every other
# recording deleted (the example process screen's too), and the bar again, with no section
# edited. The recorder reads a load of c8-core's world's pulse-dispatch recorded against a local
# cluster (templates/fixtures/claude-artifact) in place of a server; a page that calls the
# Camunda 7 tools fails here, and so does a section that holds the example's process. Recorded as
# the template's own, against `c8:up` and the MCP server with its camunda8 profile, with
# `VARIANT = "camunda8"`: `pnpm record -- --page pulse-dispatch`, then moved.
C8_OTHER="$ROOT/templates/fixtures/claude-artifact/pulse-dispatch.json"
(
  cd "$ARTIFACT_WORK"
  node -e '
    const fs = require("node:fs")
    const set = (file, from, to) => {
      const text = fs.readFileSync(file, "utf8")
      if (!from.test(text)) throw new Error(`test-template: ${file} no longer matches ${from}`)
      fs.writeFileSync(file, text.replace(from, to))
    }
    set("src/page.config.ts", /VARIANT: Variant = "[^"]*"/, "VARIANT: Variant = \"camunda8\"")
    set("src/page.config.ts", /PAGE_KEY = "[^"]*"/, "PAGE_KEY = \"pulse-dispatch\"")
    set("src/page.html", /<title>[^<]*<\/title>/, "<title>Dispatch</title>")
  '
  pnpm record -- --from "$C8_OTHER"
  rm fixtures/assessCreditworthiness.json fixtures/pulse-order.json
  pnpm typecheck
  pnpm test
)

# The template's third variant, a page of a server of your own, made as the README's "Your own
# connector" makes one, with every source, test and recording of the engine variants deleted: a
# copy that charts a read-only tool of a server that is not Pulse needs none of them, and builds,
# typechecks, tests and writes the three files of dist/ without them. Its recording is the
# example's, fixtures/first-line.json, of the example support desk (test/support-desk.ts), recorded
# once more from itself (`--from`), so the recorder runs without the engine sources too. A file of
# an engine variant this list misses still imports one deleted here, and fails the run.
(
  cd "$ARTIFACT_WORK"
  node -e '
    const fs = require("node:fs")
    const set = (file, from, to) => {
      const text = fs.readFileSync(file, "utf8")
      if (!from.test(text)) throw new Error(`test-template: ${file} no longer matches ${from}`)
      fs.writeFileSync(file, text.replace(from, to))
    }
    set("src/page.config.ts", /VARIANT: Variant = "[^"]*"/, "VARIANT: Variant = \"connector\"")
    set("src/page.config.ts", /PAGE_KEY = "[^"]*"/, "PAGE_KEY = \"first-line\"")
    set("src/page.config.ts", /CONNECTOR_NAME = "[^"]*"/, "CONNECTOR_NAME = \"Support desk\"")
    set("src/page.html", /<title>[^<]*<\/title>/, "<title>First-line support</title>")
  '
  rm -r src/app.tsx src/screen-app.tsx src/sections src/screen-sections src/messages.ts \
    src/data/process-dashboard.ts src/data/process-screen.ts src/data/recorded-reads.ts \
    test/app.test.tsx test/screen-app.test.tsx test/per-day.test.tsx test/messages.test.ts \
    test/process-dashboard.test.ts test/process-screen.test.ts test/settled-load.test.ts \
    test/fixtures-text.test.ts test/stand-in-viewer.ts fixtures/pulse-dispatch.json
  pnpm record -- --from fixtures/first-line.json
  pnpm typecheck
  pnpm test
  DIST="$(ls dist | tr '\n' ' ')"
  if [[ "$DIST" != "app.js index.html pulse-ui.css " ]]; then
    echo "test-template: the connector copy's dist/ holds $DIST, not the three files a page publishes" >&2
    exit 1
  fi
)

echo "test-template: OK"
