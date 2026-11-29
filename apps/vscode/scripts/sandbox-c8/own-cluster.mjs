import { clusterClient, tokenLogin } from "../support/cluster-client.mjs"

const NEEDED = ["CAMUNDA_OAUTH_URL", "CAMUNDA_CLIENT_ID", "CAMUNDA_CLIENT_SECRET"]

function camundaOrZeebeValue(environment, name) {
  return environment[name] ?? environment[name.replace(/^CAMUNDA_/, "ZEEBE_")]
}

function restAddressOf(environment) {
  const { CAMUNDA_CLUSTER_REGION: region, CAMUNDA_CLUSTER_ID: cluster } = environment
  if (region !== undefined && cluster !== undefined) {
    return `https://${region}.api.camunda.io/${cluster}/v2`
  }
  const address = environment.CAMUNDA_REST_ADDRESS?.replace(/\/+$/, "")
  return address === undefined || address.endsWith("/v2") ? address : `${address}/v2`
}

async function oauth() {
  try {
    return await import("@miragon/pulse-http/oauth")
  } catch (error) {
    throw new Error(
      "sandbox:c8:seed gets its token through the built @miragon/pulse-http: run pnpm exec turbo run build --filter=pulse-cockpit... first.",
      { cause: error },
    )
  }
}

async function tokensOf(environment) {
  const { clientCredentialsTokens } = await oauth()
  const audience = camundaOrZeebeValue(environment, "CAMUNDA_TOKEN_AUDIENCE")
  return clientCredentialsTokens({
    endpoint: {
      url: environment.CAMUNDA_OAUTH_URL,
      clientId: camundaOrZeebeValue(environment, "CAMUNDA_CLIENT_ID"),
      clientSecret: camundaOrZeebeValue(environment, "CAMUNDA_CLIENT_SECRET"),
      clientAuth: "post",
    },
    grant: { type: "client_credentials", ...(audience === undefined ? {} : { audience }) },
    platform: { fetch: (input, init) => fetch(input, init), now: () => Date.now() },
  })
}

export async function ownCluster(environment) {
  const endpoint = restAddressOf(environment)
  const missing = NEEDED.filter((name) => camundaOrZeebeValue(environment, name) === undefined)
  if (endpoint === undefined || missing.length > 0) {
    const unnamed = [...(endpoint === undefined ? ["the cluster's address"] : []), ...missing]
    throw new Error(
      `Set the API client's connection information first: CAMUNDA_CLUSTER_REGION and CAMUNDA_CLUSTER_ID (or CAMUNDA_REST_ADDRESS), ${NEEDED.join(", ")} (or ZEEBE_CLIENT_ID and ZEEBE_CLIENT_SECRET) and, when it has one, CAMUNDA_TOKEN_AUDIENCE (or ZEEBE_TOKEN_AUDIENCE). Missing: ${unnamed.join(", ")}.`,
    )
  }
  return clusterClient(endpoint, tokenLogin(await tokensOf(environment)))
}
