import path from "node:path"
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { createApp, type AppDeps } from "../src/app.js"
import { MODULES } from "../src/setup.js"
import {
  ACCESS_DENIED_ENGINE,
  BOARD_HOST_ENV,
  BROKEN_ENGINE,
  C8_CONTROL_ENV,
  C8_ENGINE,
  C8_OPERATE,
  C8_UNBOARDED_ENGINE,
  C8_WRITABLE_ENGINE,
  C8_WRITES_ADMIN_HOST_ENV,
  C8_WRITES_CONTROL_ENV,
  C8_WRITES_HOST_ENV,
  CAMUNDA8_HOST_ENV,
  ENGINE_CONTROL_ENV,
  HEALTHY_ENGINE,
  KIT_VIEW_HOST_ENV,
  LOGIN_REFUSED_ENGINE,
  ONE_ENGINE_BOARD_HOST_ENV,
  OWN_VIEW_HOST_ENV,
  REALISTIC_ENGINE,
  REALISTIC_HOST_ENV,
  C8_ALONE_REFUSED_HOST_ENV,
  REFUSED_C8_ENGINE,
  REFUSED_C8_HOST_ENV,
  REFUSED_ENGINE,
  REFUSED_HOST_ENV,
} from "./engines.js"
import { NO_TASK_GRANT_CLIENT, startC8HostEngine } from "./c8-engine.js"
import { startHostBackend, type HostBackend } from "./host-backend.js"
import { buildKitViewDocument } from "./kit-view-document.js"
import { kitViewServer } from "./kit-view-server.js"
import { ownViewModule } from "./own-view-module.js"
import { connectPlainServer } from "./plain-server.js"
import { startStubEngine } from "./stub-engine.js"
import { startRealm } from "../test/realm.js"

/** The public URL of the signed-in deployment: its tokens' audience is its `/mcp`. */
const SIGNED_IN_URL = "http://localhost"

interface Deployment {
  host: HostBackend
  close(): Promise<void>
}

/**
 * One composition root (`createApp`, i.e. what `src/index.ts` runs) on
 * `env`, with the host's server side in front of it, its client signed in where `authorization`
 * names a bearer token.
 */
