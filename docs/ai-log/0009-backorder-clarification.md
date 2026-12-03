# 0009 — Clarification: negative stock and backorders

- **Date:** 2026-12-03
- **Stage (§4):** Review, validate

## Prompts (verbatim)

```
[quoting: "stock goes below zero only when backorders are allowed"]
what exactly does it mean?
```

```
[quoting: "Otherwise I'll list it as a question for the PM."]
I guess it's another question for "PM"
```

## What the AI explained

Negative `inStock` counts units sold but not yet in stock (backorders). It is only allowed when `allowSellingWhenOutOfStock` is true. The DB CHECK constraint is a last line of defence; the application uses an atomic conditional update. The AI pointed out an unstated rule: there is no limit on backorders.

## Engineer decisions

- Don't invent a cap. Collect it, together with the other assumed business rules, in [pm-questions.md](../requirements/pm-questions.md) (PM-1..PM-7).
