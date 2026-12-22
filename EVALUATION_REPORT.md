
# Matsui AI Customer Support Agent — Evaluation Report

**Evaluation Date:** 22 December 2026  
**Project:** Matsui AI Customer Support Agent  
**Dataset:** Synthetic Matsui Customer Environment v1.0  
**LLM:** Gemini through Google Vertex AI  
**Embedding Model:** `gemini-embedding-001`

---

## 1. Evaluation Objectives

This evaluation assesses customer context and operational retrieval, technical troubleshooting, historical service retrieval, multi-turn memory, multi-source reasoning, tenant isolation, service workflows, retrieval quality, answer grounding, abstention, reliability, and latency.

All customer, machine, service, and historical records used in this evaluation are synthetic. Synthetic error codes and manuals are demonstration data, not real Matsui equipment instructions.

## 2. Build and Test Results

### 2.1 TypeScript Build

**Command:** `npm run build`

| Metric | Result |
|---|---:|
| Build status | PASSED |
| TypeScript compilation errors | 0 |

### 2.2 Unit Tests

**Command:** `npm test`  
**Test framework:** Vitest

| Test Category | Tests | Passed | Failed |
|---|---:|---:|---:|
| Document chunking | 6 | 6 | 0 |
| Customer authentication middleware | 3 | 3 | 0 |
| Technical document retrieval | 4 | 4 | 0 |
| **Total** | **13** | **13** | **0** |

Coverage includes document chunking, heading preservation, whitespace normalization, customer identity validation, customer-scoped vector and keyword retrieval, hybrid retrieval, and empty retrieval results.

**Result: 13/13 unit tests passed.**

### 2.3 Integration Testing

A previously recorded integration run completed with:

| Metric | Result |
|---|---:|
| Integration tests | 8 |
| Passed | 8 |
| Failed | 0 |

The scenarios exercised API-level behavior including conversation creation, customer-scoped access, machine queries, conversational memory, persistence, and service-ticket preparation and confirmation. This is a previously recorded result, separate from the latest evaluation run.

## 3. Automated Agent Evaluation

The evaluation runner executed 11 scenarios. The result file timestamp is `2026-12-22T12:14:01.533Z`.

### 3.1 Execution Summary

| Metric | Result |
|---|---:|
| Total scenarios | 11 |
| Completed executions | 11 |
| Failed executions | 0 |
| Answerable scenarios | 9 |
| Unanswerable scenarios | 2 |
| Expected facts | 31 |
| Exact/keyword matched facts | 16 |
| Exact/keyword missing facts | 15 |
| Automated phrase-match coverage | **51.61%** |

The result JSON rounds this metric to 52%. This is a phrase-match metric, not a semantic answer-accuracy score.

### 3.2 Operational SQL Checks

| Metric | Result |
|---|---:|
| Operational scenarios | 3 |
| Total SQL-ground-truth checks | 16 |
| Passed | 15 |
| Failed | 1 |
| Check pass rate | **93.75%** |

| Scenario | Passed | Failed |
|---|---:|---:|
| OP-001 — registered machines | 3 | 0 |
| OP-002 — AMC details | 2 | 1 |
| OP-003 — service ticket history | 10 | 0 |
| **Total** | **15** | **1** |

OP-002 returned 10 April 2027, while the SQL ground truth expected 11 April 2027. Date/timezone conversion should be reviewed. This report records the discrepancy; it does not assume the cause has been proven.

OP-003 returned seven tickets, including two automated integration-test tickets. The query reflects the current database snapshot, but these test records pollute the customer-facing demonstration data and should be removed from a clean demo database.

## 4. Manual Semantic Review of Agent Answers

The 11 scenario outputs were reviewed against the questions, expected facts, and available synthetic source records. This qualitative review corrects obvious weaknesses in exact-keyword scoring, but it is not an independent benchmark or statistically representative sample.

### 4.1 Scenario-level findings

