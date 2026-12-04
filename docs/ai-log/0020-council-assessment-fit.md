# 0020 — Council review: fit to the assessment

- **Date:** 2026-12-04
- **Stage (§4):** Review, validate, correct

## Prompt (verbatim)

```
/council how well is the implementation followed test assignment [File: Fena — Full-Stack Engineering Assessment.pdf]
```

## What the AI did

Sent the assessment PDF and the repo to two independent read-only reviewers (Claude Opus 5.5 and GPT-6.2 Sol). Each one built a checklist from the PDF, checked it against the code, ran typecheck, unit/integration and E2E tests (141 + 3, all passing), and gave a score. Round 1: **8.5/10** from both. The main AI then checked each finding against the code before acting on it.

Findings confirmed in the code:

- GitHub `main` was 4 commits behind, so the architecture, production-readiness and AI-usage docs and the E2E suite were not visible to a grader.
- README referred to `.nvmrc`, which a global gitignore keeps out of the repo.
- Doc drift: ADR-0003 (whole event retried), ADR-0004 and analysis.md (refund "failure rate"), analysis.md (ADR-0010 "Proposed"), ADR index ("Expected next ADRs" already decided), production-readiness (dead-email replay needs the `dead` email row cleared too).
- README called `db:seed` "safe to re-run", but it resets stock and counters on a used DB.
- Web lint error (`Date.now()` during render in the order list), expiry stored up to ~15 s after the deadline, §8.4 spread across files, ADR-0011 repricing notice not built.

## Engineer decisions

- Fix doc drift, `.nvmrc` reference and the seed note; push `main` after the fixes.
- Not now: lint fix, README §8.4 summary, ADR-0011 notice.

## Round 2

Both reviewers re-checked `db17f9a`: **9/10** each, with no new issues. Leftovers fixed afterwards: the seed comments still said "safe to re-run", G-26 still said "Details open", and ADR-0003 described batch claims and capped backoff, while the relay claims one event at a time and the attempt limit bounds the backoff. Both reviewers named the deferred items (mainly the web lint error) as what keeps the score from 10.

| Delegate | Round 1 | Round 2 |
| --- | --- | --- |
| Claude Opus | 8.5/10 | 9/10 |
| GPT Sol | 8.5/10 | 9/10 |
