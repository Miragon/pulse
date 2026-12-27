// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * The release builds the server image for amd64 and arm64 on one amd64 runner, without QEMU: the
 * build stage runs once on that runner's platform, and the runtime stage only copies. A `RUN` in the
 * runtime stage, or a build stage without `--platform=$BUILDPLATFORM`, would run under an emulation
 * the release no longer sets up. No pull request sees that, since docker-build.yml builds each
 * platform on a runner of its own.
 */

/** The stages of a Dockerfile: the platform flag, the image and the name of each, and its body. */
function stagesOf(dockerfile) {
  return dockerfile
    .split(/^(?=FROM )/m)
    .slice(1)
    .map((stage) => {
      const [, platform, image, name] =
        /^FROM (?:--platform=(\S+) )?(\S+) AS (\S+)\n/.exec(stage) ?? []
      return { platform, image, name, instructions: stage.match(/^[A-Z]+(?= )/gm) ?? [] }
    })
}

describe("the server image", () => {
  const [build, runtime, ...rest] = stagesOf(readFileSync(join(REPO_ROOT, "Dockerfile"), "utf8"))

  it("has two stages on the same base image", () => {
    assert.deepEqual([build.name, runtime.name, rest.length], ["build", "runtime", 0])
    assert.match(build.image, /^node:\S+@sha256:[0-9a-f]{64}$/)
    assert.equal(runtime.image, build.image)
  })

  it("builds on the builder's platform and runs nothing in the image's own", () => {
    assert.equal(build.platform, "$BUILDPLATFORM")
    assert.equal(runtime.platform, undefined)
    assert.ok(build.instructions.includes("RUN"))
    assert.ok(!runtime.instructions.includes("RUN"), "the runtime stage has a RUN")
  })
})
