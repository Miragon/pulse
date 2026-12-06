export const INVOICE_DIAGRAM = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Definitions_SendInvoice" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="pulse-invoice" name="Send invoice" isExecutable="true">
    <bpmn:startEvent id="Event_InvoiceRequested" name="Invoice requested">
      <bpmn:outgoing>Flow_InvoiceRequestedToSendInvoice</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:serviceTask id="Activity_SendInvoice" name="Send invoice">
      <bpmn:incoming>Flow_InvoiceRequestedToSendInvoice</bpmn:incoming>
      <bpmn:outgoing>Flow_SendInvoiceToInvoiceSent</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:endEvent id="Event_InvoiceSent" name="Invoice sent">
      <bpmn:incoming>Flow_SendInvoiceToInvoiceSent</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:sequenceFlow id="Flow_InvoiceRequestedToSendInvoice" sourceRef="Event_InvoiceRequested" targetRef="Activity_SendInvoice" />
    <bpmn:sequenceFlow id="Flow_SendInvoiceToInvoiceSent" sourceRef="Activity_SendInvoice" targetRef="Event_InvoiceSent" />
  </bpmn:process>
</bpmn:definitions>
`
