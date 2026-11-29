export const COMMAND = {
  refresh: "pulse.refresh",
  openDefinition: "pulse.openDefinition",
  openEngineOverview: "pulse.openEngineOverview",
  goToInstance: "pulse.goToInstance",
  switchEngine: "pulse.switchEngine",
  setCredentials: "pulse.setCredentials",
  addEngine: "pulse.addEngine",
  openTargetsFile: "pulse.openTargetsFile",
  showRuntimeData: "pulse.showRuntimeData",
  openInstance: "pulse.openInstance",
  openBoard: "pulse.openBoard",
  newBoard: "pulse.newBoard",
  editMigrationPlan: "pulse.editMigrationPlan",
} as const

export type CommandId = (typeof COMMAND)[keyof typeof COMMAND]
