export class FakeCancellationTokenSource {
  static readonly made: FakeCancellationTokenSource[] = []
  readonly token = { isCancellationRequested: false }
  disposed = false

  constructor() {
    FakeCancellationTokenSource.made.push(this)
  }

  cancel(): void {
    this.token.isCancellationRequested = true
  }

  dispose(): void {
    this.disposed = true
  }
}
