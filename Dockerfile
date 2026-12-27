# syntax=docker/dockerfile:1.7

# The build runs once, on the platform of the machine that builds, and every platform's image takes
# its result: no step runs under emulation, where Node.js crashed on a release. That holds as long as
# nothing the image takes is compiled for a platform, which the build's last step checks, and the
# runtime stage has no RUN. Both stages take the same image by digest; a stage of its own for it would
# drop --platform.
FROM --platform=$BUILDPLATFORM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS build

RUN npm install -g pnpm@10.32.1
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV TURBO_NO_UPDATE_NOTIFIER=1
ENV CI=true

WORKDIR /app

# The pnpm store (/pnpm/store, derived from PNPM_HOME) must live IN the layer, never in a
# `--mount=type=cache`: registry caches (`cache-to: type=gha`) persist layers but not cache
# mounts, so a cache-hit on this step would skip `pnpm fetch` and leave the store empty:
# the `--offline` install below then fails with ERR_PNPM_NO_OFFLINE_TARBALL.
COPY pnpm-lock.yaml .npmrc ./
RUN pnpm fetch

COPY package.json pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps/ apps/
COPY packages/ packages/

RUN pnpm install --frozen-lockfile --offline

# Turbo's cache is a pure accelerator: an empty one only means a slower build. The web app's page
# (apps/web) builds beside the server, which serves it under /app once MCP_WEB_CLIENT_ID is set.
RUN --mount=type=cache,id=turbo-server,target=/app/.turbo \
    pnpm turbo build --filter=@miragon/pulse-mcp-server... --filter=@miragon/pulse-web...

# Not --legacy, which resolves the dependencies anew at the registry, past the lockfile's versions;
# without it deploy asks for injected workspace packages, here alone, not in the workspace.
RUN pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server deploy --prod --offline \
    --config.inject-workspace-packages=true /app/deployed

# A dependency compiled for one platform would break the others' images unseen.
RUN ! find /app/deployed -name '*.node' | grep . \
    && ! grep -rlE --include=package.json '"(cpu|libc)": *\[' /app/deployed/node_modules

FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS runtime
WORKDIR /app
COPY --from=build /app/deployed .
COPY --from=build /app/apps/mcp-server/dist ./dist
# The web app's build (index.html, pages.json, assets/) in the server package's web/, the folder
# createApp names (MCP_WEB_DIR overrides it); served under /app only with MCP_WEB_CLIENT_ID set.
COPY --from=build /app/apps/web/dist ./web
# The server's licence and the licences of the works of others its view bundle holds, and in web/
# those of the web app's page (apps/mcp-server/test/third-party-licenses.test.ts keeps the copies
# and the Docker build's checks of them); its dependencies keep theirs in /app/node_modules,
# Node.js its own in /usr/local/LICENSE.
COPY LICENSE apps/mcp-server/THIRD_PARTY_LICENSES.txt /usr/share/doc/pulse-server/
COPY apps/web/THIRD_PARTY_LICENSES.txt /usr/share/doc/pulse-server/web/

ENV NODE_ENV=production
EXPOSE 8400

USER node

# Readiness over HTTP: /health/ready answers 200 once the MCP transport serves
# and 503 while it drains, the same route Compose and Fly poll; /health/live is
# the liveness-only variant for orchestrators that split the two. Node's global
# fetch keeps the image curl-free.
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8400)+'/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "dist/index.js"]
