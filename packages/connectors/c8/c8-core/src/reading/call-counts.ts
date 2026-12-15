import { SharedReads } from "./shared-reads.js"

export class CallCounts {
  readonly versions = new SharedReads()
  readonly processes = new SharedReads<undefined>()
  readonly byVersion = new SharedReads()
  readonly elements = new SharedReads()
  readonly instances = new SharedReads()
  readonly incidents = new SharedReads()
  readonly jobs = new SharedReads()
  readonly tasks = new SharedReads()
}
