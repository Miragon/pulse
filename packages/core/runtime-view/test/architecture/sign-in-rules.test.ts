import { afterAll, describe, expect, test } from "vitest"
import { PlantedTree } from "./support/planted-tree.js"

const PACKAGE = "packages/core/runtime-view"
const OAUTH_IMPORT =
  "import { refreshingTokens } from '@miragon/pulse-http/oauth';\nexport const tokens = refreshingTokens;\n"
const HTTP_IMPORT =
  "import type { Platform } from '@miragon/pulse-http';\nexport type P = Platform;\n"

const PLANTED: Readonly<Record<string, string>> = {
  "src/host-kit/connections/sign-in/renews.ts": OAUTH_IMPORT,
  "src/host-kit/connections/sign-in/platform.ts": HTTP_IMPORT,
  "src/host-kit/connections/sign-in/reads-cases.ts":
    "import { TRANSPORT_CASES } from '@miragon/pulse-http/testing';\nexport const cases = TRANSPORT_CASES;\n",
  "src/host-kit/connections/renews.ts": OAUTH_IMPORT,
  "src/core/sends.ts": HTTP_IMPORT,
  "src/webview/renews.ts": OAUTH_IMPORT,
  "test/host-kit/signs-in.test.ts":
    "import { recordingFetch } from '@miragon/pulse-http/testing';\nexport const fetch = recordingFetch;\n",
  "package.json":
    '{ "name": "@miragon/pulse-runtime-view", "private": true, "dependencies": { "@miragon/pulse-http": "workspace:*" } }\n',
}

const tree = new PlantedTree(PACKAGE, PLANTED)

afterAll(() => {
  tree.dispose()
})

describe("the transport in the runtime view", () => {
  test(
    "reaches the host kit's sign-in alone, by its main entry and ./oauth",
    { timeout: 60_000 },
    () => {
      const at = (path: string): string => `${PACKAGE}/${path}`
      const http = at("node_modules/@miragon/pulse-http/dist/index.d.ts")
      const oauth = at("node_modules/@miragon/pulse-http/dist/oauth/index.d.ts")
      const testing = at("node_modules/@miragon/pulse-http/dist/testing/index.d.ts")
      expect([...tree.violations()].sort()).toEqual(
        [
          `not-in-allowed: ${at("src/core/sends.ts")} -> ${http}`,
          `not-in-allowed: ${at("src/host-kit/connections/renews.ts")} -> ${oauth}`,
          `not-in-allowed: ${at("src/host-kit/connections/sign-in/reads-cases.ts")} -> ${testing}`,
          `not-in-allowed: ${at("src/webview/renews.ts")} -> ${oauth}`,
        ].sort(),
      )
    },
  )
})
