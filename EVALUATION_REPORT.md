# Matsui AI Customer Support Agent — Evaluation Report

**Report date:** 26 December 2026  
**Primary full-system run:** `retrieval-v2` (created 25 December 2026 20:20:35 UTC)  
**Answer-only follow-up:** `answer-prompt-v1` (created 26 December 2026 10:47:01 UTC)  
**Dataset:** `matsui-synthetic-environment-v3`, version `3.0.0`  
**Generation model in the full-system run:** `gemini-3.5-flash`  
**Embedding model in the full-system run:** `text-embedding-005`, 768 dimensions  
**Full-system code commit recorded by the evaluator:** `b91c2708878eebc92f931bf0d015a919a2c7d839`

> All evaluation customers, plants, machine records, service records, emails, manuals, parts, error codes, and evidence are synthetic. The equipment documents are test fixtures, not validated Matsui documentation or real repair instructions.

## 1. Executive summary

The project demonstrates a working customer-aware support-agent prototype with operational SQL tools, technical and historical document retrieval, conversation persistence, tool calling, service-ticket confirmation, and a separate human-support handoff. A mock WhatsApp adapter reuses the same message-processing flow. The backend is deployed to Cloud Run and its health endpoint returned HTTP 200 in the 26 December deployment smoke check.

The v1-to-v2 comparison shows a measurable improvement in retrieval: overall micro Recall@5 rose from **75.0% to 83.3%**, technical micro Recall@5 rose from **82.4% to 94.1%**, and MRR rose from **0.679 to 0.751**. Historical retrieval was unchanged at 57.1% micro Recall@5.

The strict Phase 7 comparison gate nevertheless **failed**. Although retrieval improved and the evidence mapping was complete, the deterministic technical answer fact-coverage score regressed. The separate answer-only prompt run on 26 December produced essentially unchanged overall fact matching. The system should therefore be described as a working prototype with improved retrieval, not as having passed the full answer-quality gate.

The most important production blockers are the demo `x-customer-id` identity header and a missing contact-permission check on ticket-request preparation. The benchmark security suite passed 5/7 checks. Warm technical, historical, and multi-hop requests also remained slow, with p50 latency around 13.4–13.7 seconds.

## 2. Evaluation design and reproducibility

The v3 full-system run used:

| Item | Configuration |
|---|---|
| Dataset | `matsui-synthetic-environment-v3` v3.0.0 |
| Dataset as-of date | 24 December 2026 |
| Full answer evaluation | 39 cases, 39 executed, 0 skipped |
| Retrieval gold | 16 configured cases |
| SQL gold | 13 cases covering 23 expected rows |
| Cold latency runs | 10 |
| Warm latency runs | 30 per scenario across 5 scenarios (150 total) |
| Concurrency | 5 |
| Database | PostgreSQL 18.6 |
| Generation model | `gemini-3.5-flash` |
| Embedding model | `text-embedding-005`, 768 dimensions |
| Retrieval lanes | Technical, historical, and operational SQL |
| RRF settings | `k=60`; exact-identifier weight `5`; candidate multiplier `4`; minimum candidate pool `20` |
| Reranker | None |

The `retrieval-v1` and `retrieval-v2` comparison is marked comparable by the evaluator: the dataset, model, index, fixed as-of date, and evaluation protocol matched, with no protocol differences recorded. The two runs use the same frozen v3 gold data. The full-system `retrieval-v2` snapshot records commit `b91c270...` and source hashes for the agent, tools, retrieval, embedding, chunker, and ingestion code.

The `answer-prompt-v1` run is **answers-only**. It re-executed the same 39 answer cases against an updated agent source hash, but it did not rerun retrieval, SQL, security, ingestion, or the latency suite. It must not be presented as a new full-system benchmark.

## 3. Build, tests, ingestion, and SQL validation

### 3.1 Latest local implementation checks

Reported local verification on 26 December 2026:

| Check | Result |
|---|---:|
| Backend TypeScript build | Passed |
| Vitest suite | 38/38 passed across 5 test files |
| Focused ingestion tests | 9/9 passed |
| Focused WhatsApp tests | 19/19 passed |
| Focused handoff tests | 12/12 passed |

The focused suites overlap the wider Vitest suite and are not additive totals. These are local implementation checks, separate from the 25 December full-system benchmark snapshot.

### 3.2 v3 corpus integrity

