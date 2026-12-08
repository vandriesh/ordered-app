# 0001 — Requirements analysis and repo structure

- **Date:** 2026-12-03
- **Stage (§4):** Analyse business requirements and plan development
- **Input:** assessment PDF attached to the prompt

## Prompt (verbatim)

```
here I'd like to start to work on a test assigment
[File: Fena — Full-Stack Engineering Assessment.pdf]
attached the assignment as pdf, in this directory start as monorepo/microservices
plus adr dir at top - for architecture decisions records;

analize the requirements propose structure (based on requirements) - and add 1st adr (which will have different docs based on category with index.md that will list all the adrs with short description

adr/
  index.md
packages/
 service (feature) A/
 service (feature) B/

as example

each prompt should be transcribed for Reviewer

start minimal - poc, identify the gaps, leave them for me

will /grill-me later after you finish the analize
```

## What the AI produced

- `docs/requirements/analysis.md`: requirements numbered R-01..R-26, rules implied by the data model, 38 open gaps (G-01..G-38) each with a suggested default, POC scope.
- `adr/index.md`, `adr/template.md`, category folders.
- `adr/architecture/0001-monorepo-and-deployable-units.md` (status: Proposed).
- Workspace skeleton: `packages/{web,orders-api,worker,domain,db,contracts}`, each with a README stating its responsibility. No business code yet.

## Notable AI reasoning

- I asked for "monorepo/microservices". The AI proposed splitting deployable units **by workload** (API vs background worker) instead of one service per domain, quoting §5 ("a simple solution is preferable to a complex one without clear justification"). Kept as *Proposed* until I confirm.
- It flagged that the PDF promises seed data that is not attached (G-01).

## Engineer decisions

Made in the grilling rounds that followed (0002–0007), not here. Round 1 accepted the AI's split by workload (API + worker) over one service per domain (Q1, [0002](0002-grilling-round-1.md)).
