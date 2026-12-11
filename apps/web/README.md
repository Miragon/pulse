# Pulse web app

The page a Pulse server serves under `/app`: the MCP server's views, the operations cockpit first,
on a page of the server, for people who sign in through the server's OAuth provider instead of
asking a chat. It calls the server's tools with the user's own token and writes to none; the server
reads a Camunda 8 cluster with its own client.

- `/app` opens the start page: every engine side by side with the numbers its processes page
  shows, what runs where and the server's boards (with one engine and no board, that engine);
  `/app/boards/<id>` a board, as the chat shows it; `/app/engines/prod/jobs?failed=true` and every
  other view its own address, which a reload, Back and a copied link open again. The old addresses
  whose transition ended are gone: `/app/fleet` and a cause's old `…/incidents/cause` answer 404,
  an earlier release's `/app/cockpit?view=…` of a view with an address of its own opens the start
  page, and `…/instances?process=…` the engine's instances.
- A side navigation beside the view (a drawer under 64rem) holds the start page, the engines with
  the open one's sections, the boards, who is signed in and the sign-out; a session that ends while
  a page is open shows a notice whose sign-in comes back to the page.
- `/app/signed-out` says why a sign-in ended and starts a new one.

The server turns the web app on with `MCP_WEB_CLIENT_ID` beside its OAuth provider and reads this
build (`pnpm --fail-if-no-match --filter @miragon/pulse-web build`, into `dist/`) from the folder
`MCP_WEB_DIR` names; its routes, its session and its security headers are widget-shell's
([README](../../packages/core/widget-shell/README.md#the-web-app)). How to set up its sign-in and
run it: the docs' [web app pages](../../docs/web/index.md). What each address and screen shows:
[the screens record](docs/screens.md); how the app is built and checked: [CLAUDE.md](CLAUDE.md).