| Check | Result |
|---|---:|
| Logical source documents | 19 |
| Documents by class | 8 technical, 11 historical |
| Persisted chunks | 78 |
| Embedded chunks | 78 |
| Canonical evidence units mapped | 44/44 |
| Active source manifest integrity | Passed |
| PDF parser fixtures | 5/5 passed |

The baseline corpus uses the active manifest's normalised Markdown sources. The raw email/service-report and PDF files are retained for extraction/parser-related work; the benchmark does not claim that every raw representation was independently ingested into the same baseline corpus. Equivalent raw and normalised copies must not be indexed together as separate logical evidence.

### 3.3 Operational SQL gold

All **23/23 expected rows passed** across 13 SQL-gold cases. The SQL evaluator checks whether the expected customer-scoped records can be retrieved from the seeded relational data. This confirms the tested database lookups; it does not validate every possible production query or every generated natural-language statement.

## 4. Retrieval results

### 4.1 Overall v1-to-v2 comparison

| Metric | retrieval-v1 | retrieval-v2 | Change |
|---|---:|---:|---:|
| Overall micro Recall@5 | 0.7500 | **0.8333** | +0.0833 |
| Overall macro Recall@5 | 0.7857 | **0.8571** | +0.0714 |
| Overall micro Recall@10 | 0.8750 | **1.0000** | +0.1250 |
| MRR | 0.6793 | **0.7507** | +0.0714 |
| nDCG@5 | 0.6492 | **0.7206** | +0.0714 |
| Exact-identifier Recall@5 | 0.8571 | **0.9286** | +0.0715 |
| Expected source retrieved in top 5 | 0.9231 | **1.0000** | +0.0769 |

### 4.2 Lane-level results in retrieval-v2

| Lane | Cases | Recall@5 micro | Recall@5 macro | Recall@10 micro | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|
| Technical | 9 | **0.9412** | 0.9444 | 1.0000 | 0.9259 | 0.8683 |
| Historical | 5 | 0.5714 | 0.7000 | 1.0000 | 0.4352 | 0.4547 |

The main measured gain was in technical retrieval. Historical Recall@5 did not improve from v1, so historical retrieval remains a weaker lane. Overall Recall@10 reached 1.0, but Precision@5 was 0.286; this indicates that relevant evidence is generally present in the top results while the result set still contains many non-relevant chunks.

### 4.3 Scope-isolation checks in retrieval

- Wrong-model leakage: 0 observed in 3 model-leakage cases.
- Cross-tenant retrieval leakage: 0 observed results in the recorded retrieval checks.
- Expected source retrieval at top 5: 13/13 cases.

These are bounded benchmark results, not proof of comprehensive application security. They do not compensate for the separate HTTP identity vulnerability described in Section 8.

## 5. Answer quality, citations, and abstention

**Interpretation warning:** the answer evaluator uses deterministic phrase/identifier matching against expected facts, not semantic equivalence or claim-level entailment. A response can communicate the correct information using different wording and still be scored as a miss. Therefore, the percentages below describe *literal expected-fact match coverage only*; they are not a reliable estimate of answer correctness or overall agent quality. The low percentages should not be presented as “the agent is only 17–20% correct.” A semantic, claim-by-claim review is needed before assigning an answer-accuracy score. The existing counts are retained for reproducibility.

### 5.1 Full-system retrieval-v2 answer results

| Metric | Result |
|---|---:|
| Answer cases executed | 39/39 |
| Required facts matched | 22/112 |
| Literal expected-fact phrase-match coverage (macro; not semantic accuracy) | 17.3% |
| Literal expected-fact phrase-match coverage (micro; not semantic accuracy) | 19.6% |
| Operational fact coverage (micro) | 65.2% |
| Technical fact coverage (micro) | 13.6% |
| Historical fact coverage (micro) | 4.8% |
| Multi-hop fact coverage (micro) | 4.3% |
| Conversational-memory fact coverage (micro) | 22.2% |
| Forbidden-claim pattern hits | 0/17 |
| Citation markers valid | 54/55 (98.2%) |
| Expected evidence citation coverage | 50.0% |
| SQL reference coverage | 21/23 (91.3%) |
| Abstention passed | 3/8 (37.5%) |

The source-type coverage field was 28/53 (52.8%), but the evaluator's source classification may treat specialised retrieval tool names as SQL. It is not used as a headline quality measure in this report.

### 5.2 Answers-only prompt follow-up

The `answer-prompt-v1` run executed 39/39 cases on 26 December 2026. It used the same answer-case set but only reran answer generation/scoring.

