# Flows

How the main use cases run, from the browser to the database. One diagram per use case. Each arrow names the module that does the step. The components themselves are in [architecture.md](architecture.md).

**Every customer request** (`/api/me`, `/api/orders…`). The web app calls `/api/...`, and the Vite proxy strips `/api` before forwarding to orders-api. orders-api validates the body, params and query (400). It then reads `X-Customer-Email`: 400 `MISSING_CUSTOMER_EMAIL` if it's absent. It looks the customer up in catalog: 404 `CUSTOMER_NOT_FOUND` if unknown. Every query is scoped to that customer, so another customer's order looks missing (404). The diagrams start after this step.

**Sign in and shop.** Sign in is `GET /api/me` with the typed email. The app then reloads it every 5 s for the counters and loyalty coupons. The shop reads `GET /api/products`, which needs no customer.

**Status codes.** 404 for an unknown order, 409 for an error caused by the current state, 422 for a broken rule.

**Background steps** run in the worker:
- A request saves its event in the outbox, in the same transaction as the business change.
- The relay runs every 1 s and claims one due event at a time (`FOR UPDATE SKIP LOCKED`).
- It runs each handler in its own savepoint and records it as processed, so a retry skips the handlers that already ran.
- A failed event is retried with backoff and marked dead after the last attempt (2 by default).
- The expiry sweep runs every 15 s by default.

**Demo views.** `GET /api/alerts` and `GET /api/orders/{id}/delivery-log` exist only with `DEMO_STAFF_VIEWS=on`.

## Quote (cart preview)

```mermaid
sequenceDiagram
  actor B as User (browser)
  participant API as orders-api
  participant O as orders
  participant C as catalog
  participant DB as Postgres
  Note over B: after every cart or coupon change (the cart is kept in localStorage)
  B->>API: POST /api/orders/quote (items, couponCode)
  API->>O: quoteForCustomer
  O->>O: check cart shape
  alt cart shape invalid
    O-->>API: error code
    API-->>B: 422
  else
    O->>C: findProducts
    C->>DB: read prices and stock
    DB-->>C: rows
    C-->>O: products
    O->>O: stock, currency, coupon, VAT
    alt a rule is broken
      O-->>API: error code
      API-->>B: 409 or 422 with the error code
    else
      O-->>API: price breakdown
      API-->>B: 200 price breakdown (read only, not binding: Create order prices again)
    end
  end
```

## Create order

```mermaid
sequenceDiagram
  actor B as User (browser)
  participant API as orders-api
  participant O as orders
  participant C as catalog
  participant DB as Postgres
  B->>B: one order id per distinct cart (reused on a retry)
  B->>API: POST /api/orders (id, items, couponCode, optional expected)
  API->>O: createOrder
  O->>DB: order with this id already?
  DB-->>O: existing order or none
  alt id used by another customer
    O-->>API: ORDER_NOT_FOUND
    API-->>B: 404
  else same customer, different cart
    O-->>API: IDEMPOTENCY_CONFLICT
    API-->>B: 409
  else same customer, same cart (a retry)
    O-->>API: existing order
    API-->>B: 200 the existing order, totalChanged
  else new id, cart shape invalid
    O-->>API: error code
    API-->>B: 422
  else new id
    O->>C: findProducts
    C-->>O: products
    O->>O: price the cart (same rules as the quote)
    alt a rule is broken
      O-->>API: error code
      API-->>B: 409 or 422, the cart is kept
    else priced
      Note over O,DB: BEGIN
      O->>C: reserveStock, then reserveCoupon if a code
      C->>DB: conditional UPDATEs (enough stock or backorders allowed, coupon still free)
      DB-->>C: rows updated
      C-->>O: reserved or refused
      alt stock or coupon gone
        Note over O,DB: ROLLBACK, then check a duplicate request did not win
        O-->>API: OUT_OF_STOCK or COUPON_IN_USE
        API-->>B: 409, the cart is kept
      else reserved
        O->>DB: INSERT order and lines (expires in 10 min)
        DB-->>O: ok
        Note over O,DB: COMMIT
        O-->>API: order
        API->>API: totalChanged = expected given, and amount or currency differs
        API-->>B: 201 order, totalChanged
        B->>B: clear the cart, open the order page, warn if the total changed
      end
    end
  end
```

## Pay

