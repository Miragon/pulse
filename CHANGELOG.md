# Changelog

## [0.48.0](https://github.com/Miragon/pulse/compare/v0.47.1...v0.48.0) (2027-01-01)


### ⚠ BREAKING CHANGES

* **engine-connector:** the app-only feeds `engine_screen_incidents_data`, `engine_screen_jobs_data` and `engine_screen_tasks_data` are removed. `engine_get_screen` with `screen` `incidents`, `jobs` or `tasks` returns the same lists.

### Features

* **cli:** inspect a Camunda 8 cluster's instance with pulse inspect ([#1056](https://github.com/Miragon/pulse/issues/1056)) ([c46e178](https://github.com/Miragon/pulse/commit/c46e178bf50ac1f18b2add5c617aec00531fc25c)), refs [#963](https://github.com/Miragon/pulse/issues/963)
* **cli:** wait for a Camunda 8 cluster's instance with pulse wait ([#1059](https://github.com/Miragon/pulse/issues/1059)) ([ebf8691](https://github.com/Miragon/pulse/commit/ebf86912e0938f7ad6ed876c3d433e4257629cc9)), refs [#963](https://github.com/Miragon/pulse/issues/963)
* **engine-core,c7-core,c8-core,cli:** name the job at a wait and all a cluster leaves unread ([#1057](https://github.com/Miragon/pulse/issues/1057)) ([1c3f833](https://github.com/Miragon/pulse/commit/1c3f833af472ec1593b73f053a71773d464c95d2)), refs [#963](https://github.com/Miragon/pulse/issues/963)


### Bug Fixes

* bump org.springframework.boot ([#1037](https://github.com/Miragon/pulse/issues/1037)) ([cda4322](https://github.com/Miragon/pulse/commit/cda43220b0cb1590afd8c4835150c7bb1ab0b1e5))
* **c8-core,engine-connector,cli:** find an order by its business key among up to 1,000 matches ([#1058](https://github.com/Miragon/pulse/issues/1058)) ([72f2492](https://github.com/Miragon/pulse/commit/72f2492c66bc5201deb2fd566c3d121adb7a2e58)), refs [#963](https://github.com/Miragon/pulse/issues/963)
* **engine-connector:** let every kept answer learn its age and its gaps ([#1033](https://github.com/Miragon/pulse/issues/1033)) ([4125c9c](https://github.com/Miragon/pulse/commit/4125c9c3b94682a5bcaab23008c44f04f6970d38))
* **engine-connector:** offer the model only changes this connection can make ([#1060](https://github.com/Miragon/pulse/issues/1060)) ([cec685f](https://github.com/Miragon/pulse/commit/cec685f1f65945382cfb6fde8b1b29ece0bae005))
* **orca,engine-connector,web,cli:** show the right instance, run one bulk write per engine and keep no outdated answer ([#1031](https://github.com/Miragon/pulse/issues/1031)) ([9188c21](https://github.com/Miragon/pulse/commit/9188c21623b5dd05fc30da125fd580827becc1e0))
* **orca:** stop reading for a tab nobody sees ([#1048](https://github.com/Miragon/pulse/issues/1048)) ([2f077a9](https://github.com/Miragon/pulse/commit/2f077a91276a4abfcf535026dbc50dd4f47f0ebd))
* **vscode,widget-shell,engine-connector,web:** select the right tenant's row, retry no refused list and say when a task form misses its values ([#1053](https://github.com/Miragon/pulse/issues/1053)) ([aa732f8](https://github.com/Miragon/pulse/commit/aa732f8b5c5639e9e9b546d06c53b4dc56dcddfe))


### Code Refactoring

* **engine-connector:** describe each screen of engine_get_screen once ([#1051](https://github.com/Miragon/pulse/issues/1051)) ([4e7a6fe](https://github.com/Miragon/pulse/commit/4e7a6feb9c58349d70aafe1b1d90fe7e08624b1d))

## [0.47.1](https://github.com/Miragon/pulse/compare/v0.47.0...v0.47.1) (2026-12-27)


### Bug Fixes

* **mcp-server:** build the server image once, without emulation, from the lockfile ([#1029](https://github.com/Miragon/pulse/issues/1029)) ([bf16e1e](https://github.com/Miragon/pulse/commit/bf16e1ec606d973756c17e8d3c5d880cfb65648f))
* **templates:** the starter's image follows its lockfile ([#1030](https://github.com/Miragon/pulse/issues/1030)) ([bca72d7](https://github.com/Miragon/pulse/commit/bca72d77286aff33c491882f6c55c2226794d01e))

## [0.47.0](https://github.com/Miragon/pulse/compare/v0.46.2...v0.47.0) (2026-12-27)


### ⚠ BREAKING CHANGES

* **widget-shell:** the server no longer reads MCP_OAUTH_WORKOS_SUBDOMAIN, MCP_OAUTH_BETTER_AUTH_URL and MCP_OAUTH_CONVEX_AUTH_URL. For a provider that issues JWT access tokens set MCP_OAUTH_OIDC_ISSUER and the other MCP_OAUTH_OIDC_* variables instead; that is not tested with these three.

### Code Refactoring

* **widget-shell:** drop the unused WorkOS, Better Auth and Convex sign-in presets ([#1026](https://github.com/Miragon/pulse/issues/1026)) ([04bd4bf](https://github.com/Miragon/pulse/commit/04bd4bfbf55470b7087c4a34a362f7a30e42e17a))

## [0.46.2](https://github.com/Miragon/pulse/compare/v0.46.1...v0.46.2) (2026-12-27)


### Bug Fixes

* **engine-connector,http,c8-core,widget-shell:** say truthfully whether a write may have been applied ([#1023](https://github.com/Miragon/pulse/issues/1023)) ([3b99da8](https://github.com/Miragon/pulse/commit/3b99da8ba4ca1e90c049e2faa7622c01f7eddba4))
* **engine-connector,widget-shell:** a write with an unknown outcome drops the reads kept from before it ([#1022](https://github.com/Miragon/pulse/issues/1022)) ([968db80](https://github.com/Miragon/pulse/commit/968db803562ef7fba59697e342c128487bac6b20))

## [0.46.1](https://github.com/Miragon/pulse/compare/v0.46.0...v0.46.1) (2026-12-23)


### Bug Fixes

* bump hono from 4.13.26 to 4.13.28 ([#991](https://github.com/Miragon/pulse/issues/991)) ([d74977e](https://github.com/Miragon/pulse/commit/d74977e9eac4880ec8a117e49c443eba99718184))
* **deps:** bump the UI libraries, the fonts and jose ([#1009](https://github.com/Miragon/pulse/issues/1009)) ([b9042ad](https://github.com/Miragon/pulse/commit/b9042ad749649bab46150b8af139949cced4270e))
* **deps:** move radix-ui to 1.9 ([#1010](https://github.com/Miragon/pulse/issues/1010)) ([3e1876b](https://github.com/Miragon/pulse/commit/3e1876b62a87d144bde1e747c285ebd61aef97d2))
* **deps:** move semver past its advisory ([#1014](https://github.com/Miragon/pulse/issues/1014)) ([ed44168](https://github.com/Miragon/pulse/commit/ed441683c3425344b8db9799d2acb24e48ab2a4f))
* **deps:** move the docs site to vite 6.4.6 ([#1003](https://github.com/Miragon/pulse/issues/1003)) ([2219fe7](https://github.com/Miragon/pulse/commit/2219fe7961aad2847f3828b014f09926b739c42f))
* **deps:** move the MCP SDK line to 2.6 ([#1004](https://github.com/Miragon/pulse/issues/1004)) ([ff372c1](https://github.com/Miragon/pulse/commit/ff372c167b70c772071a9b8cd0908770c2946d79))

## [0.46.0](https://github.com/Miragon/pulse/compare/v0.45.1...v0.46.0) (2026-12-22)


### ⚠ BREAKING CHANGES

* on a Camunda 7 engine the web app lists the instances of a process by at most 3 variable conditions; an address with 4 or 5 lists nothing until one is removed. listVariableNames of the engine contract orders the names by how many instances hold them, most first, instead of by code unit, which its conformance law now checks.
* **widget-shell,mcp-server:** a server without an OAuth provider no longer boots with a toolset above read-only (MCP_ACTIVE_MODULES=engine:operations or engine:admin). Configure one provider's MCP_OAUTH_* variables, or set MCP_ALLOW_UNAUTHENTICATED_WRITES=true where only trusted callers reach the server or a gateway in front of it terminates auth. An MCP_OAUTH_* variable the server does not read now fails the boot, so correct or unset it.
* **engine-connector:** engine_correlate_message with all=true answers a plan and sends nothing. It writes on a second call with the same arguments and the plan's planToken, as the destructive and bulk writes do.

### Features

* **cli:** a log of writes, on by default in writes.jsonl beside the config file; PULSE_CLI_WRITE_LOG names another file or turns it off ([e5cfb3c](https://github.com/Miragon/pulse/commit/e5cfb3c3c4d8ded4211d214683aa01cba198b641))
* **cli:** an error says with mayHaveApplied when a write may have been applied ([e5cfb3c](https://github.com/Miragon/pulse/commit/e5cfb3c3c4d8ded4211d214683aa01cba198b641))
* **engine-connector:** a message to every match answers its plan first ([e5cfb3c](https://github.com/Miragon/pulse/commit/e5cfb3c3c4d8ded4211d214683aa01cba198b641))
* variable conditions on the instance list ([#984](https://github.com/Miragon/pulse/issues/984)) ([c054f9a](https://github.com/Miragon/pulse/commit/c054f9ae05180ab05469ddaa404ae86d84b6d6b6))
* **widget-shell,mcp-server:** a server without OAuth writes only on the operator's explicit yes ([e5cfb3c](https://github.com/Miragon/pulse/commit/e5cfb3c3c4d8ded4211d214683aa01cba198b641))


### Bug Fixes

* **cli:** pulse retry --now reports every job, also when a request fails midway ([e5cfb3c](https://github.com/Miragon/pulse/commit/e5cfb3c3c4d8ded4211d214683aa01cba198b641))
* **engine-connector,c7-core,c7-adapter:** a write whose outcome is unknown says so to the model, in the cockpit, in the editors and in the audit line, instead of reading as failed ([e5cfb3c](https://github.com/Miragon/pulse/commit/e5cfb3c3c4d8ded4211d214683aa01cba198b641))
* **engine-connector:** an instance list keeps the conditions the reader left it with ([#1000](https://github.com/Miragon/pulse/issues/1000)) ([53faef3](https://github.com/Miragon/pulse/commit/53faef3c2bfab1fc21d3ffcf9323b19ba1ab9e1d)), closes [#999](https://github.com/Miragon/pulse/issues/999)

## [0.45.1](https://github.com/Miragon/pulse/compare/v0.45.0...v0.45.1) (2026-12-22)


### Bug Fixes

* **deps:** move to the modeler suite's 2026-12-22 release ([#992](https://github.com/Miragon/pulse/issues/992)) ([b3becfb](https://github.com/Miragon/pulse/commit/b3becfb181aab34de09d87a8690892b7250f9a62))

## [0.45.0](https://github.com/Miragon/pulse/compare/v0.44.0...v0.45.0) (2026-12-21)


### Features

* **c7-core,engine-connector:** engine_get_screen's jobs narrow to an element and an instance ([#969](https://github.com/Miragon/pulse/issues/969)) ([43fb53f](https://github.com/Miragon/pulse/commit/43fb53f60afb0d8a5df6c23319cd3ea0a287b5fc))
* **engine-connector,blocks,web:** past 10,000 processes a cluster's verdict shows on the start page and the engine screen's bar ([#973](https://github.com/Miragon/pulse/issues/973)) ([35eb67f](https://github.com/Miragon/pulse/commit/35eb67fd14910cde3dbaaf9ffe036c5f08eb4ec0))
* **engine-connector:** a cluster's job without retries offers its ticket draft ([#974](https://github.com/Miragon/pulse/issues/974)) ([b29aaa1](https://github.com/Miragon/pulse/commit/b29aaa1ecf7d50d3795f353b8939d6c472f6fbfe))


### Bug Fixes

* bump distroless/nodejs24-debian13 in /apps/cli ([#958](https://github.com/Miragon/pulse/issues/958)) ([ccfa597](https://github.com/Miragon/pulse/commit/ccfa597714f26a2904697127ac7682a7b0c7f63d))
* bump gradle-wrapper ([#960](https://github.com/Miragon/pulse/issues/960)) ([08d5f69](https://github.com/Miragon/pulse/commit/08d5f6968c7962bc40b94818f03d9ab319179c36))
* bump node from `be979e5` to `bb1bfa8` in /apps/vscode/test/docker ([#959](https://github.com/Miragon/pulse/issues/959)) ([e37bad4](https://github.com/Miragon/pulse/commit/e37bad459978947406635dc9a7f6bf6fc215a708))
* bump the github-actions group with 4 updates ([#961](https://github.com/Miragon/pulse/issues/961)) ([19cab4b](https://github.com/Miragon/pulse/commit/19cab4bf976c6608a224d88526480444608d2b88))
* **c8-core,engine-connector,cli:** pulse status of named processes says null for open user tasks where engine_status does, by c8-core's guard ([#977](https://github.com/Miragon/pulse/issues/977)) ([2cf4989](https://github.com/Miragon/pulse/commit/2cf498976ccb077f652f137763b287af295350eb))
* **cli,c8-core,scripts:** a login's expiry past every date reads as a date, each dependency rule has a name of its own, and invariant 7 names c7-core's walks ([#964](https://github.com/Miragon/pulse/issues/964)) ([acae046](https://github.com/Miragon/pulse/commit/acae046f3a8289a3d37c32717d44e2275066a85b))
* **docker:** move Node 26 base image to 26.15.1 for CVE-2026-143945 ([#983](https://github.com/Miragon/pulse/issues/983)) ([712b243](https://github.com/Miragon/pulse/commit/712b243e38a43817b0ab1f85a603556751e53d18))
* **engine-connector:** a cluster reads the open user tasks at an element an older version holds ([#970](https://github.com/Miragon/pulse/issues/970)) ([d472b4f](https://github.com/Miragon/pulse/commit/d472b4fc18cb0dc7c289a0ca7e9285b0a1643b82))
* **engine-connector:** engine_process_stats counts a cluster's tenant whose versions run nothing as engine_status of its key does ([#967](https://github.com/Miragon/pulse/issues/967)) ([6767ec5](https://github.com/Miragon/pulse/commit/6767ec59f0c4c7d6871ca0de3e7d763e8cfd8e9d))
* **engine-connector:** the diagram reading draws an ad-hoc sub-process, a plain task, a transaction and a bpmn2: element ([#972](https://github.com/Miragon/pulse/issues/972)) ([003abdb](https://github.com/Miragon/pulse/commit/003abdbd6f37a1d5010d932efc86ca247eebec0a))


### Performance Improvements

* **c8-core,engine-connector:** a call on a cluster sends each job and task count once, and the cockpit's overview reads its version once ([#971](https://github.com/Miragon/pulse/issues/971)) ([57f381a](https://github.com/Miragon/pulse/commit/57f381a91831d3e55cb78daa8c239cc45236211a))
* **c8-core,engine-connector:** a key's counted versions on a cluster are read without their open incidents ([#976](https://github.com/Miragon/pulse/issues/976)) ([41f9668](https://github.com/Miragon/pulse/commit/41f96683839ae52f48ecea4e655ff808825b3c2f))

## [0.44.0](https://github.com/Miragon/pulse/compare/v0.43.0...v0.44.0) (2026-12-13)


### Features

* **engine-connector:** Camunda 7's process flow counts open user tasks per element, as a cluster's does ([#949](https://github.com/Miragon/pulse/issues/949)) ([2d92f89](https://github.com/Miragon/pulse/commit/2d92f89e8b3bc2ae258317270b5d1fcaba6ca32d))
* **engine-connector:** engine_format_incident_issue names a Camunda 7 instance's business key ([#950](https://github.com/Miragon/pulse/issues/950)) ([d370cbb](https://github.com/Miragon/pulse/commit/d370cbb970d8a82863ace3bcf798a3f69529bf05))
* **runtime-view,c8-adapter:** the editors' line of a cluster write names its operation reference ([#954](https://github.com/Miragon/pulse/issues/954)) ([f41d4e9](https://github.com/Miragon/pulse/commit/f41d4e98ed5ff00423f2c09497f09632aedca66f))


### Bug Fixes

* **c8-core,engine-connector:** engine_status of named processes says null for open user tasks it cannot count on a cluster ([#948](https://github.com/Miragon/pulse/issues/948)) ([4c5f9a8](https://github.com/Miragon/pulse/commit/4c5f9a84255332aa74e222f4f1a049343c5eb7eb))
* **engine-connector,widget-shell:** a writable cluster's hand-off, a named read-only cluster in the instructions, and a route's error in the log ([#953](https://github.com/Miragon/pulse/issues/953)) ([cda5b27](https://github.com/Miragon/pulse/commit/cda5b27da8c46b1e810946192220faa95987ba3f))
* **engine-connector:** past 10,000 processes a cluster's verdict feed follows its status, and the cap's failure stays on its floor ([#947](https://github.com/Miragon/pulse/issues/947)) ([ea55feb](https://github.com/Miragon/pulse/commit/ea55febedfb02429e720c776db8e375dc5b13d86))

## [0.43.0](https://github.com/Miragon/pulse/compare/v0.42.0...v0.43.0) (2026-12-12)


### Features

* **c8-adapter:** a person's sign-in reads as its own on a cluster ([#944](https://github.com/Miragon/pulse/issues/944)) ([b27a16d](https://github.com/Miragon/pulse/commit/b27a16de62f79376d5bffdc305e02d4e3ff3b397))
* **profile,cli,vscode:** a person signs in to a Camunda 8 cluster with auth.type oauth ([#945](https://github.com/Miragon/pulse/issues/945)) ([53b5301](https://github.com/Miragon/pulse/commit/53b5301c8dd9e1e5849c6b98df6b2017715ad638))


### Bug Fixes

* **runtime-view:** a refused profile's way out keeps it for the client that uses it ([#935](https://github.com/Miragon/pulse/issues/935)) ([9198f92](https://github.com/Miragon/pulse/commit/9198f92a1d7ccaeac82975c0f702919e818100a9))
* **runtime-view:** Add Engine keeps a file's only profile as the default of the CLI and the MCP server ([#943](https://github.com/Miragon/pulse/issues/943)) ([0ebe42d](https://github.com/Miragon/pulse/commit/0ebe42d911c1bca96142f3569f5cf75f53c03d1d))

## [0.42.0](https://github.com/Miragon/pulse/compare/v0.41.0...v0.42.0) (2026-12-12)


### ⚠ BREAKING CHANGES

* **c7-core,engine-core,engine-connector:** the conformance kit's world values gain a Long, { long } with its digits: WorldValue of @miragon/pulse-engine-core/testing, C7WorldValue of @miragon/pulse-c7-core/testing and C8WorldValue of @miragon/pulse-c8-core/testing. The command world's ended instance CMD-ENDED holds one, and the variable change laws gain variableEndedLossless, so a seeder outside this repository sends that Long digit for digit and its dialect reads it whole and refuses its change.
* **web:** the web app no longer reads the cockpit's query of the jobs of a key in a tenant, /app/cockpit?view=jobs&engine=<engine>&processDefinitionKey=<key>&onlyTenant=<id> (with &failedOnly=true too), which the page wrote from 0.35.0 to 0.40.0 and read through 0.41.0. It opens the start page at /app; the address of those jobs is /app/engines/<engine>/jobs?process=<key>&tenant=<id> (&failed=true for those without retries).

### Features

* **cli:** bring back shell completion through [@bomb](https://github.com/bomb).sh/tab ([#524](https://github.com/Miragon/pulse/issues/524)) ([4ef764b](https://github.com/Miragon/pulse/commit/4ef764bdbd1e38ee162050eddcdabff68467ed43))
* **vscode,cli:** a Camunda 7 engine that takes only bearer tokens connects through client credentials or a sign-in ([#937](https://github.com/Miragon/pulse/issues/937)) ([aa4c76b](https://github.com/Miragon/pulse/commit/aa4c76bd6f4009018ebe06f9315373a6fa571754))


### Bug Fixes

* **c7-core,engine-core,engine-connector:** a Long beyond 2^53 keeps its digits and its type on every read ([#936](https://github.com/Miragon/pulse/issues/936)) ([d47d242](https://github.com/Miragon/pulse/commit/d47d242876c18449e14dd06e900116de2e01ae9c))
* **engine-connector,blocks,widget-shell:** a definition's version, the history's row keys and the words of a few outcomes ([#934](https://github.com/Miragon/pulse/issues/934)) ([be86bb8](https://github.com/Miragon/pulse/commit/be86bb88187491048fb4209355b98f5852b804cd))


### Code Refactoring

* **web:** the cockpit's old query of a tenant's jobs leaves the page ([#933](https://github.com/Miragon/pulse/issues/933)) ([fbf3fc3](https://github.com/Miragon/pulse/commit/fbf3fc386402491ea2d55f9e0e4df7d6dcc95663))

## [0.41.0](https://github.com/Miragon/pulse/compare/v0.40.0...v0.41.0) (2026-12-11)


### ⚠ BREAKING CHANGES

* **web:** the web app no longer reads these old addresses, each a query under a page the server still serves, so none answers 404: the page shows another place.
    - /app/cockpit?view=… or ?engine=<engine> naming a place with an address of its own opens the
      start page at /app; that place's address is /app/engines/<engine>, its processes/<key>,
      instances, instances/<id> (?tab=history for a history), incidents (with element, type and
      signature for a cause) or jobs, or /app/boards/<id>.
    - /app/cockpit?view=incidents&engine=<engine>&processDefinitionKey=<key>&incidentType=<type>
      opens the cockpit's refusal, since its incidents take no process and no type; its address is
      /app/engines/<engine>/incidents?process=<key>&type=<type>.
    - /app/engines/<engine>/instances?process=<key>&tenant=<id> lists the engine's instances; its
      address is /app/engines/<engine>/processes/<key>?tenant=<id>.
* **widget-shell:** useToolMutation rejects where a write answers with its plan, or where the person's chat app answers its ask with their no (declined with the plan) or hands it back (input_required), instead of resolving with that answer, and ERROR_KINDS gains planUnconfirmed. A widget that wrote a planning tool through it gets onError instead of onSuccess; run such a write through useConfirmedWrite.

### Features

* **web,engine-connector:** a jobs list narrowed to a tenant has an address that reopens it ([#930](https://github.com/Miragon/pulse/issues/930)) ([1491cd4](https://github.com/Miragon/pulse/commit/1491cd47fb0404c07f9fb85b5fc1e1c6298eb69b))


### Bug Fixes

* **engine-connector,template:** the engine module's entries and the starter's code meet the stricter checks ([#922](https://github.com/Miragon/pulse/issues/922)) ([0f549f2](https://github.com/Miragon/pulse/commit/0f549f21c3299c001339c699d077d44218282ee9))
* **engine-connector:** the cockpit changes a cluster's variable without a confirm, as on Camunda 7 ([#921](https://github.com/Miragon/pulse/issues/921)) ([aa1246b](https://github.com/Miragon/pulse/commit/aa1246b1effdb1cc536cc3c064620e848fdc9307))
* **widget-shell:** useToolMutation reports a planned write as not sent, and useConfirmedWrite stays silent on a no ([#923](https://github.com/Miragon/pulse/issues/923)) ([c1c3a1b](https://github.com/Miragon/pulse/commit/c1c3a1bd670f720e1a1f554fbf13a324d70ef0e1))


### Code Refactoring

* **web:** the web app's remaining old addresses leave the page ([#925](https://github.com/Miragon/pulse/issues/925)) ([45f3e31](https://github.com/Miragon/pulse/commit/45f3e316bf1ddb13113c8155bb0270e2c7cd476d))

## [0.40.0](https://github.com/Miragon/pulse/compare/v0.39.0...v0.40.0) (2026-12-10)


### ⚠ BREAKING CHANGES

* **widget-shell,ui:** the `args` of CursorViewDataOptions, and of the options usePagedViewData, usePagedListView and useDetailView take, is `object` now instead of `Record<string, unknown>`: code that reads a key of it narrows it first. Every call that compiled compiles as before.
* **web:** /app/fleet and /app/engines/<engine>/incidents/cause?… are no pages of the web app any more and answer 404. /app replaces /app/fleet; /app/engines/<engine>/incidents, with element, type and signature in its query (the old activity is the element), replaces a cause's old address.

### Features

* **widget-shell:** a widget's confirmed write sends its plan's token, and the starter's skill shows it ([#918](https://github.com/Miragon/pulse/issues/918)) ([3220c34](https://github.com/Miragon/pulse/commit/3220c3457fee29af3d098f3d045d31ea4af3df8b))


### Bug Fixes

* bump actions/setup-node ([#880](https://github.com/Miragon/pulse/issues/880)) ([0e33fa2](https://github.com/Miragon/pulse/commit/0e33fa28a407683a5d0bd05642e873c9745d6f6c))
* bump distroless/nodejs24-debian13 in /apps/cli ([#879](https://github.com/Miragon/pulse/issues/879)) ([a92c684](https://github.com/Miragon/pulse/commit/a92c68423d7c309f2154c0c253ec679c9e44ca85))
* **deps:** the lockfile resolves cross-spawn, ws, DOMPurify, glob and minimatch past their advisories ([#914](https://github.com/Miragon/pulse/issues/914)) ([2951d95](https://github.com/Miragon/pulse/commit/2951d956c2e10b0bad668ad773b7d294007e3d22))
* **engine-connector:** ./widgets ships declarations, so a customer's stricter tsconfig never checks its sources ([#917](https://github.com/Miragon/pulse/issues/917)) ([98f866c](https://github.com/Miragon/pulse/commit/98f866c482abc28c77765cab4c4b79020c9971b1))
* **widget-shell,ui:** the types a public signature names are exported, and a feed or paged view takes any object ([#916](https://github.com/Miragon/pulse/issues/916)) ([1c73c07](https://github.com/Miragon/pulse/commit/1c73c076cbc4790a8261d229ce6ad206f4786916))


### Code Refactoring

* **web:** the old cause address and /app/fleet leave the page ([#912](https://github.com/Miragon/pulse/issues/912)) ([6db99c2](https://github.com/Miragon/pulse/commit/6db99c250ac55c1be5602eded9da4f4de8d6a4b1))

## [0.39.0](https://github.com/Miragon/pulse/compare/v0.38.0...v0.39.0) (2026-12-10)


### ⚠ BREAKING CHANGES

* **cli:** Intel Macs no longer get a standalone executable (pulse-cli-macos-x64) or a Homebrew install of pulse-cli: brew install miragon/tap/pulse-cli refuses there. On an Intel Mac, install the npm package @miragon/pulse-cli on Node.js 22.12 or later, or run the image ghcr.io/miragon/pulse-cli.
* **widget-shell,engine-connector:** a registrar tool annotated destructiveHint: true, or one whose audit targets name a list, answers its first call with a plan and writes only on a second call that carries planToken: a client that called such a tool once calls it twice. Such a tool that declares an outputSchema fails its registration, and with it the boot: a plan is no output of that schema.

### Features

* **c8-core,engine-connector:** a cluster's instance variable is set ([#905](https://github.com/Miragon/pulse/issues/905)) ([27ab13e](https://github.com/Miragon/pulse/commit/27ab13e2a68d5fa5961f6cff14fb4ef5397eaf1a))
* **c8-core,engine-connector:** an admin cancels a cluster's instance ([#907](https://github.com/Miragon/pulse/issues/907)) ([2ca5cda](https://github.com/Miragon/pulse/commit/2ca5cda68bf3eb75a20e79b6630f9d0b9b2db44e))
* **widget-shell,engine-connector:** a destructive write runs only on the plan it showed ([#904](https://github.com/Miragon/pulse/issues/904)) ([ecc1713](https://github.com/Miragon/pulse/commit/ecc17136107da2281618d05c5101fa096c70c34e))


### Bug Fixes

* **cli:** no standalone executable for Intel Macs ([#909](https://github.com/Miragon/pulse/issues/909)) ([f3d5bd1](https://github.com/Miragon/pulse/commit/f3d5bd1feb0ecd90aa2c13dc0e3875736a593264))
* **widget-shell,engine-connector:** a write refused at its plan leaves its audit line, and a named read-only engine says why ([#910](https://github.com/Miragon/pulse/issues/910)) ([29b939c](https://github.com/Miragon/pulse/commit/29b939c33f21357ee51b283d9654181a5c13167c))

## [0.38.0](https://github.com/Miragon/pulse/compare/v0.37.0...v0.38.0) (2026-12-09)


### Features

* **c8-core,c8-adapter:** a cluster retries an incident's job ([#898](https://github.com/Miragon/pulse/issues/898)) ([9deeae7](https://github.com/Miragon/pulse/commit/9deeae7ba7a4d335382829a79212cd2f418cf9a9))
* **c8-core:** the newest incidents' walk takes a limit and a page size ([#884](https://github.com/Miragon/pulse/issues/884)) ([973906d](https://github.com/Miragon/pulse/commit/973906dd248d5ea6c9502c7a7bb9efbd17d2c706))
* **engine-connector:** engine_retry_incident retries an incident on either dialect ([#900](https://github.com/Miragon/pulse/issues/900)) ([fe4013d](https://github.com/Miragon/pulse/commit/fe4013ddef830dde407abacc2855ab39c24bbd08))
* **engine-connector:** the cockpit retries a cluster's incident ([#903](https://github.com/Miragon/pulse/issues/903)) ([ab8fd0d](https://github.com/Miragon/pulse/commit/ab8fd0d5b9df44ac263427b999d050738881f105))
* **engine-core:** each write a port of its own, admitted by its own laws ([#896](https://github.com/Miragon/pulse/issues/896)) ([8aad37e](https://github.com/Miragon/pulse/commit/8aad37ea2ccc9440968412061abbb27dba207bdb))
* **profile,c8-core,widget-shell,engine-connector,runtime-view,cli:** a cluster whose profile says "readOnly": false gets a wire that writes ([#887](https://github.com/Miragon/pulse/issues/887)) ([0626d03](https://github.com/Miragon/pulse/commit/0626d037e53f0c55c6648b05e1089ff44fccabea))
* **screens,blocks:** open root incidents by process and cause, and a cause's incidents ([#897](https://github.com/Miragon/pulse/issues/897)) ([5d9062e](https://github.com/Miragon/pulse/commit/5d9062e5f4e5d354ddd5ca8c6aca520db9e2a28c))
* **screens,engine-connector:** engine_get_screen lists an engine's incident causes, and their app-only feed ([#891](https://github.com/Miragon/pulse/issues/891)) ([9e90ecd](https://github.com/Miragon/pulse/commit/9e90ecd945da8796c9c0816b6400746d323b5a8e))
* **screens:** an engine's open root incidents by process and cause, its builder and JSON form ([#889](https://github.com/Miragon/pulse/issues/889)) ([800914e](https://github.com/Miragon/pulse/commit/800914e5a6d3976b7eb9544cf63cf741d81337fc))
* **ui,widget-shell:** a data table's rows in groups, each under a head of its own ([#892](https://github.com/Miragon/pulse/issues/892)) ([302d058](https://github.com/Miragon/pulse/commit/302d058139cff26c9c43d7928bcef63b03346807))
* **web:** the engine's incidents and cause addresses open the new screen ([#901](https://github.com/Miragon/pulse/issues/901)) ([4966bf5](https://github.com/Miragon/pulse/commit/4966bf5fe167438f4e3eea09b070b315d0d3e475))
* **web:** the open incidents across engines at /app/incidents ([#899](https://github.com/Miragon/pulse/issues/899)) ([78fdcfc](https://github.com/Miragon/pulse/commit/78fdcfc485c6274bcc4dd34a1bcaafd5f8144339))
* **web:** the start page, the process screen and an incident lead to their open incidents ([#902](https://github.com/Miragon/pulse/issues/902)) ([ba5c77c](https://github.com/Miragon/pulse/commit/ba5c77ca2333d6400830ac79f5b1e44b71f4fc1f))
* **widget-shell,engine-connector:** every write leaves an audit line naming its caller ([#895](https://github.com/Miragon/pulse/issues/895)) ([37f13a9](https://github.com/Miragon/pulse/commit/37f13a952f5755488c27698037b068ea09b53741))


### Bug Fixes

* **blocks:** the wide filter bar keeps its legend on the first row ([#893](https://github.com/Miragon/pulse/issues/893)) ([894c33c](https://github.com/Miragon/pulse/commit/894c33cb56db2cc37d467d276dd3b98bdf26b9fe))
* **c8-core,engine-connector,cli:** a cluster's status groups an incident of a version gone, and reads named processes alone ([#890](https://github.com/Miragon/pulse/issues/890)) ([da05919](https://github.com/Miragon/pulse/commit/da0591951fb7987c21d8bdaab3b150a10fa25952))
* **engine-connector:** a board's count with incident opens a cluster's incidents ([#885](https://github.com/Miragon/pulse/issues/885)) ([bb578df](https://github.com/Miragon/pulse/commit/bb578dfc54d814d923c2d1461a750a35c676cbaf))

## [0.37.0](https://github.com/Miragon/pulse/compare/v0.36.1...v0.37.0) (2026-12-08)


### ⚠ BREAKING CHANGES

* **engine-core:** `ProcessRuntime` of @miragon/pulse-engine-core requires `searchOpenTasks` and `countOpenTasks`, so an implementation outside this repository answers both; the kit's tenant world deploys `pulse-claim` in `pulse-north` and waits there with `CLM-N-1` (`WORLD_TENANT_WAITING`), which a harness of the tenant laws seeds beside the failing labels.
* **engine-core:** `ProcessRuntime` of @miragon/pulse-engine-core requires `getInstanceVariables`, so an implementation outside this repository answers it.
* **engine-core:** `ProcessRuntime` of @miragon/pulse-engine-core requires `searchJobs` and `countJobs`, so an implementation outside this repository answers both.

### Features

* **c7-core,c8-core:** each dialect's runtime counts and lists its open user tasks ([#855](https://github.com/Miragon/pulse/issues/855)) ([6be491a](https://github.com/Miragon/pulse/commit/6be491a0af3d1c123deb675266198f11670520e6))
* **c7-core:** Camunda 7's runtime searches and counts its jobs, those without retries apart ([#848](https://github.com/Miragon/pulse/issues/848)) ([4045df2](https://github.com/Miragon/pulse/commit/4045df22cbf077da931843d04381a59febf3c22b))
* **c8-core,engine-connector:** engine_process_stats and engine_status count a cluster's open user tasks ([#875](https://github.com/Miragon/pulse/issues/875)) ([b07a4bf](https://github.com/Miragon/pulse/commit/b07a4bfe8391c879b65421bb1cd78ef09b09b39e))
* **c8-core:** a cluster's jobs, searched and counted, those without retries apart ([#847](https://github.com/Miragon/pulse/issues/847)) ([bb3d946](https://github.com/Miragon/pulse/commit/bb3d9469109e5bf1d23b1db80958d7a6fa9b09cd))
* **c8-core:** a job-worker user task counts and waits as a user task ([#866](https://github.com/Miragon/pulse/issues/866)) ([e1cb3a9](https://github.com/Miragon/pulse/commit/e1cb3a9f8ed09209eca212fc6f84b531194f047d))
* **cli:** a camunda8 profile reaches its cluster, and pulse ping reads it ([#860](https://github.com/Miragon/pulse/issues/860)) ([6e08306](https://github.com/Miragon/pulse/commit/6e08306d7817de659d62490f78cdfa124fb660b5))
* **cli:** a camunda8 profile signs in with client credentials ([#864](https://github.com/Miragon/pulse/issues/864)) ([f16c619](https://github.com/Miragon/pulse/commit/f16c619addd0f08c6d46e72c235f12c50ca5c3ea))
* **cli:** pulse status reads a cluster ([#876](https://github.com/Miragon/pulse/issues/876)) ([0ee6225](https://github.com/Miragon/pulse/commit/0ee62253397cdaa8337fb579890fbd9bbf6c506a))
* **engine-connector:** engine_activity_counts counts a cluster's jobs without retries per element ([#869](https://github.com/Miragon/pulse/issues/869)) ([cd170fc](https://github.com/Miragon/pulse/commit/cd170fcfbbd27e521b427fa881553d10ff76f9a1))
* **engine-connector:** engine_format_incident_issue drafts a cluster's incident ([#868](https://github.com/Miragon/pulse/issues/868)) ([28a4b7d](https://github.com/Miragon/pulse/commit/28a4b7d50e91d37689ce20cd125ab5d1ff571484))
* **engine-connector:** engine_get_process_instance_variables reads a cluster ([#867](https://github.com/Miragon/pulse/issues/867)) ([7a457e3](https://github.com/Miragon/pulse/commit/7a457e3c06346e4f9dfebee535f451d7b548bef9))
* **engine-connector:** engine_inspect_process_instance reads a cluster ([#863](https://github.com/Miragon/pulse/issues/863)) ([a91e834](https://github.com/Miragon/pulse/commit/a91e8343f18e6de34e5096a66a65946dfe5af4b8))
* **engine-core,engine-connector:** a cluster's instance names its user tasks' key, creation and priority ([#871](https://github.com/Miragon/pulse/issues/871)) ([ec3d8a0](https://github.com/Miragon/pulse/commit/ec3d8a00a22b5ab3bf080bde6af4ad1e1f4507ac))
* **engine-core:** an instance's own variables, one of them whole ([#858](https://github.com/Miragon/pulse/issues/858)) ([25357ad](https://github.com/Miragon/pulse/commit/25357ade260e2b6694a2f01d6076ccf2a47f0b2e))
* **engine-core:** jobs, those without retries among them, searched and counted by both dialects ([#853](https://github.com/Miragon/pulse/issues/853)) ([389307a](https://github.com/Miragon/pulse/commit/389307affd04fbd08e3c2cd9878c0ea7583f9ba0))
* **engine-core:** open user tasks stand in the contract, counted and oldest first ([#862](https://github.com/Miragon/pulse/issues/862)) ([3a61f0e](https://github.com/Miragon/pulse/commit/3a61f0ef8204b9df3211d601b920427b5938fbb0))
* **screens,engine-connector,web:** a cluster's jobs view, and the web app's jobs page with it ([#859](https://github.com/Miragon/pulse/issues/859)) ([9b16343](https://github.com/Miragon/pulse/commit/9b1634368da3dbe226df01e52f7e3c06769b9293))
* **screens,engine-connector:** engine_get_screen lists jobs on both dialects ([#870](https://github.com/Miragon/pulse/issues/870)) ([9b85d11](https://github.com/Miragon/pulse/commit/9b85d119403b7c425ec35815bc1894fe8d779853))
* **screens,engine-connector:** engine_get_screen lists open user tasks ([#874](https://github.com/Miragon/pulse/issues/874)) ([f288b36](https://github.com/Miragon/pulse/commit/f288b36907110fda09442ed5ac553289e8136c0b))
* **screens,engine-connector:** engine_get_screen's incident list narrows by instance, element, type and time ([#873](https://github.com/Miragon/pulse/issues/873)) ([0c70d2a](https://github.com/Miragon/pulse/commit/0c70d2aa97f2549da28fa18ab2f5cceedf782a9f))
* **ui,blocks,engine-connector:** the version picker waits for a choice, and rows of one name tell themselves apart ([#857](https://github.com/Miragon/pulse/issues/857)) ([1cd91d8](https://github.com/Miragon/pulse/commit/1cd91d894a0a60d96ad5704a605dd32fec11e6f8))
* **ui,c8-core,engine-connector:** a cluster's jobs without retries in the overview, the process, engine_status and engine_process_stats ([#865](https://github.com/Miragon/pulse/issues/865)) ([0a12bf9](https://github.com/Miragon/pulse/commit/0a12bf97fc4486a2453c319266297ff0a1f64001))
* **ui,engine-connector:** engine_activity_counts counts a cluster's open user tasks ([#872](https://github.com/Miragon/pulse/issues/872)) ([ed3a70f](https://github.com/Miragon/pulse/commit/ed3a70f758d6d796e6bfb76132069e8e15b1db4d))


### Bug Fixes

* bump the gradle-dependencies group ([#881](https://github.com/Miragon/pulse/issues/881)) ([7e03ad7](https://github.com/Miragon/pulse/commit/7e03ad717b2c8aebb30ea22fc14eb7d1bcdbc9bd))
* **c7-core:** an element's filter finds the instances waiting only at its multi-instance body ([#843](https://github.com/Miragon/pulse/issues/843)) ([310a7d9](https://github.com/Miragon/pulse/commit/310a7d96064169e60a37f8c735904499e740a481))
* **engine-connector:** a task form's enum offers its values, and an instance that ended reads as ended ([#844](https://github.com/Miragon/pulse/issues/844)) ([811ef72](https://github.com/Miragon/pulse/commit/811ef72937e9ad17e0cdb3753ff16ddb8df729c3))
* **engine-connector:** the cockpit's forms write a Long beyond 2^53 with every digit ([#850](https://github.com/Miragon/pulse/issues/850)) ([d5de1d9](https://github.com/Miragon/pulse/commit/d5de1d930c071689a442c3fa883852438b3293c4))
* **widget-shell:** a wrong REST root, a host without message, a run without arguments and a timed-out write each get the right state ([#849](https://github.com/Miragon/pulse/issues/849)) ([f09d27f](https://github.com/Miragon/pulse/commit/f09d27fb936e2ae437beaba46e24b37c425bc9a2))

## [0.36.1](https://github.com/Miragon/pulse/compare/v0.36.0...v0.36.1) (2026-12-06)


### Performance Improvements

* **c8-core:** a call on a cluster names its incidents' versions from the versions it listed ([#835](https://github.com/Miragon/pulse/issues/835)) ([a209ca1](https://github.com/Miragon/pulse/commit/a209ca15f39b12cc10cf2d7918b713fcf482bd09))
* **ui:** counts share one formatter per locale and a chart places its references once per layout ([#836](https://github.com/Miragon/pulse/issues/836)) ([d4d2a95](https://github.com/Miragon/pulse/commit/d4d2a954c7a84ac71d63d21e3203eb93153229a2))

## [0.36.0](https://github.com/Miragon/pulse/compare/v0.35.0...v0.36.0) (2026-12-04)


### ⚠ BREAKING CHANGES

* **ui:** RampSeriesFinding's rule of @miragon/pulse-ui gains "red" (an alarm series beside another red series, which a chart refuses), so a page's exhaustive switch or Record over the rule adds a case for it. CountBadge's parameter is now the union (CountBadgeProps & { alarm?: null }) | CountBadgeAlarmProps, so props a page derives with Omit<ComponentProps<typeof CountBadge>, ...> no longer forward to it: type them as CountBadgeProps or CountBadgeAlarmProps instead.
* **engine-core:** `ProcessRuntime` of @miragon/pulse-engine-core requires `countIncidents` and `getIncident`, so an implementation outside this repository answers both.
* **engine-core,board,screens:** BadgeData.incidentsInCalledInstances of @miragon/pulse-board and ElementBadgeData.incidentsInCalledInstances of @miragon/pulse-screens are number | null (null on an undivided badge), and so is the last figure of a badge in ProcessFiguresData of @miragon/pulse-screens/testing. BoardVocabulary.JSON_VERSION and ScreenFormat.JSON_VERSION are 2, so a reader of version 1 refuses the forms engine_get_board and engine_get_screen now answer. UiMessages.bpmn of @miragon/pulse-ui gains the required countIncidentsUndivided, so a whole catalog built by hand adds it; an override through UiMessagesOverride needs nothing.

### Features

* **engine-connector,c8-core:** engine_process_stats reads a cluster ([#794](https://github.com/Miragon/pulse/issues/794)) ([b64fa74](https://github.com/Miragon/pulse/commit/b64fa74d71f31d29abffd4fab895b086b3749fbc))
* **engine-connector,web:** engine_status and the web app's verdict read a cluster ([#778](https://github.com/Miragon/pulse/issues/778)) ([5f97898](https://github.com/Miragon/pulse/commit/5f9789893d2784046125810f9df8e59731c01cb5))
* **engine-connector,web:** the cockpit's overview and incidents read a cluster, and the web app's incidents page with them ([#800](https://github.com/Miragon/pulse/issues/800)) ([fe26056](https://github.com/Miragon/pulse/commit/fe260567c188d552a1af24e2171dd50614e47f10))
* **engine-connector,widget-shell:** the cockpit's instance and its history read a cluster ([#803](https://github.com/Miragon/pulse/issues/803)) ([9f6b03f](https://github.com/Miragon/pulse/commit/9f6b03fc32963f0abb3a6426ea98d0129e6e059d))
* **engine-connector:** a cluster's incident causes, incident view and activity incidents ([#809](https://github.com/Miragon/pulse/issues/809)) ([4cbde72](https://github.com/Miragon/pulse/commit/4cbde72e8089bce3f76e2d2f95e5b0590b77e890))
* **engine-connector:** engine_activity_counts reads a cluster ([#779](https://github.com/Miragon/pulse/issues/779)) ([c12abe7](https://github.com/Miragon/pulse/commit/c12abe7b5f974d3b95b443ce201aef7263a922e9))
* **engine-connector:** the cockpit's instance list reads a cluster ([#805](https://github.com/Miragon/pulse/issues/805)) ([ae0acf1](https://github.com/Miragon/pulse/commit/ae0acf155b891fd5ce4540634d04d94b0bf1063d))
* **engine-connector:** the cockpit's process reads a cluster ([#802](https://github.com/Miragon/pulse/issues/802)) ([5856987](https://github.com/Miragon/pulse/commit/5856987e38f9070fac809e87b350586ac94eb2b5))
* **engine-core,board,screens:** element statistics say where a container stays undivided ([#775](https://github.com/Miragon/pulse/issues/775)) ([69f4317](https://github.com/Miragon/pulse/commit/69f43171180348b69de9bf3f3b7806f904f3c20f))
* **engine-core:** a process's tenant in the instance and incident filters ([#790](https://github.com/Miragon/pulse/issues/790)) ([3222f32](https://github.com/Miragon/pulse/commit/3222f325100501434af11d81f172dae4cad2828b))
* **engine-core:** incidents by element and type, their count, and an incident by its id ([#799](https://github.com/Miragon/pulse/issues/799)) ([262f26d](https://github.com/Miragon/pulse/commit/262f26db69a324712bf751b79cc541d25cfe880d))
* **engine-core:** instances by when they started or ended, incidents by when they were raised ([#789](https://github.com/Miragon/pulse/issues/789)) ([e6ca91a](https://github.com/Miragon/pulse/commit/e6ca91af33e2856a97c6014706ce66463f67eaef))
* **engine-core:** the live verdict and the incident cause stand in the contract ([#774](https://github.com/Miragon/pulse/issues/774)) ([2398186](https://github.com/Miragon/pulse/commit/2398186e9a545c4024e41c026baf2b27e2859ce0))
* **pulse-artifact:** the build-free path at the newest release two weeks old ([#777](https://github.com/Miragon/pulse/issues/777)) ([0c10bf3](https://github.com/Miragon/pulse/commit/0c10bf357d51b2664afe953f61c5e46162f704f5))
* **pulse-artifact:** the skill builds a page over your own connector too ([#807](https://github.com/Miragon/pulse/issues/807)) ([76af0dd](https://github.com/Miragon/pulse/commit/76af0ddfe3188747e1b9b17578edee399c2c0a2d))
* **screens,engine-connector:** a cluster's open incidents as a screen ([#773](https://github.com/Miragon/pulse/issues/773)) ([4ccf604](https://github.com/Miragon/pulse/commit/4ccf6048dfcc0d45c0a5652dd82b3137ea4509fc))
* **screens,engine-connector:** engine_get_screen lists instances and finds one ([#772](https://github.com/Miragon/pulse/issues/772)) ([3ff3852](https://github.com/Miragon/pulse/commit/3ff3852ac65ef15f12e6372b7ceb3627952b1149))
* **templates:** the artifact template charts a read-only tool of any connector ([#804](https://github.com/Miragon/pulse/issues/804)) ([9d054c3](https://github.com/Miragon/pulse/commit/9d054c3d2277ea279796bcc5018e6f29cdd49545))
* **templates:** the recorder signs in by header too, and a recording is named by its page ([#798](https://github.com/Miragon/pulse/issues/798)) ([0b211bf](https://github.com/Miragon/pulse/commit/0b211bf4788dab964dd2a975d4be3a91ed36d5c2))
* **ui:** a calendar of a year in weeks on the heat grid's cells ([#816](https://github.com/Miragon/pulse/issues/816)) ([1ffc771](https://github.com/Miragon/pulse/commit/1ffc7719936ce1709679d2e73721b99101c275ee))
* **ui:** a chart marks a target as a neutral line with its words ([#801](https://github.com/Miragon/pulse/issues/801)) ([7e3b563](https://github.com/Miragon/pulse/commit/7e3b563063cc4c67032ab107d443d79534bca8a0))
* **ui:** a heat grid on the ramp's five bands, red bands for incident counts ([#806](https://github.com/Miragon/pulse/issues/806)) ([5fbb648](https://github.com/Miragon/pulse/commit/5fbb648f793d90ee31572d01abc5863e174c4e60))
* **ui:** a lower bound shows on the plot ([#820](https://github.com/Miragon/pulse/issues/820)) ([786d48d](https://github.com/Miragon/pulse/commit/786d48d0f97c7358b7f1aad1c7f22802b4ba1804))
* **ui:** a page names its own alarm on a count, a state and one chart series ([#822](https://github.com/Miragon/pulse/issues/822)) ([3046352](https://github.com/Miragon/pulse/commit/3046352a3801d5e796743eba532391f7bc0fb29b))
* **ui:** chart data helpers in ./format ([#776](https://github.com/Miragon/pulse/issues/776)) ([542bcfe](https://github.com/Miragon/pulse/commit/542bcfe522cd999b5191033616fe02eea359955b))
* **ui:** charts write a unit of the page's ([#792](https://github.com/Miragon/pulse/issues/792)) ([9626c96](https://github.com/Miragon/pulse/commit/9626c96f6f415ad5a9f4530ac128fff2a4a97c17))
* **ui:** small multiples share one value axis ([#819](https://github.com/Miragon/pulse/issues/819)) ([a47112e](https://github.com/Miragon/pulse/commit/a47112ea37c8197ca265d60cc64ddfa34e6c227e))
* **ui:** stacked bars of disjoint counts ([#815](https://github.com/Miragon/pulse/issues/815)) ([fca8ac0](https://github.com/Miragon/pulse/commit/fca8ac0bb05c3e202d2a1da3d78a27e5e03d316e))
* **widget-shell,templates:** recordings, replay and live development work per connector ([#808](https://github.com/Miragon/pulse/issues/808)) ([bf84848](https://github.com/Miragon/pulse/commit/bf848485bbff7db32cf5b26b615cc4a89eade04d))
* **widget-shell:** a page's read checks its answer, and a failure names its connector ([#791](https://github.com/Miragon/pulse/issues/791)) ([6b836b5](https://github.com/Miragon/pulse/commit/6b836b5c54771c9eefc5ed773a59d508e64f71a2))
* **widget-shell:** a recording holds each server's tool list, and ./testing checks a copy against it ([#810](https://github.com/Miragon/pulse/issues/810)) ([f68ff67](https://github.com/Miragon/pulse/commit/f68ff67979484986bfdf84e42d1d21afaf699954))


### Bug Fixes

* bump @miragon/modeler-shell from 0.14.2 to 0.15.0 in the vscode group across 1 directory ([#784](https://github.com/Miragon/pulse/issues/784)) ([639368f](https://github.com/Miragon/pulse/commit/639368fa91a899d65d9cc5d40ed48210b5ae61ba))
* bump gradle-wrapper ([#782](https://github.com/Miragon/pulse/issues/782)) ([a3a656d](https://github.com/Miragon/pulse/commit/a3a656d00d5e32558f80ba0e57bdba9a6ced8286))
* bump the npm-dependencies group across 3 directories with 13 updates ([#795](https://github.com/Miragon/pulse/issues/795)) ([a0dbea4](https://github.com/Miragon/pulse/commit/a0dbea4b3fa4d9e6f0f2d23b86ba2c75f4f68bc8))
* **c8-core,engine-connector,widget-shell:** a cluster's counts are shared only inside the call that read them ([#830](https://github.com/Miragon/pulse/issues/830)) ([a7dabd7](https://github.com/Miragon/pulse/commit/a7dabd79ba6e572f711da1a6760a130c690a8039))
* **c8-core,engine-connector:** a call on a cluster reads each count once ([#828](https://github.com/Miragon/pulse/issues/828)) ([49650a0](https://github.com/Miragon/pulse/commit/49650a07e89a930177dcb07b4cb9fc958ec9cb4a))
* **c8-core,engine-connector:** incidents name their processes in a few searches, not a GET per definition ([#823](https://github.com/Miragon/pulse/issues/823)) ([19579e0](https://github.com/Miragon/pulse/commit/19579e08ea548bd11135f27f6a20c13e8893993f))
* **c8-core:** an incident page holds its limit, a walk reads to its end or says where it stopped, a deleted version is never the latest ([#769](https://github.com/Miragon/pulse/issues/769)) ([b30820b](https://github.com/Miragon/pulse/commit/b30820bb72a355db34c3eacc083beedc0f3e377f))
* **c8-core:** an instance reads its variable scopes in a few searches, not a GET each ([#821](https://github.com/Miragon/pulse/issues/821)) ([6b22708](https://github.com/Miragon/pulse/commit/6b227082614a5b7cf39ac5a2c435597c073acc43))
* **c8-core:** an instance's jobs come in pages one row larger than the keys a search names ([#824](https://github.com/Miragon/pulse/issues/824)) ([b09bd24](https://github.com/Miragon/pulse/commit/b09bd246c63ff27adc68131407cb97e0caabd75b))
* **c8-core:** an instance's wait states read each job, task and subscription once, not per element ([#826](https://github.com/Miragon/pulse/issues/826)) ([b8e8f0e](https://github.com/Miragon/pulse/commit/b8e8f0e2e24a8a0aa8fb14f4662c64ad017e4e29))
* **c8-core:** readers that ask for one diagram at once share its read ([#817](https://github.com/Miragon/pulse/issues/817)) ([418e52d](https://github.com/Miragon/pulse/commit/418e52dc5a0d55e1382d98834dcfb1adceecff48))
* **engine-connector:** a cluster's routes and feeds read through one runtime per call ([#827](https://github.com/Miragon/pulse/issues/827)) ([c78284a](https://github.com/Miragon/pulse/commit/c78284a5cf9e2da87bf39c370c2b488ff8e2e05c))
* **ui,widget-shell:** a section that fails to render fails alone ([#788](https://github.com/Miragon/pulse/issues/788)) ([d6e7804](https://github.com/Miragon/pulse/commit/d6e7804fed8fcebdee4e300951113f9db39312fd))
* **ui:** a negative value draws below a zero line ([#786](https://github.com/Miragon/pulse/issues/786)) ([09f7c35](https://github.com/Miragon/pulse/commit/09f7c354a59267ea142ae5ea9dc58c2f7b4db94c))
* **widget-shell:** a chat view refuses a read of another connector, and a page outside Pulse gets neutral hints ([#787](https://github.com/Miragon/pulse/issues/787)) ([e20a46f](https://github.com/Miragon/pulse/commit/e20a46f971d1f2a88c8054f7666812a417d7add5))


### Performance Improvements

* **http,c8-core,cli:** the lossless JSON parse skips its reviver where no integer needs it ([#829](https://github.com/Miragon/pulse/issues/829)) ([fe2d47b](https://github.com/Miragon/pulse/commit/fe2d47b0d4fb76f6f4346cb8f8bb657c9b45baf3))

## [0.35.0](https://github.com/Miragon/pulse/compare/v0.34.0...v0.35.0) (2026-11-29)


### ⚠ BREAKING CHANGES

* **engine-core,web:** InstanceDetail.truncated of @miragon/pulse-engine-core is an object of four flags ({ path, incidents, waitStates, variables }), no longer a boolean: an implementation of ProcessRuntime outside this repository answers each list's cut, and a reader asks the list it shows. InstanceScreenModel.truncated of @miragon/pulse-screens/builder is replaced by cut, the lists the engine cut by the form's names.
* **runtime-view,vscode,orca,profile,http,cli,widget-shell:** @miragon/pulse-profile's isSecretHeader marks every header whose name holds auth, cookie, credential, jwt, key, passwd, password, secret, session or token, so a project file or a server's profile file that stores such a header (Ocp-Apim-Subscription-Key, X-Auth-Key, X-Session-Id, Idempotency-Key ...) is refused with secret-header, as one with Authorization is; move it to your own config file. The CLI masks these headers in previews and traces and in what the engine sends back, and the server's trace log redacts them. Its JSON Schema marks them deprecated in an editor. isLoopbackHost and credentialsInClearText take only localhost, 127.0.0.1 and [::1] as loopback: a credential over plain http to another address of 127.0.0.0/8 refuses a Camunda 8 profile of the MCP server and the target in VS Code and Orca, a token sent there draws the CLI's warning and an OAuth URL there fails as CONFIG (exit 3); the MCP server's own sign-in refuses an http issuer or endpoint there or under .localhost (keycloak.localhost, say), and MCP_URL there over http no longer starts the web app. Use https or one of the three hosts. @miragon/pulse-http's MetadataNeeds requires reachesThisMachine beside isLoopback (pass the profile format's): serverMetadata and keyMetadata refuse a remote issuer's endpoint or key set on a host it names, so the CLI now also refuses one under .localhost, and the CLI and the server's sign-in and gate one on 0.0.0.0, [::] or an IPv4-mapped 127.0.0.0/8 address; an issuer under .localhost, on 0.0.0.0 or [::] or on an IPv4-mapped 127.0.0.0/8 address counts as on this machine in the CLI now, and one on 0.0.0.0, [::] or an IPv4-mapped address in the server's sign-in and gate (.localhost already did there), so it may name endpoints on loopback.
* **widget-shell,web,mcp-server,docs:** @miragon/pulse-widget-shell's webToolCaller takes the session's name beside its CSRF token (pass the session readWebSession read); SIGNED_OUT_REASONS and SignedOutReason hold signed_out_local, WEB_CODES holds sessionChanged, WEB_PATHS endSession and WEB_QUERY provider. POST /app/auth/logout of a session with the hint answers /app/auth/end-session as the next place; without a session it answers 200 and where to go to a request of the app's own page (403 to any other), no longer 401. Behind a provider whose web client does not say endsWithoutHint (Auth0, WorkOS, Better Auth, Convex, the generic OpenID Connect provider, a root's own) a sign-out without the hint ends the Pulse session alone and answers signed_out_local, no longer the provider's end of its session. The login cookie is __Host-pulse-login.<key>: a sign-in started before the upgrade fails once at its callback.
* **c7-core,engine-connector,cli,board,screens:** c7-core's `definitionStatus` and `groupIncidents` (and so `readStatus`) give a row per process, a key in one tenant, instead of one per key, and the engine connector's health summary counts processes, so an engine with a key in several tenants lists it once per tenant; `pulse status --output json` and engine_status follow, and a group's finding names its tenant. An engine without tenants reads as before. Ratchet-Exception: the text a model reads grows by the tenantId of engine_process_stats and  engine_activity_counts and the instructions' tenant rule for counts, less what  engine_activity_counts' description saves (183 characters): tools-read-only 22068 to 22251,  tools-operations 28137 to 28320, tools-admin 37676 to 37859, tools-mixed-read-only 22428 to 22611,  tools-mixed-operations 28497 to 28680, tools-mixed-admin 38036 to 38219 characters. Ratchet-Exception: the widget bundle grows by a top failure's processes and tenant, a board  diagram's tenant in its words and its drill (the commit before last) and the decoding of a name's  references the reader shares with the board's builder (the commit before): 354470 (main) to 354569  bytes gzip, its ceiling from 354500 to 354600; the web app's page script, which embeds them,  345379 (main) to 345472 bytes gzip, its ceiling from 345400 to 345500.
* **c7-core,engine-core,board,blocks,runtime-view:** @miragon/pulse-c7-core's instancesWithIncident(port, scope) returns a WithIncidentListing ({ instances, stopped }) of at most LISTED_WITH_INCIDENT_MOST instances instead of the array of every instance with an open incident in the scope.
* **widget-shell,templates,mcp-server,docs:** recordToolCalls(callTool) takes a second argument, { reads, keepText? }, the read of every tool the page calls, and refuses a call to a tool without one. A copy of the Claude artifact template adds src/data/recorded-reads.ts, the new scripts/record.ts, the keepText field of fixtures/fixture.ts and the DiagramXml type of src/data/process-dashboard.ts, then runs pnpm record -- --from fixtures/<key>.json once. Recordings keep their format and replay as before. Refs #693
* **cli:** in a repository whose project file's default names a profile your config file holds too, a command without --profile, PULSE_CLI_PROFILE or a URL no longer runs against your own defaultProfile (when that is another profile) but fails with CONFIG (exit 3). Name the profile with --profile or PULSE_CLI_PROFILE, or give a URL; making it your defaultProfile with `pulse config use <profile>` works too, and then applies outside the repository as well.
* **engine-core,c7-core,c8-core,screens,web:** engine-core's `DefinitionRef`, `CalledProcess` and `CalledInstance` require `tenantId`; `ProcessRuntime.listVersions` takes the tenant and `getCalledProcesses` the calling version's id and tenant. c7-core's `DefinitionRow` requires `tenantId`. c8-core's `C8Runtime` follows the contract: `listVersions(bpmnProcessId, tenantId)`, and `getCalledProcesses` takes a `CallingVersion` instead of a version's id.
* **c7-core,engine-connector,cli:** @miragon/pulse-c7-core's rootIncidentCounts takes the open incidents read as { items, truncated } (a ListResult) instead of a bare array, so its count outside any process can say where it is a lower bound; RootIncidentCounts gains outsideAnyProcess.
* **c7-core,engine-connector,cli:** `definitionStatus`, `unknownKeys` and `groupIncidents` of `@miragon/pulse-c7-core/testing` take the parsed statistics rows (`definitionStatisticsOf`), and `readStatus` fails a statistics answer it cannot read as the reason `unexpected-answer` instead of reading a row without its definition under the key its id names, and a batch count it cannot read the same way instead of as 0. `StatusData.batches.running` counts every running batch, no longer the first 100.
* **c7-core,engine-connector:** @miragon/pulse-c7-core no longer exports engineInstanceSearch, which built the search's OR query without the flags; searchedInstances(filters, term) builds the bodies with them, and countSearchedInstances and pageSearchedInstances read them.

### Features

* **board,runtime-view:** a deadline per engine on every board build ([#736](https://github.com/Miragon/pulse/issues/736)) ([243cd9f](https://github.com/Miragon/pulse/commit/243cd9f8a1e265ccf2e7090b010bf1b354c568b5))
* **c8-core,c8-adapter,engine-core,c7-core,cli:** the tenant laws pass on a Camunda 8 cluster with tenants, and pulse retry retries one process of a key ([#751](https://github.com/Miragon/pulse/issues/751)) ([c65f4c2](https://github.com/Miragon/pulse/commit/c65f4c2966336281d91662855d821f4a2ce5a7b9))
* **engine-connector,widget-shell,templates,mcp-server:** a Claude artifact on a Camunda 8 cluster, proven end to end ([#757](https://github.com/Miragon/pulse/issues/757)) ([d6b44f0](https://github.com/Miragon/pulse/commit/d6b44f0e997d4e663d405b34874d2dfdfd0cbe87))
* **engine-core,c7-core,c8-core,screens,web:** a process is a key in one tenant, on every screen and in the editors ([#740](https://github.com/Miragon/pulse/issues/740)) ([582cdfc](https://github.com/Miragon/pulse/commit/582cdfc0bece88ead2aa91bf4b9a59b39237e365))
* **engine-core,web:** an instance's lists each say whether they are capped, Camunda 8 boards lead to the incident, the search at history level NONE, Copy link ([#754](https://github.com/Miragon/pulse/issues/754)) ([cb5072c](https://github.com/Miragon/pulse/commit/cb5072c903d72298c5895df9e784768142f02000))
* **templates,mcp-server,playground:** the Claude artifact epic's criteria held by tests, and pnpm dev renders a copy live with MCP_URL ([#753](https://github.com/Miragon/pulse/issues/753)) ([3719ba5](https://github.com/Miragon/pulse/commit/3719ba52aafd5865f42c73866034712ebfe4778f))
* **vscode,c8-adapter:** a Camunda 8 shop sandbox, started with one command ([#759](https://github.com/Miragon/pulse/issues/759)) ([c87ab49](https://github.com/Miragon/pulse/commit/c87ab49beafd8ab33874031c1443ea42a6c00c83))
* **vscode,runtime-view,profile,cli,c8-adapter:** Add Engine for Camunda 8 SaaS and Self-Managed, a VS Code e2e on Camunda 8, Operate links on SaaS's unified host ([#758](https://github.com/Miragon/pulse/issues/758)) ([c0c475d](https://github.com/Miragon/pulse/commit/c0c475d0bc862ccec40e5283bb4f66e6372b826d))
* **widget-shell,templates,mcp-server,docs:** artifact pages start from the template in the system font, the skill installs from its release's tag, and a recording keeps only what the page reads ([#744](https://github.com/Miragon/pulse/issues/744)) ([a1ce728](https://github.com/Miragon/pulse/commit/a1ce728aa33ad651bc600df555768ba7a9858d0a))


### Bug Fixes

* **blocks,web,engine-connector:** the web app keeps the reader's place: the filter bar's tab order and controls, the instance's tab, the drawer's focus, the cockpit's trail on Back ([#761](https://github.com/Miragon/pulse/issues/761)) ([23c0e1b](https://github.com/Miragon/pulse/commit/23c0e1b8a58bca4679295336eb752b4097c028b0))
* bump distroless/nodejs24-debian13 in /apps/cli ([#707](https://github.com/Miragon/pulse/issues/707)) ([b95f285](https://github.com/Miragon/pulse/commit/b95f28593585ac633149b88717d5a0fa00e569d7))
* bump the npm-dependencies group across 2 directories with 18 updates ([#683](https://github.com/Miragon/pulse/issues/683)) ([6192b57](https://github.com/Miragon/pulse/commit/6192b577ea17373bcebdaaff1c93d303bda554cd))
* bump the npm-dependencies group across 3 directories with 6 updates ([#709](https://github.com/Miragon/pulse/issues/709)) ([3187115](https://github.com/Miragon/pulse/commit/31871152722edc129637d7299d0abec823891e13))
* bump the vscode group across 1 directory with 2 updates ([#623](https://github.com/Miragon/pulse/issues/623)) ([ed523ea](https://github.com/Miragon/pulse/commit/ed523eac71570f3856f93e91e6df35c41466796e))
* **c7-core,c7-client,engine-connector:** an instance's history comes in one total order, each step once across pages ([#727](https://github.com/Miragon/pulse/issues/727)) ([6ea3d4c](https://github.com/Miragon/pulse/commit/6ea3d4cd2a5a705f6959488b71a4e7e3b1e76043))
* **c7-core,engine-connector,cli,board,screens:** the status triage and the process numbers count per process, a board's diagram names its tenant ([#747](https://github.com/Miragon/pulse/issues/747)) ([842216e](https://github.com/Miragon/pulse/commit/842216e7f274fa7305998818c2f677ac6c8bbbb7))
* **c7-core,engine-connector,cli:** one fold of the definition statistics on every surface, and the status counts its batches ([#726](https://github.com/Miragon/pulse/issues/726)) ([a71e920](https://github.com/Miragon/pulse/commit/a71e92023e31cc3e1467567c58921001a4935e6a))
* **c7-core,engine-connector,cli:** the root incidents outside any process are a count of their own on engine_status, the CLI's status, the overview's health and the verdict feed ([#735](https://github.com/Miragon/pulse/issues/735)) ([babbac2](https://github.com/Miragon/pulse/commit/babbac255adb1d8700c31579163549e847bbe8ca))
* **c7-core,engine-connector,widget-shell:** an activity's incidents page by cursor with Load more, a call activity never read whole per page ([#730](https://github.com/Miragon/pulse/issues/730)) ([a31617c](https://github.com/Miragon/pulse/commit/a31617ce47311c11dd08ebee6ce066c41d71e9f5))
* **c7-core,engine-connector:** With incident under a search counts and lists only the instances with an open incident ([#720](https://github.com/Miragon/pulse/issues/720)) ([1cd284a](https://github.com/Miragon/pulse/commit/1cd284acef9272c489ae12600091b5b37610438f))
* **c7-core,engine-core,board,blocks,runtime-view:** the instance search lists at most 5,000 instances with incident, and every list that holds a part says so ([#746](https://github.com/Miragon/pulse/issues/746)) ([a0faf20](https://github.com/Miragon/pulse/commit/a0faf206bfe4ad5c47dddf80f2c348e48042bfcd))
* **c7-core,screens:** the instance screen keeps every root incident, a multi-instance body's on its element, and counts cut lists as lower bounds ([#729](https://github.com/Miragon/pulse/issues/729)) ([15efcc1](https://github.com/Miragon/pulse/commit/15efcc1da42260a94b0e21865d19216d6852b7e4))
* **c7-core:** a multi-instance body counts on its element, and an incident outside any process fails no search ([#722](https://github.com/Miragon/pulse/issues/722)) ([d1c0ba1](https://github.com/Miragon/pulse/commit/d1c0ba18f44ee7978db58ea7d5c8771df4c0ed8f))
* **c7-core:** a run of more than 500 tied incidents pages at plain offsets, no request over 500 rows ([#724](https://github.com/Miragon/pulse/issues/724)) ([3cbd1d9](https://github.com/Miragon/pulse/commit/3cbd1d90dff00530047f0e167a27f19355eda62e))
* **c7-core:** no request to the history carries more than 500 instance ids ([#721](https://github.com/Miragon/pulse/issues/721)) ([c94c082](https://github.com/Miragon/pulse/commit/c94c0828f0c203aa47340a51b485eaa005ccb18d))
* **c7-core:** the status triage reads its 2,000 newest incidents in a total order ([#728](https://github.com/Miragon/pulse/issues/728)) ([829e03e](https://github.com/Miragon/pulse/commit/829e03ed1613bab65eec90b701ba9453e13fca7b))
* **cli:** a project default your file replaces fails loud, plan-migration replaces only with --replace, a throttled token endpoint is RETRY_LATER ([#745](https://github.com/Miragon/pulse/issues/745)) ([073dfa5](https://github.com/Miragon/pulse/commit/073dfa5a07c7a1b8f8cedc5ddf07d296c8f3c391))
* **deps:** lucide-react 1.79.0 in every package and template ([#742](https://github.com/Miragon/pulse/issues/742)) ([1f95e21](https://github.com/Miragon/pulse/commit/1f95e211fd12f9d47dd908ea0e836ec0e8bef6df))
* **engine-connector,c7-core,cli,c7-adapter:** the overview's last hour, activities and top failures count the processes' root incidents alone, held by a recorded status world ([#739](https://github.com/Miragon/pulse/issues/739)) ([f0e9170](https://github.com/Miragon/pulse/commit/f0e9170550b402d4751f1098f155e3640e095793))
* **engine-connector,engine-core,c8-core:** the Camunda 8 scope follows the dialect marks, engine-core's admission table, version-tag call targets read once ([#743](https://github.com/Miragon/pulse/issues/743)) ([21ab812](https://github.com/Miragon/pulse/commit/21ab812bf5d494fa0bd2cb53e8a017a373294a2a))
* **engine-connector,ui:** the chat's focus shows and stays, its forms and rows say what they act on ([#763](https://github.com/Miragon/pulse/issues/763)) ([c416d7c](https://github.com/Miragon/pulse/commit/c416d7c999a0bd9f3222b417b3b252ef2aecc786))
* **engine-connector,web:** the chat cockpit reads a process, a key in one tenant, on its process view, overview, incidents, lists and drills ([#741](https://github.com/Miragon/pulse/issues/741)) ([337f3d0](https://github.com/Miragon/pulse/commit/337f3d0efa232073ed9c32deb33ca4654cdcbab8))
* **engine-connector:** element counts read only held versions, each floor bounded per caller ([#737](https://github.com/Miragon/pulse/issues/737)) ([ab1b8c8](https://github.com/Miragon/pulse/commit/ab1b8c86af91cccb723ff76085c093d7c9cdc84f))
* **engine-connector:** engine_process_stats keys its floor on the range it reads, cut to whole minutes, and builds one at a time per engine ([#738](https://github.com/Miragon/pulse/issues/738)) ([d6e52bd](https://github.com/Miragon/pulse/commit/d6e52bd9edd7356437e3ef016c30a9292aab386d))
* **engine-connector:** one statistics read per engine and caller in 30 s, the health floored on it ([#734](https://github.com/Miragon/pulse/issues/734)) ([e9b2f84](https://github.com/Miragon/pulse/commit/e9b2f849f84e6d6893d26946c0b3773d5b5b731c))
* **engine-connector:** the overview at history level none says the engine writes no history while an instance runs ([#725](https://github.com/Miragon/pulse/issues/725)) ([b06ffaf](https://github.com/Miragon/pulse/commit/b06ffaf7ab1766b0d2001f5150c0635ac9565700))
* **playground,templates,engine-connector,c7-core:** the call activity reads "Assess customer creditworthiness", a widget test passes at midnight, routeOf splits its templates once ([#755](https://github.com/Miragon/pulse/issues/755)) ([9217228](https://github.com/Miragon/pulse/commit/92172287a110cffb6be98f47f103f8d47b1af8b1))
* **runtime-view,vscode,orca,profile,http,cli,widget-shell:** a write whose panel went away is dropped, the confirmation rules live once, one secret header rule, loopback and this machine defined once each ([#752](https://github.com/Miragon/pulse/issues/752)) ([cf10cc3](https://github.com/Miragon/pulse/commit/cf10cc33625420dd85b52229f187dc9055418ed3))
* **ui,widget-shell:** artifact refusals worded for whoever can act, permanent engine and process refusals, one icon context across the browser bundles ([#714](https://github.com/Miragon/pulse/issues/714)) ([f5a8cc3](https://github.com/Miragon/pulse/commit/f5a8cc3435b32be251d2ad62ed883d485072826f))
* **vscode,orca,runtime-view:** editor panels keep their state across reloads and the plan editor maps every element ([#764](https://github.com/Miragon/pulse/issues/764)) ([6eb1192](https://github.com/Miragon/pulse/commit/6eb11922fa11f55567ecb49868e4de6e86a391fa))
* **web:** one read per engine at a time on the start page and the search, and a down engine said at once on both ([#723](https://github.com/Miragon/pulse/issues/723)) ([0a6d820](https://github.com/Miragon/pulse/commit/0a6d820909d0ea9dc4dd3bfb9418d5da3d81f1fd))
* **widget-shell,ui,templates:** an artifact page's gate stays closed, its end events keep a lower bound, and Try again keeps the focus ([#706](https://github.com/Miragon/pulse/issues/706)) ([b57c171](https://github.com/Miragon/pulse/commit/b57c171927dc01a3aa291c1a50c9ad805a095ced))
* **widget-shell,web,mcp-server,docs:** a login cookie per sign-in, a tab goes on after another tab's sign-in, a sign-out ends the provider's session or says it did not ([#749](https://github.com/Miragon/pulse/issues/749)) ([f43bcba](https://github.com/Miragon/pulse/commit/f43bcbad70fe51f78d6b96517b0d9d2e46ea7592))
* **widget-shell,web:** a read hands its call TanStack's signal, so a read the reader left frees its engine's lane at once and a Claude artifact drops its answer ([#748](https://github.com/Miragon/pulse/issues/748)) ([ca4118c](https://github.com/Miragon/pulse/commit/ca4118c73e115b804a130bde9e712d375b13ba6f)), closes [#691](https://github.com/Miragon/pulse/issues/691)


### Performance Improvements

* **c7-core:** a process list and a version list read only what they show, an incident and a call only the versions they name ([#732](https://github.com/Miragon/pulse/issues/732)) ([9a69e88](https://github.com/Miragon/pulse/commit/9a69e88e29c55cb1334d9ad7a391733422bf22b2))
* **c8-core:** call targets read the latest versions of the processes a version calls, by their ids ([#718](https://github.com/Miragon/pulse/issues/718)) ([eec49af](https://github.com/Miragon/pulse/commit/eec49af6d395f99b0ad802d8be0f275d4b6af7a1))
* **http:** maskJsonText masks an error answer in one pass, each secret form compiled once ([#719](https://github.com/Miragon/pulse/issues/719)) ([7124227](https://github.com/Miragon/pulse/commit/7124227b84a49635c2f4ad0a99690e8672440bb0))

## [0.34.0](https://github.com/Miragon/pulse/compare/v0.33.0...v0.34.0) (2026-11-26)


### Features

* **widget-shell,templates:** a Claude artifact entry and page reads in widget-shell, and a thinner artifact template held to the server ([#678](https://github.com/Miragon/pulse/issues/678)) ([429a494](https://github.com/Miragon/pulse/commit/429a4942d32b7753779eaf47e8cd43580580de5d))

## [0.33.0](https://github.com/Miragon/pulse/compare/v0.32.0...v0.33.0) (2026-11-26)


### Features

* **vscode:** a Claude Code plugin that writes board files, and the repo skills go ([#648](https://github.com/Miragon/pulse/issues/648)) ([c3ea54b](https://github.com/Miragon/pulse/commit/c3ea54b7f0ff4f6fd8fe44a49aef55c3db30e586))
* **widget-shell:** ADFS's audience of a Web API whose identifier is no URL ([#679](https://github.com/Miragon/pulse/issues/679)) ([75b4b99](https://github.com/Miragon/pulse/commit/75b4b99e6a1d0b5cb151572f0f079c0f56d696a6))


### Bug Fixes

* **c7-core:** incidents raised at one instant page without gaps or repeats ([#680](https://github.com/Miragon/pulse/issues/680)) ([af84fb1](https://github.com/Miragon/pulse/commit/af84fb1737d18c0ed162fcdce6c27cd755fd1fdc))
* **templates:** the artifact template's tests follow CONNECTOR_NAME, and pnpm shot takes an installed Chrome ([#676](https://github.com/Miragon/pulse/issues/676)) ([d2f3e11](https://github.com/Miragon/pulse/commit/d2f3e1148a2148cb87e49d0c97f691f5b2d37ccd))

## [0.32.0](https://github.com/Miragon/pulse/compare/v0.31.0...v0.32.0) (2026-11-24)


### ⚠ BREAKING CHANGES

* **ui,engine,templates:** @miragon/pulse-widget-shell/widgets no longer exports FreshnessStamp; import it from @miragon/pulse-ui. The kit's UiMessages catalog has three more sections (freshness, sectionState, pageError), so a complete catalog built by hand adds them.

### Features

* **cli,vscode:** migration plans written with pulse plan-migration and previewed in Pulse for VS Code ([#656](https://github.com/Miragon/pulse/issues/656)) ([ec7c7df](https://github.com/Miragon/pulse/commit/ec7c7dfd344b195fb4d7850463f2d236eb05d623))
* **runtime-view,vscode:** migration plans edited in diagrams, mapped by drag and drop as in the Camunda 7 Cockpit ([#659](https://github.com/Miragon/pulse/issues/659)) ([be68b69](https://github.com/Miragon/pulse/commit/be68b6935359d430475f40844f1c557e04d77fb2))
* **ui,engine,templates:** Claude artifacts on Pulse, a live process dashboard in minutes with three calls a load ([#674](https://github.com/Miragon/pulse/issues/674)) ([447e1dc](https://github.com/Miragon/pulse/commit/447e1dcef92a7ccfe6268bae6f11a4066aa769e0))

## [0.31.0](https://github.com/Miragon/pulse/compare/v0.30.0...v0.31.0) (2026-11-22)


### ⚠ BREAKING CHANGES

* **web:** `DefinitionSummary` and `VersionSummary` of @miragon/pulse-engine-core require `incidents`, the open root incidents of a process over every version and of a version (with `incidentsAtLeast: true` where the engine stopped counting), held by two new read laws: an implementation of `ProcessRuntime` outside this repository answers them. `ProcessRowData` of @miragon/pulse-screens, and so `EngineScreenData`, requires `incidents` (with `incidentsAtLeast` where the engine stopped counting): a producer of the engine screen's JSON form outside this repository writes it, and `ProcessTable` of @miragon/pulse-blocks reads it; the `/testing` entry's `ScreenFigures.engine` rows end with the incidents and whether they are a lower bound, six figures where they held four. c7-core's definition statistics read asks `rootIncidents=true`, and c8-core's definitions and versions search a cluster's incidents, so recorded answers of the old requests no longer serve them.
* **cockpit:** the MCP server's cockpit, in the chat and in the operations views the web app embeds, counts open root incidents: a copy Camunda 7 holds at a call activity of a called instance's incident counts in the called process, never at the caller, and is no row of a process, an activity or a cause (an activity's incident page, `engine_activity_incidents_data`, lists and counts its root incidents alone, and an unknown key fails as not found); the process flow's "Running" counts a token held by a root incident as that incident and shows the incidents in called instances apart. "New in 24h" is gone from the health route, its top failures, the process route, the incidents route (its scope) and the cluster detail, with `last24hCount` and `last24hIncidents` from the feeds' payloads; the cockpit's facts name root incidents (`openRootIncidents`, `rootIncidentCount`, `rootIncidentsLastHour`). The verdict still judges every open incident.

### Features

* **cockpit:** the chat and the operations views count root incidents, and the element statistics read only call activities ([#644](https://github.com/Miragon/pulse/issues/644)) ([72ee099](https://github.com/Miragon/pulse/commit/72ee0991b7109b5ddb60f21cbc624f629d1b5eff))
* **web:** the screens serve Camunda 8 engines, and an instance search across engines ([#645](https://github.com/Miragon/pulse/issues/645)) ([547b149](https://github.com/Miragon/pulse/commit/547b149a86227c8d663c90c5bc3f61b740d570dd))
* **web:** the start page across all engines, the open root incidents in the engine contract, and a verdict that counts them ([#647](https://github.com/Miragon/pulse/issues/647)) ([5cd2f41](https://github.com/Miragon/pulse/commit/5cd2f413a9032cce441472e4d5196aaf2a0bfb91))

## [0.30.0](https://github.com/Miragon/pulse/compare/v0.29.0...v0.30.0) (2026-11-20)


### ⚠ BREAKING CHANGES

* **cockpit:** pulse-ui's GroupCard takes the group's name as a required `title`, and `summary` is an optional function `(toggle) => ReactNode` that places the toggle among the bar's other controls instead of a ReactNode; the summary has no role="button" or tab stop any more, the toggle is a button with aria-expanded (data-slot="group-card-toggle"). SectionHeading's `as` is required (`SectionHeadingLevel | "span"`). LogText's `kind` ("message" | "code") is required. LivePill and LivePillProps are removed, and with them UiMessages' `pills`, which a UiMessagesOverride can no longer set. NavigationFocus drops its `label` prop and its role="status" region and focuses the new view's h1 instead. widget-shell's BpmnCanvas interface requires `scroll({ dx, dy })`, so an object typed as one (a test's fake canvas) has to implement it. formatClock and formatTime write a 12-hour clock without a leading zero ("4:41 PM", was "04:41 PM").

### Features

* **cockpit:** apply the UI and UX review to the cockpit and its kit ([#635](https://github.com/Miragon/pulse/issues/635)) ([fe21bab](https://github.com/Miragon/pulse/commit/fe21babd55e38e8c83f5838126adc398d918439d))
* **web:** own router and canonical addresses ([#638](https://github.com/Miragon/pulse/issues/638)) ([a5e89d5](https://github.com/Miragon/pulse/commit/a5e89d5685985c7958673573470a844353aaacab))
* **web:** the engine screen over shared blocks, and history level NONE pinned ([#641](https://github.com/Miragon/pulse/issues/641)) ([c6ffbd1](https://github.com/Miragon/pulse/commit/c6ffbd1a1e1c953bd871d7a4fea7d9183f7ab115))
* **web:** the frame, the themed BPMN canvas and @miragon/pulse-screens ([#640](https://github.com/Miragon/pulse/issues/640)) ([75f4c8a](https://github.com/Miragon/pulse/commit/75f4c8a3572e650ac949cb12e646132b4e67e868))
* **web:** the instance screen over shared blocks, and no instance count below 0 ([#642](https://github.com/Miragon/pulse/issues/642)) ([11d10ee](https://github.com/Miragon/pulse/commit/11d10ee056e7f53d33c9cab594f68d0b682a1be1))
* **web:** the process screen over shared blocks, with variable conditions in both surfaces ([#643](https://github.com/Miragon/pulse/issues/643)) ([ffdc609](https://github.com/Miragon/pulse/commit/ffdc60970bdad27a918629a7d067828820054f28))

## [0.29.0](https://github.com/Miragon/pulse/compare/v0.28.0...v0.29.0) (2026-11-19)


### ⚠ BREAKING CHANGES

* **ui:** starters and customer modules on pulse-ui get the guide's neutrals: the light ground is #F9F7F7 instead of white; on dark, cards, overlays, hover and lines lift off the ground as the guide sets them and the scrim is 60 %; outline buttons, the active tab and filter chips sit on --raised; the checked switch and the tab bar take --interaction; the dark info ink is the text. A brand that sets its own blue sets --interaction too.
* **ui:** starters and customer modules on pulse-ui see dense text at 13 px instead of 14 (tables, buttons, tabs, menus, fields; fields stay 16 px on touch), no weight 500 (badges, alert, table and toast titles at 600, menu entries and inactive tabs at 400) and disabled controls opaque in quiet text on the hover fill instead of faded to half opacity; a disabled button keeps pointer events for its not-allowed cursor. scanTypeScale now also reports any weight but 400, 600 and 700 (rule off-weight).
* **ui:** starters and customer modules on pulse-ui see 28 px controls (Button default and sm, the icon and icon-sm buttons, Input, NativeSelect; the default was 36 px), 24 px xs, a 36 px lg (was 40), the sm radius (6 px) on buttons, 36 px menu entries, the restyled line tabs (a rule under the bar, the active tab filled with a 2 px --interaction bar), 24 px segments with a checked edge instead of the info tint, 20 px count pills, hover fills on --accent and a narrower dialog over a greyed scrim. Icon's dense draws 12 px at stroke 2.5 instead of 16 px at stroke 2 (DENSE_ICON_STROKE is removed), and scanIconSizes reports it outside the files its allowDense names.
* **ui:** starters and customer modules on pulse-ui see the compact table: Th on the row height with the card's surface and one rule below instead of the muted band with rules above and below, its caption on one line (DataTable's wrapHeads, ListTable's wrapHeads let it wrap), Td on the row height with 12 px sides and 2 px above and below instead of px-4 py-3, and a NamedId inside a DataTable's body on one line instead of two. widget-shell's --list-table-surface is now pulse-ui's --table-surface: a starter that set the old name sets the new one.
* **ui:** starters and customer modules on pulse-ui see the compact building blocks: WidgetHeader draws a view's 40 px bar with a 13 px title and the badge after it (size="app" keeps the 28 px hero); EmptyState is compact by default (size="page" for the 16 px help line); ErrorState is the status box, at most 560 px wide, in 13 px with its actions beside the text; Card is flat with a border instead of a ring, in the sm geometry; KpiGrid's figures are 21 px; FilterBar's search is a 200 px SearchField that reports the trimmed text; the Button toolbar variant's label collapses only inside a container named `bar`.
* **ui:** SegmentedControl is a radiogroup of role="radio" segments with aria-checked instead of a group of aria-pressed buttons; ariaLabel is required, onChange no longer fires for the segment already checked, the arrow keys move the check, and with busy passed a picked segment shows checked until value follows or busy ends. TabCount's count is a Count (a number, { atLeast } or null) and its name says a bound or an unknown count in words. Dialog's content box has no padding or gap any more: DialogHeader, the new DialogBody and DialogFooter carry the spacing (16/16/8/24 px, 0 24 24 px and 16 24 px under a rule), and a dialog that put its content straight into DialogContent puts it into DialogBody. FIELD_TEXT is `text-field` over the --field-text role instead of `text-dense any-pointer-coarse:text-body`.
* **engine-connector:** widget-shell's WidgetShell pads only its content. Put a view's WidgetHeader, the StatusStrips under it and a list's filter Toolbar right under the bar into its new `header` prop: in the children they sit in the gutter a second time. A Toolbar further down in the content takes -mx-gutter to reach the card's edges. useDetailView's `notice` is a StatusStrip for the view's header (the engine's raw text under its Details), no longer an inline ErrorState. pulse-ui's bars no longer read `--bar-inset`; Facts aligns on baselines and StateLabel's baseline is its word's.
* **ui:** pulse-ui's KpiGrid drops `variant` ("strip" | "soft") and KpiCell's `tone`, and KpiGridSkeleton drops `variant`: every tile is neutral, and an alarming figure is the cell's value as a CountFigure (`situation` and `label`). The header's badge renders as quiet text without its chip, a trend's tone without a direction draws an icon of its own shape for danger and warning and no dot for any tone, and Section's title is 13 px at 600 instead of 21 px.
* **engine-connector:** pulse-ui's section titles (SectionHeading, Section) are drawn in the foreground instead of muted, so a starter's section titles change colour. END_NESTED_COMMIT
* **profile:** @miragon/pulse-profile's Flavor, Dialect and AuthType gain values (camunda8, c8, clientCredentials), so a Record over them needs the new keys; describeProblem's flavor, auth type and auth-type-mismatch sentences name them.
* **engine-core:** the conformance kit of @miragon/pulse-engine-core/testing holds three more read laws. A dialect that lists incidents in another order than newest first, or gives a page fewer items than its limit while more follow, fails them.
* **board:** BoardParser.parse returns { board, notes } or { problems }; a problem is { path, code, values } instead of { path, reason } (BoardProblems.describe gives the sentence), and a board's rows hold refused widgets ({ widget, title, refused }) in the place of a broken widget, which no longer refuses the file; BoardTiles.of(board) gives the rows a reader reads. A counter or instance list of ended instances with withIncident true, valid before and always 0, is now refused in its place.
* **widget-shell:** the Keycloak provider refuses a token without sid or auth_time, so a Keycloak service account's token (client credentials, with or without a session) and a password grant's get 401 at /mcp; a signed-in user's tokens carry both where the realm's basic scope maps auth_time, as Keycloak's built-in one does. @miragon/pulse-http's serverMetadata refuses an authorization or token endpoint on a loopback host named by a remote issuer (MetadataProblem gains endpoint-loopback) and drops such a revocation or end-session endpoint.

### Features

* a row opens on a click or Enter on every surface ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **blocks:** @miragon/pulse-blocks, the board tiles; the webview renders them ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **board:** @miragon/pulse-board, the board file format, moved out of the runtime view ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **board:** a board model's JSON form, one for every surface ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **board:** a broken tile shows its problem in its place; notes, the version rule, tenants and no tile that can only read 0 ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **board:** the board builder in @miragon/pulse-board/builder; the runtime view renders its model ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **board:** the board schema and fixtures in @miragon/pulse-board, one starter board for both editors ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* BPMN labels in Arial on every surface, as the diagrams' modelers draw them ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **c7-core:** a runtime entry for the engine contract's reads: checked views and the id rule ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **c7-core:** C7Runtime answers every read of the engine contract ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **c7-core:** instances and incidents over the port ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **c7-core:** the engine and its definitions over the port ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **c7-core:** the instance detail over the port ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **c8-adapter:** Camunda 8 answers the engine contract ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **c8-adapter:** the Camunda 8 reads: definitions, instances, incidents, variables, wait states and element statistics ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **c8-adapter:** the Camunda 8 wire on @miragon/pulse-http, its REST client and checked views ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** a tool, feed and route offers only the engines it serves ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** board files from ENGINE_BOARDS_DIR and the feed engine_board_data ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** boards on the cockpit's landing, with one engine too ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** Camunda 8 profiles on the server: client credentials, boards and the engine list read them, every other tool refuses ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the board list and the board pages ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the cockpit knows an engine's dialect and shows a Camunda 8 engine on boards only ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the cockpit's board route renders the shared tiles ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the cockpit's frame takes the compact look ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the cockpit's tables and numbers take the compact look ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the engine contract in the connector's src; C7Runtime its runtime ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the server's Camunda 8 wire on @miragon/pulse-http; ENGINE_DIALECTS gains c8 and @miragon/pulse-c8-core is published ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-core:** read laws for boards: incidents newest first, pages without gaps, full pages ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **http:** the OAuth client's pieces for a web sign-in: RFC 8707 resource and the end-session endpoint ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **http:** the OAuth client's pieces for Entra ID and ADFS ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **orca:** Pulse for Orca reads the engines of the CLI's user config ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **profile:** Camunda 8 profiles: the flavor camunda8, the auth type clientCredentials and auth types per dialect ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **runtime-view:** Camunda 8 engines in Pulse for VS Code and Pulse for Orca, read-only, signed in with client credentials ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **runtime-view:** Pulse for VS Code reads the engines of the CLI's user config ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **runtime-view:** the webview of Pulse for VS Code and Pulse for Orca renders with React on pulse-ui ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **runtime-view:** words that hold on every engine: causes, cuts and missing rights ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **ui:** colour roles on the guide's --cd-ui-* roles, high contrast and forced colours ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **ui:** compact primitives on the density roles ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **ui:** compact tables: DataTable with sticky head, hover, column sizing and row focus; ids in one line ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **ui:** dense type is 13 px, every primitive on the scale ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **ui:** density roles in rem on the shell tokens, compact by default, comfortable on touch ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **ui:** dialog geometry, radio segments, counts in tabs and a field text role the compact pin reaches ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **ui:** form primitives: Checkbox, Textarea, Label and Field, Progress, SearchField ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **ui:** neutral KPI tiles, compact section titles, a navigation line-tab block and a gate against permanent outlines ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **ui:** shared building blocks from the webview: ViewBar, StatusStrip, Facts, StateLabel, CountBadge, Toolbar, CopyableId, LoadingState ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **web:** apps/web, the cockpit as a page ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **web:** show the page's view on a card over the app's ground ([#631](https://github.com/Miragon/pulse/issues/631)) ([caccee0](https://github.com/Miragon/pulse/commit/caccee0dc93458f55b5db1cc9d644bad03262e07))
* **widget-shell:** /app serves its assets compressed, a page that leaves cancels its call, and Stryker covers the web app's server rules ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** /app serves the web build, with its cache headers and CSP ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** a generic OpenID Connect provider for /mcp and /app (ADFS and other OIDC) ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** a host-neutral view root for pages outside a chat ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** a page offers no write and words its states for a page ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** Microsoft Entra ID for /mcp and /app, one tenant ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** one discovery of the identity provider for the gate and the web sign-in, which keeps its last good answer ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** the gate verifies by the provider's issuers, key sets, audiences and caller claim, and refuses ID tokens ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** the page's calls go in-process to /mcp with the session's token ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** the web session renews by the OAuth BFF rules, survives a rotation race between replicas, and can be checked at an interval ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** the web sign-in without RFC 8707 resource and with scopes at every grant, and the test identity provider's Entra flavor ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** the web sign-in's rules, its wire contract and a test identity provider ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** web sign-in through the server's OAuth provider: login, callback, logout, session ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))


### Bug Fixes

* a page words its states without a chat, says once that its session ended, and has one main landmark and a heading ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* an expired token says so at /mcp and in the web app's forward; a refused profile of the other dialect shows its own reason; the cockpit words incident types as the webview does ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **board:** the board schema matches the parser, and several engines outside a board read as several ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* bump the npm-dependencies group across 2 directories with 13 updates ([#629](https://github.com/Miragon/pulse/issues/629)) ([cd81d26](https://github.com/Miragon/pulse/commit/cd81d267798068b8d2e12467beff2797e8bb2cc3))
* **c7-core:** full pages of instances without an incident and of root incidents ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **c7:** "with incident" means one thing on every C7 surface ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the cockpit at narrow widths, one-line ids in incident tables and neutral counts in view headers ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the cockpit fits its columns through ListTable, names its action heads and settles a hook's dependencies ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the cockpit's last details at 320 and 400 px ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the cockpit's last remnants at narrow widths ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** the cockpit's loose ends in the compact look ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **engine-connector:** what the security review of Camunda 8 on the server found ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **release:** release-please bumps the starter's pin of @miragon/pulse-blocks, and a gate refuses a pin it would not bump ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **runtime-view:** the remnants of Camunda 8 in the editors ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **runtime-view:** the webview's remnants of the switch ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* the cockpit at 320 px, tone icons under forced colours and a live-update test that does not depend on the clock ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* the final review of the pull request: ENGINE_NOT_SELECTED names only the engines a tool offers, a refused profile shows as refused on the landing and in the cross-engine view, the landing's engine rows at 320 px, accessible names of badge counts, the zoom readout and the process link, German KPI captions hyphenated, a board summary's note over engines that answered ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* the last remnants of Camunda 8 on the server and the page ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* the remnants of Camunda 8 on the server ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* the remnants of phase 9 ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* the remnants of the compact look in the cockpit and the webview ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* the server image runs on Node 26.13.1, its base two security releases behind ([#630](https://github.com/Miragon/pulse/issues/630)) ([e1c68e3](https://github.com/Miragon/pulse/commit/e1c68e33bb40e6556fdbeee8128c42f9b77b95b0))
* **ui:** DataTable fits composed rows to their content, and the column grip shows its focus under forced colours ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **ui:** the focus outline only on focus under forced colours, counts in the kit locale, the copy field on the field text role ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** a refused signed-out session revokes its refresh token, and the web app's last page states ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** the test identity provider of @miragon/pulse-widget-shell/testing/oidc ends every refresh token of an ended sign-in, one a renewal under way mints included ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** what the security review of the identity providers found ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))
* **widget-shell:** what the security review of the web app found ([84f7de4](https://github.com/Miragon/pulse/commit/84f7de4daf8cec0ed73f06e3045c28467da23b66))

## [0.28.0](https://github.com/Miragon/pulse/compare/v0.27.1...v0.28.0) (2026-11-17)


### ⚠ BREAKING CHANGES

* **engine:** @miragon/pulse-engine-connector/widgets no longer exports ENGINE_HOST_WIDGET_REFS: the engine module renders no widget of another module. The fleet view shows the engine landscape from the engine REST API and appears with two or more engines; the process flow embeds neither analytics:process-heatmap nor analytics:process-heatmap-legend. A composition root registers no host widget for it: the starter's server/src/ui/view-registry.ts exports no hostWidgets, and its main.tsx passes none to mountViews.
* The engine plugin io.miragon.mcp:cibseven-history-metrics is no longer built or published, and engine-plugins/ is gone: 0.27.1 on Maven Central stays its last version. An engine that keeps the plugin keeps exporting its engine_* meters; nothing in Pulse builds or tests them any more, and the playground engine runs without the plugin.
* The analytics module is gone, and with it Prometheus as a source. An MCP_ACTIVE_MODULES that names analytics (e.g. engine:operations,analytics) fails the boot as an unknown module; engine is the only known one. PROMETHEUS_URL, PROMETHEUS_BEARER_TOKEN, PROMETHEUS_USERNAME, PROMETHEUS_PASSWORD, PROMETHEUS_HEADERS, PROMETHEUS_TIMEOUT_MS and ANALYTICS_ENGINE_IDS configure nothing, and the server no longer warns about them. The tools analytics_engine_health, analytics_show_dashboard, analytics_show_period_compare, analytics_show_version_compare, analytics_show_engine_compare, analytics_show_engine_landscape and analytics_show_bpmn_heatmap and the feeds analytics_bpmn_heatmap_data, analytics_bpmn_xml_data and analytics_engine_landscape_data are gone. The process flow of engine_open_cockpit shows running tokens per element from the engine REST API and what the instances started in the last 30 days passed, from history level activity; the duration heat, time per activity, the dashboard and the period, version and engine comparisons have no replacement. @miragon/pulse-analytics-connector and @miragon/pulse-analytics-client are no longer published; 0.27.1 is their last version. @miragon/pulse-engine-connector no longer exports createBpmnXmlFetcher or configuredEngineIds. In @miragon/pulse-widget-shell, describeError no longer recognizes a Prometheus failure (ErrorSource has no "prometheus" type), and HandOffAction loses analyzePerformance, explainBottleneck and compareEngines. A starter drops analyticsModule and the analytics wiring of sharedResources from server/src/setup.ts (SharedResources stays, empty, as the port for what the modules share), analyticsViews from server/src/ui/view-registry.ts, the analytics @source line from server/src/ui/globals.css, the dependency from server/package.json and the Prometheus block from its .env.
* **widget-shell:** @miragon/pulse-widget-shell has no host widget map any more. mountViews and TestViewHost take no hostWidgets; HostWidgetSlot, useHostWidget, HostWidget and HostWidgets are gone. shared stays as it is: `ComposableModule<TShared>`, createPlugin(config, shared) and createComposedServer({ shared }) are unchanged. A composition root passes no hostWidgets to mountViews, as the starter's server/src/ui/main.tsx already does.
* **ui:** PRODUCT_GLOSSARY, glossaryFindings, blindGlossaryRules, unnamedGlossaryTerms and the types GlossaryRule and GlossaryFinding moved from @miragon/pulse-widget-shell/testing to @miragon/pulse-ui/testing; import them from there. @miragon/pulse-widget-shell/testing keeps recordingModuleServer and testServerContext. The English PRODUCT_GLOSSARY no longer flags a bare "pause" or "halt", only one next to what the engine suspends; a module whose UI pauses nothing of its own adds BARE_PAUSE_RULE_EN to its own glossary test, as the engine connector does. PRODUCT_GLOSSARY now flags "With incidents" and "Mit Incidents" for instances: a module whose catalog says so fails its glossary test until it writes "With incident" or "Mit Incident".
* **ui:** countTone and severityTone moved from @miragon/pulse-widget-shell/widgets to @miragon/pulse-ui (and @miragon/pulse-ui/tones); widget-shell no longer exports them, so import them from the new path. severityTone now returns neutral instead of success for a process with running instances and no open incident or job without retries.
* **ui:** shortId moved from @miragon/pulse-widget-shell/widgets to @miragon/pulse-ui (and @miragon/pulse-ui/format); widget-shell no longer exports it, so import it from the new path. formatDuration shows days from 24 hours on ("1d 3h" instead of "27h 0m"), and shortId shows a number longer than 12 digits by its tail and keeps an id that is neither a number nor a UUID whole.
* **widget-shell:** a widget test under TestViewHost formats numbers and dates in the test host's locale and host.timeZone, no longer in the machine's. A test that sets the formatters' locale itself with setFormatLocale before it mounts TestViewHost loses it while the host is mounted: pass locale and host.timeZone instead. A test under a German locale (the prop or an outer LocaleProvider) that asserted English numbers or dates now reads German ones, and a test without a locale on a machine in another language reads English ones.
* **c7:** The Camunda 7 REST rules of @miragon/pulse-engine-core are now @miragon/pulse-c7-core, the core of the Camunda 7 REST dialect family, under packages/connectors/c7/c7-core; the name @miragon/pulse-engine-core passes to the neutral core of the engine family (see below). The MCP module keeps its names: @miragon/pulse-engine-connector, engineModule, the engine_* tools and the ENGINE_* variables, so a server that composes the connector changes nothing.
* **c7:** @miragon/pulse-engine-client is now @miragon/pulse-c7-client, under packages/connectors/c7/c7-client. Its SDK-bound reads moved from src/engine-contract to src/sdk-reads, and the server's engine requests carry the User-Agent `@miragon/pulse-c7-client/<version>`. The old name gets no further release.
* **engine-core:** @miragon/pulse-engine-core is now the neutral core of the engine family, under packages/connectors/engine/engine-core: the engine contract every dialect implements (the ports ProcessRuntime and ProcessCommands, their read models and failure kinds), with its conformance kit and fake under ./testing. The Camunda 7 REST rules it held up to 0.27 are @miragon/pulse-c7-core.
* **engine-core:** rootCause and rootCauseLine leave @miragon/pulse-c7-core. The rule lives in @miragon/pulse-engine-core as RootCauses.of and RootCauses.lineOf, the root-cause rule of every dialect; c7-core adds causeOf(text, fallback), the root cause of a text or the fallback.
* **c7:** the SDK of @miragon/pulse-c7-client (formerly @miragon/pulse-engine-client) is generated from the one patched Operaton spec instead of CIB seven's. The type CamundaFormRef is OperatonFormRef; TaskDto and FormDto carry operatonFormRef next to camundaFormRef, both OperatonFormRef | null; ProcessInstanceModificationInstructionDto.variables is a map of variable name to TriggerVariableValueDto instead of one value; the variableValue query parameter of getHistoricVariableInstances and getHistoricVariableInstancesCount is a string instead of an object; TelemetryInternalsDto has operaton-integration instead of license-key and camunda-integration.
* **engine:** createEngineClient of @miragon/pulse-c7-client takes { baseUrl, fetch, requestValidator } instead of auth fields; the connector builds the credential and the transport. The server sends Basic credentials as UTF-8 (RFC 7617), as the CLI and Pulse for VS Code do: a password outside Latin-1 no longer fails the boot, and an engine that decoded Latin-1 now rejects a password or a user name with umlauts. An engine answer above 64 MiB fails as too large instead of being buffered. A path value that is empty, "." or ".." is refused before anything is sent. Integers beyond 2^53 reach the model as strings of their exact digits. @miragon/pulse-c7-client no longer exports EngineRequestError, EngineFailureKind, EngineAuthType and DEFAULT_ENGINE_TIMEOUT_MS: an engine error rejects with the engine's answer (its ExceptionDto, its text or {}) and a transport failure with what the fetch threw, for an error interceptor to word; without a transport behind its fetch the client keeps no deadline and follows a redirect. A call or setConfig that brings its own fetch, requestValidator or auth is refused. With ENGINE_BASE_URL the server's boot fails on a Basic user name with a colon, a control character in a Basic user name or password (a final line break in ENGINE_PASSWORD included) and a bearer token that is no RFC 6750 token after trimming, all of which it sent before; in ENGINES_JSON or ENGINES_FILE such a profile is refused instead (see the profile entry below). A forwarded caller token of that kind is refused before sending, and a "Bearer " prefix pasted into ENGINE_TOKEN is dropped.
* **profile:** a broken profile no longer makes the CLI refuse its whole config file: the profile fails when it is used, and only text that gives no profiles still fails the file. A project file names neither a secret nor a variable; such a profile is refused. The only profile of a project file is its default without defaultProfile, and a defaultProfile that names no profile gives no default instead of the user config's. Pulse for VS Code shows a profile with credentials, headers or an unknown key as a problem instead of connecting. The JSON Schema moves to https://unpkg.com/@miragon/pulse-profile/schema/pulse.schema.json. A profile may carry environment and the auth type passthrough, which only the MCP server serves. pulse config set refuses a new profile without --url, a flag no longer rescues a profile with a value the format refuses, and pulse config leaves a file that holds a profile name or a key twice as it is. Pulse for VS Code also shows a profile as a problem for a value the format refuses in timeout, output or environment or an auth object it refuses (one OAuth endpoint without the other), and its problems take the format's wording.
* **profile:** the CLI and Pulse for VS Code read the project file .pulse.json; rename .pulse-cli.json, its content stays. A directory with only a .pulse-cli.json fails in the CLI with a hint to rename it and shows a problem in Pulse for VS Code. Pulse for VS Code keys a stored sign-in by the file's path, so you sign in once more after the rename. The CLI keys an OAuth login of a project profile outside a git repository by the file's path too, so you log in once more there.
* **engine:** ENGINES_JSON and ENGINES_FILE now hold a profile file, `{"defaultProfile": "<name>", "profiles": {"<name>": {…}}}`, the format of the CLI and of Pulse for VS Code, instead of a list or an environment map. A profile's name is the engine id; baseUrl becomes url; an environment map's key becomes environment on each profile. Secrets leave the JSON: auth.passwordEnv and auth.tokenEnv name the variable that holds them, and only names that start with ENGINE_SECRET_ are read; a literal secret refuses the profile. ENGINE_BASE_URL with ENGINE_AUTH_TYPE, ENGINE_USERNAME, ENGINE_PASSWORD and ENGINE_TOKEN still describe one engine and yield its profile. A broken profile no longer stops the boot: the boot warns, engine_list_engines lists it as refused, and a call to it fails with ENGINE_PROFILE_REFUSED; the boot fails only when no profile is usable or when defaultProfile or ENGINE_DEFAULT names no profile. A profile with headers or a process engine name, or a URL with credentials, a query or a fragment, is refused; a cockpitUrl may still end in the web app's start route, "#/" or a bare "#", which is dropped. readOnly on a profile blocks writes to that engine. In @miragon/pulse-widget-shell, describeError's kind (DescribedError, ERROR_KINDS) gains profileRefused and readOnly, so an exhaustive switch over it needs the two cases, and ComposableModule gains the optional referencedEnvVars.
* **cli:** a --url flag or PULSE_CLI_URL without a --profile flag selects no profile: neither PULSE_CLI_PROFILE nor a defaultProfile applies beside it, so none of that profile's headers, auth, engine name, flavor, cockpitUrl, timeout, output or read-only flag go with the command. Before, the CLI sent the headers of the profile it had selected itself, an Authorization header included, to the given URL. Pass --profile <name> to use a profile beside the URL, or drop the URL to use the profile with its own. pulse auth login, status and logout take --url with the same rule.
* **cli:** --profile <name> --url <url> fails with CONFIG (exit 3) when <name> is a profile of your config file (or of the file --config or PULSE_CLI_CONFIG names) that holds any header, whatever its name, Basic auth, OAuth or a bearer token, and <url> has another origin (scheme, host, port) than the profile's own url; a profile without a url has none, so every --url fails for it. Before, the profile's headers and credentials went to <url>. pulse auth login, status and logout follow the same rule. Drop --url to use the profile with its own URL, or point the profile at that engine with pulse config set <name> --url <url>. Headers you pass with -H or PULSE_CLI_HEADERS do not count, and a profile of the project file, a --url of the profile's own origin, a profile without headers or credentials and PULSE_CLI_URL beside --profile behave as before.
* MCP_ACTIVE_MODULES=camunda7 fails the boot as an unknown module, without naming engine. A CAMUNDA_* variable of 0.24 neither fails the boot nor warns any more: CAMUNDA_ is no prefix the server watches, so a deployment still configured through CAMUNDA_BASE_URL boots against the default engine http://localhost:8410/engine-rest. MCP_OAUTH no longer fails the boot: it warns as an unknown variable, and without a provider's MCP_OAUTH_* variables the server boots without OAuth. The module port loses ComposableModule.retired, and @miragon/pulse-widget-shell/server no longer exports retiredEnvVars.
* **engine:** an engine URL or cockpit URL that carries credentials, a query string or a fragment is refused (ENGINE_BASE_URL, ENGINE_COCKPIT_URL and every engine of ENGINES_JSON or ENGINES_FILE); a cockpit URL may still end in the web app's start route, "#/" or a bare "#", which is dropped. A login goes into ENGINE_AUTH_TYPE with ENGINE_USERNAME and ENGINE_PASSWORD, or into the engine's auth.
* Rename MCP_USE_OAUTH_* to MCP_OAUTH_* (same suffixes), MCP_USE_OAUTH_DEBUG to MCP_OAUTH_DEBUG (0 and false now turn it off) and MCP_USE_LOG_LEVEL to MCP_LOG_LEVEL. The boot no longer names an old variable's successor and no longer fails on it: an old MCP_USE_OAUTH_*, like any misspelled provider variable, boots WITHOUT OAuth, with every toolset MCP_ACTIVE_MODULES names, and only warns as unknown. MCP_USE_ANONYMIZED_TELEMETRY, CSP_URLS, CSP_*_DOMAINS and MCP_ASSETS_URL have no effect; unset them. GET, DELETE and HEAD on /mcp answer 405 with Allow: POST; there is no landing page, no inspector under /mcp/inspector and no skills/ folder; a JWKS that cannot be loaded answers 503; an invalid body answers a JSON-RPC parse error; a request without a token gets "Missing Authorization header". Paths that answered before now get 404: every dot-segment alias of a route (/./mcp, /x/../mcp, /%2e/mcp), a backslash in place of a slash, a target with a fragment, a discovery document with a trailing slash, and a percent-encoded path. A Host header that is empty, holds a path or names no host gets 400. The view document drops the "Compiling..." placeholder and reads globalThis.__pulseViewConfig; __mcpUseViewConfig and /mcp/_mcp-use/public/ are gone. mcp-use dev, its tunnel and the MCP_URL it set are gone: OAuth under pnpm dev needs MCP_URL in the .env. The starter needs Node.js ^22.23.4, ^24.22.1 or >=26.12.1. Module API: server.tool() and server.prompt() are gone, a handler's ctx is the SDK's ServerContext, showToolBinding and appOnly return config parts, a non-strict input schema fails the boot, a registration cannot change after the boot, a hand-built ModuleServer needs registerResource, and a view-bound tool that binds another tool's view, a URI no module serves, a resourceUri of null or an openai/outputTemplate other than its _meta.ui.resourceUri fails the boot.

### Features

* **c7:** one Camunda 7 REST spec and its generated route table in @miragon/pulse-c7-core ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **cli:** the CLI renews its tokens by the shared policy of @miragon/pulse-http/oauth ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **cli:** the CLI says on stderr when a URL leaves PULSE_CLI_PROFILE out ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine-core:** @miragon/pulse-engine-core becomes the neutral core of every dialect, from the engine contract of Pulse for VS Code ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine-core:** lower-bound counts, refused conditions and optional migration planning ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine:** the fleet view shows the engine landscape from the engine REST API ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine:** the instance names each incident's element, links its process, and the list's chips count ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine:** the MCP server reads its engines as profiles ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine:** the process flow shows each element's running tokens, read from the engine ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine:** the process flow shows what the instances started in the last 30 days passed ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **http:** one engine transport for the server, the CLI, Pulse for VS Code and Pulse for Orca in @miragon/pulse-http, with the OAuth client protocol in @miragon/pulse-http/oauth ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **orca:** Pulse for Orca, the runtime view of the VS Code extension as an Orca plugin ([#585](https://github.com/Miragon/pulse/issues/585)) ([3f581e8](https://github.com/Miragon/pulse/commit/3f581e8d5d8da0bbf2c18db70d04d55ee5de1170))
* **profile:** one profile format for the CLI, Pulse for VS Code and the MCP server in @miragon/pulse-profile ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **profile:** the CLI and Pulse for VS Code read profiles through @miragon/pulse-profile ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **profile:** the project file is .pulse.json ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **runtime-view:** Pulse for VS Code and Pulse for Orca copy the CLI command that triggers an event behind an event-based gateway ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **ui:** copy the Miragon tokens with .miragon/brand-assets.yaml (miragon-brand 1.32.0) ([#604](https://github.com/Miragon/pulse/issues/604)) ([0bf7af6](https://github.com/Miragon/pulse/commit/0bf7af68a617e878779bbf92e65da3fad9f73bae))
* **ui:** one set of formatters in @miragon/pulse-ui/format for the MCP widgets and the VS Code webview ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))


### Bug Fixes

* bump commander ([#611](https://github.com/Miragon/pulse/issues/611)) ([52555d0](https://github.com/Miragon/pulse/commit/52555d0356c20d63d8ff33a9f34257a6cc46c61b))
* bump gradle-wrapper ([#614](https://github.com/Miragon/pulse/issues/614)) ([63e5d9d](https://github.com/Miragon/pulse/commit/63e5d9d6a0e2179c6a875ad0c08a53a720af29fb))
* bump the npm-dependencies group across 2 directories with 12 updates ([#613](https://github.com/Miragon/pulse/issues/613)) ([8f9e289](https://github.com/Miragon/pulse/commit/8f9e2893e99736abf49d38925e6136004ab4a7f5))
* bump the vscode group across 1 directory with 3 updates ([#612](https://github.com/Miragon/pulse/issues/612)) ([bd3cad2](https://github.com/Miragon/pulse/commit/bd3cad2582546d6e75a6aa89038ebbdc0c50f8fe))
* **c7-adapter:** the C7 adapter of Pulse for VS Code and Pulse for Orca takes incident types, retry targets and failure texts from @miragon/pulse-c7-core ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **c7-adapter:** the C7 adapter sends through @miragon/pulse-http ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **c7-adapter:** the C7 adapter types a written variable by the rules of @miragon/pulse-c7-core ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **c7:** the CLI writes a decimal beyond the range of a double as text, not as a Double without a value ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **c7:** the MCP server's write tools refuse a variable that holds a number beyond the range of a double instead of writing null ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **cli:** a --url or PULSE_CLI_URL without --profile uses no profile ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **cli:** a --url refuses to carry a user profile's headers and credentials to another origin ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **cli:** the CLI sends through @miragon/pulse-http and masks secrets in engine texts ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **cli:** the npm package, the image and the executables ship the licences of the code they bundle ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine:** a failed write or read shows the engine's text only under Details ([#579](https://github.com/Miragon/pulse/issues/579)) ([b19cac6](https://github.com/Miragon/pulse/commit/b19cac61772588615dcde148a5bca45863f52ca5))
* **engine:** a refused engine profile says so at once, in one place, without Try again ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine:** the boot refuses an engine URL with credentials, and its errors show only ids ([e640866](https://github.com/Miragon/pulse/commit/e6408667679e51502fabd70a764765bb3951c1a9))
* **engine:** the cockpit says an engine refused the server's login instead of calling it unreachable ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine:** the engine client sends through @miragon/pulse-http ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine:** the server instructions tell the model to write an integer beyond 2^53 as a string of type Long ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **http:** the CLI runs a bearer token command once for the parallel reads of a call, not once per read ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **mcp-server:** the server image ships the licences of the code it bundles ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **runtime-view:** Pulse for VS Code and Pulse for Orca name the CLI command that triggers a message, signal or timer behind an event-based gateway, and move a token whose event there already occurred ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **runtime-view:** Pulse for VS Code and Pulse for Orca name the columns a board can show instead of promising variable columns ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **runtime-view:** Pulse for VS Code and Pulse for Orca refuse a whole number beyond 64 bits or a number beyond the range of a double before they ask ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **runtime-view:** Pulse for VS Code and Pulse for Orca say what to change in a profile that uses OAuth instead of promising OAuth2 ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **runtime-view:** the move panel and the read-only note of Pulse for VS Code and Pulse for Orca promise no later feature and name what to change ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **vscode:** Pulse for VS Code ships the licences of the code it bundles ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **widget-shell:** a call the ModuleServer does not offer names the module and what it offers ([#581](https://github.com/Miragon/pulse/issues/581)) ([7f2f848](https://github.com/Miragon/pulse/commit/7f2f8481e85b8974e2479856f9495eea73ed0d46))
* **widget-shell:** TestViewHost formats numbers and dates in its own locale ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **widget-shell:** TRACE and other methods the bridge cannot build answer 405, not 500 ([#580](https://github.com/Miragon/pulse/issues/580)) ([c40e722](https://github.com/Miragon/pulse/commit/c40e722e115db2b81d01018185bde66afe255bbb))


### Performance Improvements

* **widget-shell:** one building block from /widgets no longer pulls the view runtime ([#584](https://github.com/Miragon/pulse/issues/584)) ([325b48b](https://github.com/Miragon/pulse/commit/325b48bb35f9c2f4595b0b7ae4a0a8e32e3a6b28))


### Code Refactoring

* **c7:** the Camunda 7 REST family's core is @miragon/pulse-c7-core ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **c7:** the generated Camunda 7 REST SDK is @miragon/pulse-c7-client ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **engine-core:** the root-cause rule of every dialect lives in @miragon/pulse-engine-core ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* the analytics module is gone ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* the boot refuses no former name, and the module port has no retired field ([#578](https://github.com/Miragon/pulse/issues/578)) ([90e10bf](https://github.com/Miragon/pulse/commit/90e10bf7d8c3f5618f38f697d03fae0ab9517071))
* the engine plugin cibseven-history-metrics is gone ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* the server runs on the official MCP SDK, mcp-use is gone ([#575](https://github.com/Miragon/pulse/issues/575)) ([a099386](https://github.com/Miragon/pulse/commit/a0993863ebd25a5bb19efeed0c619f12e356dd9e)), closes [#403](https://github.com/Miragon/pulse/issues/403)
* **ui:** one glossary and one term table for the MCP widgets and the VS Code webview ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **ui:** the tone ladder lives in @miragon/pulse-ui/tones ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))
* **widget-shell:** no host widget map ([46ebe4b](https://github.com/Miragon/pulse/commit/46ebe4b0b60eb0f15bb108ab1bd151adfb1b5262))

## [0.27.1](https://github.com/Miragon/pulse/compare/v0.27.0...v0.27.1) (2026-11-07)


### Bug Fixes

* analytics errors name their way out, and the boot log says what it leaves off ([#568](https://github.com/Miragon/pulse/issues/568)) ([578ae71](https://github.com/Miragon/pulse/commit/578ae719ae06807bf914fda2bfcb72e1a87ffd29))
* **template:** the copied .env runs what compose.yaml can serve, and the Quickstart says what it prints ([#569](https://github.com/Miragon/pulse/issues/569)) ([ffe8a61](https://github.com/Miragon/pulse/commit/ffe8a6137f033f11c5c3f802031a3a1a2d6886e2))

## [0.27.0](https://github.com/Miragon/pulse/compare/v0.26.0...v0.27.0) (2026-11-06)


### ⚠ BREAKING CHANGES

* a server whose MCP_ACTIVE_MODULES names a module it does not compose no longer starts without that module: the boot fails and lists the known modules. Correct or remove the name (module names are exact: engine, analytics and those of your own modules), or leave MCP_ACTIVE_MODULES unset to activate every module.

### Features

* a focused test run, and inner loops that never read a stale dist ([#533](https://github.com/Miragon/pulse/issues/533)) ([69b2d0c](https://github.com/Miragon/pulse/commit/69b2d0cb8d0acb8d097e32c43fc0b0ef7f8596ff))
* **template:** a compose.yaml starts a CIB seven engine to try the engine tools ([#552](https://github.com/Miragon/pulse/issues/552)) ([e83ce8d](https://github.com/Miragon/pulse/commit/e83ce8d8e17af6b4e939095f3ff9a5ac70bf17d1))


### Bug Fixes

* a failed boot names the setting in one line; unknown modules and schemeless URLs fail it ([#547](https://github.com/Miragon/pulse/issues/547)) ([e425980](https://github.com/Miragon/pulse/commit/e4259807882407e81bc81000594d09f483927d6c))
* bump @miragon/modeler-shell ([#563](https://github.com/Miragon/pulse/issues/563)) ([47f0a55](https://github.com/Miragon/pulse/commit/47f0a5566d35bbc3ac2fc3988849d516d096a15e))
* **engine:** a malformed ENGINES_JSON or ENGINES_FILE never echoes its value ([#538](https://github.com/Miragon/pulse/issues/538)) ([410522d](https://github.com/Miragon/pulse/commit/410522d655ef88f5981bcb044d515268dbba4fc7))
* **template:** pins move in lockstep, an unmet peer fails the install ([#541](https://github.com/Miragon/pulse/issues/541)) ([463f852](https://github.com/Miragon/pulse/commit/463f8524936f1fda6ba90e285f9eaedce58b20c6))
* **template:** the container recipe joins the engine's network, and CI starts the try-out engine on Linux ([#558](https://github.com/Miragon/pulse/issues/558)) ([3d1b4f5](https://github.com/Miragon/pulse/commit/3d1b4f555933fc054ef07cdd48c5c4333da89d27))
* **template:** the guard tests follow the composition, not the notes example ([#546](https://github.com/Miragon/pulse/issues/546)) ([58e8fa1](https://github.com/Miragon/pulse/commit/58e8fa1ac56641624d508e957006cff13f9f30ec))
* **template:** the starter formats in the workspace's style, and pnpm format:check holds it ([#554](https://github.com/Miragon/pulse/issues/554)) ([1c5566c](https://github.com/Miragon/pulse/commit/1c5566c966922fe43c0ccceb845f687c057ad9b9))
* **template:** the starter quickstart works as written ([#539](https://github.com/Miragon/pulse/issues/539)) ([afef9b6](https://github.com/Miragon/pulse/commit/afef9b674ba00a99acc022d084d57d93d8a270f3))
* the libraries ship the sources their maps name ([#542](https://github.com/Miragon/pulse/issues/542)) ([320a12e](https://github.com/Miragon/pulse/commit/320a12e58a7f8b8f5c24d0f150f2ac72a9265846))
* **vscode:** a table knows the user left from the commit that rendered its rows ([#564](https://github.com/Miragon/pulse/issues/564)) ([e538408](https://github.com/Miragon/pulse/commit/e5384087b5c654e40203897fccf2d8ccdb92a567))
* **widget-shell:** the OAuth token audience is &lt;MCP_URL&gt;/mcp, plus an identity provider checklist ([#548](https://github.com/Miragon/pulse/issues/548)) ([e7c80bc](https://github.com/Miragon/pulse/commit/e7c80bc3e65d605e4338c53ebae0f9e916e1e348))
* **widget-shell:** warn about each write a module without toolsets leaves open ([#544](https://github.com/Miragon/pulse/issues/544)) ([f376fa7](https://github.com/Miragon/pulse/commit/f376fa727f0bc94c5f2774eddaf58a8043c871b2))

## [0.26.0](https://github.com/Miragon/pulse/compare/v0.25.0...v0.26.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* **engine:** @miragon/pulse-engine-client: fetchJobStacktrace and fetchExternalTaskErrorDetails reject on a 404 instead of resolving null (null stays for an empty body), and readBatch rejects with the engine's error of the history read instead of "Batch <id> not found"; read a 404 with @miragon/pulse-engine-core's isMissing. createEngineClient never follows a redirect: a 3xx rejects with an EngineRequestError. @miragon/pulse-engine-core: isMissing moved from the /testing entry to the main entry; isUnknownEndpoint, RAW_VARIABLES_QUERY and timelineOf are new exports. @miragon/pulse-engine-connector: createBpmnXmlFetcher without an engine id reads on ENGINE_DEFAULT, else the only configured engine, and rejects with ENGINE_NOT_SELECTED when several engines have no default (before: the first configured engine); an unknown id rejects with "Unknown engine id".
* **analytics:** analytics_engine_health's result fields status and statusRule are now metricsState and metricsStateRule. In @miragon/pulse-analytics-client, EngineHealthResult carries metricsState and metricsStateRule, and the export ENGINE_HEALTH_STATUS_RULE is now ENGINE_METRICS_STATE_RULE.
* **engine:** @miragon/pulse-engine-core/testing no longer exports messagePattern (use messageSignature from the entry) or engineStatus (use engineVerdict). readStatus returns critical from 50 open incidents or 25 of one cause by default; pass StatusOptions.thresholds to judge otherwise.
* **analytics:** @miragon/pulse-analytics-client no longer exports `schemas` and has no zod peer. The analytics tools' input schemas belong to @miragon/pulse-analytics-connector and are not exported; a consumer that validated its own input with them declares its own zod schema.

### Features

* **cli:** a JSON Schema for .pulse-cli.json, held to the CLI and the VS Code extension ([#523](https://github.com/Miragon/pulse/issues/523)) ([8f47111](https://github.com/Miragon/pulse/commit/8f47111a6e74743a607fbd74c30f9b5bc695426b))
* **cli:** pulse is the command, pulse-cli stays as an alias ([#522](https://github.com/Miragon/pulse/issues/522)) ([988ba08](https://github.com/Miragon/pulse/commit/988ba08494aee715bb906a29ffd0a5dee574134f))


### Bug Fixes

* **analytics:** analytics_engine_health reports metricsState, not status ([683f65f](https://github.com/Miragon/pulse/commit/683f65fda5014dabaa8a05ab0550f9d368c4bea9))
* **cli:** pulse status groups incidents like the cockpit ([683f65f](https://github.com/Miragon/pulse/commit/683f65fda5014dabaa8a05ab0550f9d368c4bea9))
* **engine:** engine-core judges with the cockpit's thresholds and drops messagePattern ([683f65f](https://github.com/Miragon/pulse/commit/683f65fda5014dabaa8a05ab0550f9d368c4bea9))
* **engine:** one 404 rule, no followed redirects, one BPMN engine pick ([#528](https://github.com/Miragon/pulse/issues/528)) ([9cdc54c](https://github.com/Miragon/pulse/commit/9cdc54caaad2296cac8c6f81825996109527dc3c))
* **engine:** one incident mask and one live verdict for engine_status and the cockpit ([#526](https://github.com/Miragon/pulse/issues/526)) ([683f65f](https://github.com/Miragon/pulse/commit/683f65fda5014dabaa8a05ab0550f9d368c4bea9))
* **vscode:** read .pulse-cli.json by the CLI's rules ([8f47111](https://github.com/Miragon/pulse/commit/8f47111a6e74743a607fbd74c30f9b5bc695426b))
* **vscode:** read a 404 by the engine family's one missing-resource rule ([9cdc54c](https://github.com/Miragon/pulse/commit/9cdc54caaad2296cac8c6f81825996109527dc3c))


### Code Refactoring

* **analytics:** move the tool input schemas into analytics-connector ([#521](https://github.com/Miragon/pulse/issues/521)) ([41b2805](https://github.com/Miragon/pulse/commit/41b280587d90123d799cf7fc36600a2c1a515830))

## [0.25.0](https://github.com/Miragon/pulse/compare/v0.24.2...v0.25.0) (2026-11-03)


### ⚠ BREAKING CHANGES

* the MCP server, its modules and its npm packages change as listed below; docs/mcp/upgrading.md walks through the migration.
* `MCP_ACTIVE_MODULES=camunda7:<toolset>` is `engine:<toolset>`; every `camunda7_*` tool is `engine_*` (`camunda7_engine_status` and `camunda7_engine_health_data` are `engine_status` and `engine_health_data`); every `CAMUNDA_*` setting is `ENGINE_*` (`CAMUNDA_ENGINES_FILE` and `CAMUNDA_ENGINES_JSON` are `ENGINES_FILE` and `ENGINES_JSON`, `CAMUNDA_DEFAULT_ENGINE` is `ENGINE_DEFAULT`) with its value unchanged; the engine plugin's `camunda_*` metrics are `engine_*` with the same labels; `@miragon/pulse-camunda7-client` and `@miragon/pulse-camunda7-connector` are `@miragon/pulse-engine-client` and `@miragon/pulse-engine-connector`. The boot refuses the old module name and every old setting that is set, except `CAMUNDA_USERNAME`, `CAMUNDA_PASSWORD` and `CAMUNDA_TOKEN`, which only warn. Upgrade the engine plugin and the server together and move dashboards and alerts to the new metric names.
* the tools render-view, refresh-view, get-framework-manifest, get-builder-catalogue and the dashboard tools are gone, and so are saved dashboards. `MCP_DASHBOARD_DIR` is no longer read. Modules register through `createPlugin` returning `{ name, register(server) }`.
* a show tool's structuredContent is the view data itself, with no layout envelope. A bundle root calls `mountViews({ views, hostWidgets })`; widget-shell drops `AppShellProviders`, `LocalizedAppView`, `adaptDataWidget` (the `./ui` export), `buildSingleWidgetView`, `buildComposedView`, `settingsLayout` and `shellWidgets`.
* the components, tone model, locale, toasts, formatters and the Miragon theme come from `@miragon/pulse-ui` (`@miragon/pulse-ui/theme.css`) and the brand gates from `@miragon/pulse-ui/testing`; widget-shell no longer exports them, and `@miragon/mcp-toolkit-ui` is no longer used. `TONE_TEXT` is `TONE_INK`; `TOOLKIT_MESSAGES`, `useToolkitMessages` and `toolkitMessages` are `UI_MESSAGES`, `useUiMessages` and `uiMessages`.
* `createToolRegistrar`, `withToolErrors`, `createTranslator` and the catalog types come from `@miragon/pulse-widget-shell/server`; drop `@miragon/mcp-toolkit-core` from your manifests and your Vite dedupe list. Registrar tools always take strict input. The Pulse packages require mcp-use 2.12.2, pinned exactly, also as a peer.
* the settings tools and `camunda7_select_engine` are gone; `DATABASE_URL` and `MCP_PROFILE_DIR` are no longer read, and profile data in Postgres is abandoned. The UI language follows the host locale (German for de*, else English) and tool results for the model are English only. A multi-engine deployment names its default engine with `ENGINE_DEFAULT`. Analytics declares no toolsets.
* **analytics:** analytics_analyze_process_performance, analytics_element_bottleneck, analytics_find_failed_instances, analytics_show_failure_dashboard, analytics_cluster_compare, analytics_show_cluster_compare, analytics_compare_execution_periods, analytics_version_compare, analytics_engine_compare and analytics_engine_landscape are gone; analytics_show_dashboard, analytics_show_period_compare and the other analytics_show_* tools answer their questions, and the incidents open right now come from the engine module. Results use one vocabulary in camelCase and milliseconds (the dashboard's `totalCount` is `startedCount`, analytics_engine_health's `deadJobs` is `failedJobs`), and `@miragon/pulse-analytics-client` exports only its root entry.
* **engine:** the twelve show tools of the engine module (engine health, process list, incidents dashboard, cluster detail, process detail, process incidents, process instances, instance detail, incident detail, BPMN viewer, job panel, history timeline) are gone. `engine_open_cockpit` opens each as a `view` with the ids it needs; its structuredContent is `{ engineId, engines, start }` and its content the view's facts as compact JSON. Widget hand-offs and model contexts name no tool. The heatmap's `durationSec` is `durationMs`.
* `MCP_OAUTH` is gone; set one provider's `MCP_USE_OAUTH_*` variables instead (Keycloak, Auth0, and new WorkOS, Better Auth and Convex), and unset `MCP_OAUTH` in the same deploy: the boot fails while it is still set. `MCP_URL` stays the token audience. `createComposedServer` takes `info`, `modules`, `shared` and `bundle`; `composeModules`, `oauthFromEnv` and the boot's other parts are no longer exported.
* **engine:** `camunda7_get_process_instance` is removed: use `engine_inspect_process_instance`, which also shows ended instances, wait states, root-cause incidents and called instances. `engine_get_activity_instance_tree` is in the admin toolset only. `@miragon/pulse-engine-connector` depends on `@miragon/pulse-engine-core` at runtime.
* **exports:** 83 names that `@miragon/pulse-widget-shell` and `@miragon/pulse-analytics-connector` exported in 0.24 are gone, among them the boot's parts on `/server` (`installMetrics`, `installHealthEndpoints`, `installHttpEdgeGuard`, `resolvePort` and more; boot through `createComposedServer`) and view-runtime internals on `/widgets` (`InlineFitBox`, `DisplayModeToggle`, `useShellHost`, the providers). The starter template imports none of them.
* **engine:** `@miragon/pulse-engine-client` has no `/schemas` entry and no zod peer: the tool input schemas belong to the engine connector and are not exported. The pure engine rules (`toEngineDate`, `engineSorting`, `toEngineVariable(s)`, `incidentRecovery`, `RAW_VARIABLES` and the rest) come from `@miragon/pulse-engine-core`.
* **widgets:** `@miragon/pulse-widget-shell/widgets` no longer exports `BpmnHeatmap`, `HeatmapLegend`, `BpmnHeatmapWidget` and their types. A view that drew the heat renders the host widgets `analytics:process-heatmap` and `analytics:process-heatmap-legend` through `HostWidgetSlot`; a root that spreads `analyticsHostWidgets`, as the template does, needs no change.
* **cli:** `pulse-cli completion` is gone and the Homebrew formula no longer installs a completion script, so Tab completion stops working in a plain shell after upgrading.
* **cli:** the first deploy without --name after the update deploys every resource again under the name pulse-cli, since unchanged files are compared per deployment name; pass --name operate to keep the old deployment line. An external task locked by an earlier advance as operate can be completed once its lock expires, or with --worker-id operate.
* **cli:** pulse-cli no longer reads the names of operate (up to 0.10.0), earlier than the "first release after 2027-01-31" its warning announced: set PULSE_CLI_* instead of OPERATE_* (PULSE_CLI_URL, PULSE_CLI_TOKEN …), rename .operate.json to .pulse-cli.json (the VS Code extension reads only that name too), move ~/.config/operate/config.json to ~/.config/pulse-cli/config.json (Windows: %APPDATA%\pulse-cli) and run pulse-cli auth login once, and call pulse-cli instead of operate (the Homebrew formula no longer links it).

### Features

* **engine-core:** the CLI's workflow domain as @miragon/pulse-engine-core ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* **engine:** inline, the cockpit's trail shares the head row ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* **engine:** inspect and engine status tools on engine-core ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* **vscode:** add boards, shared JSON views across engines ([#474](https://github.com/Miragon/pulse/issues/474)) ([237eb97](https://github.com/Miragon/pulse/commit/237eb974e386ad80835ec6df4024cf2aecfa0a9c))
* **vscode:** search instances by process variables ([#473](https://github.com/Miragon/pulse/issues/473)) ([fe142c9](https://github.com/Miragon/pulse/commit/fe142c9a379607706583bcfb621a6f2a35adffd1))


### Bug Fixes

* bump the npm-dependencies group across 1 directory with 7 updates ([#484](https://github.com/Miragon/pulse/issues/484)) ([a52fc64](https://github.com/Miragon/pulse/commit/a52fc64382e43f5176fb695d2806e05c5a8475eb))
* bump the vscode group across 1 directory with 3 updates ([#502](https://github.com/Miragon/pulse/issues/502)) ([a584b23](https://github.com/Miragon/pulse/commit/a584b23f7b9c540688b6fe0d8aeeba41da4c98d5))
* bump the vscode group with 2 updates ([#478](https://github.com/Miragon/pulse/issues/478)) ([3c5e5bf](https://github.com/Miragon/pulse/commit/3c5e5bf17afa67fc47c56027a261541e075ed61c))
* **cli:** trim trailing slashes in linear time ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* **deps:** patch hono, glob, minimatch and the template's vitest ([#511](https://github.com/Miragon/pulse/issues/511)) ([fde9665](https://github.com/Miragon/pulse/commit/fde966532f9d34f2c8311ca7741f55324654bcd0))
* **ui:** read stylesheets, markup and font URLs in linear time ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* **vscode:** trim trailing slashes of engine endpoints in linear time ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))


### Code Refactoring

* **analytics:** one tool per analytics question ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* **cli:** name the default worker and deployment pulse-cli ([#472](https://github.com/Miragon/pulse/issues/472)) ([7a5384d](https://github.com/Miragon/pulse/commit/7a5384d3aa5c5a216ca72fd00d000e074a4ffc5e))
* **cli:** remove operate's names ([caa6589](https://github.com/Miragon/pulse/commit/caa658952f36c14e8eca74af95cb1e4ea4f533c7))
* **cli:** remove shell completion ([#493](https://github.com/Miragon/pulse/issues/493)) ([29be7fa](https://github.com/Miragon/pulse/commit/29be7fa16c86ae499bf9bb3f4bcee7f3470f9531))
* drop @miragon/mcp-toolkit-core and bump mcp-use to 2.12.2 ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* drop per-user settings, the profile store and Postgres ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* drop the toolkit's dynamic UI layer and own the server boot ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* **engine:** give the engine REST rules one home in engine-core ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* **engine:** one routed cockpit is the only engine view ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* **exports:** trim the published entries to what servers and modules use ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* move the design kit into the new package @miragon/pulse-ui ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* own the view runtime in widget-shell and send plain view data ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* rebuild the MCP server mcp-use first ([#498](https://github.com/Miragon/pulse/issues/498)) ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* rename the camunda7 module, its tools, packages, settings and metrics to engine ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* the boot composes and reads OAuth from mcp-use's own variables ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))
* **widgets:** move the heatmap to analytics behind a host widget ([0b45840](https://github.com/Miragon/pulse/commit/0b45840589d6c369100ea82524d2ccee38bdd3a5))

## [0.24.2](https://github.com/Miragon/pulse/compare/v0.24.1...v0.24.2) (2026-10-26)


### Bug Fixes

* **vscode:** bundle the engine CLI with its dependencies ([#467](https://github.com/Miragon/pulse/issues/467)) ([60cb706](https://github.com/Miragon/pulse/commit/60cb706d0c3a3b02497c9229f1c7765988e33c96))

## [0.24.1](https://github.com/Miragon/pulse/compare/v0.24.0...v0.24.1) (2026-10-26)


### Bug Fixes

* bump body-parser from 2.3.0 to 2.4.0 ([#441](https://github.com/Miragon/pulse/issues/441)) ([75b3688](https://github.com/Miragon/pulse/commit/75b3688de4eca7f39909f789c41cb402469bd5e0))
* **vscode:** publish the extension as miragon-gmbh.pulse-cockpit ([#464](https://github.com/Miragon/pulse/issues/464)) ([47dc189](https://github.com/Miragon/pulse/commit/47dc189beeb540dc1502d76345b0e6758d39cc86))

## [0.24.0](https://github.com/Miragon/pulse/compare/v0.23.0...v0.24.0) (2026-10-26)


### Features

* **vscode:** publish the extension on every release as miragon-gmbh.pulse ([#460](https://github.com/Miragon/pulse/issues/460)) ([e5db43c](https://github.com/Miragon/pulse/commit/e5db43c73535347a483b38538352a339bbba69c1))


### Bug Fixes

* **docs:** open the landing footer's own link in a new tab ([#462](https://github.com/Miragon/pulse/issues/462)) ([a267447](https://github.com/Miragon/pulse/commit/a267447cb6acfbb1e408c57fc8ed6d985c3050f7))

## [0.23.0](https://github.com/Miragon/pulse/compare/v0.22.0...v0.23.0) (2026-10-26)


### Features

* **cli:** install the Claude Code plugin from this repository's marketplace ([#453](https://github.com/Miragon/pulse/issues/453)) ([fd8e324](https://github.com/Miragon/pulse/commit/fd8e3244b825abe92e144ba5cd2e5c3420544a05))

## [0.22.0](https://github.com/Miragon/pulse/compare/v0.21.0...v0.22.0) (2026-10-25)


### ⚠ BREAKING CHANGES

* **cli:** import operate as @miragon/pulse-cli ([#445](https://github.com/Miragon/pulse/issues/445))
* **camunda7:** an engine without a `flavor` is Camunda 7, no longer CIB seven: its cockpit links use the classic Camunda 7 routes and the views, `camunda7_list_engines` and incident drafts name it Camunda 7. A CIB seven or Operaton engine sets `"flavor": "cibseven"` (or `operaton`) on its engine entry, or `CAMUNDA_ENGINE_FLAVOR` next to `CAMUNDA_BASE_URL`.

### Features

* **camunda7:** engines without a flavor are Camunda 7 ([#442](https://github.com/Miragon/pulse/issues/442)) ([355c1b8](https://github.com/Miragon/pulse/commit/355c1b89bf1c98e4f0bfb9df7df830c8496e45d4))
* **cli:** import operate as @miragon/pulse-cli ([#445](https://github.com/Miragon/pulse/issues/445)) ([0d62b83](https://github.com/Miragon/pulse/commit/0d62b83f131304ccfe62c5f9339639898b6772d8))
* **vscode:** import the Pulse VS Code extension ([#451](https://github.com/Miragon/pulse/issues/451)) ([6207cf4](https://github.com/Miragon/pulse/commit/6207cf472db0d2c2f546b42049821265483c6077))

## [0.21.0](https://github.com/Miragon/pulse/compare/v0.20.0...v0.21.0) (2026-10-16)


### ⚠ BREAKING CHANGES

* the npm packages are now @miragon/pulse-widget-shell, @miragon/pulse-camunda7-client, @miragon/pulse-camunda7-connector, @miragon/pulse-analytics-client and @miragon/pulse-analytics-connector (subpaths unchanged; the @miragon-ai packages are deprecated). The server image is ghcr.io/miragon/pulse-server on the GitHub Container Registry; the Docker Hub image miragon/miragon-ai-server stays frozen at 0.20.0. The repo is Miragon/pulse, the starter Miragon/pulse-starter, the playground https://pulse-playground.miragon.ai/mcp. The MCP server introduces itself as pulse (title "Pulse") and logs as [pulse]; the examples register it as pulse. See "Renamed from miragon-ai" in the README.

### Code Refactoring

* rename the repo and everything it ships to Pulse ([0bab7b9](https://github.com/Miragon/pulse/commit/0bab7b9d4d9051b041f564cf071a5de276379bba))

## [0.20.0](https://github.com/Miragon/miragon-ai/compare/v0.19.0...v0.20.0) (2026-10-13)


### ⚠ BREAKING CHANGES

* **widget-shell:** `inlineRowBudget`, `DEFAULT_INLINE_ROWS` and `InlineBudget.rows` are gone, replaced by the measured fit (`InlineFitBox`, `useInlineRows`). `RowsBudgeted` takes the paged list's `rows`. `PagedViewData` gains `fit` and `footerLabels`.
* camunda7_show_user_profile, camunda7_user_profile_data and camunda7_save_user_profile are renamed to camunda7_show_settings, camunda7_settings_data and camunda7_save_settings; the widget id camunda7:user-profile is camunda7:settings; camunda7_save_settings no longer takes language (use shell_save_settings). AppShellProviders and ProfileGate take no profileTool. settingsLayout and filterLayoutToWidgets come from @miragon-ai/widget-shell/widgets, and camunda7's cockpitViews take no view context. A composition root passes { profileStore, allowSave } to createShellPlugin and spreads shellWidgets into its widget registry.
* **camunda7:** the view payloads replace `bpmnXml` with `diagramDefinitionId` (camunda7) or carry no diagram at all (`analytics_show_bpmn_heatmap`, `analytics_bpmn_heatmap_data`). The widgets read the XML from the new app-only feeds `camunda7_bpmn_xml_data` and `analytics_bpmn_xml_data`. `BpmnDiagram` takes `definitionId` (+ `engineId`) instead of `bpmnXml`; `BpmnCanvas` draws XML already in hand.
* **widget-shell:** `buildDataFeedResult` returns `{ content }` only: the feed payload is JSON text, no `structuredContent`. Read it with the toolkit's `parseToolResult`. The `camunda7:bpmnXml` key of `camunda7:load-process-instance` is gone.
* **widget-shell:** `installToolCallLogging` is removed from `@miragon-ai/widget-shell/server` (mcp-use logs requests itself). `MCP_DEBUG_LEVEL` is no longer a known variable; use mcp-use's `MCP_USE_LOG_LEVEL`. A module named twice in `MCP_ACTIVE_MODULES` fails the boot.
* **analytics:** the duration histograms are now `camunda_*_duration_milliseconds` and record milliseconds; the incident counters gain `process_definition_version`; `VersionCompareResult.notes` is removed. Upgrade the engine plugin and the analytics client together; dashboards and alert rules of your own need the new names and the reading rules in metrics-contract.json. A clustered engine needs a unique `service.instance.id` per node.

### Features

* **analytics:** millisecond histograms, versioned incidents, honest first counts and committed-only metrics ([#388](https://github.com/Miragon/miragon-ai/issues/388)) ([28dfa26](https://github.com/Miragon/miragon-ai/commit/28dfa2622c7c26f020e252416979d7c4de02a47a)), closes [#337](https://github.com/Miragon/miragon-ai/issues/337)
* **camunda7:** one action group per view, every action one button size ([#405](https://github.com/Miragon/miragon-ai/issues/405)) ([483d386](https://github.com/Miragon/miragon-ai/commit/483d3868af4f8fd5acb7e33d08d11df2ba3003be))
* **camunda7:** warn at boot that passthrough auth is for trusted single-audience setups only ([#390](https://github.com/Miragon/miragon-ai/issues/390)) ([3c39be9](https://github.com/Miragon/miragon-ai/commit/3c39be9fb715b541b563daf3c4cc4bea17334210)), closes [#330](https://github.com/Miragon/miragon-ai/issues/330)
* the shell owns the UI language and the settings page ([#397](https://github.com/Miragon/miragon-ai/issues/397)) ([8fa4fb3](https://github.com/Miragon/miragon-ai/commit/8fa4fb3f4a83930c304fe08b7cc9496f5ef5d728)), closes [#346](https://github.com/Miragon/miragon-ai/issues/346)
* **widget-shell:** an inline confirmation opens beside its opener ([#400](https://github.com/Miragon/miragon-ai/issues/400)) ([ce80c39](https://github.com/Miragon/miragon-ai/commit/ce80c39d067ae07136058e128b799ea06097142b)), closes [#344](https://github.com/Miragon/miragon-ai/issues/344)
* **widget-shell:** focus after navigation, fullscreen in a drill, no pip, an outlier floor ([#399](https://github.com/Miragon/miragon-ai/issues/399)) ([4657df5](https://github.com/Miragon/miragon-ai/commit/4657df55230e9bc00785cb88a666ef1b15b734a3)), closes [#344](https://github.com/Miragon/miragon-ai/issues/344)
* **widget-shell:** inline lists fit the host's height by measuring their rows ([#404](https://github.com/Miragon/miragon-ai/issues/404)) ([6791363](https://github.com/Miragon/miragon-ai/commit/6791363414ca8089d23288e0c96dd14a7951f4f2))
* **widget-shell:** inline views are cards that fit the host's height budget ([#398](https://github.com/Miragon/miragon-ai/issues/398)) ([1b563e2](https://github.com/Miragon/miragon-ai/commit/1b563e2cbb51b241c2b6cf5566519d7674fadcac)), closes [#396](https://github.com/Miragon/miragon-ai/issues/396)
* **widget-shell:** views ask for a border, the bundle gets a budget ([#401](https://github.com/Miragon/miragon-ai/issues/401)) ([266ab71](https://github.com/Miragon/miragon-ai/commit/266ab71f53f5901ced480ab3ead94b6e768d0713)), closes [#344](https://github.com/Miragon/miragon-ai/issues/344)


### Bug Fixes

* **camunda7:** row actions have the one action size, level with their icon buttons ([#408](https://github.com/Miragon/miragon-ai/issues/408)) ([84fcb31](https://github.com/Miragon/miragon-ai/commit/84fcb314266225c3541fadbb44c584d773a94a8e))
* **camunda7:** the instances list finds an instance by its id, and pages in one order ([#402](https://github.com/Miragon/miragon-ai/issues/402)) ([5207a8e](https://github.com/Miragon/miragon-ai/commit/5207a8e30ccb7c901cb95c3f04fa9542f806969f))
* docs and skills match the code, guarded; connectors declare the toolkit-ui peer ([#395](https://github.com/Miragon/miragon-ai/issues/395)) ([7fff7f4](https://github.com/Miragon/miragon-ai/commit/7fff7f47dd4de3a0f56efadea7a1cc2899c8d257)), closes [#345](https://github.com/Miragon/miragon-ai/issues/345)
* **widget-shell:** the segmented toggle's selection follows its rounded corners ([#406](https://github.com/Miragon/miragon-ai/issues/406)) ([d0423e2](https://github.com/Miragon/miragon-ai/commit/d0423e23052f8ceea63a9989960a08d8bfb9ee98))


### Code Refactoring

* **camunda7:** views name the diagram they draw; the widgets read its XML by id ([#394](https://github.com/Miragon/miragon-ai/issues/394)) ([4169059](https://github.com/Miragon/miragon-ai/commit/416905982a80459cfec6998331df378338faba6f)), closes [#342](https://github.com/Miragon/miragon-ai/issues/342)
* **widget-shell:** feeds answer once, diagrams are read once, summaries claim no UI ([#393](https://github.com/Miragon/miragon-ai/issues/393)) ([8bd2e51](https://github.com/Miragon/miragon-ai/commit/8bd2e519447e8521790ed93c8ec869211b3efc0f)), closes [#342](https://github.com/Miragon/miragon-ai/issues/342)
* **widget-shell:** one request log, one module per name, honest tool-call metrics ([#392](https://github.com/Miragon/miragon-ai/issues/392)) ([4665445](https://github.com/Miragon/miragon-ai/commit/4665445865e91f8d778c5c07e2e6c0c5de6515ef)), closes [#346](https://github.com/Miragon/miragon-ai/issues/346)

## [0.19.0](https://github.com/Miragon/miragon-ai/compare/v0.18.0...v0.19.0) (2026-10-12)


### ⚠ BREAKING CHANGES

* **analytics:** In @miragon-ai/analytics-client, an EngineLandscapeEngine that reports no metrics carries null instead of 0 in every count. The landscape totals' runningInstances, openIncidents and failedJobs are null while no engine reports, and analytics_engine_landscape and its feed send these nulls too. AnalyticsDashboardData requires the new previous and activityCount fields, and dashboardData takes an optional minBucketSize. createBpmnXmlFetcher (camunda7-connector) rejects a failed read instead of resolving null, and resolves null only for a missing definition. FetchBpmnXml (analytics-connector) takes an optional engineId and carries the same contract, so a custom fetcher must reject a failure.
* **camunda7:** In @miragon-ai/camunda7-connector, camunda7_save_user_profile and Camunda7Settings drop preferredRole; the strict tool input refuses it, and a stored value stays inert. UserProfileView requires readOnlyReason ("toolset" | "noSignIn" | null); "noSignIn" is reported for any request without a profile key. The view models require new name and label fields, each null when unknown:
    - Job: processDefinitionName and activityName;
    - ProcessInstanceRow: processDefinitionName;
    - IncidentInstance: businessKey;
    - InstanceDetailData: processDefinitionName;
    - HistoryTimelineData: incidentActivityIds;
    - EngineHealthCluster: activityName and processDefinitionName;
    - ClusterIncidentRow: processDefinitionName;
    - ClusterDetailData: activityName;
    - BpmnViewerData: businessKey and processDefinitionName.
* **widget-shell:** In @miragon-ai/widget-shell/widgets, ViewDataState and QueryFallback require onRetry. QueryFallback no longer takes errorHint: describeError words the failure, and errorTitle heads only a failure it cannot classify. ViewDataState's loadingText is now the optional sr-only status. useDetailView takes refreshErrorTitle instead of refreshErrorText. ListTable requires ariaLabel and renders its table inside a scroll region. TableEmptyState renders the toolkit's EmptyState, with its children as a non-heading title. BpmnHeatmap without a height sizes itself from the diagram's aspect ratio, and HeatmapLegend shows min and max when given. The shell:* widgets' default empty texts are the kit's localized words instead of the dataKey.
* @miragon-ai/widget-shell/widgets no longer exports cn, the tone model (ToneVariant, TONE_*, MICRO_LABEL), KpiGrid/KpiGridSkeleton/KpiCell/KpiGridHeader, LivePill/StatusBadge/CountPill, FilterBar/FilterChip, WidgetHeader, PagedListFooter, SectionHeading, GroupCard, DrillButton, ListFooter, useDebouncedValue, parseToolResult/parseViewToolResult, useHostActions/buildShowWidgetIntent/HostActions, useViewToolQuery, useViewData or ViewDataResult. Import them from @miragon/mcp-toolkit-ui (or its /app and /hooks subpaths), and use useViewData with initialDataMode "seed" plus the new viewRefreshState. camunda7's CockpitListFooter and its listFooter.* catalog keys are gone. The @miragon/mcp-toolkit-* peer range is ~2.8.0.
* The in-app theme switch is gone. The profile record, the camunda7 settings panel and camunda7_save_user_profile no longer carry a theme, and the save tool rejects the key. widget-shell no longer exports THEMES or ThemePref, and useApplyTheme() takes no argument; widgets follow the host's theme, then the OS's. @miragon-ai/widget-shell no longer ships ./theme.css. A consumer stylesheet imports tailwindcss, adds an @source for node_modules/@miragon/mcp-toolkit-ui/src, imports @miragon/mcp-toolkit-ui/theme.css and overrides role variables only; the template's brand.css shows how. The --m-* accents and the critical tone no longer exist. The @miragon/mcp-toolkit-* peer range is ~2.7.0, and a host bundle that dedupes lucide-react needs a 1.x version.
* **camunda7:** EngineHealthData drops `headline`; the verdict is `status` plus `summary`, worded by its reader. IncidentsDashboardData, ProcessIncidentsData and IncidentDetailData require `engineVendor`. The CIB seven provider's display name is "CIB seven". Several camunda7 catalog keys changed: the hand-off labels (`handOff.*`), the former `…One`/`…Other` plural pairs and several messages. The show tools' view titles come from the profile language, or are absent.
* **widget-shell:** The widget-shell tone vocabulary drops `critical` (use `danger`) and `TONE_TEXT` (use `TONE_INK`; numbers stay neutral, and a state is a dot, edge or icon). `WidgetHeader` no longer takes `icon`/`iconTone`. The tone colours live in `@miragon-ai/widget-shell/theme.css`, and the `--critical*` and `--*-foreground` tone tokens are gone from the app and template stylesheets; override `--<tone>`, `--<tone>-soft` and `--<tone>-ink` instead. `formatDuration` renders German units in a German view. The kit peers on `lucide-react` (`^0.562.0 || ^1.0.0`), which a consumer installs and appends to its vite `dedupe` list.
* In @miragon-ai/widget-shell, PagedViewData.error now carries only the page-0 failure; load-more failures move to the new loadMoreError, and retry, refreshing and stale are added. firstPage keeps the previous result of the same list while a new page 0 is in flight or has failed. camunda7:process-definition-flow drops its initialMode prop. camunda7_open_cockpit lists only the caller's engines (allowedEngineIds) and refuses an `engine` outside them with ENGINE_NOT_AVAILABLE instead of opening the picker.
* **widget-shell:** The profile language gains "system" (follow the host locale) and defaults to it, so ProfileRecord.language and the camunda7 UserProfile.language are now LanguagePref. View stylesheets import @miragon-ai/widget-shell/theme.css after tailwindcss, plus an @source for the toolkit's src, instead of @miragon/mcp-toolkit-ui/globals.css, and Geist is no longer shipped. ViewDisplayModeBridge is replaced by ViewHostBridge, and AppShellProviders no longer mounts mcp-use's ThemeProvider. ProfileGate holds the first paint until the profile answers: at most 1.5 s after the host connects, 5 s without a host. BpmnZoomControls sit top-right.
* AskAiButton's `prompt` accepts only an `AskAiPrompt` built by `askAiPrompt` from `@miragon-ai/widget-shell/widgets`: a raw string no longer compiles, and `null` renders no button. `@miragon-ai/camunda7-connector` no longer exports `CAMUNDA7_ENGINELESS_TOOLS`. `camunda7_format_incident_issue` and the `draft_incident_ticket` prompt drop their `repository` argument: drafts target only the configured `CAMUNDA_INCIDENT_ISSUE_REPO`, and without one there is no prefilled URL.
* **analytics:** analytics reads only the server's configured engines: camunda7's engine ids, else ANALYTICS_ENGINE_IDS, else every analytics tool refuses. It refuses any other `engine` id. analytics_engine_health returns `unknown` (a new status) for silent engines and only counts alerts scoped to them. @miragon-ai/analytics-client renames or removes result fields without aliases:
    - dashboard runningCount/failedCount/incidentCount/failureRatePct → runningNow/openIncidentsNow/incidentsCreated/incidentsResolved/incidentRatePct;
    - failureDashboardData.processBreakdown totalInstances/failedCount/incidentCount/failureRatePct → runningNow/deadJobs/openIncidents/incidentRatePct;
    - definitionBreakdown running/failed → runningNow/incidentsCreated;
    - activityBreakdown rows drop activityName and gain processDefinitionKey;
    - analyzePerformance/comparePeriods failed/failure_rate_pct → incident_count/incident_rate_pct, and analyzePerformance drops earliest/latest;
    - compare failed_count/failure_rate_pct and the failure-rate delta are removed, instance_count_delta_pct → started_per_day_delta_pct, and element-scoped incidents move to element_incident_*;
    - failure-dashboard and find-failed rows carry only incident type, process and counts;
    - durations and rates are null when not measured;
    - every engine-filterable result gains `engines`, and findFailedInstances returns { engines, patterns }.
* **camunda7:** camunda7 view payloads change meaning and shape. The definition view, the cockpit landscape and the incidents dashboard count every version of a key. ProcessIncidentsData.version is now diagramVersion; DefinitionStat.version and IncidentsDashboardProcess.version are now latestVersion; IncidentsDashboardProcess.totalActivityCount is gone; per-activity incidentCount is now scannedIncidentCount. Health and cluster counts follow the ClusterCounts shape: incidentCount is nullable, with scannedIncidentCount and a nullable last24hCount. Numbers the server cannot vouch for are null instead of 0: affected activities, the 24h and first-seen facts of a partial scan, siblingsWithIncidents and BpmnViewerData.bpmnXml. InstanceDetailData gains exact incidentCount/openTaskCount. BpmnViewerData gains statsScope and, in instance mode, counts only the instance's own tokens and failed jobs. The process-instance list reports totals over the whole filtered set. Engine failures and unknown ids are tool errors instead of empty views. The pipeline steps throw on failure and stamp engineId. The incidents-dashboard step reads its scope from camunda7:incidentsProcessDefinitionKey instead of camunda7:processDefinitionKey.
* @miragon-ai/widget-shell/server no longer exports `mergeRawSlice` (save a slice with `saveModuleSlice`) or `mergeProfile` (use `mergeStoredProfile(...).record`). `ComposableModule.supportsToolsets` is removed: a module without a `toolsets` vocabulary is a module without toolsets, so its suffix is ignored with a warning and its config never carries a `toolset`. `EffectiveToolset.source` no longer has the `"legacy"` value. Profile records stored below schema v3 are no longer migrated: they are adopted at schema v3, their flat v1/v2 module fields stay inert, and those preferences read as their defaults.
* camunda7_engine is gone: camunda7_list_engines (read-only) lists the engines and the saved default, and camunda7_select_engine saves it. The camunda7 `engine` parameter is advertised as an enum of the configured ids, so an unknown id now fails input validation instead of returning UNKNOWN_ENGINE. camunda7_list_process_definitions and camunda7_list_deployments return the { items, totalCount, hasMore, nextOffset? } envelope instead of a bare array. Every model-visible maxResults is capped at 100, and camunda7_show_history_timeline defaults to 100 (was 500). The model-facing variable reads cut string values over 2000 characters (truncated: true, valueLength); pass variableName to read one variable whole. Writes declare destructiveHint: false explicitly. BootComposition (createComposedServer) requires the composition's `instructions` member, and module snippets are appended to the server instructions. Advertised input schemas drop $schema and the safe-integer bounds.
* camunda7 and analytics tools, including show tools and app-only feeds, now reject unknown input keys with a tool error that lists the valid ones, instead of ignoring them. Parameters were renamed without aliases: camunda7_list_process_definitions, camunda7_show_process_list and camunda7_process_list_data take processDefinitionKey (was key); camunda7_get_deployment takes deploymentId (was id); camunda7_query_historic_task_instances takes assignee (was taskAssignee); camunda7_show_process_instances, camunda7_process_instances_data and the process-instances widget take withIncidents (was withIncidentsOnly; the echoed filters follow); analytics_find_failed_instances and analytics_element_bottleneck take maxResults (was limit, also in the analytics-client params); and the analytics cluster/engine/version compare tools and their show twins take activityId (was elementId; VERSION_ELEMENT_SCOPE_NOTE is now VERSION_ACTIVITY_SCOPE_NOTE). A false boolean filter is no longer forwarded: it is sent as its complementary flag or dropped. A complementary pair that asks for both states or neither is refused. A …Like filter without % now matches a substring instead of the exact value.
* A client-supplied Mcp-Session-Id is no longer a profile key, and a missing request context no longer maps to the shared `anonymous` record. Without MCP_OAUTH there is no caller identity: settings show defaults and saves refuse. MCP_PROFILE_SESSION_TTL_DAYS and REDIS_URL are no longer read. widget-shell drops startProfileSessionCleanup, isExpiredSessionRecord, ProfileStore.cleanupSessions, ProfileAuthContext and McpRequestInfo.sessionId; `anonymousCaller` declares the local caller instead. MCP_OAUTH is parsed strictly by widget-shell's oauthFromEnv, so `oidc`/`oidc-proxy` and the ignored `audience` key now fail the boot as invalid config. camunda7's EngineRegistry.defaultEngineId lookup now receives the tool call's ctx.
* **camunda7:** camunda7_handle_external_task_failure (and the exported handleExternalTaskFailureInput) requires retries; camunda7_set_job_retries_batch and camunda7_migrate_process_instances_async return { batchId, status: "queued", type, totalJobs, … } instead of { success: true, …, batch }; camunda7_complete_task submits the task form (/submit-form) only for a task with form fields, so the engine rejects a completion that violates those fields while omitted fields keep their value, a task without form fields still completes through /complete, and a delegated task is resolved back to its owner and stays open (outcome "resolved"); camunda7_get_task_form fails for an unknown task instead of returning empty fields; variable reads return Json/Xml/Object values serialized (a string plus valueInfo) instead of deserialized; date filters and Date variables refuse non-ISO-8601 input.

### Features

* adopt the toolkit's Miragon theme (toolkit 2.7.0) and drop the in-app theme switch ([#382](https://github.com/Miragon/miragon-ai/issues/382)) ([1f6f6e5](https://github.com/Miragon/miragon-ai/commit/1f6f6e5c1d8792d6d991363b354688b0d2179028))
* **analytics:** Lucide hand-offs, brand-tone copy, honest comparisons and a shared vocabulary ([#380](https://github.com/Miragon/miragon-ai/issues/380)) ([6db8405](https://github.com/Miragon/miragon-ai/commit/6db84056379b9b029673c1712744c96fe46ca16d))
* **analytics:** names before ids, honest unknowns and one severity ladder in the analytics views ([#387](https://github.com/Miragon/miragon-ai/issues/387)) ([bcd40b5](https://github.com/Miragon/miragon-ai/commit/bcd40b5c95637ef9b00925c0a71ecee5efae6a05))
* build every Ask-AI hand-off with askAiPrompt — fenced engine text, localized intents, live tool surface ([#373](https://github.com/Miragon/miragon-ai/issues/373)) ([2fe8492](https://github.com/Miragon/miragon-ai/commit/2fe8492773cc0858e71ca4fd0af32a51c4e2200c))
* **camunda7:** context line, names before ids and one primary action in the camunda7 views ([#386](https://github.com/Miragon/miragon-ai/issues/386)) ([d06ad38](https://github.com/Miragon/miragon-ai/commit/d06ad3862726cc58d559ac24a365b0641afa5993))
* **camunda7:** Lucide icons, chat hand-offs and brand-tone copy in the camunda7 widgets ([#379](https://github.com/Miragon/miragon-ai/issues/379)) ([f773444](https://github.com/Miragon/miragon-ai/commit/f773444c4d53a5960c76b7a8f4aaef3d78d01845))
* **camunda7:** run every in-widget write through useEngineAction — named confirmations, targeted refresh, seeded standalone views ([#376](https://github.com/Miragon/miragon-ai/issues/376)) ([01bf2fa](https://github.com/Miragon/miragon-ai/commit/01bf2fa74d2ce9d37b1324d5c32999e8916e868b))
* **deps:** bump @miragon/mcp-toolkit-* to 2.6.0 and mcp-use to 2.7.3 ([#362](https://github.com/Miragon/miragon-ai/issues/362)) ([62a8879](https://github.com/Miragon/miragon-ai/commit/62a88791404648228e0af21c13445b0dbe171d42))
* **docs:** align the docs site with the Miragon CI dark theme ([#350](https://github.com/Miragon/miragon-ai/issues/350)) ([#369](https://github.com/Miragon/miragon-ai/issues/369)) ([017fe4d](https://github.com/Miragon/miragon-ai/commit/017fe4dd5ed4cb65603430feb61d47c8403d7d63))
* LLM surface trims — engine enum + server instructions, camunda7_engine split, one pagination contract, historic incidents, labelled health verdicts ([#368](https://github.com/Miragon/miragon-ai/issues/368)) ([11d7d8a](https://github.com/Miragon/miragon-ai/commit/11d7d8a648ca1578322c8b9f3bfa11e16c6fe88b))
* **widget-shell:** kit layout, states, feedback and BPMN tokens on the Miragon CI ([#385](https://github.com/Miragon/miragon-ai/issues/385)) ([a7f2b16](https://github.com/Miragon/miragon-ai/commit/a7f2b1606de0bb15e97e54a5c2834a9dc867ff68))
* **widget-shell:** lay the Miragon design-system foundation in the kit ([#378](https://github.com/Miragon/miragon-ai/issues/378)) ([242ec19](https://github.com/Miragon/miragon-ai/commit/242ec19bebea74f2fa929fca39dfdfb6071d57ca))
* **widget-shell:** serve Geist and Geist Mono from the server and load them in every view ([#384](https://github.com/Miragon/miragon-ai/issues/384)) ([1261745](https://github.com/Miragon/miragon-ai/commit/12617454a9473b1f9bdb113e5ac3cf1b6c92a29a))


### Bug Fixes

* **analytics:** report only what the metrics measure — unknown health, live gauges, null durations, clamped windows, configured engines ([#372](https://github.com/Miragon/miragon-ai/issues/372)) ([60e20bc](https://github.com/Miragon/miragon-ai/commit/60e20bc302e7828396c3e18a1b91243661754766))
* **camunda7:** honour the engine REST contract in tools, feeds and widgets ([#365](https://github.com/Miragon/miragon-ai/issues/365)) ([c5d5f69](https://github.com/Miragon/miragon-ai/commit/c5d5f696d974b04dc080ffd02d3993792867de94))
* **camunda7:** report honest camunda7 numbers — key-wide views, counts over capped scans, errors over zeros ([#371](https://github.com/Miragon/miragon-ai/issues/371)) ([0bfbabc](https://github.com/Miragon/miragon-ai/commit/0bfbabc456f7a884dee74ab8dab99ab8abc1dbd1))
* **camunda7:** resolve real definition keys in the data builders and echo the incidents-dashboard filters ([#374](https://github.com/Miragon/miragon-ai/issues/374)) ([594ed37](https://github.com/Miragon/miragon-ai/commit/594ed37ca100484e95bb17716798fad6021960bd))
* open the cockpit on its resolved engine, keep paged lists mounted while they fetch, gate the heatmap on analytics and read tenant diagrams by id ([#377](https://github.com/Miragon/miragon-ai/issues/377)) ([2f6f56c](https://github.com/Miragon/miragon-ai/commit/2f6f56ca7e06cf8eb01b6a438acdb81ab8c95b86))
* profile persistence keeps unknown keys, serializes writes and degrades on store outages ([#363](https://github.com/Miragon/miragon-ai/issues/363)) ([e900ac9](https://github.com/Miragon/miragon-ai/commit/e900ac96cebf5ad4b140dda6d73d7b768807285e))
* refuse unknown tool inputs and give the tools the filters their prompts promise ([#367](https://github.com/Miragon/miragon-ai/issues/367)) ([3024da1](https://github.com/Miragon/miragon-ai/commit/3024da114678767c6de3fb4d94b0bdc2d26d47f1))
* resolve caller identity from OAuth only, wired through widget-shell's oauthFromEnv ([#366](https://github.com/Miragon/miragon-ai/issues/366)) ([cdd40a1](https://github.com/Miragon/miragon-ai/commit/cdd40a1daa46b425c578158635780d9517949721))
* **widget-shell:** follow the host — theme, locale, height, fonts, BPMN canvas, fullscreen ([#375](https://github.com/Miragon/miragon-ai/issues/375)) ([eca2918](https://github.com/Miragon/miragon-ai/commit/eca29184b2c29c891e80c9d7a440ed96cf20d8e2))


### Code Refactoring

* move to toolkit 2.8.0 — one kit, the toolkit's seeded views and builder titles ([#383](https://github.com/Miragon/miragon-ai/issues/383)) ([bbe64a7](https://github.com/Miragon/miragon-ai/commit/bbe64a7f68166da15d1e101780d01497544aae2d))
* remove the pre-production compat paths ([#370](https://github.com/Miragon/miragon-ai/issues/370)) ([29c9f98](https://github.com/Miragon/miragon-ai/commit/29c9f98ca8f06323e2c7164a3a8f46aa10132b69))

## [0.18.0](https://github.com/Miragon/miragon-ai/compare/v0.17.0...v0.18.0) (2026-10-09)


### ⚠ BREAKING CHANGES

* **server:** requests whose Host (or, on non-GET requests, Origin) is not localhost-class, MCP_URL's or allow-listed via MCP_ALLOWED_HOSTS / MCP_ALLOWED_ORIGINS get 403 (`*` disables a check), so a server reached under a public name must set MCP_URL or the allow-lists; request bodies over MCP_MAX_BODY_BYTES (default 4194304) get 413; MCP_OAUTH now requires MCP_URL; and camunda7_engine "list", UserProfileView.availableEngines and CockpitEngineInfo no longer carry the engine REST baseUrl.
* **analytics:** @miragon-ai/analytics-client's VersionCompareKpi failed_count, failure_rate_pct, incident_count and incident_rate_pct (and the two rate deltas) are now `number | null` and always null, and VersionCompareResult gains a required `notes: string[]`. analytics_version_compare and analytics_show_version_compare report these KPIs as unavailable instead of 0; the previous zeros were never measured values.
* toolsets fail closed. Without a suffix in MCP_ACTIVE_MODULES a module no longer gets every tool: unauthenticated boots (no MCP_OAUTH) run each module read-only; with MCP_OAUTH the defaults are camunda7:operations and the new analytics:standard; admin is reached only by naming it; an empty (camunda7:) or unknown suffix falls back to read-only, even under OAuth. camunda7_create_deployment additionally requires CAMUNDA_ALLOW_DEPLOYMENTS=true (deploying is code execution inside the engine JVM). camunda7_throw_signal and the external-task worker protocol (fetch_and_lock, complete_external_task, handle_external_task_failure) are admin-only; the new camunda7_list_external_tasks (read-only) and camunda7_set_external_task_retries (operations) cover reading and recovering external tasks. The dashboard builder and its tools need OAuth and no read-only module. A server behind an auth-terminating gateway looks unauthenticated and must name its toolsets. Restore the previous surface with MCP_ACTIVE_MODULES=camunda7:admin,analytics:standard (+ CAMUNDA_ALLOW_DEPLOYMENTS=true for deployments, MCP_OAUTH for dashboards). Package API: a direct createPlugin call without `toolset` (camunda7 or analytics) now registers the read-only floor, so pass the toolset explicitly (camunda7 also needs `allowDeployments: true` for deployments); createToolsetVocabulary().resolve(undefined) returns the floor instead of undefined, and ToolsetVocabulary gained module/fallback/authenticatedDefault/effective/allowsDurableWrites, so build vocabularies with createToolsetVocabulary; modules declare `toolsets` instead of the deprecated supportsToolsets (which keeps a raw pass-through but blocks the dashboard builder); composed servers boot via composeModules().resolveBoot(env, { authenticated }) and logEffectiveToolsets.

### Features

* fail-closed toolset defaults and opt-in deployments ([#351](https://github.com/Miragon/miragon-ai/issues/351)) ([005cdd9](https://github.com/Miragon/miragon-ai/commit/005cdd9d97d9909348723f91f3a0bfe3cf47f1ec))


### Bug Fixes

* **analytics:** version-compare incident KPIs unavailable instead of 0; label-checked metrics contract ([#356](https://github.com/Miragon/miragon-ai/issues/356)) ([144f410](https://github.com/Miragon/miragon-ai/commit/144f4103e42902266f6adfd03546008afa229e59))
* **camunda7,analytics:** actionable engine errors, upstream timeouts and Prometheus auth ([#357](https://github.com/Miragon/miragon-ai/issues/357)) ([8d1045d](https://github.com/Miragon/miragon-ai/commit/8d1045d7db81f41fcc488ff9839df92b58d9337f))
* **camunda7:** send deployment resources as real multipart parts ([#355](https://github.com/Miragon/miragon-ai/issues/355)) ([dab051c](https://github.com/Miragon/miragon-ai/commit/dab051ca7c0eebec1629e566104a33f5ae5f654b))
* **server:** DNS-rebinding protection, pre-auth body cap, graceful drain and one createApp factory ([#358](https://github.com/Miragon/miragon-ai/issues/358)) ([e1fa024](https://github.com/Miragon/miragon-ai/commit/e1fa0244ee13e416f1c8131277169c4b7de85edb))

## [0.17.0](https://github.com/Miragon/miragon-ai/compare/v0.16.0...v0.17.0) (2026-09-30)


### Features

* **deps:** bump @miragon/mcp-toolkit-* to 2.5.0 and mcp-use to 2.7.1 ([#316](https://github.com/Miragon/miragon-ai/issues/316)) ([ad0edd8](https://github.com/Miragon/miragon-ai/commit/ad0edd857ed2b61c1ad75056cf91fcb3b76077d8))


### Bug Fixes

* bump the npm-dependencies group with 17 updates ([#314](https://github.com/Miragon/miragon-ai/issues/314)) ([f9b9e2e](https://github.com/Miragon/miragon-ai/commit/f9b9e2e53601ac9cf97fc8ce5a964196e96dd7eb))

## [0.16.0](https://github.com/Miragon/miragon-ai/compare/v0.15.0...v0.16.0) (2026-09-23)


### Features

* **camunda7:** hide widget actions and views the deployment does not expose ([#307](https://github.com/Miragon/miragon-ai/issues/307)) ([687f780](https://github.com/Miragon/miragon-ai/commit/687f78088b9c35ad58a1eb91e853c7472d0f7166))

## [0.15.0](https://github.com/Miragon/miragon-ai/compare/v0.14.0...v0.15.0) (2026-09-21)


### Features

* **deps:** publish consumer-shared libraries as ranged peerDependencies ([#305](https://github.com/Miragon/miragon-ai/issues/305)) ([7e48000](https://github.com/Miragon/miragon-ai/commit/7e480009c45ca4a6f7a3b6b7de2321c3602b5488))


### Bug Fixes

* **ci:** cut releases for runtime dependency bumps ([#301](https://github.com/Miragon/miragon-ai/issues/301)) ([387a4dd](https://github.com/Miragon/miragon-ai/commit/387a4dd4a24247fe5843a3ab9e4804d0a2509869))

## [0.14.0](https://github.com/Miragon/miragon-ai/compare/v0.13.0...v0.14.0) (2026-09-10)


### Features

* **server:** health probes and Prometheus metrics next to /mcp ([#290](https://github.com/Miragon/miragon-ai/issues/290)) ([e04a462](https://github.com/Miragon/miragon-ai/commit/e04a462fb0eab7a183288ad803f1ea0febb20925))

## [0.13.0](https://github.com/Miragon/miragon-ai/compare/v0.12.0...v0.13.0) (2026-09-09)


### Features

* **camunda7:** environment-map engine config with two-stage selection ([#276](https://github.com/Miragon/miragon-ai/issues/276)) ([6483480](https://github.com/Miragon/miragon-ai/commit/6483480e31772c8d42c37d4f6bb722d59ed3c6dc))

## [0.12.0](https://github.com/Miragon/miragon-ai/compare/v0.11.0...v0.12.0) (2026-08-17)


### Features

* **widget-shell:** share the Postgres persistence layer with composed servers ([#258](https://github.com/Miragon/miragon-ai/issues/258)) ([c1b3037](https://github.com/Miragon/miragon-ai/commit/c1b30371f4c0c090fd75d17dfcacbb13e550e8b6))

## [0.11.0](https://github.com/Miragon/miragon-ai/compare/v0.10.0...v0.11.0) (2026-08-17)


### Features

* starter-template DX — self-sufficient dev loop, install guards, headless verification ([#256](https://github.com/Miragon/miragon-ai/issues/256)) ([46f5d89](https://github.com/Miragon/miragon-ai/commit/46f5d89cc8cabecb45a9fb51159a31055a733069))

## [0.10.0](https://github.com/Miragon/miragon-ai/compare/v0.9.0...v0.10.0) (2026-08-15)


### Features

* **widget-shell:** share the host app shell and boot helpers with composed servers ([#253](https://github.com/Miragon/miragon-ai/issues/253)) ([8c20434](https://github.com/Miragon/miragon-ai/commit/8c2043464b60320f9a26008144409fc3221907f5))

## [0.9.0](https://github.com/Miragon/miragon-ai/compare/v0.8.0...v0.9.0) (2026-08-14)


### ⚠ BREAKING CHANGES

* **camunda7:** `cockpitViews.settings()` no longer takes zero arguments. Every builder in `cockpitViews` is now typed `(params: ViewParams, ctx?: ViewContext) => LayoutConfig`, so callers pass the route params plus, for the composed settings view, the host's widget ids: `cockpitViews.settings(params, { widgetIds })`. Called without the context it yields camunda7's own section alone.

### Features

* **camunda7:** assemble the settings page from the host widget registry ([#251](https://github.com/Miragon/miragon-ai/issues/251)) ([a4eda7e](https://github.com/Miragon/miragon-ai/commit/a4eda7e90dc4410ea26db44371dbadcfdb34b2a1))

## [0.8.0](https://github.com/Miragon/miragon-ai/compare/v0.7.0...v0.8.0) (2026-08-13)


### ⚠ BREAKING CHANGES

* **repo:** the npm packages @miragon-ai/mcp-camunda7, @miragon-ai/client-camunda7, @miragon-ai/mcp-analytics and @miragon-ai/client-analytics are renamed to @miragon-ai/camunda7-connector, @miragon-ai/camunda7-client, @miragon-ai/analytics-connector and @miragon-ai/analytics-client; the old names stay behind on the registry.

### Code Refactoring

* **repo:** split packages into core/connectors and extract the platform core into widget-shell ([#244](https://github.com/Miragon/miragon-ai/issues/244)) ([f5605d2](https://github.com/Miragon/miragon-ai/commit/f5605d21d0260702d81d525f2554dcfd7ea1ff44))

## [0.7.0](https://github.com/Miragon/miragon-ai/compare/v0.6.0...v0.7.0) (2026-08-12)


### ⚠ BREAKING CHANGES

* **analytics:** `analytics_engine_compare` and `analytics_show_engine_compare` reject calls without `processDefinitionKey`.

### Features

* **analytics:** cross-engine landscape; engine_compare requires a process key ([#242](https://github.com/Miragon/miragon-ai/issues/242)) ([0faf5fb](https://github.com/Miragon/miragon-ai/commit/0faf5fb0649ef779ca667add82b962a7efe731a0))

## [0.6.0](https://github.com/Miragon/miragon-ai/compare/v0.5.1...v0.6.0) (2026-08-11)


### ⚠ BREAKING CHANGES

* MCP_OAUTH providers "oidc"/"oidc-proxy" now fail the boot (upstream removed jwksVerifier/oauthProxy); REDIS_URL session sharing is ignored (the pluggable backend seam is gone); persisted user settings and the sticky engine selection require MCP_OAUTH (stateless HTTP has no session ids).

### Features

* **engine-plugins:** record process metrics via Micrometer ([#226](https://github.com/Miragon/miragon-ai/issues/226)) ([abe2b9c](https://github.com/Miragon/miragon-ai/commit/abe2b9c8b73b7e885934e6729d87a8c3b607872b))
* migrate to @miragon/mcp-toolkit 1.1.0 on mcp-use 2 ([#239](https://github.com/Miragon/miragon-ai/issues/239)) ([538ce47](https://github.com/Miragon/miragon-ai/commit/538ce47ba2ac01929b3411d0e097dcece021df0e))

## [0.5.1](https://github.com/Miragon/miragon-ai/compare/v0.5.0...v0.5.1) (2026-08-07)


### Bug Fixes

* **docker:** keep the pnpm store in the image layer, not a cache mount ([#209](https://github.com/Miragon/miragon-ai/issues/209)) ([d9f6d7a](https://github.com/Miragon/miragon-ai/commit/d9f6d7aae1aa8346305fc6c3c0b36f54b9ee0fa8))

## [0.5.0](https://github.com/Miragon/miragon-ai/compare/v0.4.0...v0.5.0) (2026-08-05)


### Features

* give the composed-server template a loaded .env.example ([#208](https://github.com/Miragon/miragon-ai/issues/208)) ([5fc31fe](https://github.com/Miragon/miragon-ai/commit/5fc31fe4d0a442c93d6d5b82cd10fa85b67408bd))


### Bug Fixes

* **ci:** gate npm publish behind release approval ([#205](https://github.com/Miragon/miragon-ai/issues/205)) ([2a28651](https://github.com/Miragon/miragon-ai/commit/2a286516daf70d933d7fff931e2547db60032ecf))

## [0.4.0](https://github.com/Miragon/miragon-ai/compare/v0.3.0...v0.4.0) (2026-08-05)


### Features

* align the single-engine id with the metrics engine_id label ([#201](https://github.com/Miragon/miragon-ai/issues/201)) ([7188ebc](https://github.com/Miragon/miragon-ai/commit/7188ebc9cccdc3c822dc4045dec1d33f06733968))
* composed-server template — build your own server from the npm modules ([#203](https://github.com/Miragon/miragon-ai/issues/203)) ([fa4837f](https://github.com/Miragon/miragon-ai/commit/fa4837f2f5cc5359c731c8c458d4e444848f7217))

## [0.3.0](https://github.com/Miragon/miragon-ai/compare/v0.2.1...v0.3.0) (2026-08-04)


### ⚠ BREAKING CHANGES

* drop upstream/proxy federation — an external MCP gateway takes over ([#162](https://github.com/Miragon/miragon-ai/issues/162))

### Features

* **camunda7:** unify cockpit list pagination, filtering, and item UI ([#171](https://github.com/Miragon/miragon-ai/issues/171)) ([89b3070](https://github.com/Miragon/miragon-ai/commit/89b3070de756f782dfb90f7a9be1d452595b2f13))
* dialect-true package composition — renames, module contract, engine provider port ([#167](https://github.com/Miragon/miragon-ai/issues/167)) ([c1d737f](https://github.com/Miragon/miragon-ai/commit/c1d737f0299dda7a573bd453dcb887ad333bfe28))
* **docs:** cookie consent via consentmanager, like the marketing site ([#151](https://github.com/Miragon/miragon-ai/issues/151)) ([c88b750](https://github.com/Miragon/miragon-ai/commit/c88b750ebf7c8e1a3aec010a86c917c0354cd0a7))
* **docs:** hero "Try it out" button opens the MCP inspector ([#152](https://github.com/Miragon/miragon-ai/issues/152)) ([37b20dc](https://github.com/Miragon/miragon-ai/commit/37b20dcad09f85025b848ad0555a3ce670615157))
* **docs:** prominent "Try it out" CTA with example prompt ([#153](https://github.com/Miragon/miragon-ai/issues/153)) ([5c63368](https://github.com/Miragon/miragon-ai/commit/5c6336811a2303c783c0f5a12b15a23876aca2e2))
* **docs:** redesign the landing hero around a live conversation ([#154](https://github.com/Miragon/miragon-ai/issues/154)) ([fe654f9](https://github.com/Miragon/miragon-ai/commit/fe654f99c99b31278af7849fb6f0a9a61a9ce64e))
* drop upstream/proxy federation — an external MCP gateway takes over ([#162](https://github.com/Miragon/miragon-ai/issues/162)) ([ad09d8a](https://github.com/Miragon/miragon-ai/commit/ad09d8a9293f9ef781e08b83a0bbbd5dbcd1fdad))
* durable user settings — Postgres persistence, modular settings page, auth-scoped profiles ([#177](https://github.com/Miragon/miragon-ai/issues/177)) ([8fc91cb](https://github.com/Miragon/miragon-ai/commit/8fc91cb26736b1477ab6307e39eb6e660797cc62))
* OAuth resource-server, engine token passthrough, per-engine auth ([#144](https://github.com/Miragon/miragon-ai/issues/144)) ([2ae5094](https://github.com/Miragon/miragon-ai/commit/2ae5094f6bbce49902c24e96391e3587837f2c91))
* **playground:** reset the Fly.io playground nightly at midnight ([#157](https://github.com/Miragon/miragon-ai/issues/157)) ([c308742](https://github.com/Miragon/miragon-ai/commit/c3087421eeb7b938639181bf0fb1e96362a8c5fd))
* replace examples/ with deployable playground (Compose + Fly.io) ([#146](https://github.com/Miragon/miragon-ai/issues/146)) ([cf09d6a](https://github.com/Miragon/miragon-ai/commit/cf09d6a381889dc73c50f41716da5b20b3f5c0f7))
* repo-review remediation — bugfixes, shared widget primitives, generic shell widgets ([#158](https://github.com/Miragon/miragon-ai/issues/158)) ([51263b2](https://github.com/Miragon/miragon-ai/commit/51263b2f8f24fc48f9f9611910a049f21ab45e16))
* UI review remediation — shared primitives, engine-safe mutations, a11y/i18n fixes ([#168](https://github.com/Miragon/miragon-ai/issues/168)) ([e673992](https://github.com/Miragon/miragon-ai/commit/e6739925f6d9e0f459d65b24182c6bab609fb72d))


### Bug Fixes

* add missing npm metadata to published packages ([#182](https://github.com/Miragon/miragon-ai/issues/182)) ([69ff2bc](https://github.com/Miragon/miragon-ai/commit/69ff2bc9fe94b62a5c00418dcfc5817beeaf4e8d))
* **widgets:** expert-review fixes — paging scope, Apps-SDK contract, i18n/a11y, typed feed contracts, bundle diet, KPI navigation ([#173](https://github.com/Miragon/miragon-ai/issues/173)) ([08370a5](https://github.com/Miragon/miragon-ai/commit/08370a5b79b52b6cb1cc30a76fa983a89b5061f7))

## [0.2.1](https://github.com/Miragon/miragon-ai/compare/v0.2.0...v0.2.1) (2026-06-22)


### Bug Fixes

* **docker:** install pnpm directly, node:26 dropped corepack ([#135](https://github.com/Miragon/miragon-ai/issues/135)) ([f664c8e](https://github.com/Miragon/miragon-ai/commit/f664c8e83df0f5d8f44dd116c2356b2ef38a1da8))

## [0.2.0](https://github.com/Miragon/miragon-ai/compare/v0.1.0...v0.2.0) (2026-06-22)


### Features

* add Camunda 7 ops skills + supporting MCP tools ([#40](https://github.com/Miragon/miragon-ai/issues/40)) ([4309afd](https://github.com/Miragon/miragon-ai/commit/4309afdf4e052d55ef8228ac7d343ca0a5460cfa))
* add testdata ([#36](https://github.com/Miragon/miragon-ai/issues/36)) ([3e087a6](https://github.com/Miragon/miragon-ai/commit/3e087a624fb4bf1d494efda8218895c1b4f13654))
* AI-first audit fixes, stages 1-4 — feedback loops, knowledge & tests, MCP tool surface, contracts & publishing ([#124](https://github.com/Miragon/miragon-ai/issues/124)) ([673c3c3](https://github.com/Miragon/miragon-ai/commit/673c3c3609cf6213e30924326140cc9807c1edb0))
* **analytics:** render path frequency as BPMN heatmap ([#60](https://github.com/Miragon/miragon-ai/issues/60)) ([b68b18d](https://github.com/Miragon/miragon-ai/commit/b68b18d1de55f4af66a17c326e6b364aab51dc96))
* **analytics:** self-fetching failure widgets + manifest descriptions ([#80](https://github.com/Miragon/miragon-ai/issues/80)) ([7d52658](https://github.com/Miragon/miragon-ai/commit/7d52658925c7139ef7818e42cc212ccbe75931b8))
* **analytics:** version-compare tool, version-aware path-frequency, realistic seed timings ([#75](https://github.com/Miragon/miragon-ai/issues/75)) ([2413a46](https://github.com/Miragon/miragon-ai/commit/2413a46666cfb1678d79f313e47e8067f3feedb1))
* **bpmn-viewer:** accept processDefinitionKey + version as alternative to processInstanceId ([#81](https://github.com/Miragon/miragon-ai/issues/81)) ([25326ad](https://github.com/Miragon/miragon-ai/commit/25326ad3cd65f0cdbfb230141c3793242a7acfd4))
* **bpmn-viewer:** improve alignment and zoom controls in incident panel ([#54](https://github.com/Miragon/miragon-ai/issues/54)) ([4269f09](https://github.com/Miragon/miragon-ai/commit/4269f09ed67a2887cb48bd6a58b0b356f83d1a84))
* **bpmn-viewer:** re-fit zoom on fullscreen toggle and resize ([#74](https://github.com/Miragon/miragon-ai/issues/74)) ([fca00a7](https://github.com/Miragon/miragon-ai/commit/fca00a720526c0d7c115e32e77e2a8f7e5467f3d))
* **builder:** per-cell scoping for self-fetching widgets ([#71](https://github.com/Miragon/miragon-ai/issues/71)) ([086747c](https://github.com/Miragon/miragon-ai/commit/086747c56e66b8ad9c61fdb6f90ef4b9586c549b))
* Camunda Cockpit MCP + Analytics dashboards + client package refactor ([#14](https://github.com/Miragon/miragon-ai/issues/14)) ([265336c](https://github.com/Miragon/miragon-ai/commit/265336c5e10a06e1a790946f4cdad8407e2b0e92))
* **camunda7:** user profile & settings + i18n (localized summaries & widgets) ([#126](https://github.com/Miragon/miragon-ai/issues/126)) ([7cddd4c](https://github.com/Miragon/miragon-ai/commit/7cddd4cbbede55af6790722a7c0d7ccc156739c1))
* **cockpit:** CI-style process views + host-bridge navigation ([#55](https://github.com/Miragon/miragon-ai/issues/55)) ([c3997c5](https://github.com/Miragon/miragon-ai/commit/c3997c5a65525f4d8a6b3861a43300983791b151))
* **cockpit:** consolidated client-side CIB Seven cockpit (v4) ([#96](https://github.com/Miragon/miragon-ai/issues/96)) ([b32232d](https://github.com/Miragon/miragon-ai/commit/b32232df717b632f252ce8cfc5939e11512d714b))
* dev-platform MVP — T4 + T7 + T8 + T9 + T10 + T11 + T13 ([#35](https://github.com/Miragon/miragon-ai/issues/35)) ([ecdb8fe](https://github.com/Miragon/miragon-ai/commit/ecdb8fe4f9c4590ac299a91d157c35987d092648))
* **docker:** add mcp-server to compose stack ([#42](https://github.com/Miragon/miragon-ai/issues/42)) ([107648f](https://github.com/Miragon/miragon-ai/commit/107648f2a7a8faf6897718680bef858bc105b2d8))
* **docs:** replace GitBook with lightweight VitePress site ([#84](https://github.com/Miragon/miragon-ai/issues/84)) ([80e9aaa](https://github.com/Miragon/miragon-ai/commit/80e9aaaee423eb17f37cd3a4376e7f3b632f9f3e))
* **history:** populate trace_id in camunda history tables ([#62](https://github.com/Miragon/miragon-ai/issues/62)) ([b7b4249](https://github.com/Miragon/miragon-ai/commit/b7b4249e4aa358a007a71eb7bccb3cea71182058))
* **incident-detail:** add per-incident analysis view with OTEL logs ([#61](https://github.com/Miragon/miragon-ai/issues/61)) ([5fbfc79](https://github.com/Miragon/miragon-ai/commit/5fbfc79a189221fb9ec939a535df7c096424690c))
* **incident-panel:** distinct panels for incidents ([#53](https://github.com/Miragon/miragon-ai/issues/53)) ([b4d1330](https://github.com/Miragon/miragon-ai/commit/b4d13308fcd95c59d5f29c9f475bcbd7bd30fcc5))
* **incidents:** MCP tool + prompt to file engine incidents as GitHub issues ([#66](https://github.com/Miragon/miragon-ai/issues/66)) ([#72](https://github.com/Miragon/miragon-ai/issues/72)) ([daa73fb](https://github.com/Miragon/miragon-ai/commit/daa73fb0af309bb2fa9a4181366a6d73ac218112))
* initialize miragon.ai ([2a93770](https://github.com/Miragon/miragon-ai/commit/2a93770c272729befa0167ff9187acf776f9effc))
* **miravelo:** standalone leasing-application upstream + bpmn-viewer consolidation ([#82](https://github.com/Miragon/miragon-ai/issues/82)) ([d51c0c1](https://github.com/Miragon/miragon-ai/commit/d51c0c16a05a6db87e5118a20fec01d449843a88))
* **multi-engine:** route operations + analytics across multiple CIB Seven engines ([#91](https://github.com/Miragon/miragon-ai/issues/91)) ([ef492e6](https://github.com/Miragon/miragon-ai/commit/ef492e643a3c6732e2bac81ec2a4a213c223bd87))
* **release:** GHCR pipeline for the MCP server + correct engine-plugin namespace ([#128](https://github.com/Miragon/miragon-ai/issues/128)) ([a2d4f54](https://github.com/Miragon/miragon-ai/commit/a2d4f54bcb239ebc15db344a7b58fd1fda6681a6))
* replace loanApproval/orderFulfillment demos with Miravelo showcase ([#43](https://github.com/Miragon/miragon-ai/issues/43)) ([362b9a9](https://github.com/Miragon/miragon-ai/commit/362b9a9013e38e28014a38e207d517c240f99a2a))
* **task-form:** customer support order lookup + generic task completion form ([#64](https://github.com/Miragon/miragon-ai/issues/64)) ([046d2ab](https://github.com/Miragon/miragon-ai/commit/046d2ab0b34434bec882123b8ba863c19b6ca1ca))
* **task-form:** use embedded BPMN form definition instead of variable inference ([#69](https://github.com/Miragon/miragon-ai/issues/69)) ([63fa024](https://github.com/Miragon/miragon-ai/commit/63fa0244a9df51c7c569ef47c802822cb1acf0b6))
* **widget-shell:** use full width in fullscreen mode ([#59](https://github.com/Miragon/miragon-ai/issues/59)) ([3d706da](https://github.com/Miragon/miragon-ai/commit/3d706daa7683fb79b79890b0d994e645371a7e0e))
* **widgets:** shadcn token system + dark mode, a11y, color & state fixes ([#94](https://github.com/Miragon/miragon-ai/issues/94)) ([7938574](https://github.com/Miragon/miragon-ai/commit/7938574c0da4ff77f031704d7ef17149b3197ea1))


### Bug Fixes

* **analytics:** forward per-cell props in split dashboard widgets ([#79](https://github.com/Miragon/miragon-ai/issues/79)) ([f679ec2](https://github.com/Miragon/miragon-ai/commit/f679ec297f0b973d17a7435531961ea7817a5386))
* **analytics:** make failure & analytics dashboards render in render-view ([#57](https://github.com/Miragon/miragon-ai/issues/57)) ([92a1277](https://github.com/Miragon/miragon-ai/commit/92a1277e6a7f6f523e2ab36472fd26f6cb7b3474))
* **cibseven:** resolve render-view step client from the engine registry ([#97](https://github.com/Miragon/miragon-ai/issues/97)) ([eeaf741](https://github.com/Miragon/miragon-ai/commit/eeaf741b3af79da62bbe992576f2156d4de88ade))
* dev startup, missing enrichment config, and Docker build issues ([#50](https://github.com/Miragon/miragon-ai/issues/50)) ([58b6cec](https://github.com/Miragon/miragon-ai/commit/58b6cec818f3b44142067e049e0b5b5b34af0bc5))
* **heatmap:** colorize full canvas on retina displays ([#68](https://github.com/Miragon/miragon-ai/issues/68)) ([ecd6fc0](https://github.com/Miragon/miragon-ai/commit/ecd6fc09ac0039fd0a6c9ba49e5f660136d57e4e))
* **tooling:** create verified commits via GraphQL API ([#26](https://github.com/Miragon/miragon-ai/issues/26)) ([854d591](https://github.com/Miragon/miragon-ai/commit/854d5915472187881be8c1699b38078a402bfc8d))
* **tooling:** use GITHUB_TOKEN for push and PR operations in auto-format bot ([#24](https://github.com/Miragon/miragon-ai/issues/24)) ([73410e8](https://github.com/Miragon/miragon-ai/commit/73410e84dd19709daf7562f567bbad9f5ff1b135))
* **tooling:** use GITHUB_TOKEN for push, TOOLKIT_PAT for PR creation ([0d650f7](https://github.com/Miragon/miragon-ai/commit/0d650f7a71400a988c1d5c9d269eedbbd6c4e840))
* **ui:** route render-view through framework McpAppView shell ([#48](https://github.com/Miragon/miragon-ai/issues/48)) ([aaa08ae](https://github.com/Miragon/miragon-ai/commit/aaa08ae8cab05c1b7c24a2b1ab69dacbe1fcaa43))


### Reverts

* **deps:** pin spring-boot back to 3.5.6 (CIB Seven 2.1 incompat) ([#63](https://github.com/Miragon/miragon-ai/issues/63)) ([a79ea1c](https://github.com/Miragon/miragon-ai/commit/a79ea1cb1f07c347b4c83edd59200435beaf4daf))

## Changelog

All notable changes to this project are documented here. This file is maintained
automatically by [release-please](https://github.com/googleapis/release-please) from
Conventional Commit messages — do not edit it by hand.