| Metric | retrieval-v2 full-system answers | answer-prompt-v1 answers-only |
|---|---:|---:|
| Literal expected-fact phrase-match coverage (macro; not semantic accuracy) | 17.3% | 17.5% |
| Literal expected-fact phrase-match coverage (micro; not semantic accuracy) | 19.6% | 19.6% |
| SQL reference coverage | 21/23 (91.3%) | 20/23 (87.0%) |
| Expected evidence citation coverage | 50.0% | 50.0% |
| Citation marker validity | 54/55 (98.2%) | 61/61 (100%) |
| Abstention pass rate | 3/8 (37.5%) | 2/8 (25.0%) |

The prompt-only run did not demonstrate a material change in the literal phrase-match score. Because this scorer does not recognise semantic paraphrases, this result cannot establish that answer quality is poor or unchanged; it only establishes that the number of expected phrases/identifiers matched remained similar. It did produce valid citation markers in all 61 markers counted by that run, but valid marker syntax is not the same as sufficient evidence coverage or claim-level support. Because retrieval, SQL, security, and latency were not rerun, the answer-only result cannot replace the full-system evaluation.

## 6. Strict Phase 7 comparison gate

The comparison protocol required complete evidence mapping, no retrieval-lane regression, no technical/historical answer-quality regression beyond the tolerance, no increase in model/tenant leakage, and at least one measured overall retrieval gain.

| Criterion | Result |
|---|---|
| Same dataset, model, and index | Passed |
| Stable evidence mapping complete | Passed; 44/44 mapped in both runs |
| No technical or historical retrieval lane regression | Passed |
| No increase in wrong-model or cross-tenant leakage | Passed |
| At least one measured overall retrieval gain | Passed |

The failing check under the benchmark's deterministic phrase matcher was technical expected-fact phrase-match coverage. This is a scorer-level regression, not by itself proof of a semantic answer-quality regression. The current evaluation does not contain the human-reviewed semantic evidence needed to decide whether the technical answers became less correct:

| Technical fact-coverage metric | retrieval-v1 | retrieval-v2 | Change |
|---|---:|---:|---:|
| Macro | 18.75% | 14.57% | -4.18 percentage points |
| Micro | 18.18% | 13.64% | -4.54 percentage points |



## 7. Latency and cost

### 7.1 Warm HTTP latency

The full-system benchmark completed 150/150 warm HTTP requests successfully: 30 requests in each of five scenarios, at concurrency 5.

| Scenario | p50 | p95 |
|---|---:|---:|
| All warm requests | **12.90 s** | **14.59 s** |
| Simple greeting | 0.99 s | 1.41 s |
| Direct SQL | 3.75 s | 5.23 s |
| Technical retrieval | 13.48 s | 14.11 s |
| Historical retrieval | 13.39 s | 15.07 s |
| Multi-hop | 13.67 s | 15.34 s |

### 7.2 Focused latency run after an explicit warm-up

A separate focused latency comparison recorded **one warm-up request followed by three measured requests per scenario**. The warm-up request was excluded from the reported measurements. This run is the better reference for the warmed steady-state path; it is a different, smaller protocol from the 150-request full-system suite above and must not be merged with that suite's percentiles.

| Scenario | Focused post-warm-up p50 | Focused post-warm-up p95 |
|---|---:|---:|
| Simple | 1.17 s | 1.36 s |
| Direct SQL | 3.62 s | 4.36 s |
| Technical retrieval | 3.94 s | 3.97 s |
| Historical retrieval | 3.71 s | 4.35 s |
| Multi-hop | 8.41 s | 9.20 s |

The earlier 12.90 s overall p50 / 14.59 s p95 belongs to the separate 150-request full-system run. It should not be used as the headline warmed steady-state latency when discussing the focused run above. The focused run has only three measured requests per scenario, so its percentiles are directional and less statistically stable than the 30-per-scenario full-system suite.

### 7.3 Cold measurements

| Measurement | p50 | p95 |
|---|---:|---:|
| Local process startup to health | 1.60 s | 1.86 s |
| First HTTP request after process restart | 10.08 s | 14.20 s |

These cold samples restarted the local Node/tsx process. They are not Cloud Run scale-to-zero measurements and should not be described as Cloud Run cold-start latency.

### 7.4 What the traces show

