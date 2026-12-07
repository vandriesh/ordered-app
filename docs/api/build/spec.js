/* global window */
// Content of the docs site. Plain data: app.js renders it. Add a page = add an object to PAGES.
(() => {
  const H_CUSTOMER = [["X-Customer-Email", "string", true, "Identifies the customer (ADR-0008). No auth in this assessment; production would read a verified token."]];

  const line = (productId, productName, unit, qty, pct) => {
    const net = unit * qty, disc = Math.round(net * pct / 100), vat = Math.round((net - disc) * 0.2);
    return { productId, productName, unitPriceMinor: unit, quantity: qty, netMinor: net, discountPct: pct, discountMinor: disc, vatRateBp: 2000, vatMinor: vat, grossMinor: net - disc + vat };
  };
  const lines = [line("prd_oak_desk", "Oak Desk", 24999, 1, 10), line("prd_usb_cable", "USB-C Cable", 999, 2, 10)];
  const totals = {
    currency: "GBP", couponCode: "WELCOME10", lines,
    subtotalMinor: 26997, discountTotalMinor: 2700, vatTotalMinor: 4860, totalMinor: 29157,
  };
  const ORDER = {
    id: "$orderId", deliveryCountry: "GB", orderStatus: "awaiting_payment", paymentStatus: "pending", ...totals,
    expiresAt: "2026-12-06T20:40:00.000Z", paidAt: null, refundRequestedAt: null, refundedAt: null,
    createdAt: "2026-12-06T20:30:00.000Z", availableActions: ["pay"], refundableUntil: null,
  };
  const PAID = { ...ORDER, orderStatus: "confirmed", paymentStatus: "paid", paidAt: "2026-12-06T20:32:10.000Z", availableActions: ["refund"], refundableUntil: "2026-12-20T20:32:10.000Z" };
  const REFUNDING = { ...PAID, paymentStatus: "refund_pending", refundRequestedAt: "2026-12-07T09:00:00.000Z", availableActions: [] };
  const SNAPSHOT = {
    orderId: "$orderId", customer: { id: "cus_alice", name: "Alice Turner", email: "alice@example.com" }, currency: "GBP", couponCode: "WELCOME10",
    lines: lines.map(({ productId, productName, quantity, netMinor }) => ({ productId, productName, quantity, netMinor })),
    subtotalMinor: 26997, discountTotalMinor: 2700, vatTotalMinor: 4860, totalMinor: 29157,
  };
  const STATUS = { 200: "OK", 201: "Created", 202: "Accepted", 404: "Not Found", 409: "Conflict", 422: "Unprocessable Entity" };
  const ok = (status, json) => ({ status, text: STATUS[status], json });

  const LIFECYCLE_SVG = `
<svg viewBox="0 0 920 270" role="img" aria-label="Order payment status transitions">
  <defs><marker id="lc" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--call)"/></marker></defs>
  <g font-size="13" text-anchor="middle">
    <g id="b1"><rect x="10" y="60" width="130" height="40" fill="var(--box)" stroke="var(--primary,#2f6b0a)" stroke-width="1.4"/><text x="75" y="85" fill="var(--ink)">pending</text></g>
    <rect x="270" y="60" width="130" height="40" fill="var(--box)" stroke="var(--box-line)"/><text x="335" y="85" fill="var(--ink)">paid</text>
    <rect x="530" y="60" width="150" height="40" fill="var(--box)" stroke="var(--box-line)"/><text x="605" y="85" fill="var(--ink)">refund_pending</text>
    <rect x="780" y="60" width="130" height="40" fill="var(--box)" stroke="var(--box-line)"/><text x="845" y="85" fill="var(--ink)">refunded</text>
    <rect x="10" y="190" width="130" height="40" fill="var(--box)" stroke="var(--box-line)"/><text x="75" y="215" fill="var(--ink)">expired</text>
  </g>
  <g stroke="var(--call)" stroke-width="1.6" fill="none" marker-end="url(#lc)">
    <line x1="142" y1="80" x2="268" y2="80"/><line x1="402" y1="80" x2="528" y2="80"/><line x1="682" y1="80" x2="778" y2="80"/>
    <line x1="75" y1="102" x2="75" y2="188" stroke="var(--async)"/>
  </g>
  <path d="M60 58 C60 20 90 20 90 58" stroke="var(--reply)" stroke-width="1.4" stroke-dasharray="5 4" fill="none" marker-end="url(#lc)"/>
  <g font-size="11.5" text-anchor="middle" fill="var(--call)">
    <text x="205" y="70">pay: succeed</text><text x="465" y="70">refund (≤ 14 days)</text><text x="730" y="70">provider ok</text>
    <text x="10" y="14" fill="var(--reply)" text-anchor="start">pay: fail (stays pending)</text>
    <text x="86" y="150" fill="var(--async)" text-anchor="start">10 min, worker sweep</text>
  </g>
  <g font-size="11.5" fill="var(--muted)" text-anchor="start">
    <text x="270" y="130">orderStatus: confirmed</text><text x="270" y="148">refundableUntil = paidAt + 14 days</text>
    <text x="270" y="214">expired: stock + coupon released, abandoned count +1</text>
    <text x="530" y="130">worker: refund, restock, email</text>
  </g>
</svg>`;

  window.SPEC = {
    brand: "fena",
    pages: [
      // ---------------------------------------------------------------- guides
      { id: "assessment-map", kind: "guide", group: "GUIDES", label: "assessment-map.md", title: "Section 7 at a glance",
        lead: "Each use case from the assessment, the endpoints that deliver it, and where its diagram lives. Open an endpoint in the sidebar to see the sequence and try it.",
        tabs: ["order-lifecycle", "post-orders"],
        tables: [{ title: "Use cases", cols: ["Use case", "Endpoints and events", "Behaviour"], rows: [
          ["7.1 Order creation", "GET /products · GET /me · POST /orders/quote · POST /orders", "Unknown email: 404. Quote shows discount, VAT and total. Create reserves stock and coupon in one transaction."],
          ["7.2 Order payments", "POST /orders/:id/payments · order.expired", "Simulated success or failure. After 10 minutes the worker marks the order expired, with no browser involved."],
          ["7.3 Order confirmation", "payment.succeeded · GET /orders/:id/emails", "Email is sent by the worker after the reply. Failures retry, then go to dead letter; the order stays paid."],
          ["7.4 Refunds", "POST /orders/:id/refund · refund.requested · refund.completed", "Full refund only, within 14 days. Simulated provider, stock returned, confirmation email."],
          ["7.5 Order management", "GET /orders · GET /orders/:id · availableActions", "List, detail, statuses and only the actions allowed in the current state."],
        ] }] },
      { id: "order-lifecycle", kind: "guide", group: "GUIDES", label: "order-lifecycle.flow", title: "Order lifecycle",
        lead: "Payment status moves through five states. One function, <code>decide()</code>, lists every allowed transition (ADR-0004). The API, the worker and the UI all ask it, and the database repeats the same guard in its conditional <code>UPDATE</code>, so races cannot skip a state.",
        tabs: ["assessment-map", "post-orders-id-payments", "post-orders-id-refund"], html: LIFECYCLE_SVG,
        tables: [{ title: "Order status vs payment status", cols: ["paymentStatus", "orderStatus", "availableActions"], rows: [
          ["pending", "awaiting_payment", "pay (until expiresAt)"], ["paid", "confirmed", "refund (14 days)"],
          ["expired", "cancelled", "none"], ["refund_pending", "confirmed", "none"], ["refunded", "cancelled", "none"],
        ] }] },

      // ---------------------------------------------------------------- storefront
      { id: "get-products", kind: "endpoint", group: "STOREFRONT", method: "GET", path: "/products", title: "List products",
        uc: "7.1", tabs: ["post-orders-quote", "schema-order"],
        lead: "Everything a customer can browse. Prices are net of VAT and stored in minor units, and a product may have a price in only one currency. <code>inStock</code> can be negative for products sold on backorder.",
        seqs: [{ participants: [["client", "Client"], ["api", "Orders API", true], ["catalog", "Catalog"]],
          steps: [["client", "api", "GET /products", "call"], ["api", "catalog", "list products", "call"], ["catalog", "api", "products + price lists", "reply"], ["api", "client", "200 {products}", "ok"]] }],
        sections: [],
        responses: [["200", "—", "Product list."]],
        req: { headers: {}, body: null },
        example: ok(200, { products: [{ id: "prd_oak_desk", name: "Oak Desk", shortDescription: "Solid oak writing desk, 120 × 60 cm.", category: "furniture", inStock: 12, allowSellingWhenOutOfStock: false, priceList: { gbpMinor: 24999, eurMinor: 28999 } }] }),
        src: [["app.ts", "../../packages/orders-api/src/app.ts"], ["seed-data.ts", "../../packages/db/src/seed-data.ts"]] },
      { id: "get-me", kind: "endpoint", group: "STOREFRONT", method: "GET", path: "/me", title: "Check the customer",
        uc: "7.1", tabs: ["post-orders-quote"],
        lead: "Lets the UI confirm the email before ordering and learn the customer's currency and delivery country. An unknown email is rejected here and on every order endpoint.",
        seqs: [{ participants: [["client", "Client"], ["api", "Orders API", true], ["catalog", "Catalog"]],
          steps: [["client", "api", "GET /me", "call"], ["api", "catalog", "find customer by email", "call"], ["catalog", "api", "customer", "reply"], ["api", "client", "200 {customer}", "ok"]] }],
        sections: [{ title: "Headers", rows: H_CUSTOMER }],
        responses: [["200", "—", "Customer found."], ["400", "MISSING_CUSTOMER_EMAIL", "No header."], ["404", "CUSTOMER_NOT_FOUND", "No customer with this email."]],
        req: { headers: { "X-Customer-Email": "alice@example.com" }, body: null },
        example: ok(200, { customer: { name: "Alice Turner", email: "alice@example.com", deliveryCountry: "GB", orderCurrency: "GBP", completedOrdersCount: 5, abandonedOrdersCount: 3, loyaltyCoupons: [{ code: "LOYALTY5", discountPercentage: 10 }] } }),
        src: [["customer-scope.ts", "../../packages/orders-api/src/customer-scope.ts"], ["ADR-0008", "../../adr/architecture/0008-customer-scoping-without-auth.md"]] },

      // ---------------------------------------------------------------- orders
      { id: "post-orders-quote", kind: "endpoint", group: "ORDERS", method: "POST", path: "/orders/quote", title: "Preview an order",
        uc: "7.1", tabs: ["post-orders", "schema-order"],
        lead: "Prices a cart without holding anything: products, quantities, the coupon discount, VAT for the delivery country and the total payable. Stock and coupons stay available.",
        seqs: [{ participants: [["client", "Client"], ["api", "Orders API", true], ["catalog", "Catalog"]],
          steps: [["client", "api", "POST /orders/quote", "call"], ["api", "catalog", "customer · prices · coupon", "call"], ["catalog", "api", "currency, prices, eligible coupon", "reply"], ["api", "client", "200 {quote}", "ok"]] }],
        sections: [{ title: "Headers", rows: H_CUSTOMER }, { title: "Body parameters", rows: [
          ["items", "LineItem[]", true, "Lines of <code>{productId, quantity}</code>. Quantity 1–99, at most 50 lines, no duplicate products."],
          ["couponCode", "string", false, "A coupon the customer owns. It discounts only lines in its category; <code>null</code> category means every line."]] }],
        responses: [["200", "—", "Quote returned."], ["404", "CUSTOMER_NOT_FOUND", "Unknown email."], ["422", "EMPTY_CART · INVALID_QUANTITY · UNKNOWN_PRODUCT · DUPLICATE_PRODUCT · TOO_MANY_LINES · NO_COMMON_CURRENCY · COUPON_NOT_FOUND · COUPON_EXPIRED · COUPON_NOT_APPLICABLE", "A business rule is broken."]],
        req: { headers: { "X-Customer-Email": "alice@example.com" }, body: { items: [{ productId: "prd_oak_desk", quantity: 1 }, { productId: "prd_usb_cable", quantity: 2 }], couponCode: "WELCOME10" } },
        example: ok(200, { quote: { ...totals, currencyNotice: null } }),
        src: [["quote.ts", "../../packages/orders/src/service/quote.ts"], ["ADR-0007", "../../adr/domain/0007-pricing-vat-and-rounding.md"], ["ADR-0005", "../../adr/domain/0005-order-currency-selection.md"]] },
      { id: "post-orders", kind: "endpoint", group: "ORDERS", method: "POST", path: "/orders", title: "Create an order",
        uc: "7.1", tabs: ["order-lifecycle", "schema-order"],
        lead: "Creates an order in <code>pending</code> payment status. Prices are read from the catalogue, never sent by the client. Retries are safe: the client generates the order <code>id</code>, so sending it twice returns the first order (200).",
        seqs: [{ participants: [["client", "Client"], ["api", "Orders API", true], ["catalog", "Catalog"], ["pg", "PostgreSQL"]],
          steps: [["client", "api", "POST /orders {id, items, couponCode}", "call"], ["api", "catalog", "customer · prices · coupon", "call"], ["catalog", "api", "quote", "reply"], ["api", "catalog", "reserve stock + coupon", "call"], ["catalog", "pg", "UPDATE … WHERE stock ≥ qty", "call"], ["api", "pg", "INSERT order + lines, expiresAt = +10 min", "call"], ["pg", "api", "COMMIT", "reply"], ["api", "client", "201 Created {order, totalChanged}", "ok"]],
          cap: "Stock, coupon and order are written in one transaction, so a failed reservation leaves nothing behind. The price is calculated again on create; <code>totalChanged</code> tells the client if it differs from the preview it showed." }],
        sections: [{ title: "Headers", rows: H_CUSTOMER }, { title: "Body parameters", rows: [
          ["id", "uuid", true, "Client-generated order ID. Reuse it when retrying the same submission."],
          ["items", "LineItem[]", true, "Same as the quote."], ["couponCode", "string", false, "One coupon per order; single use."],
          ["expected", "{totalMinor, currency}", false, "The total the customer saw. A difference sets <code>totalChanged</code>."]] }],
        responses: [["201", "—", "Order created."], ["200", "—", "Same <code>id</code> replayed; the original order is returned."], ["404", "CUSTOMER_NOT_FOUND", "Unknown email."], ["409", "OUT_OF_STOCK · COUPON_IN_USE · IDEMPOTENCY_CONFLICT", "Someone else got the last item or the coupon first, or the id belongs to a different cart."], ["422", "EMPTY_CART · INVALID_QUANTITY · UNKNOWN_PRODUCT · NO_COMMON_CURRENCY · COUPON_*", "A business rule is broken."]],
        req: { headers: { "X-Customer-Email": "alice@example.com" }, body: { id: "$uuid", items: [{ productId: "prd_oak_desk", quantity: 1 }, { productId: "prd_usb_cable", quantity: 2 }], couponCode: "WELCOME10", expected: { totalMinor: 29157, currency: "GBP" } }, remember: "orderId" },
        example: ok(201, { order: ORDER, totalChanged: false }),
        src: [["orders.ts", "../../packages/orders/src/service/orders.ts"], ["ADR-0006", "../../adr/architecture/0006-idempotent-writes.md"], ["ADR-0011", "../../adr/domain/0011-cart-rules-and-price-preview.md"]] },
      { id: "get-orders", kind: "endpoint", group: "ORDERS", method: "GET", path: "/orders", title: "List orders",
        uc: "7.5", tabs: ["get-orders-id", "schema-order"],
        lead: "The customer's previous orders, newest first, in pages. Each order carries <code>orderStatus</code>, <code>paymentStatus</code> and <code>availableActions</code>. A customer never sees another customer's orders.",
        seqs: [{ participants: [["client", "Client"], ["api", "Orders API", true], ["pg", "PostgreSQL"]],
          steps: [["client", "api", "GET /orders?limit=20", "call"], ["api", "pg", "WHERE customerId ORDER BY createdAt DESC", "call"], ["pg", "api", "rows + cursor", "reply"], ["api", "client", "200 {orders, nextCursor}", "ok"]] }],
        sections: [{ title: "Headers", rows: H_CUSTOMER }, { title: "Query parameters", rows: [
          ["limit", "integer", false, "1–100, default 20."], ["cursor", "string", false, "<code>nextCursor</code> from the previous page."], ["createdFrom", "datetime", false, "Only orders created at or after this time."]] }],
        responses: [["200", "—", "A page of orders."], ["400", "FST_ERR_VALIDATION", "Bad query value."], ["404", "CUSTOMER_NOT_FOUND", "Unknown email."]],
        req: { headers: { "X-Customer-Email": "alice@example.com" }, body: null, query: "?limit=5" },
        example: ok(200, { orders: [PAID], nextCursor: null }),
        src: [["list.ts", "../../packages/orders/src/service/list.ts"]] },
      { id: "get-orders-id", kind: "endpoint", group: "ORDERS", method: "GET", path: "/orders/:id", title: "Get an order",
        uc: "7.5", tabs: ["order-lifecycle", "schema-order"],
        lead: "One order with its lines, totals, statuses and <code>availableActions</code>. The web app polls this every few seconds while an order is pending or refunding.",
        seqs: [{ participants: [["client", "Client"], ["api", "Orders API", true], ["pg", "PostgreSQL"]],
          steps: [["client", "api", "GET /orders/:id", "call"], ["api", "pg", "WHERE id AND customerId", "call"], ["pg", "api", "order + lines", "reply"], ["api", "client", "200 {order}", "ok"]] }],
        sections: [{ title: "Headers", rows: H_CUSTOMER }, { title: "Path parameters", rows: [["id", "uuid", true, "Order ID."]] }],
        responses: [["200", "—", "Order found."], ["404", "ORDER_NOT_FOUND", "No such order for this customer."]],
        req: { headers: { "X-Customer-Email": "alice@example.com" }, body: null, useOrderId: true },
        example: ok(200, { order: ORDER }),
        src: [["orders.ts", "../../packages/orders/src/service/orders.ts"]] },
      { id: "post-orders-id-refund", kind: "endpoint", group: "ORDERS", method: "POST", path: "/orders/:id/refund", title: "Request a refund",
        uc: "7.4", tabs: ["order-lifecycle", "refund-requested"],
        lead: "Asks for a full refund of a paid order, within 14 days of payment. The request is recorded and answered with <code>202</code>; the worker completes it in the background. Asking again returns the current state.",
        seqs: [{ participants: [["client", "Client"], ["api", "Orders API", true], ["pg", "PostgreSQL"], ["worker", "Worker"], ["pay", "Payments"]],
          steps: [["client", "api", "POST /orders/:id/refund", "call"], ["api", "pg", "UPDATE order → refund_pending (paid, ≤ 14 d)", "call"], ["api", "pg", "INSERT refund + event refund.requested", "call"], ["pg", "api", "COMMIT", "reply"], ["api", "client", "202 Accepted {order: refund_pending}", "ok"], ["worker", "pg", "claim refund.requested", "async"], ["worker", "pay", "process refund (simulated, retried)", "async"], ["pay", "worker", "refunded", "reply"], ["worker", "pg", "refund.completed → refunded + restock", "async"]] }],
        sections: [{ title: "Headers", rows: H_CUSTOMER }, { title: "Path parameters", rows: [["id", "uuid", true, "Order ID."]] }],
        responses: [["202", "—", "Refund recorded, processing in the background."], ["200", "—", "Already requested or refunded; current order returned."], ["404", "ORDER_NOT_FOUND", "No such order for this customer."], ["409", "ORDER_NOT_REFUNDABLE · REFUND_WINDOW_CLOSED", "Order is not paid, or 14 days have passed."]],
        req: { headers: { "X-Customer-Email": "alice@example.com" }, body: null, useOrderId: true },
        example: ok(202, { order: REFUNDING }),
        src: [["refund.ts", "../../packages/orders/src/service/refund.ts"], ["handlers.ts", "../../packages/worker/src/handlers.ts"]] },
      { id: "get-orders-id-emails", kind: "endpoint", group: "ORDERS", method: "GET", path: "/orders/:id/emails", title: "Read order emails",
        uc: "7.3", tabs: ["payment-succeeded"],
        lead: "The simulated mailbox for one order: every email the system has sent, is retrying, or gave up on. A <code>dead</code> email did not affect the order or its payment.",
        seqs: [{ participants: [["client", "Client"], ["api", "Orders API", true], ["pg", "PostgreSQL"]],
          steps: [["client", "api", "GET /orders/:id/emails", "call"], ["api", "pg", "emails WHERE orderId", "call"], ["pg", "api", "rows", "reply"], ["api", "client", "200 {emails}", "ok"]] }],
        sections: [{ title: "Headers", rows: H_CUSTOMER }, { title: "Path parameters", rows: [["id", "uuid", true, "Order ID."]] }],
        responses: [["200", "—", "Emails for the order."], ["404", "ORDER_NOT_FOUND", "No such order for this customer."]],
        req: { headers: { "X-Customer-Email": "alice@example.com" }, body: null, useOrderId: true },
        example: ok(200, { emails: [{ id: "em_01", kind: "order_confirmation", to: "alice@example.com", subject: "Your order is confirmed", body: "Hi Alice, thanks for your order…", status: "sent", attempts: 1, failureReason: null, sentAt: "2026-12-06T20:32:11.000Z", createdAt: "2026-12-06T20:32:10.000Z" }] }),
        src: [["render.ts", "../../packages/notifications/src/render.ts"], ["ADR-0003", "../../adr/infrastructure/0003-outbox-and-expiry-sweep.md"]] },

      // ---------------------------------------------------------------- payments
      { id: "post-orders-id-payments", kind: "endpoint", group: "PAYMENTS", method: "POST", path: "/orders/:id/payments", title: "Simulate a payment",
        uc: "7.2", tabs: ["order-lifecycle", "payment-succeeded", "order-expired"],
        lead: "Records a simulated payment attempt. Payment is refused once <code>expiresAt</code> (10 minutes after creation) has passed. A background sweep also marks unpaid orders <code>expired</code>, even when nobody has the app open.",
        seqs: [
          { title: "Sequence · successful payment", legend: "solid = call · dashed = reply · orange = background",
            participants: [["client", "Client"], ["api", "Orders API", true], ["pg", "PostgreSQL"], ["worker", "Worker"], ["email", "Email"]],
            steps: [["client", "api", "POST /orders/:id/payments", "call"], ["api", "pg", "read order · expiresAt > now?", "call"], ["api", "pg", "UPDATE order → paid (still pending)", "call"], ["api", "pg", "INSERT event payment.succeeded", "call"], ["pg", "api", "COMMIT", "reply"], ["api", "client", "201 Created {attempt, order: paid}", "ok"], ["worker", "pg", "claim event (SKIP LOCKED)", "async"], ["pg", "worker", "payment.succeeded", "reply"], ["worker", "email", "order confirmation (retries)", "async"]],
            cap: "The order update and the event are written in one transaction, so the reply never waits for email. If the expiry sweep or another payment got there first, the update matches no rows and the whole attempt rolls back." },
          { title: "Sequence · declined payment", participants: [["client", "Client"], ["api", "Orders API", true], ["pg", "PostgreSQL"]],
            steps: [["client", "api", "POST …/payments {outcome: fail}", "call"], ["api", "pg", "INSERT attempt (failed)", "call"], ["pg", "api", "COMMIT", "reply"], ["api", "client", "201 Created {attempt: failed, order: pending}", "ok"]],
            cap: "A declined attempt changes nothing on the order; the customer can try again until the window closes." },
          { title: "Sequence · too late", participants: [["worker", "Worker"], ["pg", "PostgreSQL"], ["api", "Orders API", true], ["client", "Client"]],
            steps: [["worker", "pg", "every ~15 s: pending past expiresAt → expired", "async"], ["worker", "pg", "INSERT event order.expired", "async"], ["client", "api", "POST …/payments", "call"], ["api", "client", "409 ORDER_EXPIRED", "err"]],
            cap: "The stored status becomes <code>expired</code> on the next sweep, at most a little over 15 s after the deadline. Payment is refused exactly at the deadline either way." }],
        sections: [{ title: "Headers", rows: H_CUSTOMER }, { title: "Path parameters", rows: [["id", "uuid", true, "Order ID."]] }, { title: "Body parameters", rows: [
          ["id", "uuid", true, "Client-generated attempt ID. The same ID with the same outcome is a retry and returns the original attempt."],
          ["outcome", "\"succeed\" | \"fail\"", true, "Which result to simulate."]] }],
        responses: [["201", "—", "Attempt recorded."], ["200", "—", "Same attempt <code>id</code> replayed."], ["404", "ORDER_NOT_FOUND", "No such order for this customer."], ["409", "ORDER_EXPIRED · ORDER_ALREADY_PAID · IDEMPOTENCY_CONFLICT", "The window closed, the order is already paid, or the attempt ID was used for something else."], ["422", "ORDER_NOT_PAYABLE", "The order cannot take payment in its state."]],
        req: { headers: { "X-Customer-Email": "alice@example.com" }, body: { id: "$uuid", outcome: "succeed" }, useOrderId: true },
        example: ok(201, { attempt: { id: "$uuid", orderId: "$orderId", outcome: "succeeded", amountMinor: 29157, currency: "GBP", createdAt: "2026-12-06T20:32:10.000Z" }, order: PAID }),
        src: [["pay.ts", "../../packages/orders/src/service/pay.ts"], ["expire.ts", "../../packages/orders/src/service/expire.ts"], ["ADR-0004", "../../adr/domain/0004-order-and-payment-state-machine.md"]] },

      // ---------------------------------------------------------------- events
      { id: "payment-succeeded", kind: "event", group: "EVENTS", path: "payment.succeeded", title: "Payment succeeded",
        uc: "7.3", tabs: ["post-orders-id-payments", "get-orders-id-emails"],
        lead: "Written to the outbox in the same transaction that marks the order paid. The worker claims it and runs two handlers: update the customer's counters, and send the confirmation email. An email that keeps failing is retried with backoff and then kept as <code>dead</code>. The order and payment stay as they are.",
        seqs: [{ participants: [["api", "Orders API", true], ["pg", "PostgreSQL"], ["worker", "Worker"], ["catalog", "Catalog"], ["email", "Email"]],
          steps: [["api", "pg", "INSERT event (same transaction as paid)", "call"], ["worker", "pg", "claim (SKIP LOCKED)", "async"], ["worker", "catalog", "recordOrderCompleted", "async"], ["worker", "email", "send confirmation", "async"], ["email", "worker", "bounce → retry, then dead", "err"]] }],
        handlers: [["catalog.recordOrderCompleted", "Counts the order as completed; may issue a loyalty coupon."], ["notifications.sendOrderConfirmation", "Renders and sends the confirmation; retried, then dead-lettered."]],
        panel: { title: "PAYLOAD", json: { ...SNAPSHOT, paidAt: "2026-12-06T20:32:10.000Z" } },
        src: [["pay.ts", "../../packages/orders/src/service/pay.ts"], ["handlers.ts", "../../packages/worker/src/handlers.ts"], ["relay.ts", "../../packages/worker/src/relay.ts"]] },
      { id: "order-expired", kind: "event", group: "EVENTS", path: "order.expired", title: "Order expired",
        uc: "7.2", tabs: ["post-orders-id-payments", "order-lifecycle"],
        lead: "Written by the worker's expiry sweep when an unpaid order passes its 10 minutes. Handlers give back what the order held. Two workers sweeping at once cannot expire or release anything twice.",
        seqs: [{ participants: [["worker", "Worker", true], ["pg", "PostgreSQL"], ["catalog", "Catalog"]],
          steps: [["worker", "pg", "UPDATE pending past expiresAt → expired", "async"], ["worker", "pg", "INSERT event order.expired", "async"], ["pg", "worker", "COMMIT", "reply"], ["worker", "catalog", "release stock + coupon", "async"], ["worker", "catalog", "count abandoned order", "async"]] }],
        handlers: [["catalog.releaseOrderReservation", "Returns reserved stock and frees the coupon."], ["catalog.recordOrderAbandoned", "Adds to the customer's abandoned count; may set the risk flag."]],
        panel: { title: "PAYLOAD", json: { orderId: "$orderId", customerId: "cus_alice", couponCode: "WELCOME10", items: [{ productId: "prd_oak_desk", quantity: 1 }, { productId: "prd_usb_cable", quantity: 2 }] } },
        src: [["expire.ts", "../../packages/orders/src/service/expire.ts"], ["expiry.ts", "../../packages/worker/src/expiry.ts"]] },
      { id: "refund-requested", kind: "event", group: "EVENTS", path: "refund.requested", title: "Refund requested",
        uc: "7.4", tabs: ["post-orders-id-refund", "refund-completed"],
        lead: "Written when the customer asks for a refund. The payments module processes it (simulated, with retries) and then publishes <code>refund.completed</code>.",
        seqs: [{ participants: [["api", "Orders API", true], ["pg", "PostgreSQL"], ["worker", "Worker"], ["pay", "Payments"]],
          steps: [["api", "pg", "INSERT event (same transaction as refund_pending)", "call"], ["worker", "pg", "claim (SKIP LOCKED)", "async"], ["worker", "pay", "processRefund", "async"], ["pay", "worker", "refunded", "reply"], ["worker", "pg", "INSERT event refund.completed", "async"]] }],
        handlers: [["payments.processRefund", "Simulated provider call; failures retry."]],
        panel: { title: "PAYLOAD", json: SNAPSHOT }, src: [["refund.ts", "../../packages/orders/src/service/refund.ts"]] },
      { id: "refund-completed", kind: "event", group: "EVENTS", path: "refund.completed", title: "Refund completed",
        uc: "7.4", tabs: ["refund-requested", "post-orders-id-refund"],
        lead: "Published once the money is back. Orders, catalog and notifications each react in their own handler, so one failing does not block the rest.",
        seqs: [{ participants: [["worker", "Worker", true], ["orders", "Orders"], ["catalog", "Catalog"], ["email", "Email"]],
          steps: [["worker", "orders", "markOrderRefunded", "async"], ["worker", "catalog", "restock", "async"], ["worker", "catalog", "recordOrderRefunded", "async"], ["worker", "email", "refund confirmation", "async"]] }],
        handlers: [["orders.markRefunded", "paymentStatus → refunded."], ["catalog.restock", "Returns the stock."], ["catalog.recordOrderRefunded", "Updates counters. The coupon is not given back."], ["notifications.refund_confirmation", "Confirmation email."]],
        panel: { title: "PAYLOAD", json: { ...SNAPSHOT, refundedAt: "2026-12-07T09:00:03.000Z" } }, src: [["handlers.ts", "../../packages/worker/src/handlers.ts"]] },

      // ---------------------------------------------------------------- schemas
      { id: "schema-order", kind: "schema", group: "SCHEMAS", label: "Order", title: "Order",
        lead: "The order as returned by the API. Money is in integer minor units (pence or cents); VAT is added on top of the net price and rounded per line (ADR-0007). Prices and VAT rate are saved on the order, so later catalogue changes do not alter it.",
        tabs: ["post-orders", "get-orders-id"],
        sections: [{ title: "Fields", rows: [
          ["id", "uuid", false, "Chosen by the client."], ["orderStatus", "awaiting_payment | confirmed | cancelled", false, "Where the order is in its life."],
          ["paymentStatus", "pending | paid | expired | refund_pending | refunded", false, "Where the payment is."],
          ["currency", "GBP | EUR", false, "The currency every line was priced in."], ["deliveryCountry", "GB | IE", false, "Sets VAT: 20% for GB, 23% for IE."],
          ["lines", "Line[]", false, "Product, unit price, quantity, discount, VAT rate and amounts."],
          ["subtotalMinor · discountTotalMinor · vatTotalMinor · totalMinor", "integer", false, "Totals; <code>totalMinor</code> is what the customer pays."],
          ["expiresAt", "datetime", false, "Creation time + 10 minutes. Payment is refused after this."],
          ["availableActions", "(\"pay\" | \"refund\")[]", false, "What the customer can do now. The UI shows only these."],
          ["refundableUntil", "datetime | null", false, "End of the 14-day refund window; null if never paid."]] }],
        panel: { title: "EXAMPLE", json: PAID } },
      { id: "schema-error", kind: "schema", group: "SCHEMAS", label: "Error", title: "Error",
        lead: "Every business error has the same shape. The <code>code</code> is stable and safe to branch on; the <code>message</code> is for people. Conflicts caused by someone else getting there first are <code>409</code>; broken rules are <code>422</code>.",
        tabs: ["post-orders"],
        sections: [{ title: "Fields", rows: [["error.code", "string", false, "Stable machine-readable code."], ["error.message", "string", false, "Human-readable explanation."], ["error.productId", "string", false, "Present for stock errors."]] }],
        panel: { title: "EXAMPLE", json: { error: { code: "OUT_OF_STOCK", message: "Ergonomic Chair is out of stock", productId: "prd_ergo_chair" } } } },
    ],
  };
})();
