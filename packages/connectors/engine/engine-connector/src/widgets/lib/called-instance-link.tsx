import type { ReactNode } from "react"
import { Button, shortId } from "@miragon/pulse-ui"
import { useT } from "../../messages/use-t.js"
import { useNav } from "../navigation.js"

/**
 * A called instance where something of it shows in its caller's row (a copy's root incident, a
 * wait), a quiet link that opens that instance, a control of its own, so the row does not open too;
 * its words (`children`) say what lies there, its title which instance it opens.
 */
export function CalledInstanceLink({
  instanceId,
  children,
}: {
  instanceId: string
  children: ReactNode
}) {
  const t = useT()
  const go = useNav()
  return (
    <Button
      type="button"
      variant="link"
      size="xs"
      title={t("procIncTable.openCalledInstance", { id: instanceId })}
      onClick={() =>
        go({ type: "instance-detail", processInstanceId: instanceId, label: shortId(instanceId) })
      }
      className="text-muted-foreground hover:text-foreground shrink-0 px-0 font-normal underline decoration-1 underline-offset-3"
    >
      {children}
    </Button>
  )
}