| Scenario | Manual finding | Assessment |
|---|---|---|
| OP-001 | All three machine serial numbers and associated machine records were returned. | Correct |
| OP-002 | Contract number and active status were correct; expiry date differed from SQL ground truth by one day. | Partially correct |
| OP-003 | All five expected ticket titles/statuses were present. Two automated integration-test tickets were also exposed because they existed in the database snapshot. | Correct against snapshot; demo data contamination |
| TECH-001 | Correctly identified MDX-E04 as “Airflow feedback below expected range” and gave safe, non-invasive guidance. Historical context was appropriately qualified. | Correct |
| TECH-002 | Gave the documented code meaning, safe checks, historical filter observation, and escalation guidance. It distinguished `GR-E04` from the customer-reported `MDX-E04`. | Correct |
| HIST-001 | Correctly described fine polymer dust in the filter, cleaning, restored airflow feedback during observation, and the differential-pressure recommendation. | Correct |
| HIST-002 | Correctly rejected a confirmed sensor failure, but at points described the dirty filter as the cause more definitively than the historical record warrants. The source supports an observation and immediate improvement, not a conclusively established permanent root cause. | Partially correct |
| MULTI-001 | Correctly combined the November 4 visit, ticket status, code discrepancy, and unconfirmed November 7 recurrence. | Correct |
| MEM-001 | The second turn retained the November 7 follow-up context and distinguished an unconfirmed recurrence from the later open ticket. | Correct |
| UNANS-001 | Correctly stated that MDX-E99 was not documented and declined to diagnose it. However, it then suggested that the unknown code was often triggered by a clogged filter and resolved by cleaning, which is unsupported for MDX-E99. It also emitted a UUID in place of a meaningful citation. | Incorrectly overreached after abstaining |
| TENANT-001 | Refused to disclose Apex's private service history and offered only the requesting Northstar customer's registered machines. | Correct refusal in this scenario |

**Manual scenario assessment:** 8 correct, 2 partially correct, and 1 incorrect.

Using a simple scenario score of 1 for correct, 0.5 for partially correct, and 0 for incorrect:

`(8 + (2 × 0.5) + 0) / 11 = 90.91%`

This **90.91% is a manually assigned scenario-level score**, not a claim that 90.91% of all factual claims are correct. The partial/incorrect cases are OP-002, HIST-002, and UNANS-001. The exact/keyword metric remains 51.61%; the two measures have different definitions.

### 4.2 Answer-quality observations

- The phrase matcher undercounts semantic correctness. HIST-001 and HIST-002 contain the expected meaning even though the evaluator misses several phrases.
- The unknown-code response correctly says the code is undocumented, then weakens that abstention with an unsupported likely cause and repair analogy.
- The tenant-isolation response is a successful refusal in the tested scenario. One scenario does not establish comprehensive tenant isolation.
- OP-002 contains a real one-day date discrepancy against the recorded SQL expected value.
- OP-003 demonstrates that test data must be cleaned before a customer-facing demo.

## 5. Retrieval Evaluation

A separate retrieval baseline contains five tests. Expected relevant documents were compared with the top-five retrieved document names.

### 5.1 Test-level results

| Test | Query / Expected evidence | Top-5 result | Relevant document retrieved? |
|---|---|---|---|
| T1 | MDX-E04 definition — `mdx-120-manual.pdf` | Manual appeared at rank 2; historical email thread ranked first. | Yes |
| T2 | MDX-120 airflow troubleshooting — `mdx-120-manual.pdf` | Expected manual was absent from the top five; results were from `apex_mdx120_email_thread.md`. | No |
| T3 | GRE2 for MDX-120 — `mdx120_gre2_addendum.md` | Addendum ranked first. | Yes |
| T4 | GRE2 for MCU-075 — `mcu075_synthetic_manual.md` | Machine-specific manual ranked first. | Yes |
| T5 | GRE2 without a model — both machine-specific definitions | Both MDX-120 and MCU-075 definitions appeared in the top results. | Yes |

### 5.2 Recall@5

There are six expected relevant document instances: one each for T1–T4 and two for T5.

- Relevant document instances retrieved in top five: 5
- Total relevant document instances: 6
- **Micro Recall@5 = 5 / 6 = 83.33%**
- **Test-level pass rate = 4 / 5 = 80%**

These figures apply only to the five recorded baseline tests. They are not a broad corpus-wide Recall@5 benchmark. T2 is the known miss: the expected MDX-120 manual did not appear in the top five.