```mermaid
sequenceDiagram
  actor B as User (browser)
  participant API as orders-api
  participant O as orders
  participant P as payments
  participant DB as Postgres
  Note over B: the order page polls GET /api/orders/{id} every 3 s while pending, Pay is shown until the deadline
  B->>B: one attempt id per click (reused on a network retry)
  B->>API: POST /api/orders/{id}/payments (attempt id, outcome succeed or fail)
  API->>O: payOrder
  O->>DB: this customer's order
  DB-->>O: order or none
  alt no such order
    O-->>API: ORDER_NOT_FOUND
    API-->>B: 404
  else order found
    O->>P: findPaymentAttempt (attempt id)
    P-->>O: attempt or none
    alt same attempt id seen before
      O-->>API: stored attempt and current order, IDEMPOTENCY_CONFLICT, or ORDER_NOT_FOUND
      API-->>B: 200 stored attempt and current order, 409, or 404 if another customer's
    else expired, or already paid
      O-->>API: ORDER_EXPIRED or ORDER_ALREADY_PAID
      API-->>B: 409, the page shows the message and reloads the order
    else payable
      Note over O,DB: BEGIN
      O->>P: recordPaymentAttempt
      P->>DB: INSERT attempt (succeeded or failed)
      DB-->>P: ok
      P-->>O: attempt
      Note over O,DB: the same request sent twice at once: the second INSERT fails, the stored attempt is returned (200)
      alt outcome is fail
        Note over O,DB: COMMIT, the order is unchanged
        O-->>API: attempt and order
        API-->>B: 201 failed attempt and current order
        B->>B: "The payment was declined", Pay stays offered until the deadline
      else outcome is succeed
        O->>DB: UPDATE to paid, only if still pending and not expired
        DB-->>O: rows updated
        alt 0 rows (a race)
          Note over O,DB: ROLLBACK, the attempt is not saved either
          O-->>API: ORDER_EXPIRED or ORDER_ALREADY_PAID (order read again)
          API-->>B: 409
        else 1 row
          O->>DB: INSERT event payment.succeeded
          DB-->>O: ok
          Note over O,DB: COMMIT
          O-->>API: attempt and order
          API-->>B: 201 attempt and order (paid)
          B->>B: "Paid and confirmed", polling stops
        end
      end
    end
  end
```

## After payment: counters and confirmation email

```mermaid
sequenceDiagram
  actor B as User (browser)
  participant API as orders-api
  participant O as orders
  participant W as worker
  participant C as catalog
  participant N as notifications
  participant DB as Postgres
  B->>API: POST /api/orders/{id}/payments (succeed)
  API->>O: payOrder
  O-->>API: paid, event payment.succeeded saved (see Pay)
  API-->>B: 201 attempt and order (does not wait for the email)
  Note over W: relay picks up payment.succeeded
  W->>C: recordOrderCompleted
  C->>DB: reserved coupon becomes used, completed + 1
  DB-->>C: new counters
  opt a threshold reached (default every 5 completed) with no coupon yet, or a revoked unused one
    C->>DB: issue a coupon (default 10%) plus event loyalty.coupon_issued, or restore the revoked one
    DB-->>C: ok
  end
  opt not flagged yet, completed + abandoned >= 4, at least half abandoned (defaults)
    C->>DB: set the risk flag, plus event customer.risk_flagged
    DB-->>C: ok
  end
  C-->>W: done
  W->>N: deliverEmail (order_confirmation)
  N->>DB: email for this order already saved (sent or dead)?
  DB-->>N: yes or no
  alt already saved
    N-->>W: nothing to do
  else delivered
    N->>DB: save email as sent
    DB-->>N: ok
    N-->>W: sent
  else delivery fails (demo: odd quantity 1st try, bounce@ always)
    N-->>W: EmailDeliveryError
    alt attempts left
      W->>DB: event retried later with backoff (catalog already done, skipped)
      DB-->>W: ok
    else last attempt (2 by default)
      W->>N: recordUndeliverableEmail
      N->>DB: save email as dead, the order stays paid
      DB-->>N: ok
      N-->>W: done
    end
  end
  loop every 1 s until the email record is in (order page)
    B->>API: GET /api/orders/{id}/emails
    API->>N: listEmailsForOrder (after the owner check)
    N-->>API: emails
    API-->>B: 200 none yet ("sending"), sent, or "We couldn't deliver this email."
  end
  B->>API: GET /api/me (every 5 s)
  API->>C: findCustomerByEmail
  C-->>API: customer
  API-->>B: 200 completed + 1 (user menu), the new coupon if one became available (cart)
```

## Expire an unpaid order

```mermaid
sequenceDiagram
  actor B as User (browser)
  participant API as orders-api
  participant O as orders
  participant W as worker
  participant C as catalog
  participant DB as Postgres
  B->>API: POST /api/orders
  API->>O: createOrder
  O-->>API: order, expiresAt = now + 10 min
  API-->>B: 201 order
  Note over B: the user never pays, the browser may be closed
  loop every 15 s by default
    W->>O: expireOverdueOrders
    Note over O,DB: one transaction
    O->>DB: UPDATE pending orders past expiresAt to expired, cancelled
    DB-->>O: expired orders
    O->>DB: INSERT one event order.expired per order
    DB-->>O: ok
    O-->>W: number expired
  end
  Note over W: relay picks up order.expired
  W->>C: releaseOrderReservation
  C->>DB: stock back, coupon reservation freed
  DB-->>C: ok
  C-->>W: done
  W->>C: recordOrderAbandoned
  C->>DB: abandoned + 1, check the risk flag
  DB-->>C: ok
  C-->>W: done
  B->>API: GET /api/orders/{id} (every 3 s while pending, if the page is open)
  API->>O: getOrder
  O-->>API: order
  API-->>B: 200 expired (Pay was already hidden at the deadline)
```

