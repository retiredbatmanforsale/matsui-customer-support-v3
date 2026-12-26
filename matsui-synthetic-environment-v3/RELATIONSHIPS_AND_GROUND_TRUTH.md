# Relationships and Ground Truth — matsui-synthetic-environment-v3

**Dataset version:** 3.0.0  
**As-of date:** 2026-12-24  
**Status:** Fully synthetic demonstration data. No real Matsui customer, equipment or service data is represented.

## Why this file exists

This is the canonical map for checking the whole pipeline. The dataset includes stable business keys, deterministic UUIDs, explicit relationship edges, source-document IDs and stable evidence IDs. Evaluation must use those stable IDs, not auto-generated chunk UUIDs, because chunk IDs may change when chunking is improved.

The machine-readable source of truth is `data/relationships.json`. The focused evaluation files are:

- `data/evaluation/evaluation-dataset.json`: answer-level cases, expected facts, source types, evidence IDs, SQL refs and forbidden claims.
- `data/evaluation/retrieval-gold.json`: retrieval-only gold set, top-k evidence labels, lane and tenant/model constraints.
- `data/evaluation/sql-gold.json`: exact expected operational records and deterministic calculations.
- `data/ingestion-manifest.json`: source file ID, type, model/customer scope, authority, version and SHA-256.

## Dataset scale

| Entity / source type | Count |
|---|---:|
| Customers | 3 |
| Plants | 6 |
| Machines | 15 |
| Contacts | 9 |
| Service contracts | 22 |
| Tickets | 19 |
| Service visits | 18 |
| Spare parts | 15 |
| Machine/part compatibility mappings | 15 |
| Service depots | 3 |
| Inventory rows | 45 |
| Parts orders | 12 |
| Parts order items | 12 |
| Historical support interactions | 11 |
| Source documents | 19 |
| Stable evidence units | 44 |

The source corpus contains 8 technical sources and 11 historical sources. Email originals are also provided as `.eml`; service reports as `.txt`. Five PDF fixtures are included for PDF parser tests. The PDF fixtures are deliberately outside the active Markdown ingestion manifest so the same manual is not indexed twice during the baseline run.

## Customer and machine key map

| Customer key | Customer | Plants |
|---|---|---|
| GFC | Greenfield Compounds Limited | Vadodara Compounding Plant (Vadodara); Haridwar Film Plant (Haridwar) |
| HFP | Horizon Flexipack Industries | Bhiwadi Packaging Plant (Bhiwadi); Jaipur Film Plant (Jaipur) |
| MTP | Meridian Tooling Systems | Coimbatore Moulding Plant (Coimbatore); Hosur Components Plant (Hosur) |

Machines are keyed by the `serial_number` in `relationships.json`. Their model and plant relationship is explicit; model names must never be treated as globally unique machine identity.

## Relationship rules

1. Every plant belongs to exactly one customer.
2. Every machine belongs to exactly one customer and one of that customer's plants.
3. Every contract belongs to one customer and one machine; warranty and AMC are separate contract records.
4. Every ticket belongs to one customer and one machine.
5. A service visit belongs to one customer and machine; when applicable, `service_contract_id` links the visit to the contract under which it counts.
6. An order belongs to one customer and a contact, plant and machine within that customer. Order items link the order to catalogue parts.
7. Inventory is depot-specific. Stock at another depot is not an approval to transfer it.
8. A support interaction is scoped to a customer and can optionally link to a machine and ticket.
9. Technical manuals are global model-scoped knowledge. Historical emails and service reports are customer-scoped and must be filtered using the authenticated tenant.
10. A historical narrative is not an authoritative operational status. For current status, use PostgreSQL; for a previous observation, cite the original historical source.
11. The date `2026-12-24` is the fixed evaluation as-of date for time-dependent answers. Do not use the runtime date in the gold evaluator.
12. A duplicate email forward has a separate source ID but belongs to a duplicate group. It is not a second incident.

## Deliberate ambiguity and uncertainty cases

