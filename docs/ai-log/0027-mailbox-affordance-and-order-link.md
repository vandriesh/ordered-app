# 0027 — Mailbox: show emails can be opened; order link in emails

- **Date:** 2026-12-05
- **Stage (§4):** Review, implement

## Prompt (verbatim)

```
[screenshot: Emails — "Your order 154aa6c7 is confirmed" with a "Not delivered" badge]
where is now way to know that you have to  click on somewhere do see the email
btw - it does look it's never delivered

also order in the email - should e link to the actual order page
```

## What the AI did

- **"Never delivered":** checked the database before changing anything. Order 154aa6c7 belongs to `bounce@example.com`, the demo customer whose emails always fail (ADR-0003). Every other customer's emails were sent. Not a bug.
- **Affordance:** the summary row used `display:flex`, which hides the browser's disclosure triangle, so nothing showed it could open. Added a chevron that turns when open, an underline on hover, and indented the opened email under its subject.
- **Order link:** emails end with "View your order: <WEB_BASE_URL>/orders/<id>". `render.ts` stays pure (the URL is passed in); the notifications module builds it from `WEB_BASE_URL` (default `http://localhost:5173`, in the README settings). In the demo Mailbox, URLs in the body are links, and links to this app open in-app. Emails stored earlier keep their old text.

Checks: lint, typecheck, 146 unit/integration tests (1 new: render with link).

## Follow-up

```
right , also the content has to be link
```

Read two ways and did both: in the demo inbox, the order number inside the email text (short `154aa6c7` and the full reference) links to the order page, and the last line shows as a "View your order" link instead of a bare URL. The stored email stays plain text with the full URL, as a real plain-text email would.

```
[screenshot: an opened email showing the order id in the subject, the sentence and the reference line]
3 order id refenrences - too much - keep only in the confirmation sentence .
remove the bottom email reference and from the toggler
```

The order number now appears once per email, in the sentence ("Your order 154aa6c7 is confirmed." / "We've refunded your order 154aa6c7 in full."). Subjects became "Your order is confirmed" and "Your refund is complete", and the "Order reference" line is gone; "View your order" stays as the last line. Four tests updated.

```
also remove "View your order" link - it duplciating the prev order link
```

Removed the "View your order" line, and with it the `WEB_BASE_URL` setting and the URL plumbing that only served it. The order number in the sentence is the only link left (in the demo inbox).

```
what if on the order page: … we show the "Sending ..." spinner and below to show 2 buttons - simulate success - simulate failure ?
```

The AI advised against the buttons (the worker sends within ~1 s, so they would need a new "held for a human" state, and they would make a background job look manual, which weakens §7.3). It proposed a spinner plus a demo hint on how to trigger failures instead. Open: awaiting the engineer's choice.

```
could you mock both variants here - easier to pick up from mocs
```

The AI drew both variants as an inline mock: (A) a spinner plus a demo hint on how to trigger failures, which finishes on its own; (B) a spinner plus "Simulate success" / "Simulate failure" buttons that hold the email until clicked. Open: awaiting the engineer's choice.

## Engineer decisions

The order number appears once per email, in the sentence, and is the only link. Chose between the two mock variants in [0028](0028-delivery-log-and-two-tries.md) (option A).
