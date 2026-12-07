export const CLAIM_DIAGRAM = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Definitions_HandleClaim" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="pulse-claim" name="Handle claim" isExecutable="true">
    <bpmn:startEvent id="Event_ClaimReceived" name="Claim received">
      <bpmn:outgoing>Flow_ClaimReceivedToCheckClaim</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Activity_CheckClaim" name="Check claim">
      <bpmn:incoming>Flow_ClaimReceivedToCheckClaim</bpmn:incoming>
      <bpmn:outgoing>Flow_CheckClaimToClaimChecked</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:endEvent id="Event_ClaimChecked" name="Claim checked">
      <bpmn:incoming>Flow_CheckClaimToClaimChecked</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:sequenceFlow id="Flow_ClaimReceivedToCheckClaim" sourceRef="Event_ClaimReceived" targetRef="Activity_CheckClaim" />
    <bpmn:sequenceFlow id="Flow_CheckClaimToClaimChecked" sourceRef="Activity_CheckClaim" targetRef="Event_ClaimChecked" />
  </bpmn:process>
</bpmn:definitions>
`
