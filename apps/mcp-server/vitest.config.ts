import { defineConfig, mergeConfig } from "vitest/config"
import { sharedConfig } from "../../vitest.shared"

export default mergeConfig(
  sharedConfig,
  defineConfig({
    test: {
      include: ["test/**/*.test.ts"],
      // The locale CI runs in, set before a worker starts (ICU reads it once): the engine goldens
      // (test/engine-goldens) then read the same on every machine.
      env: { LC_ALL: "C.UTF-8" },
      // A handful of in-process boots (the tools/list goldens, the wire contracts, strict input),
      // sub-second locally. The repo-wide source scans that once took over 30 s under CI load
      // (#452) live in scripts/ on node:test now; these are the template's values.
      testTimeout: 30_000,
      hookTimeout: 30_000,
      coverage: {
        // The request-count goldens' medium engine and medium cluster
        // (test/engine-goldens/medium-*.ts) are worlds for a test, which their laws in
        // medium-world.test.ts and medium-c8-world(.caps).test.ts cover whole: measured here, their
        // branches would outweigh the app's and let a floor over them pass a loss in src/. The
        // operator tasks (test/operator-tasks) are test code their replay runs whole, alike.
        exclude: ["test/engine-goldens/medium-*.ts", "test/operator-tasks/**"],
        // Ratchet: frozen under the baseline, never more than 3 points
        // (scripts/coverage-floors.mjs). Raise when you push coverage up;
        // never lower. Documented re-baseline 2026-08-13: the
        // composition-root machinery (module selection, env warner, boot
        // warnings; the app's best-tested surface) moved to
        // @miragon/pulse-widget-shell, where the SAME code is covered by
        // composition.test.ts at that package's higher thresholds; the app's
        // percentages shifted without a single line losing tests.
        // Re-baselined UP 2026-08-17: the Postgres persistence (client,
        // migration runner) moved to @miragon/pulse-widget-shell too, and
        // what remains here (the env→backend selection) is covered
        // by persistence-runtime.test.ts; measured statements 82.89 /
        // branches 77.27 / functions 94.44 / lines 83.33. Raised 2026-10-08
        // (#324: `createApp` replaced the e2e re-implementation of the boot,
        // so the suites now execute the real composition root): measured
        // 87.74 / 80.23 / 93.75 / 88.27. Raised 2026-10-09 (#333): the
        // tools/list golden helper (test/golden.ts) is fully exercised by its
        // self-test, and test/ helpers sit inside this package's measured
        // scope (like boot-server.ts); raised so that padding cannot become
        // headroom for src/: measured 90.09 / 84.67 / 94.73 / 90.52. Raised
        // 2026-10-09 (#322 compat cleanup: the failed-migration close in
        // initRuntime has its recording-client suite): measured 96.62 / 92.46 /
        // 97.29 / 97.9. Raised 2026-11-26, when the floors came to follow the
        // measurement (#688): measured 99.16 / 90.87 / 99.36 / 99.07, each
        // floor that value rounded down less a point (branches keep 90).
        thresholds: { statements: 98, branches: 90, functions: 98, lines: 98 },
      },
    },
  }),
)