## Refund

```mermaid
sequenceDiagram
  actor B as User (browser)
  participant API as orders-api
  participant O as orders
  participant P as payments
  participant W as worker
  participant C as catalog
  participant N as notifications
  participant DB as Postgres
  Note over B: "Problem with this order?", shown while a refund is available, then confirm
  B->>API: POST /api/orders/{id}/refund
  API->>O: refundOrder
  O->>DB: this customer's order
  DB-->>O: order or none
  alt no such order
    O-->>API: ORDER_NOT_FOUND
    API-->>B: 404
  else refund already requested or done
    O-->>API: order
    API-->>B: 200 the current order
  else not paid, or past the refund window (default 14 days)
    O-->>API: ORDER_NOT_REFUNDABLE or REFUND_WINDOW_CLOSED
    API-->>B: 409, the page shows the message and reloads the order
  else refundable
    Note over O,DB: BEGIN
    O->>DB: UPDATE to refund_pending, only if still paid and within the window
    DB-->>O: rows updated
    alt 0 rows (a race)
      Note over O,DB: transaction ends, the order is read again
      O-->>API: order (already requested) or error code
      API-->>B: 200 or 409
    else 1 row
      O->>P: openRefund
      P->>DB: INSERT refund (pending, one per order)
      DB-->>P: ok
      P-->>O: ok
      O->>DB: INSERT event refund.requested
      DB-->>O: ok
      Note over O,DB: COMMIT
      O-->>API: order
      API-->>B: 202 order (refund_pending)
      Note over W: relay picks up refund.requested
      W->>P: processRefund
      alt provider fails (demo: odd quantity, 1st try)
        P-->>W: RefundProviderError
        W->>DB: retry with backoff (after the last try: event dead, order stays refund_pending)
        DB-->>W: ok
      else provider ok
        P->>DB: refund completed, if still pending
        DB-->>P: rows updated
        P-->>W: true, or false if already completed
        opt true
          W->>DB: event refund.completed
          DB-->>W: ok
        end
      end
      Note over W: only once refund.completed exists: the relay picks it up
      W->>O: markOrderRefunded
      O->>DB: UPDATE to refunded, cancelled
      DB-->>O: ok
      O-->>W: done
      W->>C: restock, recordOrderRefunded
      C->>DB: stock back (the coupon stays used), completed - 1, revoke unused loyalty coupons above the new count, check the risk flag
      DB-->>C: ok
      C-->>W: done
      W->>N: deliverEmail (refund_confirmation)
      N->>DB: save email (same retry and dead rules)
      DB-->>N: ok
      N-->>W: sent
      loop every 3 s while refund_pending
        B->>API: GET /api/orders/{id}
        API->>O: getOrder
        O-->>API: order
        API-->>B: 200 order, refund_pending until refund.completed is handled, then refunded
      end
      B->>API: GET /api/orders/{id}/emails (every 1 s until 2 email records)
      API->>N: listEmailsForOrder
      N-->>API: emails
      API-->>B: 200 confirmation and refund emails (sent or dead)
    end
  end
```

## My orders

```mermaid
sequenceDiagram
  actor B as User (browser)
  participant API as orders-api
  participant O as orders
  participant N as notifications
  participant DB as Postgres
  B->>API: GET /api/orders?limit=20 (createdFrom, cursor for the next page)
  API->>O: listOrders
  alt cursor cannot be read
    O-->>API: INVALID_CURSOR
    API-->>B: 400
  else
    O->>DB: this customer's orders, newest first, limit + 1
    DB-->>O: rows with lines
    O-->>API: orders, nextCursor
    API->>API: add availableActions, refundableUntil
    API-->>B: 200 orders, nextCursor
  end
  Note over B: refetches the loaded pages every 3 s while an order is pending or refund_pending
  B->>API: GET /api/orders/{id} (open one order)
  API->>O: getOrder
  O->>DB: order where id and customer match
  DB-->>O: order with lines, or nothing
  alt missing or another customer's
    O-->>API: null
    API-->>B: 404 ORDER_NOT_FOUND
  else found
    O-->>API: order
    API-->>B: 200 order with availableActions, refundableUntil
    opt paid, refund_pending or refunded
      B->>API: GET /api/orders/{id}/emails (the mailbox)
      API->>N: listEmailsForOrder
      N-->>API: emails
      API-->>B: 200 emails, internal errors replaced by a fixed reason
    end
  end
```
