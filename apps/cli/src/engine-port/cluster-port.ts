/**
 * What the commands that serve a Camunda 8 cluster need from it, in the CLI's own terms: the
 * engine contract stays behind it in the cluster's adapter (src/engines/camunda8), and every
 * failure arrives as the CLI's error with its code. Types only.
 */

import type { HttpRequest } from "../http/types.js"

export interface ClusterPort {
  /**
   * The version the cluster names in its topology, read behind c8-core's version floor (8.9): a
   * cluster below it fails as CONFIG.
   */
  version(): Promise<string>
  /** The request `version` sends, as `--dry-run` shows it. */
  readonly versionRequest: HttpRequest
}
