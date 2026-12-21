# Apex Polymer Industries — MDX-120 historical support thread
**Synthetic assignment data — fictional records, people, events, and observations.**

## Asset and case context
- Customer: Apex Polymer Industries
- Plant: Pune Manufacturing Plant
- Machine: MAT-DRY-24001 / MDX-120
- Related structured ticket: `50000000-0000-4000-8000-000000000001`
- Related service order: `MPO-2025-00418`
- Main topic: intermittent outlet-temperature drop and an unconfirmed E04 indication.

## Chronology

### 3 November 2025 — Customer email, Meera Shah
The operator reports that the outlet temperature falls after the dryer has been running for several hours. The filter was cleaned during the previous shift. The display briefly showed `E04`, but the operator did not take a photograph and cannot confirm whether the display included a prefix. Production was paused briefly while the operator checked the display. No one reported smoke, unusual smell, or visible damage in this message.

Meera asks whether the machine should be restarted and whether a replacement filter is required. The email does not establish that the filter is defective, nor does it authorize a parts order.

### 4 November 2025 — Engineer visit note, Rohan Mehta
The engineer records fine polymer dust loaded into the filter media. After the filter was cleaned, the airflow feedback returned to its normal displayed range during the observation period. The note recommends checking filter differential pressure at each shift handover and recording any alarm exactly as displayed.

The visit note does not document a confirmed sensor failure or a confirmed drive fault. It also does not establish that cleaning permanently resolved the underlying condition. The structured ticket was subsequently marked resolved; that status describes the ticket record, not a guarantee that the symptom can never recur.

### 7 November 2025 — Customer chat, Meera Shah
Meera reports that a similar temperature symptom occurred again. The alarm disappeared after a restart. She is unsure whether the display showed `E04`, `MDX-E04`, or another code. No image, event log, or timestamped controller export was attached to the chat.

This may be a recurrence of the earlier issue, but the available evidence is insufficient to merge it conclusively with the November 3 event or to claim that the same alarm occurred.

### 10 November 2025 — Internal follow-up summary
The case summary recommends collecting the exact displayed code, the time since startup, outlet-temperature readings, and filter differential-pressure readings if the symptom returns. It advises against ordering a sensor solely on the basis of the unverified chat message. No additional completed visit or confirmed part replacement is recorded in this historical thread.

## Data-quality notes and evidence boundaries
1. The structured ticket stores error code `GR-E04`; the customer email says only `E04`. These strings are not proven to be equivalent. Preserve both values and explicitly disclose the mismatch.
2. The November 7 chat may describe a recurrence or a duplicate report. The code and event identity are unconfirmed.
3. The engineer observed dust-loaded filter media and normal airflow feedback after cleaning. This is evidence of an observation at that visit, not proof of a permanent repair.
4. The related order `MPO-2025-00418` is recorded as delivered. Delivery confirms a logistics event only; it does not independently prove that the machine fault was fixed by the delivered item.
5. No additional sensor replacement, controller replacement, or root-cause confirmation is supported by this thread.

## Guidance for an AI support agent
When asked about this case, distinguish the structured ticket from the customer-reported code. State that the engineer found dust-loaded filter media and observed airflow feedback return to normal after cleaning. Mention the later similar symptom as an unconfirmed recurrence. Do not claim a confirmed sensor failure, do not silently rewrite `GR-E04` as `MDX-E04`, and do not recommend bypassing an alarm or opening energized equipment. For current symptoms, ask for the exact code and current readings, then consult the applicable machine manual and escalate if the condition persists or safe operator checks are insufficient.
