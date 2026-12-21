# Northstar Packaging Pvt Ltd — MDX-180 dew point investigation
**Synthetic assignment data — fictional records, people, events, and observations.**

## Asset and case context
- Customer: Northstar Packaging Pvt Ltd
- Plant: Noida Plant
- Machine: MAT-DRY-25004 / MDX-180
- Related structured ticket: `50000000-0000-4000-8000-000000000004`
- Related parts order: `MPO-2026-00891`
- Main topic: fluctuating dew point and conflicting operator recollections about filter replacement.

## Chronology

### 15 December 2026 — Trend data period begins
The plant's retained trend export later reviewed by the engineer shows dew-point excursions beginning on December 15. The export contains readings fluctuating between approximately -18 °C and -32 °C. The historical record does not include the complete raw export or enough sampling detail to calculate duration above a customer-defined limit. Treat these values as the range reported in the case, not as a complete diagnostic dataset.

### 18 December 2026 — Customer email
The customer reports unstable dew point. One operator recalls that the issue began after a filter change. A second operator recalls that the readings were already unstable before the filter was changed. Neither recollection is accompanied by a timestamped shift log in this case file.

The customer asks whether the filter should be replaced again. The email itself does not establish that the filter caused the excursions.

### 18 December 2026 — Engineer diagnostic note
The engineer reviews the available trend export and records that the excursions began three days before the reported filter replacement. This timestamped trend evidence supports an onset before the filter change and is stronger for establishing chronology than the operators' unaided recollections.

The engineer does not confirm filter restriction as the cause. The note identifies purge-valve timing and sensor calibration as checks to perform during the planned visit. It does not state that either component has failed, and no completed calibration result is included in this record.

### 19 December 2026 — Parts logistics update
Order `MPO-2026-00891` for an MDX-180 filter is recorded as dispatched. The dispatch event confirms that the order left the dispatch process; it does not establish delivery, installation, or a successful repair. The case file does not link the dispatched filter to a completed service visit.

### Current recorded position in this case file
The diagnostic visit remains pending in the historical record. The root cause is unresolved. The machine's current operational state must be checked from live structured records rather than inferred from this historical narrative.

## Evidence assessment
- **Supported:** The customer reported dew-point variation between -18 °C and -32 °C.
- **Supported:** The reviewed trend summary places the beginning of excursions before the reported filter replacement.
- **Not established:** The filter caused the dew-point issue.
- **Not established:** The purge valve is faulty.
- **Not established:** The dew-point sensor is out of calibration.
- **Not established:** The dispatched filter was delivered, installed, or resolved the issue.

## Data-quality and reasoning notes
The two operator recollections conflict. The timestamped trend evidence supports the onset occurring before the filter change, but it does not by itself identify the cause. A careful answer should explain this distinction rather than selecting a component fault. Order status and machine fault status are separate facts: dispatch is not delivery, and delivery is not repair completion.

## Guidance for an AI support agent
If asked what caused the dew-point fluctuation, say that the cause remains undiagnosed. Explain that the trend summary indicates excursions began three days before the filter replacement, so the filter change is unlikely to explain the initial onset by itself. Do not rule out a later filter-related contribution without inspection. The engineer planned to check purge-valve timing and sensor calibration. Confirm current order and ticket status from the operational database before describing them as current. Do not tell an operator to adjust safety-critical settings; arrange qualified service follow-up.
