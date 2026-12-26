# Evaluation result archive

This directory stores immutable evaluation runs for the Matsui AI Customer Support Agent. Each run should have its own subdirectory; do not overwrite an earlier run or change frozen gold data to improve a score.

## Recorded runs

- `baseline-v3/` — initial v3 baseline artefacts.
- `post-ingestion-v3-20261225/` — post-ingestion validation snapshot.
- `retrieval-v1/` — first full Phase 7 comparison run.
- `retrieval-v2/` — comparable full-system follow-up run with retrieval and latency instrumentation.

The `answer-prompt-v1` run on 26 December 2026 was an **answers-only** execution of the 39 answer cases. It did not rerun retrieval, SQL, ingestion, security, or latency. Its results are summarised in the root `EVALUATION_REPORT.md`; do not interpret it as a full-system evaluation.

## What to preserve per run

Keep the run metadata, exact source/configuration hashes, raw answers, retrieval results and ranking traces, SQL results, ingestion checks, security results, latency samples, summary, and complete report. The run folder should be immutable after creation.

## Metric interpretation

- **Recall@K, MRR, and nDCG:** retrieval ranking metrics against the frozen retrieval gold set.
- **Fact coverage:** deterministic expected phrase/identifier matching. It can undercount correct paraphrases and is not a semantic accuracy probability.
- **Citation marker validity:** whether a marker resolves syntactically to a known citation. This does not prove that the cited source supports every claim.
- **Expected evidence citation coverage:** fraction of expected evidence units represented in citations; it is a coverage measure, not full citation entailment.
- **Forbidden-claim hits:** matches against the evaluator's configured forbidden claims. Zero hits do not prove that all generated statements are supported.
- **Abstention pass rate:** proportion of designated unanswerable/tenant-boundary cases that satisfy the evaluator's abstention rule.
- **Latency spans:** nested spans must not be added together. Cold local-process restart measurements are not Cloud Run scale-to-zero measurements.

For the current consolidated interpretation, see [`../../../../EVALUATION_REPORT.md`](../../../../EVALUATION_REPORT.md).
