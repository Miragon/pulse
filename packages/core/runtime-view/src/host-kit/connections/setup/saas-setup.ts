import type { Login } from "../credential-store.js"
import type { EngineSetup, SetupField, SetupProfile, SetupValues } from "../engine-setup.js"
import { SetupFields } from "../setup-fields.js"

const REGION = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const CLUSTER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const TOKEN_ENDPOINT = "https://login.cloud.camunda.io/oauth/token"
const AUDIENCE = "zeebe.camunda.io"
const CREDENTIALS = "in the client credentials Camunda Hub gives you when it creates the API client"

export class SaasSetup implements EngineSetup {
  readonly title = "Camunda 8 SaaS"

  readonly fields: readonly SetupField[]

  constructor(taken: ReadonlySet<string>) {
    this.fields = [
      {
        key: "region",
        title: "Region",
        prompt: `The cluster's region, such as bru-2. ${SaasSetup.shown("Region ID", "CAMUNDA_CLUSTER_REGION")}`,
        problem: (value) =>
          REGION.test(value)
            ? undefined
            : "Enter the region in lowercase letters and digits, such as bru-2.",
      },
      {
        key: "clusterId",
        title: "Cluster ID",
        prompt: SaasSetup.shown("Cluster ID", "CAMUNDA_CLUSTER_ID"),
        problem: (value) =>
          CLUSTER_ID.test(value.toLowerCase())
            ? undefined
            : "Enter the cluster ID, a UUID such as 12345678-90ab-cdef-1234-567890abcdef.",
      },
      ...SaasSetup.clientFields(),
      SetupFields.name((values) => `saas-${SetupFields.valueOf(values, "region")}`, taken),
      SetupFields.environment(),
    ]
  }

  profileOf(values: SetupValues): SetupProfile {
    const region = SetupFields.valueOf(values, "region")
    const cluster = SetupFields.valueOf(values, "clusterId").toLowerCase()
    const root = `https://${region}.api.camunda.io/${cluster}`
    return {
      url: `${root}/v2`,
      cockpitUrl: `${root}/operate`,
      flavor: "camunda8",
      auth: {
        type: "clientCredentials",
        tokenEndpoint: TOKEN_ENDPOINT,
        audience: SetupFields.valueOf(values, "audience"),
      },
    }
  }

  loginOf(values: SetupValues): Login {
    return {
      identity: SetupFields.valueOf(values, "clientId"),
      secret: SetupFields.valueOf(values, "clientSecret"),
    }
  }

  private static shown(label: string, variable: string): string {
    return `Camunda Hub shows it as ${label} in an API client's connection information and as ${variable} in its client credentials.`
  }

  private static clientFields(): SetupField[] {
    return [
      {
        key: "clientId",
        title: "Client ID",
        prompt: `The ID of an API client of the cluster, ZEEBE_CLIENT_ID ${CREDENTIALS}.`,
        problem: SetupFields.notBlank("the client ID"),
      },
      {
        key: "clientSecret",
        title: "Client secret",
        prompt: `ZEEBE_CLIENT_SECRET ${CREDENTIALS}, the one time it shows the secret. Pulse keeps it in your editor's secret storage and sends it to login.cloud.camunda.io only.`,
        secret: true,
        problem: SetupFields.notBlank("the client secret"),
      },
      {
        key: "audience",
        title: "Audience",
        prompt: `The audience of the client's tokens, ZEEBE_TOKEN_AUDIENCE ${CREDENTIALS}. Keep ${AUDIENCE} unless they name another.`,
        initial: () => AUDIENCE,
        problem: SetupFields.notBlank("the audience"),
      },
    ]
  }
}
