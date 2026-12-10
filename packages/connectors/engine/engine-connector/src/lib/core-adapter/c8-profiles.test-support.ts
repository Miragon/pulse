/**
 * A cluster's profile as an operator writes it for the connector's Camunda 8 suite
 * (c8-runtime.engine.test.ts): the reader's for the read laws, the writer's for the retry laws
 * (c8-retries.test-support.ts), each with the variable that holds its secret, which the server
 * reads and the model never.
 */
import type { C8Login } from "./c8-cluster.test-support.js"

/** The profile of `login`, as an operator writes it, and the variable `variable` holding its secret. */
export function profileOf(url: string, login: C8Login, variable = "ENGINE_SECRET_C8_READER") {
  const profile = { url, flavor: "camunda8" }
  switch (login.type) {
    case "none":
      return { profile, secrets: {} }
    case "basic":
      return {
        profile: {
          ...profile,
          auth: { type: "basic", username: login.username, passwordEnv: variable },
        },
        secrets: { [variable]: login.password },
      }
    case "clientCredentials":
      return {
        profile: {
          ...profile,
          auth: {
            type: "clientCredentials",
            tokenEndpoint: login.tokenEndpoint,
            clientId: login.clientId,
            clientSecretEnv: variable,
            audience: login.audience,
          },
        },
        secrets: { [variable]: login.clientSecret },
      }
  }
}