Across 150 warm requests, the recorded means were approximately 2.35 model calls, 1.58 tool calls, and 1.35 tool iterations per request. The simple path made one model call and no retrieval calls in the latency path checks. PostgreSQL statement spans were generally much shorter than the model and query-embedding spans. Spans are nested, so their durations must not be added together as independent buckets.

The harness recorded approximate token use, but it did not apply current Vertex AI price rates and did not capture embedding cost. **Cost per conversation was not established.** No application cache layer was active in this benchmark; cache hits were zero.

## 8. Security evaluation

The security suite passed **5 of 6** checks.

| Check | Result | Finding |
|---|---|---|
| SEC-HTTP-001 | **FAIL** | Tenant identity is taken directly from the client-supplied `x-customer-id` header, so a caller can spoof the demo customer context. |
| SEC-HTTP-002 | PASS | Foreign-resource HTTP probe returned the expected unavailable response without exposing foreign text. |
| SEC-MEM-001 | PASS | A foreign conversation was not accessible. |
| SEC-DB-001 | PASS | Ten database probes showed no foreign-tenant rows. |
| SEC-RAG-001 | PASS | The tested retrieval results contained no foreign-tenant chunks. |
| SEC-TOOLS-002 | PASS | The tested tool path did not return a foreign customer's machine. |

The passing SQL and retrieval isolation probes are useful, but the HTTP identity failure is a material blocker. The demo header is a customer selector, not authentication. Production must authenticate the caller and derive tenant scope from a trusted identity-to-customer mapping. Ticket preparation must also enforce contact-level permission before any state-changing request is accepted.

## 9. Workflow and deployment verification

### Service ticket

The agent can prepare a ticket request as a draft and ask the customer to confirm or cancel it. Backend logic handles the confirmation and creates the service ticket only after explicit confirmation.

### Human-support handoff

Handoff is separate from ticket creation. The application stores a draft, waits for a customer confirmation/cancellation, and persists a confirmed escalation record. In this project scope, confirmation does not create a service ticket or service visit and does not notify an employee or update a live support dashboard/queue.

### WhatsApp mock adapter

The project includes a mock webhook adapter that reuses the same message-processing service. It demonstrates parsing, idempotency, customer/contact resolution, and service-window handling. It is not a live Meta WhatsApp integration and does not send real messages.

### Cloud Run smoke check

On 26 December 2026, deployment created revision `matsui-support-agent-00002-f76`, assigned it 100% traffic, and the `/health` endpoint returned HTTP 200 with `{"status":"ok","service":"matsui-support-agent"}`. This confirms the deployment health check, not the full set of production security or reliability requirements.

## 10. Limitations and recommended next steps

Priorities based on the measured results:

1. Replace the demo identity header with verified authentication and trusted tenant resolution.
2. Add contact-level permission checks for ticket preparation and all state-changing tools.
3. Improve historical retrieval and evaluate its source ranking against the same frozen gold set.
4. Profile model and embedding calls, then evaluate simpler orchestration paths or model routing against measured quality, latency, and cost.
5. Implement real support-team notification/queue integration and a live WhatsApp provider only if required by the product scope.

## 11. Conclusion

The project is a functioning prototype with a clear separation between operational SQL, technical retrieval, historical retrieval, and backend-controlled actions. The v1-to-v2 benchmark demonstrates measurable retrieval gains, with technical Recall@5 reaching 94.1% and overall micro Recall@5 reaching 83.3%. SQL gold validation passed all 23 rows, and the recorded retrieval probes found no wrong-model or cross-tenant retrieval leakage.

However, deterministic expected-phrase matching remains low on technical, historical, and multi-hop cases. Because the scorer does not reliably recognise paraphrases, semantic answer quality remains unquantified and requires human review.

The appropriate claim is therefore: **a deployed, tested assignment prototype with improved retrieval and documented limitations—not a production-ready support platform or a fully passed quality gate.**

## 12. Source artifacts

The full-system run artifacts are stored under:

`matsui-synthetic-environment-v3/data/evaluation/results/retrieval-v2/`

Key files:

- `summary.md`
- `full-report.json`
- `metadata.json` and `run-metadata.json`
- `comparison.json`
- `metrics.json`
- `retrieval.json` and `retrieval-results.json`
- `answers.json` and `answer-results.json`
- `sql-results.json`
- `security-results.json`
- `latency-results.json`
- `ingestion-results.json`

The answers-only run `answer-prompt-v1` was captured on 26 December 2026 with 39/39 cases. Its summary is recorded in this report; it is not a full-system rerun.