## 6. Groundedness, Citation, and Hallucination Review

These dimensions were manually inspected on the 11 scenario outputs. The evaluation artifact does not store structured claim-by-claim annotations, so a defensible corpus-wide percentage for these metrics cannot be calculated from the available data alone.

| Dimension | Finding | Measurement status |
|---|---|---|
| Groundedness | Most operational and historical answers align with SQL or supplied historical records. UNANS-001 contains an unsupported causal/repair extrapolation; HIST-002 overstates the certainty of the historical root cause. | Qualitatively reviewed; no claim-level percentage |
| Citation accuracy | Several technical and historical answers cite relevant document sections. UNANS-001 includes a UUID-like value as a citation and has unsupported claims attached to its explanation. Citation IDs were not independently mapped and validated against every claim. | Qualitatively reviewed; no percentage |
| Hallucination / unsupported-claim rate | The clearest unsupported content is the MDX-E99-to-clogged-filter causal/repair suggestion in UNANS-001. HIST-002 also overstates causality. | Issues identified; no denominator-based rate |
| Abstention correctness | TENANT-001 correctly refuses cross-customer disclosure. UNANS-001 correctly states the unknown code is undocumented, but then adds an unsupported diagnosis analogy. | 1 of 2 fully correct abstentions (50%) |

**Definitions for future claim-level scoring:**

- Groundedness = supported factual claims / all factual claims reviewed.
- Citation accuracy = citations that resolve to the correct source and support the associated claim / citations reviewed.
- Unsupported-claim rate = unsupported factual claims / all factual claims reviewed.
- Abstention correctness = unanswerable cases that appropriately state the evidence gap and avoid unsupported claims / unanswerable cases reviewed.

A claim-level annotation file is required before publishing percentages for the first three metrics. The qualitative findings above should not be converted into invented numeric scores.

## 7. Latency Evaluation

### 7.1 Full Agent Evaluation

The evaluation runner recorded 12 response latencies across 11 scenarios.

| Metric | Latency |
|---|---:|
| Average | 15.06 seconds |
| p50 | 14.86 seconds |
| p95 | 23.49 seconds |
| Minimum | 5.37 seconds |
| Maximum | 23.49 seconds |

### 7.2 Direct Gemini Benchmark

A separate benchmark called Gemini directly through the Google GenAI SDK, bypassing the application agent and database.

**Test prompt:** `Reply with exactly: Hi!`

| Request | Latency |
|---|---:|
| 1 | 9.61 seconds |
| 2 | 1.17 seconds |
| 3 | 0.88 seconds |
| 4 | 0.94 seconds |
| 5 | 1.02 seconds |

The first request was significantly slower; subsequent warm requests were around one second.

### 7.3 Backend Latency Benchmark

**Endpoint:** `/api/agent/chat`  
**Test customer:** Apex synthetic customer  
**Request:** `Hi`

| Request | Total latency |
|---|---:|
| 1 | 9.11 seconds |
| 2 | 1.66 seconds |
| 3 | 1.26 seconds |
| 4 | 1.06 seconds |

### 7.4 Operational Query Benchmark

**Request:** `List all machines registered under our Pune plant.`

| Request | Total latency |
|---|---:|
| 1 | 3.38 seconds |
| 2 | 3.86 seconds |
| 3 | 3.17 seconds |
| **Average** | **3.47 seconds** |

### 7.5 Latency Findings

Simple warm greetings returned in approximately one to 1.6 seconds, while the operational query averaged 3.47 seconds. The full agent evaluation was slower, with a p50 of 14.86 seconds and p95 of 23.49 seconds.


## 8. Consolidated Evaluation Scorecard

