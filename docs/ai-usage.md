# AI usage summary

Deliverable §8.7 (and §4), in depth. The short version is in [DELIVERABLES.md](../DELIVERABLES.md#87-ai-assisted-development). The full record is the [AI log](ai-log/index.md): the prompts word for word, what the AI did, and the engineer's decisions, step by step. Logging was paused during the final documentation review.

**Tool:** Claude Code (Claude Opus 5.5) in the terminal, with Playwright for browser checks.

## How the work was split

| Stage (§4) | What the AI did | What the engineer kept for themselves |
|---|---|---|
| Analyse requirements | Read the PDF; listed requirements (R-xx), deliverables (D-x) and gaps (G-xx), each with a suggested default | Which gaps matter; the business assumptions |
| Plan | Asked questions in "grilling" rounds (ai-log 0002–0007); drafted ADRs from the answers | Every decision; accepting each ADR; the build order |
| Research | Explained options and trade-offs (e.g. idempotency keys in ai-log 0004, backorders in 0009) | Choosing between them |
| Implement | Built vertical slices test-first: proposed the seams and defaults, waited for "confirm", then red → green one behaviour at a time, one commit per slice | Confirming the seams and defaults; any gap the build uncovered |
| Validate | Ran unit, integration (real Postgres) and E2E tests; broke the code on purpose to prove the tests catch it; walked through the UI in a browser | Accepting the result |
| Review | Wrote down its own mistakes and open questions in every log entry; fixed security-review findings test-first | The "Engineer decisions" section of each entry. Most decisions were made in the grilling rounds (0002–0007) and the ADRs, so a build entry records only what was confirmed, corrected or added during that step |

## Rules the AI worked under

- **Propose, don't decide.** Gaps get a suggested default; the engineer decides. The AI never accepted or edited an ADR on its own; when the code drifted from one (e.g. ADR-0004 after refunds), it said so instead.
- **Confirm before building.** Seams and defaults were confirmed before the first test of each step.
- **Prove the tests.** A test that passed on its first run was not trusted until a deliberate break (mutation) made it fail.
- **No destructive commands without consent.** `pnpm db:reset` was left to the engineer.
- **Prompts are logged verbatim**, including corrections (paused during the final documentation review).

## Where the engineer had to correct or catch the AI

| What happened | How it was caught | Entry |
|---|---|---|
| The build plan had no order list, although R-18 asked for one; the AI followed the plan and missed it | Engineer asked "do we already the order list where we can ask for a refund?" | 0015 |
| The plan also missed the one E2E test that ADR-0009 promised | AI, when asked to revisit the build list | 0016 |
| The AI misread "maybe 2 scenarios" for the E2E failures and started building | Engineer stopped the install and explained: one environment, the request content decides the response | 0018 |
| The step 6 plan claimed `GET /me` already listed coupons; it didn't | AI, while writing the API test; flagged for review | 0017 |
| Race tests passed by timing, not by design | AI, by mutation checks; changed to race ten orders | 0012 |
| Raw delivery errors were exposed to customers; `/alerts` listed other customers' emails | Automated security review; fixed test-first | 0013, 0017 |
| Every seeded order had the same short reference | Browser walkthrough | 0015 |

## Example prompts

Starting the project (ai-log 0001):

```
analize the requirements propose structure (based on requirements) - and add 1st adr …
start minimal - poc, identify the gaps, leave them for me
```

Answering a grilling round (0002):

```
q2: postgress + prismic ORM to make it "as human as possible" (if possible)
q5: agree with suggestion: reserver until it's expired
```

Asking for an explanation instead of a decision (0004):

```
help me with q20 (g23) - I don't understand the use case we are trying to figure out how to solve
```

Running a slice test-first (0012): `/tdd let's proceed to next step`, then `confirm` after reviewing the proposed seams.

Catching a gap in the plan (0015):

```
so - do we already the order list where we can ask for a refund?
is it in the plan?
```

Correcting the AI mid-task (0018):

```
It's not like that. I meant you have a scenario with a happy path. The next scenario provides, or the environment, depending on the content, gives you back different responses. …
```

## What worked, what didn't

- **Worked:** grilling before building surfaced most business gaps early; confirming seams kept each slice small; mutation checks found tests that passed for the wrong reason; real-Postgres tests proved the concurrency claims that mocks couldn't.
- **Didn't:** the AI follows a plan faithfully, so anything missing from the plan was missing from the build twice. Revisiting the plan against the requirements list after each step is the fix.
