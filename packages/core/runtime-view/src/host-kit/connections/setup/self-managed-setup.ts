import { normalizeUrl, urlProblem } from "@miragon/pulse-profile"
import type { Login } from "../credential-store.js"
import type { EngineSetup, SetupField, SetupProfile, SetupValues } from "../engine-setup.js"
import { SetupFields } from "../setup-fields.js"
import { SelfManagedLogin } from "./self-managed-login.js"

const REST_PATH = /\/v2$/
const WEB_APP_PATH = /\/operate$/
const NOT_IN_A_NAME = /[^A-Za-z0-9._-]+/g
const EDGE_DASHES = /^-+|-+$/g

export class SelfManagedSetup implements EngineSetup {
  readonly title = "Camunda 8 Self-Managed"

  readonly fields: readonly SetupField[]

  constructor(taken: ReadonlySet<string>) {
    this.fields = [
      ...SelfManagedSetup.addressFields(),
      ...SelfManagedLogin.fields(),
      SetupFields.name((values) => SelfManagedSetup.nameOf(values), taken),
      SetupFields.environment(),
    ]
  }

  profileOf(values: SetupValues): SetupProfile {
    const operate = SetupFields.valueOf(values, "operateUrl")
    return {
      url: normalizeUrl(SetupFields.valueOf(values, "url")),
      ...(operate === "" ? {} : { cockpitUrl: normalizeUrl(operate) }),
      flavor: "camunda8",
      ...SelfManagedLogin.authOf(values),
    }
  }

  loginOf(values: SetupValues): Login | undefined {
    return SelfManagedLogin.loginOf(values)
  }

  private static addressFields(): SetupField[] {
    return [
      {
        key: "url",
        title: "REST address",
        prompt:
          "The address of the cluster's REST API, ending in /v2, such as https://camunda.example.com/v2.",
        problem: (value) => SelfManagedSetup.addressProblem(value, REST_PATH, "/v2"),
      },
      {
        key: "operateUrl",
        title: "Operate address",
        prompt:
          "The address of Operate, ending in /operate. Pulse links to it; leave it empty for no links.",
        optional: true,
        initial: (values) => SelfManagedSetup.operateOf(SetupFields.valueOf(values, "url")),
        problem: (value) => SelfManagedSetup.addressProblem(value, WEB_APP_PATH, "/operate"),
      },
    ]
  }

  private static addressProblem(value: string, path: RegExp, ending: string): string | undefined {
    if (urlProblem(value) !== undefined) {
      return "Enter an http or https address without credentials, query or fragment."
    }
    return path.test(normalizeUrl(value)) ? undefined : `End the address with ${ending}.`
  }

  private static operateOf(url: string): string {
    return urlProblem(url) === undefined ? normalizeUrl(url).replace(REST_PATH, "/operate") : ""
  }

  private static nameOf(values: SetupValues): string {
    const url = SetupFields.valueOf(values, "url")
    const host = urlProblem(url) === undefined ? new URL(url.trim()).hostname : ""
    return `c8-${host.replace(NOT_IN_A_NAME, "-").replace(EDGE_DASHES, "")}`
  }
}