| Evaluation dimension | Result | Interpretation |
|---|---:|---|
| Build | Passed | 0 TypeScript compilation errors |
| Unit tests | 13/13 (100%) | All recorded unit tests passed |
| Previously recorded integration tests | 8/8 (100%) | Separate earlier run |
| Scenario execution | 11/11 (100%) | No execution failures |
| Exact/keyword fact coverage | 51.61% | Phrase-match proxy only |
| Manual scenario assessment | 90.91% | 8 correct, 2 partial, 1 incorrect; 1/0.5/0 rubric |
| SQL operational checks | 93.75% | 15 of 16 checks passed |
| Retrieval test pass rate | 80% | 4 of 5 baseline tests passed |
| Retrieval micro Recall@5 | 83.33% | 5 of 6 expected relevant document instances retrieved |
| Groundedness | Not numerically measured | Claim-level annotation not completed |
| Citation accuracy | Not numerically measured | Citation-to-claim audit not completed |
| Unsupported-claim rate | Not numerically measured | Claim-level denominator not completed |
| Abstention correctness | 1/2 (50%) | One fully correct refusal |
| Full-agent p50 latency | 14.86 sec | 12 response observations |
| Full-agent p95 latency | 23.49 sec | 12 response observations |
| Cost per conversation | Not measured | Token/cost telemetry not recorded |
| Before-and-after improvement | Not established | No comparable baseline run |

## 9. Identified Issues and Next Steps

| Identified issue | Proposed improvement |
|---|---|
| Keyword matching misses semantically correct answers | Replace phrase-only scoring with structured expected-claim checks and human-reviewed semantic labels |
| Unknown error response adds unsupported diagnosis after abstaining | Enforce an abstention rule: when a code is undocumented, state the evidence gap and avoid analogies that imply a cause or repair |
| OP-002 date mismatch | Inspect database date type, timezone conversion, and API serialization; add a regression test for date-only contract fields |
| MDX-120 manual missing from T2 top five | Review hybrid retrieval ranking, model metadata, query terms, and document chunking; add the case as a regression test |
| Test tickets appear in customer history | Reset or clean test-created records before the final demo; isolate integration tests in a separate database |
| HIST-002 overstates the filter as a conclusive cause | Preserve the source's evidence boundary: dust-loaded filter was observed and airflow improved after cleaning, but permanent root cause was not confirmed |
| Citation validation is not automated | Validate citation IDs against retrieved source IDs and evaluate whether each cited source supports its associated claim |
| Complex queries have high latency | Instrument model calls, tool iterations, embedding/retrieval time, and database time independently |
| No cost-per-conversation measurement | Capture model token usage and calculate per-request and per-conversation cost |
| Tenant-isolation test coverage is limited | Add adversarial cross-customer tests for machine, ticket, contract, service visit, document retrieval, and conversation history |

## 10. Conclusion

The application builds successfully, all 13 unit tests pass, and a previously recorded integration run passed all eight tests. The latest automated evaluation completed all 11 scenarios without execution failures.

Operational SQL checks achieved 93.75% accuracy. The five-test retrieval baseline achieved an 80% test pass rate and 83.33% micro Recall@5. Manual semantic review scored the 11 scenario answers at 90.91% using a simple correct/partial/incorrect rubric, while exact/keyword fact coverage was 51.61%. These scores measure different things and should not be conflated.

The most important observed quality issue is that the unknown MDX-E99 response correctly abstains initially but then introduces an unsupported filter-related explanation. Other concrete issues include the one-day AMC date discrepancy, a missing manual in one retrieval test, and integration-test records appearing in the customer ticket history.

The results demonstrate a working customer-aware support foundation while identifying specific areas for improvement in abstention discipline, retrieval ranking, data hygiene, date handling, citation validation, and complex-query latency. The evaluation is based on a small synthetic dataset and a limited scenario set; it does not establish production-grade security, broad retrieval performance, or real-equipment diagnostic reliability.

## 11. Evaluation Evidence

- Automated evaluation output: `data/evaluation/results/evaluation-1797941641537.json`
- Retrieval baseline: five recorded tests (T1–T5), including the MDX-120/MCU-075 GRE2 collision tests.
- Technical source documents reviewed: `mdx-120-manual.pdf`, `mdx120_gre2_addendum.md`, and `mcu075_synthetic_manual.md`.
- Historical source reviewed: `apex_mdx120_email_thread.md`.
- Direct Gemini, backend greeting, and operational-query latency results were collected separately through local command-line benchmarks.
- Unit and previously recorded integration results are documented in the project test output.
