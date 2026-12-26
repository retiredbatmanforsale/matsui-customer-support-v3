#!/usr/bin/env python3
"""Validate the Matsui synthetic v3 pack without third-party dependencies."""
from __future__ import annotations
import hashlib, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
def load(rel):
    return json.loads((ROOT / rel).read_text(encoding="utf-8"))

errors = []
manifest = load("data/ingestion-manifest.json")
graph = load("data/relationships.json")
eval_set = load("data/evaluation/evaluation-dataset.json")
retrieval = load("data/evaluation/retrieval-gold.json")
sql_gold = load("data/evaluation/sql-gold.json")
ingestion_gold = load("data/evaluation/ingestion-gold.json")
extraction_gold = load("data/evaluation/historical-extraction-gold.json")
security_gold = load("data/evaluation/security-gold.json")

# Manifest source files and immutable checksums.
for doc in manifest["documents"]:
    path = ROOT / doc["path"]
    if not path.is_file():
        errors.append(f"missing source: {doc['path']}")
        continue
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != doc["sha256"]:
        errors.append(f"checksum mismatch: {doc['path']}")

# Stable business keys must be unique.
for entity_name, fields in {
    "customers": ("key", "id"),
    "plants": ("key", "id"),
    "machines": ("serial_number", "id"),
    "tickets": ("reference", "id"),
    "contracts": ("contract_number", "id"),
    "parts_orders": ("order_number", "id"),
}.items():
    rows = graph["entities"].get(entity_name, [])
    for field in fields:
        values = [row.get(field) for row in rows]
        if len(values) != len(set(values)):
            errors.append(f"duplicate {entity_name}.{field}")

# Every graph edge must resolve to an entity of the stated type.
type_rows = {
    "customer": (graph["entities"]["customers"], "id"),
    "plant": (graph["entities"]["plants"], "id"),
    "machine": (graph["entities"]["machines"], "id"),
    "contact": (graph["entities"]["contacts"], "id"),
    "contract": (graph["entities"]["contracts"], "id"),
    "ticket": (graph["entities"]["tickets"], "id"),
    "service_visit": (graph["entities"]["service_visits"], "id"),
    "spare_part": (graph["entities"]["spare_parts"], "id"),
    "service_location": (graph["entities"]["service_locations"], "id"),
    "parts_order": (graph["entities"]["parts_orders"], "id"),
    "source_document": (graph["source_documents"], "source_id"),
}
known = {typ: {row[field] for row in rows} for typ, (rows, field) in type_rows.items()}
known["machine_model"] = {r["model"] for r in graph["entities"]["machines"]}
for index, edge in enumerate(graph["relations"]):
    for direction in ("from", "to"):
        typ = edge.get(f"{direction}_type")
        value = edge.get(f"{direction}_id")
        if not typ or not value or value not in known.get(typ, set()):
            errors.append(f"relationship[{index}] invalid {direction}: {edge}")

# Source-to-evidence references and actual anchors.
source_ids = {d["source_id"] for d in manifest["documents"]}
evidence_ids = set()
for ev in graph["evidence_units"]:
    evidence_ids.add(ev["evidence_id"])
    if ev["source_id"] not in source_ids:
        errors.append(f"evidence source missing: {ev['evidence_id']} -> {ev['source_id']}")
    source_doc = next((d for d in manifest["documents"] if d["source_id"] == ev["source_id"]), None)
    source_path = ROOT / source_doc["path"] if source_doc else ROOT / "__missing__"
    if not source_path.exists():
        errors.append(f"evidence file missing: {ev['source_file']}")
        continue
    raw = source_path.read_text(encoding="utf-8")
    anchor = ev.get("anchor_text", "")
    if anchor and anchor not in raw:
        errors.append(f"evidence anchor not found: {ev['evidence_id']}")

# All evaluation labels must resolve to stable evidence IDs.
for test in retrieval["tests"]:
    for eid in test.get("expected_evidence_ids", []):
        if eid not in evidence_ids:
            errors.append(f"retrieval test {test['id']} unknown evidence {eid}")
for test in eval_set["tests"]:
    for eid in test.get("expected_evidence_ids", []):
        if eid not in evidence_ids:
            errors.append(f"answer test {test['id']} unknown evidence {eid}")

# Stage-specific expected source counts must agree with manifest files.
if ingestion_gold["active_normalized_documents"] != len(manifest["documents"]):
    errors.append("ingestion gold document count differs from manifest")
if len(extraction_gold["cases"]) == 0 or len(security_gold["tests"]) == 0:
    errors.append("missing extraction/security stage cases")

# PDF fixtures are parser-only artifacts and must exist, but stay outside the active manifest.
for fixture in ingestion_gold.get("pdf_fixtures", []):
    fixture_path = ROOT / fixture["file"]
    if not fixture_path.is_file():
        errors.append(f"missing PDF parser fixture: {fixture['path']}")

eval_ids = {t["id"] for t in eval_set["tests"]}
for test_id, gold in sql_gold["tests"].items():
    if test_id not in eval_ids or gold.get("test_id") != test_id:
        errors.append(f"SQL gold key mismatch: {test_id}")

# Seed SQL must insert the expected number of rows into every relational table.
seed_sql = (ROOT / "database/004_seed_synthetic_environment_v3.sql").read_text(encoding="utf-8")
expected_seed_counts = {
    "customers": 3, "plants": 6, "machines": 15, "contacts": 9,
    "service_contracts": 22, "tickets": 19, "service_visits": 18,
    "spare_parts": 15, "machine_part_compatibility": 15,
    "service_locations": 3, "inventory": 45, "parts_orders": 12,
    "parts_order_items": 12, "support_interactions": 11,
}
for table, expected_count in expected_seed_counts.items():
    marker = f"INSERT INTO {table} "
    start = seed_sql.find(marker)
    if start < 0:
        errors.append(f"seed insert missing: {table}")
        continue
    next_insert = seed_sql.find("\n\nINSERT INTO ", start + len(marker))
    block = seed_sql[start: next_insert if next_insert >= 0 else len(seed_sql)]
    actual_count = sum(1 for line in block.splitlines()[1:] if line.strip().startswith("("))
    if actual_count != expected_count:
        errors.append(f"seed row count for {table}: expected {expected_count}, found {actual_count}")

migration_sql = (ROOT / "database/003_full_demo_environment.sql").read_text(encoding="utf-8")
for required in ["CREATE TABLE IF NOT EXISTS document_chunks", "ticket_number",
                 "CREATE TABLE IF NOT EXISTS support_interactions",
                 "CREATE TABLE IF NOT EXISTS parts_orders",
                 "CREATE TABLE IF NOT EXISTS inventory"]:
    if required not in migration_sql:
        errors.append(f"migration missing required schema element: {required}")

if errors:
    print("DATASET VALIDATION FAILED")
    print("\n".join(f"- {e}" for e in errors))
    sys.exit(1)

print("DATASET VALIDATION PASSED")
print(f"Relationships checked: {len(graph['relations'])}")
print(f"Documents: {len(manifest['documents'])}")
print(f"Evidence units: {len(evidence_ids)}")
print(f"Answer cases: {len(eval_set['tests'])}")
print(f"Retrieval cases: {len(retrieval['tests'])}")
print(f"SQL gold cases: {len(sql_gold['tests'])}")
print(f"Extraction cases: {len(extraction_gold['cases'])}")
print(f"Security cases: {len(security_gold['tests'])}")
