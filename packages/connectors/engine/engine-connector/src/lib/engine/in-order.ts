/**
 * The values of `reads` once every one has settled; where one failed, the first failure in their
 * order that `decides`, else the first of all, never the one that happened to answer first. A read
 * is primary here: no failure leaves a part out.
 */
export async function inOrder<Reads extends readonly unknown[] | []>(
  reads: Reads,
  decides: (failure: unknown) => boolean = () => true,
): Promise<{ -readonly [K in keyof Reads]: Awaited<Reads[K]> }> {
  const settled: readonly PromiseSettledResult<unknown>[] = await Promise.allSettled(reads)
  const failures = settled.flatMap((read) =>
    read.status === "rejected" ? [read.reason as unknown] : [],
  )
  if (failures.length > 0) throw failures.find(decides) ?? failures[0]
  return Promise.all(reads)
}
