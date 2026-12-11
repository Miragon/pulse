import type { SignInBrowser } from "../../../../src/host-kit/connections/sign-in/engine-sign-in.js"
import type { FakeLoginService } from "./fake-login-service.js"

export interface Page {
  readonly status: number
  readonly text: string
}

type Login = (authorization: URL) => readonly Record<string, string>[]

export const approve: Login = (authorization) => [
  { code: "code-1", state: authorization.searchParams.get("state") ?? "" },
]

export class FakeBrowser implements SignInBrowser {
  readonly pages: Promise<Page>[] = []

  constructor(
    private readonly service: FakeLoginService,
    private readonly login: Login = approve,
    private readonly opens = true,
  ) {}

  open(url: string): Promise<boolean> {
    const authorization = new URL(url)
    this.service.authorizations.push(authorization)
    const redirect = authorization.searchParams.get("redirect_uri") ?? ""
    for (const query of this.login(authorization)) {
      const callback = new URL(redirect)
      for (const [key, value] of Object.entries(query)) callback.searchParams.set(key, value)
      this.pages.push(
        fetch(callback).then(async (answer) => ({
          status: answer.status,
          text: await answer.text(),
        })),
      )
    }
    return Promise.resolve(this.opens)
  }
}
