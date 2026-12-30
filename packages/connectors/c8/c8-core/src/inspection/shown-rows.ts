export type InspectionList = "waitingAt" | "incidents" | "variables" | "timeline"

export type MostRows = Readonly<Partial<Record<InspectionList, number>>>

export class ShownRows {
  readonly notes: string[] = []

  constructor(private readonly most: MostRows) {}

  first<Row>(list: InspectionList, rows: readonly Row[]): readonly Row[] {
    const most = this.most[list] ?? rows.length
    if (rows.length > most) {
      this.notes.push(`${list}: ${most} of ${rows.length} shown`)
    }
    return rows.slice(0, most)
  }

  newest<Row>(list: InspectionList, rows: readonly Row[]): readonly Row[] {
    const most = this.most[list] ?? rows.length
    if (rows.length > most) {
      this.notes.push(`${list}: the newest ${most} of ${rows.length} entries shown`)
    }
    return rows.slice(rows.length - Math.min(most, rows.length))
  }

  note(cut: boolean, text: string): void {
    if (cut) {
      this.notes.push(text)
    }
  }
}
