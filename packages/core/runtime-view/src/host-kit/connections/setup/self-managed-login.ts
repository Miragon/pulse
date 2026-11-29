import { isScopeList, tokenEndpointUrlProblem } from "@miragon/pulse-profile"
import type { Login } from "../credential-store.js"
import type { SetupChoice, SetupField, SetupProfile, SetupValues } from "../engine-setup.js"
import { SetupFields } from "../setup-fields.js"

const LOGIN = "login"
const CHOICES: readonly SetupChoice[] = [
  { value: "none", label: "No login", detail: "The REST API answers without credentials." },
  { value: "basic", label: "Basic auth", detail: "A username and password of the cluster." },
  {
    value: "oidc",
    label: "OIDC client credentials",
    detail:
      "A client ID and secret that your identity provider, such as Keycloak or Microsoft Entra ID, exchanges for tokens.",
  },
]
const LOGIN_FIELDS: Readonly<
  Record<string, { readonly identity: string; readonly secret: string }>
> = {
  basic: { identity: "username", secret: "password" },
  oidc: { identity: "clientId", secret: "clientSecret" },
}

export class SelfManagedLogin {
  static fields(): SetupField[] {
    return [
      {
        key: LOGIN,
        title: "Login",
        prompt: "How does the REST API check who calls it?",
        choices: CHOICES,
      },
      ...SelfManagedLogin.basicFields(),
      ...SelfManagedLogin.oidcFields(),
    ]
  }

  static authOf(values: SetupValues): { readonly auth?: SetupProfile } {
    const login = SetupFields.valueOf(values, LOGIN)
    if (login === "basic") {
      return { auth: { type: "basic" } }
    }
    if (login !== "oidc") {
      return {}
    }
    const scopes = SelfManagedLogin.scopesOf(SetupFields.valueOf(values, "scopes"))
    const audience = SetupFields.valueOf(values, "audience")
    return {
      auth: {
        type: "clientCredentials",
        tokenEndpoint: SetupFields.valueOf(values, "tokenEndpoint"),
        ...(scopes.length === 0 ? {} : { scopes }),
        ...(audience === "" ? {} : { audience }),
      },
    }
  }

  static loginOf(values: SetupValues): Login | undefined {
    const login = SetupFields.valueOf(values, LOGIN)
    const keys = Object.hasOwn(LOGIN_FIELDS, login) ? LOGIN_FIELDS[login] : undefined
    return keys === undefined
      ? undefined
      : {
          identity: SetupFields.valueOf(values, keys.identity),
          secret: SetupFields.valueOf(values, keys.secret),
        }
  }

  private static basicFields(): SetupField[] {
    const basic = (values: SetupValues) => values[LOGIN] === "basic"
    return [
      {
        key: "username",
        title: "Username",
        prompt: "A user of the cluster. Pulse needs read permissions only.",
        when: basic,
        problem: SetupFields.notBlank("the username"),
      },
      {
        key: "password",
        title: "Password",
        prompt: "Pulse keeps it in your editor's secret storage and sends it to the cluster only.",
        secret: true,
        when: basic,
        problem: SetupFields.notBlank("the password"),
      },
    ]
  }

  private static oidcFields(): SetupField[] {
    const oidc = (values: SetupValues) => values[LOGIN] === "oidc"
    return [
      {
        key: "tokenEndpoint",
        title: "Token endpoint",
        prompt:
          "The URL that issues tokens, such as https://keycloak.example.com/realms/camunda/protocol/openid-connect/token.",
        when: oidc,
        problem: (value) =>
          tokenEndpointUrlProblem(value) === undefined
            ? undefined
            : "Enter an http or https URL without credentials or a fragment.",
      },
      {
        key: "audience",
        title: "Audience",
        prompt:
          "The audience your identity provider puts into the tokens for the cluster, if it needs one. Leave it empty otherwise.",
        optional: true,
        when: oidc,
      },
      {
        key: "scopes",
        title: "Scopes",
        prompt:
          "Scopes to ask for, separated by spaces, such as api://camunda/.default for Microsoft Entra ID. Leave it empty otherwise.",
        optional: true,
        when: oidc,
        problem: (value) =>
          isScopeList(SelfManagedLogin.scopesOf(value))
            ? undefined
            : "Separate distinct scopes with spaces. A scope has no quotes or backslashes.",
      },
      ...SelfManagedLogin.clientFields(oidc),
    ]
  }

  private static clientFields(oidc: (values: SetupValues) => boolean): SetupField[] {
    return [
      {
        key: "clientId",
        title: "Client ID",
        prompt:
          "The ID of the client your identity provider issued for Pulse. Pulse needs read permissions only.",
        when: oidc,
        problem: SetupFields.notBlank("the client ID"),
      },
      {
        key: "clientSecret",
        title: "Client secret",
        prompt:
          "Pulse keeps it in your editor's secret storage and sends it to the token endpoint only.",
        secret: true,
        when: oidc,
        problem: SetupFields.notBlank("the client secret"),
      },
    ]
  }

  private static scopesOf(value: string): string[] {
    return value.split(/\s+/).filter((scope) => scope !== "")
  }
}
