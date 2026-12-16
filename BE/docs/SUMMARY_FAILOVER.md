# Bounded summary failover

Summary generation now uses `resilientSummary` after ownership, snapshot loading,
and the existing verified-cache lookup. Primary Q&A keeps its current model.

Configuration (milliseconds):

- `SUMMARY_MODEL=gemini-3.5-flash-lite`
- `SUMMARY_FALLBACK_MODEL=gemini-3.8-flash`
- `SUMMARY_ATTEMPT_TIMEOUT_MS=20000`
- `SUMMARY_TIMEOUT_MS=45000`

At most two summary jobs run, with a 700 ms backoff before the second. Each job
includes generation and independent verification under the same attempt signal.
The existing bounded evidence repair/map-reduce rules still apply inside a job.
Only transient connectivity/rate/503 failures or invalid generated summaries may
switch model. Auth errors, quota exhaustion, source conflicts and other permanent
errors propagate. An ambiguous timeout is never retried on the same model.

Both model failures produce a partial source-only reading aid, not a verified AI
summary. It samples at most eight passages, cites exact original text, labels
coverage limitations, and is never cached or allowed to replace a verified cache.
The source snapshot and actor are checked again before returning that reading aid.
Verified AI summaries continue using the existing database field and lock.
Fallback model configuration participates in the cache fingerprint.
The preferred summary model now runs first, avoiding the former 20-second wait
for the Q&A model before switching to Flash-Lite. Gemini 3 requests also support
`GEMINI_THINKING_LEVEL=low` to reduce reasoning latency while preserving verification.

No database schema changes, libraries, services or reindexing.

## Summary recovery fix — 2026-12-13

The failed turn 122 in conversation 65 recorded `outline_fallback` with
`INVALID_SUMMARY_EVIDENCE`. Its selected PDF 25 was ready: five pages, six chunks
and 8,762 extracted characters. A readonly replay exposed an additional validation
problem: summaries of 1,580 and 1,614 characters exceeded the old 1,200-character
limit despite the document having twelve main topics. Length violations were
previously classified as invalid evidence, so the repair prompt addressed citations
instead of asking for a shorter summary.

The summary length allowance now considers both source size and verified main
headings, reserving 200 characters per distinct topic within the existing
1,200–6,000 character bounds. This PDF receives a 2,400-character allowance.
Overlong responses have a separate diagnostic code and one targeted repair.
Summary evidence IDs are constrained to the current chunk IDs in the JSON schema,
and prompts distinguish chunk IDs from passage IDs and document IDs.

Invalid generated content may now use the configured distinct fallback model,
subject to the existing two-job and shared-timeout limits. Source-size/context
budget failures and timeouts do not start another job; auth/quota failures still
propagate. Every successful result still needs independent content verification
and valid original-source citations. Unsuccessful reading aids are no longer
cached for either single-PDF or combined requests, so a fresh request can recover.

Validation:

- 26 backend tests passed, including 13 summary recovery regression tests; lint
  and formatting checks for the changed files passed.
- A readonly replay on the same PDF returned a verified 1,802-character knowledge
  summary with eight valid citations, covering the twelve topics. It used two
  Gemini requests and took approximately 4.37 seconds in that measurement.
- The replay did not save a summary or change the old conversation turn. The user
  must send a new summary request to obtain a new response in the UI.

Validation on 2026-10-28:

- 86 automated tests passed; lint and format checks passed.
- Project model metadata confirmed `gemini-3.5-flash-lite` supports generation.
- Live readonly replay on current PDF 20 / course 25 (10 existing chunks): primary
  `gemini-3.8-flash` then fallback `gemini-3.5-flash-lite`; verified answer of 872
  characters, four valid original-source citations, total 25,077 ms, zero DB writes.
- This is one successful measurement, not a latency guarantee or a guarantee that
  Gemini will remain available. Restart the existing backend terminal to load config.

Additional speed validation:

- Ranking-only RAM cache: 64 entries, 60-second TTL; key includes owner/course,
  source hashes, selected scope, manifest/version, exact planned questions and limit.
  Authorization, index checks and fresh source reads still run on every request.
- Current PDF readonly count-question benchmark: first request 557 ms total
  (537 ms retrieval), repeated request 18 ms total (8 ms retrieval), no AI calls.
  These timings exclude HTTP/browser rendering and are not latency guarantees.
- 88 automated tests pass, including scope isolation and cache invalidation.