async function deploy(
  env: Record<string, string>,
  deps?: AppDeps,
  authorization?: string,
): Promise<Deployment> {
  const composed = await createApp(env, deps)
  const running = await composed.listen({ port: 0, host: "127.0.0.1", drainTimeoutMs: 1000 })
  const client = new Client({ name: "host-sim", version: "1.0.0" })
  const requestInit = authorization === undefined ? {} : { headers: { authorization } }
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${running.port}/mcp`), {
      requestInit,
    }),
  )
  const host = await startHostBackend(client)
  return {
    host,
    close: async () => {
      await host.close()
      await client.close()
      await running.shutdown()
    },
  }
}

/**
 * Boots the system under test once per run: the REAL composition root
 * (`createApp`, i.e. what `src/index.ts` runs: plugins, view resources, the
 * HTTP edge) serving the BUILT widget bundle (`dist/mcp-app.{js,css}`, from
 * `build:ui`), against a stub engine, plus the host's server side in front of
 * it. Everything listens on ephemeral loopback ports: parallel runs in other
 * checkouts can never collide or be reused by accident. The workers find the
 * host page via `HOST_SIM_URL`, the write-capable deployment via
 * `HOST_SIM_OPERATIONS_URL`, the admin one via `HOST_SIM_ADMIN_URL`, the realistic engine's
 * deployment via `HOST_SIM_REALISTIC_URL`, the one with a refused profile and refused logins via
 * `HOST_SIM_REFUSED_URL`, the two with a refused profile of the other dialect via
 * `HOST_SIM_REFUSED_C8_URL` and `HOST_SIM_C8_ALONE_REFUSED_URL`, the
 * one with a module's own view via
 * `HOST_SIM_OWN_VIEW_URL`, a server that is not Pulse's with a view on the kit via
 * `HOST_SIM_KIT_VIEW_URL`, the one with board files via `HOST_SIM_BOARD_URL`, the one with one
 * engine and a board via `HOST_SIM_ONE_ENGINE_BOARD_URL` and the stub engine's
 * scenario control via
 * `HOST_SIM_ENGINE_URL`, and the Camunda 8 deployment via `HOST_SIM_CAMUNDA8_URL` and its
 * cluster's control via `HOST_SIM_C8_ENGINE_URL` (all inherited from this process). The web app's
 * page on this server runs in a suite of its own (`web/`, test:web).
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const engine = await startStubEngine()
  const c8 = await startC8HostEngine()
  const engines = {
    ENGINES_JSON: JSON.stringify({
      profiles: {
        [HEALTHY_ENGINE]: { url: engine.baseUrl },
        [BROKEN_ENGINE]: { url: engine.brokenBaseUrl },
      },
    }),
  }
  // The default deployment (no OAuth, so the engine module runs read-only) is the
  // widest audience a view has to work for.
  const readOnly = await deploy(engines)
  // A gateway-fronted deployment naming its toolset and saying yes to writes without OAuth: the
  // widget writes are offered (write-refresh.spec.ts, form-writes.spec.ts).
  const gateway = { ...engines, MCP_ALLOW_UNAUTHENTICATED_WRITES: "true" }
  const operations = await deploy({ ...gateway, MCP_ACTIVE_MODULES: "engine:operations" })
  // The admin surface (destructive-writes.spec.ts, #842 S7): the cockpit's cancel answers its
  // plan first, and the view sends the plan's token once the person confirmed.
  const admin = await deploy({ ...gateway, MCP_ACTIVE_MODULES: "engine:admin" })
  // Real-sized data on its own deployment (inline-fit.spec.ts), so the other
  // scenarios keep their engine landscape.
  const realistic = await deploy({
    ENGINES_JSON: JSON.stringify({
      profiles: { [REALISTIC_ENGINE]: { url: engine.realisticBaseUrl } },
    }),
  })
  // A profile the server refuses next to a usable one (refused-profile.spec.ts): its secret's
  // variable is not set, so the landing lists it as not answering and opening it says why. And two
  // engines that refuse the server's Basic login, one with a 401 and one with a 403
  // (refused-login.spec.ts): they answer, so the landing and the cross-engine view never call
  // them unreachable.
  const refused = await deploy({
    ENGINES_JSON: JSON.stringify({
      profiles: {
        [HEALTHY_ENGINE]: { url: engine.baseUrl },
        [REFUSED_ENGINE]: {
          url: engine.baseUrl,
          auth: { type: "bearer", tokenEnv: "ENGINE_SECRET_HOST_SIM_NEVER_SET" },
        },
        [LOGIN_REFUSED_ENGINE]: {
          url: engine.loginRefusedBaseUrl,
          auth: {
            type: "basic",
            username: "demo",
            passwordEnv: "ENGINE_SECRET_HOST_SIM_WRONG_PASSWORD",
          },
        },
        [ACCESS_DENIED_ENGINE]: {
          url: engine.accessDeniedBaseUrl,
          auth: {
            type: "basic",
            username: "viewer",
            passwordEnv: "ENGINE_SECRET_HOST_SIM_VIEWER_PASSWORD",
          },
        },
      },
    }),
    ENGINE_SECRET_HOST_SIM_WRONG_PASSWORD: "not-the-password",
    ENGINE_SECRET_HOST_SIM_VIEWER_PASSWORD: "viewer-password",
  })
  // A refused profile of the other dialect (refused-profile.spec.ts): a Camunda 8 profile whose
  // client secret's variable is not set beside the stub, and a Camunda 7 one whose token's is not
  // set beside a Camunda 8 engine alone. The server offers neither a feed, so opening one reads
  // nothing and says its own reason.
  const refusedC8 = await deploy({
    ENGINES_JSON: JSON.stringify({
      profiles: {
        [HEALTHY_ENGINE]: { url: engine.baseUrl },
        [REFUSED_C8_ENGINE]: c8.profile("ENGINE_SECRET_HOST_SIM_NEVER_SET"),
      },
    }),
  })
  const c8AloneRefused = await deploy({
    ENGINES_JSON: JSON.stringify({
      profiles: {
        [C8_ENGINE]: c8.profile("ENGINE_SECRET_HOST_SIM_C8"),
        [REFUSED_ENGINE]: {
          url: engine.baseUrl,
          auth: { type: "bearer", tokenEnv: "ENGINE_SECRET_HOST_SIM_NEVER_SET" },
        },
      },
    }),
    ENGINE_SECRET_HOST_SIM_C8: "host-sim-client-secret",
  })
  // The board files of fixtures/boards over both engines (board.spec.ts): the board feed and the
  // cockpit's board route, a failed engine in its place, a file that gives no board.
  const boards = await deploy({
    ...engines,
    ENGINE_BOARDS_DIR: path.join(import.meta.dirname, "fixtures", "boards"),
  })
  // One engine beside a board over it (board.spec.ts): the landing, which a single engine never
  // shows without boards, lists the board, and the trail's first crumb leads there.
  const oneEngineBoards = await deploy({
    ENGINES_JSON: JSON.stringify({ profiles: { [HEALTHY_ENGINE]: { url: engine.baseUrl } } }),
    ENGINE_BOARDS_DIR: path.join(import.meta.dirname, "fixtures", "one-engine-boards"),
  })
  // A module with a finished HTML view of its own next to the bundle's (own-view.spec.ts).
  const ownView = await deploy(
    { ...engines, MCP_ACTIVE_MODULES: "engine,board" },
    { modules: [...MODULES, ownViewModule] },
  )
  // A server that is not Pulse's (kit-view.spec.ts): no composition root, a document built on the
  // kit that mounts with `mountView`, served as it was built.
  const kitViewClient = await connectPlainServer(kitViewServer(await buildKitViewDocument()))
  const kitView = await startHostBackend(kitViewClient)
  // Camunda 8 beside the stub (camunda8.spec.ts, camunda8-cockpit.spec.ts): a cluster under two
  // profiles of the client credentials grant, one a board names with its Operate, one no board
  // names, whose client the cluster grants no READ_USER_TASK (camunda8-process-tasks.spec.ts);
  // the cockpit reads each one's overview and incidents (#767 C2), its process (C4), its
  // instance list (C3), an instance and its history (C5) and its boards, and the one state of its
  // other views (its jobs, causes and incident view) reads nothing of it.
  const camunda8 = await deploy({
    ENGINES_JSON: JSON.stringify({
      profiles: {
        [HEALTHY_ENGINE]: { url: engine.baseUrl },
        [C8_ENGINE]: c8.profile("ENGINE_SECRET_HOST_SIM_C8", { cockpitUrl: C8_OPERATE }),
        [C8_UNBOARDED_ENGINE]: c8.profile("ENGINE_SECRET_HOST_SIM_C8", {}, NO_TASK_GRANT_CLIENT),
      },
    }),
    ENGINE_SECRET_HOST_SIM_C8: "host-sim-client-secret",
    ENGINE_BOARDS_DIR: path.join(import.meta.dirname, "fixtures", "camunda8-boards"),
  })
  // A cluster of its own under OAuth, its profile saying "readOnly": false
  // (camunda8-writes.spec.ts, #842 S6): the server offers its retry, the cockpit's under the
  // operations toolset OAuth gives, the host's client signed in to a loopback realm as `demo`; the
  // same cluster under the admin toolset offers its cancel too (#842 S8).
  const c8Written = await startC8HostEngine()
  const realm = await startRealm()
  const writableOn = (toolset: Record<string, string> = {}) =>
    deploy(
      {
        ENGINES_JSON: JSON.stringify({
          profiles: {
            [C8_WRITABLE_ENGINE]: {
              ...c8Written.profile("ENGINE_SECRET_HOST_SIM_C8"),
              readOnly: false,
            },
          },
        }),
        ENGINE_SECRET_HOST_SIM_C8: "host-sim-client-secret",
        MCP_URL: SIGNED_IN_URL,
        MCP_OAUTH_KEYCLOAK_SERVER_URL: realm.url,
        MCP_OAUTH_KEYCLOAK_REALM: "platform",
        ...toolset,
      },
      undefined,
      `Bearer ${realm.sign({ aud: `${SIGNED_IN_URL}/mcp`, sub: "demo" })}`,
    )
  const c8Writes = await writableOn()
  const c8WritesAdmin = await writableOn({ MCP_ACTIVE_MODULES: "engine:admin" })
  process.env.HOST_SIM_URL = readOnly.host.url
  process.env.HOST_SIM_OPERATIONS_URL = operations.host.url
  process.env.HOST_SIM_ADMIN_URL = admin.host.url
  process.env[REALISTIC_HOST_ENV] = realistic.host.url
  process.env[REFUSED_HOST_ENV] = refused.host.url
  process.env[REFUSED_C8_HOST_ENV] = refusedC8.host.url
  process.env[C8_ALONE_REFUSED_HOST_ENV] = c8AloneRefused.host.url
  process.env[OWN_VIEW_HOST_ENV] = ownView.host.url
  process.env[KIT_VIEW_HOST_ENV] = kitView.url
  process.env[BOARD_HOST_ENV] = boards.host.url
  process.env[ONE_ENGINE_BOARD_HOST_ENV] = oneEngineBoards.host.url
  process.env[ENGINE_CONTROL_ENV] = engine.controlUrl
  process.env[CAMUNDA8_HOST_ENV] = camunda8.host.url
  process.env[C8_CONTROL_ENV] = c8.origin
  process.env[C8_WRITES_HOST_ENV] = c8Writes.host.url
  process.env[C8_WRITES_ADMIN_HOST_ENV] = c8WritesAdmin.host.url
  process.env[C8_WRITES_CONTROL_ENV] = c8Written.origin

  return async () => {
    await readOnly.close()
    await operations.close()
    await admin.close()
    await realistic.close()
    await refused.close()
    await refusedC8.close()
    await c8AloneRefused.close()
    await ownView.close()
    await kitView.close()
    await kitViewClient.close()
    await boards.close()
    await oneEngineBoards.close()
    await camunda8.close()
    await c8Writes.close()
    await c8WritesAdmin.close()
    await realm.close()
    await c8Written.close()
    await engine.close()
    await c8.close()
  }
}
