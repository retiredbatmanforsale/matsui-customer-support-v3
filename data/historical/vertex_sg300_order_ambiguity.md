# Vertex Moulding Works — SG-300 blade order ambiguity
**Synthetic assignment data — fictional records, people, events, and observations.**

## Asset and case context
- Customer: Vertex Moulding Works
- Plant: Ahmedabad Works
- Machine: MAT-GRA-26006 / SG-300
- Related structured ticket: `50000000-0000-4000-8000-000000000006`
- Related parts order: `MPO-2026-00903`
- Catalogue item discussed: `MTS-BLD-300`
- Main topic: longer granules, increased vibration, and a request that must not be mistaken for dispatch authorization.

## Chronology

### 11 December 2026 — WhatsApp-style message, Isha Patel
Isha reports that granules appear longer than usual and that vibration has increased. She asks the support team to confirm the correct blade set for the SG-300. The message is a request for identification and availability information. It does not include a vibration measurement, product sample analysis, rotor inspection, or confirmation that a blade is damaged.

Support records identify `MTS-BLD-300` as the compatible catalogue item for the SG-300. Compatibility establishes that the item is listed for the model; it does not prove that the installed blades are worn or that replacement is required.

### 12 December 2026 — Customer email
Isha clarifies that the earlier request was only to check availability. She explicitly asks Matsui not to dispatch the blade set until an engineer has checked rotor wear. This clarification is an important authorization boundary: checking stock or confirming compatibility is not approval to ship.

### 13 December 2026 — Order request recorded
Order `MPO-2026-00903` is recorded with status `requested`. The order record represents a request, not a confirmed dispatch. No dispatch date, carrier, tracking number, or delivery confirmation is recorded in the supplied case data.

### 19 December 2026 — Ahmedabad inventory snapshot
The inventory snapshot records one set of `MTS-BLD-300` on hand at the Ahmedabad service location and zero reserved at the time of the count. The snapshot is dated December 19, 2026. It is not a real-time stock guarantee and does not imply that the item is allocated to this order.

The availability calculation for that location is quantity on hand minus quantity reserved. Stock at Ahmedabad must not be represented as stock at another depot.

## Evidence assessment
- **Supported:** The customer reported longer granules and increased vibration.
- **Supported:** `MTS-BLD-300` is listed as compatible with the SG-300.
- **Supported:** The customer asked for no dispatch until an engineer checks rotor wear.
- **Supported:** The supplied order status is `requested`.
- **Supported as a dated snapshot only:** One set was on hand and none reserved at Ahmedabad on December 19.
- **Not established:** The blades are worn or defective.
- **Not established:** The order has been approved for dispatch.
- **Not established:** The item has been dispatched, delivered, or installed.
- **Not established:** The reported vibration is caused by the blades.

## Data-quality and authorization notes
Do not infer approval from a request, compatibility lookup, stock availability, or the existence of an order number. The customer's later email narrows the meaning of the earlier message: availability may be checked, but dispatch must wait for an engineer's rotor-wear assessment. If a user asks to place or dispatch the part, obtain the required authorization and follow the actual order workflow; do not treat the historical message as approval.

## Guidance for an AI support agent
Explain that `MTS-BLD-300` is the compatible catalogue item, but the available evidence does not establish blade failure. State that the customer explicitly requested an engineer inspection before dispatch and that the supplied order status is `requested`. If discussing stock, qualify it as the December 19 Ahmedabad snapshot: one set on hand, none reserved. Recommend an engineer inspection and ask for current order status from the database before making any fulfillment commitment.
