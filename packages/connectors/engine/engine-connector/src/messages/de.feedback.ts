import type { MessageCatalog } from "@miragon/pulse-widget-shell/widgets"

/** Toasts von `useEngineAction` (U9); Grund und nächsten Schritt ergänzt `useActionFeedback`. */
export const deFeedback: MessageCatalog = {
  "feedback.jobRetried": "Job für Instanz {instance} neu eingeplant",
  "feedback.jobRetryFailed": "Job für Instanz {instance} konnte nicht neu eingeplant werden",
  "feedback.externalTaskRetried": "External Task für Instanz {instance} neu eingeplant",
  "feedback.externalTaskRetryFailed":
    "External Task für Instanz {instance} konnte nicht neu eingeplant werden",
  "feedback.incidentRetried":
    "Incident in Instanz {instance} neu versucht. Die Listen des Clusters zeigen das ein paar Sekunden später.",
  "feedback.incidentRetryFailed": "Incident in Instanz {instance} konnte nicht neu versucht werden",
  "feedback.incidentResolved": "Incident in Instanz {instance} als gelöst markiert",
  "feedback.incidentResolveFailed":
    "Incident in Instanz {instance} konnte nicht als gelöst markiert werden",
  "feedback.instanceCancelled": "Instanz {instance} abgebrochen",
  "feedback.clusterInstanceCancelled":
    "Instanz {instance} abgebrochen. Die Listen des Clusters zeigen das ein paar Sekunden später.",
  "feedback.instanceCancelFailed": "Instanz {instance} konnte nicht abgebrochen werden",
  "feedback.instanceSuspended": "Instanz {instance} ausgesetzt",
  "feedback.instanceSuspendFailed": "Instanz {instance} konnte nicht ausgesetzt werden",
  "feedback.instanceActivated": "Instanz {instance} aktiviert",
  "feedback.instanceActivateFailed": "Instanz {instance} konnte nicht aktiviert werden",
  "feedback.variableSaved": "Variable {name} gespeichert",
  "feedback.clusterVariableSaved":
    "Variable {name} in Instanz {instance} gespeichert. Die Listen des Clusters zeigen das ein paar Sekunden später.",
  "feedback.variableSaveFailed": "Variable {name} konnte nicht gespeichert werden",
  "feedback.clusterVariableSaveFailed":
    "Variable {name} in Instanz {instance} konnte nicht gespeichert werden",
  "feedback.taskCompleted": "Aufgabe {name} abgeschlossen",
  "feedback.taskReturned": "Aufgabe {name} an {owner} zurückgegeben",
  "feedback.taskReturnedUnassigned": "Aufgabe {name} zurückgegeben, jetzt nicht zugewiesen",
  "feedback.taskCompleteFailed": "Aufgabe {name} konnte nicht abgeschlossen werden",
}
