import {
  hasLeader,
  removeQuietly,
  startCamunda,
  waitForLeader,
} from "@miragon/pulse-c8-adapter/local-cluster"
import { basicLogin, clusterClient } from "../support/cluster-client.mjs"
import { openSandboxWindow } from "../support/sandbox-window.mjs"
import { originOf, SANDBOX_CLUSTERS, SHOP_DEV } from "./clusters.mjs"
import { ownCluster } from "./own-cluster.mjs"
import { countsText, holdsTheShop, seedCluster, shopCounts } from "./seed.mjs"
import { runTraffic } from "./traffic.mjs"

const READY_MS = 120_000

function clientOf(cluster) {
  const login = cluster.seedLogin === undefined ? undefined : basicLogin(cluster.seedLogin)
  return clusterClient(`${originOf(cluster)}/v2`, login)
}

async function describe(cluster) {
  const client = clientOf(cluster)
  return [
    `${cluster.name}  ${client.endpoint}  (${cluster.login})`,
    `  ${countsText(await shopCounts(client))}`,
    `  Operate for comparison: ${originOf(cluster)}/operate (demo / demo)`,
  ].join("\n")
}

async function startAndSeed(cluster) {
  removeQuietly("rm", "-f", cluster.container.name)
  await startCamunda(cluster.container)
  const client = clientOf(cluster)
  await waitForLeader(client, `${cluster.name} to accept the seed's requests`, READY_MS)
  const started = Date.now()
  await seedCluster(client, cluster)
  console.log(`Seeded ${cluster.name} in ${Math.round((Date.now() - started) / 1000)} s.`)
}

async function up() {
  console.log(`Starting shop-dev and shop-test (${SHOP_DEV.container.image}) ...`)
  await Promise.all(SANDBOX_CLUSTERS.map(startAndSeed))
  const descriptions = await Promise.all(SANDBOX_CLUSTERS.map(describe))
  console.log(`\nSandbox ready.\n\n${descriptions.join("\n\n")}\n`)
  console.log(
    'Try it: pnpm --filter pulse-cockpit run sandbox:c8:open, or press F5 on "Run Pulse (sandbox, Camunda 8)".',
  )
  console.log("Live traffic: pnpm --filter pulse-cockpit run sandbox:c8:traffic")
}

function isRunning(cluster) {
  return hasLeader(clientOf(cluster)).catch(() => false)
}

async function traffic() {
  if (!(await isRunning(SHOP_DEV))) {
    throw new Error(
      `${SHOP_DEV.name} is not running. Start it with: pnpm --filter pulse-cockpit run sandbox:c8:up`,
    )
  }
  await runTraffic(clientOf(SHOP_DEV))
}

async function open() {
  if (!(await isRunning(SHOP_DEV))) {
    await up()
  }
  openSandboxWindow("sandbox-c8", "pulse-sandbox-c8")
  console.log("Opened the Camunda 8 sandbox in its own VS Code instance with this build of Pulse.")
}

async function seed() {
  const client = await ownCluster(process.env)
  await hasLeader(client)
  if (await holdsTheShop(client)) {
    throw new Error(
      `${client.endpoint} already holds a process of the shop (order-fulfillment, shipment or return-handling). Seed a cluster without them.`,
    )
  }
  console.log(`Seeding the shop into ${client.endpoint} ...`)
  await seedCluster(client, { ...SHOP_DEV, name: client.endpoint })
  console.log(`\nThe shop is in your cluster: ${countsText(await shopCounts(client))}.`)
  console.log(
    "Add it to .pulse.json as a camunda8 profile, then follow apps/vscode/sandbox-c8/README.md.",
  )
}

const COMMANDS = {
  up,
  open,
  traffic,
  seed,
  down: () => {
    SANDBOX_CLUSTERS.forEach((cluster) => {
      removeQuietly("rm", "-f", cluster.container.name)
    })
  },
}

const command = COMMANDS[process.argv[2]]
if (command === undefined) {
  console.error("Usage: node scripts/sandbox-c8/sandbox.mjs up|open|traffic|seed|down")
  process.exit(1)
}
await command()
