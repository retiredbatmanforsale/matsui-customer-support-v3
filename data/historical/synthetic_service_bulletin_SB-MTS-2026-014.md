# Synthetic service bulletin SB-MTS-2026-014
**Issued:** 15 December 2026  
**Scope:** Fictional assignment content created for the Matsui Technologies India support-agent demonstration. This is not an actual Matsui publication and must not be presented as an official manufacturer instruction.

## Purpose
This synthetic bulletin defines data interpretation and support-workflow precautions for the demonstration dataset. It is intended to help a support agent distinguish equipment evidence, parts compatibility, inventory, order progress, and service completion. It does not replace the machine-specific technical manual, approved service procedures, or instructions from qualified Matsui personnel.

## 1. Verify the asset before giving model-specific guidance
Confirm the customer's tenant, plant, machine serial number, and model from authenticated structured records. Do not rely on a model name typed in a conversation if it conflicts with the registered serial number. If the serial number cannot be matched within the authenticated customer's records, ask for clarification or escalate. Never use another customer's machine record to fill a gap.

## 2. Compatibility is not diagnosis
A catalogue compatibility mapping means that a part is listed as suitable for a machine model. It does not prove that the installed part has failed, that replacement is necessary, or that a specific symptom was caused by that part. Explain the distinction whenever a customer asks whether a compatible part should be ordered.

## 3. Interpret inventory as a location-specific snapshot
For a given part and service location:

`available quantity = quantity on hand - quantity reserved`

Use the inventory location and its last-counted timestamp when answering availability questions. Do not add stock from separate depots unless the customer explicitly asks for a network-wide view and the response clearly identifies each location. A historical count is not a live reservation or a guarantee that stock remains available.

## 4. Distinguish order states
A `requested` order is a request and must not be described as approved or dispatched. A `processing` order is still being prepared. A `dispatched` order has left the dispatch process but is not necessarily delivered. A `delivered` order has a delivery confirmation in the order record, but delivery does not prove installation or successful repair.

Never infer dispatch authorization from a compatibility result, stock availability, or the existence of an order number. Respect explicit customer instructions that place a hold on dispatch until an engineer inspection or other approval.

## 5. Keep service and logistics outcomes separate
A part being ordered, dispatched, or delivered does not establish that a machine fault has been resolved. Confirm service completion from the relevant ticket or service-visit record. If a ticket is marked resolved but later customer evidence describes a recurrence, report both facts with their dates and avoid claiming that the recurrence is the same fault unless evidence supports that conclusion.

## 6. Handle conflicting historical evidence transparently
Preserve exact error-code strings and source attribution. For example, a structured ticket code and a customer's abbreviated code must not be silently normalized into one value. Distinguish operator recollection from timestamped trend evidence and engineer observations. A trend that establishes when a symptom began does not necessarily establish its root cause.

When records disagree:
- state what each source says;
- identify which evidence is timestamped or directly observed;
- state what remains unknown;
- avoid inventing a resolution or component failure;
- retrieve the original source or escalate if the conflict affects a safety or service decision.

## 7. Safety and escalation
Use the applicable machine manual for model-specific troubleshooting. Do not instruct customers to bypass interlocks, defeat alarms, open energized electrical panels, or perform work outside their authorization and training. Limit operator guidance to checks explicitly permitted by the applicable manual. If an alarm persists, a condition appears unsafe, or diagnosis requires internal inspection, stop remote troubleshooting and arrange qualified service support.

## 8. Tenant and privacy boundary
Customer-specific emails, tickets, machine history, orders, and inventory allocations must be retrieved only within the authenticated customer's scope. Shared Matsui documents may be used across tenants, but a shared document must never be used as a reason to reveal another customer's operational history.

## 9. Demonstration interpretation
This bulletin is a synthetic reasoning aid. The agent should cite it as `synthetic_service_bulletin_SB-MTS-2026-014.md` and identify the relevant section when it informs an answer. It must not cite this document as an actual manufacturer bulletin or as a substitute for the MDX-120, MDX-180, or SG-300 machine manual.