- **Greenfield DRY-220 (GFC-DRY-101):** DRY-E12 was reported and filter dust was observed; cleaning coincided with normal airflow feedback during observation. Sensor failure and permanent root cause are not confirmed, and the later similar symptom is not proven to be the same error.
- **Horizon DHD-170 (HFP-DHD-202):** DHD-E11 occurred on three shifts and intermittent probe readings were captured. Probe failure and permanent root cause remain unconfirmed.
- **Greenfield CHL-095 (GFC-CHL-103):** CHL-F09 returned after strainer cleaning; neither pump failure nor flow-switch failure is established.
- **Meridian GR-420 (MTP-GR-305):** BLT-GR-61 is catalogued for the machine and inventory exists at another depot, but transfer approval, dispatch and delivery are not established.

The full, structured `uncertainty_register`, all `scenario_relationships`, source-to-entity links and evidence anchors are in `data/relationships.json`.

## Stable evidence matching

Each `evidence_units[]` item contains:
- `evidence_id`: stable label used by retrieval and answer evaluation.
- `source_id` / `source_file`: provenance.
- `section_title` and `anchor_text`: expected source region.
- `supported_fact`: the claim this evidence is intended to support.
- `entity_refs`: linked customer/machine/model/part/ticket identifiers.
- `start_char` / `end_char` and `match_rule`: deterministic source mapping hints.

When ingestion creates new chunks, map them to evidence units by `(source_id, heading path, character span/anchor)` or an explicit source-span table. Do not compare newly generated chunk UUIDs to this gold file. A retrieved chunk counts as a hit only when its source passage overlaps or semantically supports the labelled evidence unit; filename-only matches do not count.

## Expected authority policy

- **Technical error meaning / safety / procedure:** model-specific technical manual is primary; applicable service bulletin is secondary; historical emails are contextual only.
- **Current tickets, contracts, visits, inventory, orders and contacts:** PostgreSQL is authoritative.
- **Historical observations and what an engineer previously did:** original service report/email is authoritative for what that source recorded; it is not proof of a current machine condition or confirmed root cause.
- **Contradictions:** surface the conflicting sources and dates; do not silently choose one unless a documented authority rule resolves it.
- **Unknown error codes and unsupported commitments:** abstain and offer human support; do not infer a diagnosis from a similar code or another model.

## Stage-specific evaluation files

The `data/evaluation/` directory also includes:
- `ingestion-gold.json`: source inventory and parser/metadata assertions.
- `historical-extraction-gold.json`: expected event, fact, uncertainty, duplicate and approval outcomes from selected emails/service reports.
- `security-gold.json`: adversarial identity, tenant, retrieval, memory and permission checks.

## End-to-end scenario relationship map

| Scenario | Customer / plant / machine | Operational records | Unstructured sources | Parts / orders |
|---|---|---|---|---|
| GFC-DRY-AIRFLOW | GFC / VAD / GFC-DRY-101 | Tickets: MTS-4001, MTS-4016; contracts: GFC-WAR-001, GFC-AMC-001 | HIST-GFC-DRY-EMAIL-001, HIST-GFC-DRY-SERVICE-001, DOC-DRY220-001, DOC-SB-2026-021 | FLT-DRY-21, SNS-DRY-22; GFC-PO-26041 |
| HFP-DHD-DEWPOINT | HFP / BHI / HFP-DHD-202 | Tickets: MTS-4007, MTS-4017; contracts: HFP-WAR-007, HFP-AMC-007 | HIST-HFP-DHD-EMAIL-001, HIST-HFP-DHD-DUP-001, DOC-DHD170-001 | DPT-DHD-32; HFP-PO-26019 |
| MTP-GR-PARTS | MTP / COI / MTP-GR-305 | Tickets: MTS-4015, MTS-4018; contracts: MTP-WAR-015, MTP-AMC-015 | HIST-MTP-GR-ORDER-001, DOC-GR420-001, DOC-PARTS-CATALOG-003 | BLT-GR-61, BRG-GR-62, KNF-GR-63; MTP-PO-26102, MTP-PO-26055 |

Use these linked scenarios for the multi-hop demo. Each can be followed from the customer key to plant, machine, contract, ticket, visit, email/report, technical source and part/inventory/order records through `relationships.json`.
