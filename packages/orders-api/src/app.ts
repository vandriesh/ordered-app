import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from "fastify-type-provider-zod";
import { listHandlerRunsForOrder, type PrismaClient } from "@fena/db";
import { findCustomerContacts, listProducts, listRiskAlerts } from "@fena/catalog";
import { listEmailsForOrder } from "@fena/notifications";
import { CreateOrderRequest, ListOrdersQuery, OrderIdParams, PayRequest, QuoteRequest } from "@fena/contracts";
import { availableActions, cancelOrder, createOrder, DEFAULT_POLICY, PAYMENT_SUCCEEDED, type Policy, getOrder, listFailedRefunds, listOrders, payOrder, quoteForCustomer, refundableUntil, refundOrder, type OrderView } from "@fena/orders";
import { customerScope } from "./customer-scope";

/** Errors caused by the current state (someone else got there first) are 409; broken rules are 422. */
const CONFLICT_CODES = new Set(["OUT_OF_STOCK", "COUPON_IN_USE", "IDEMPOTENCY_CONFLICT", "ORDER_EXPIRED", "ORDER_ALREADY_PAID", "ORDER_CANCELLED", "ORDER_NOT_CANCELLABLE", "ORDER_NOT_REFUNDABLE", "REFUND_WINDOW_CLOSED"]);
const errorStatus = (code: string) => (code === "ORDER_NOT_FOUND" ? 404 : CONFLICT_CODES.has(code) ? 409 : 422);

export interface AppDeps {
  db: PrismaClient;
  /** Injected so tests can move time past the payment window (ADR-0004). */
  now?: () => Date;
  /** Business settings (refund window, G-29). */
  policy?: Policy;
  /** Demo-only staff views (GET /alerts, the delivery log). Off unless switched on: they show other customers' emails and raw errors. */
  demoStaffViews?: boolean;
}

/**
 * Builds the stateless HTTP app (ADR-0001). No listening here, so tests drive it with app.inject().
 * All state lives in Postgres; any number of copies can run behind a load balancer.
 */
export function buildApp({ db, now = () => new Date(), policy = DEFAULT_POLICY, demoStaffViews = false }: AppDeps, opts: { logger?: boolean } = {}): FastifyInstance {
  const app = Fastify({ logger: opts.logger ?? false }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // An unexpected error (e.g. Postgres down) must not reach the client: Prisma's messages carry SQL,
  // hosts and file paths. The detail goes to the log; the client gets a plain 500. Client errors (4xx,
  // e.g. a body that fails validation) are rethrown to Fastify's default handler, which explains them.
  app.setErrorHandler((error: { statusCode?: number }, request, reply) => {
    if (error.statusCode !== undefined && error.statusCode < 500) throw error;
    request.log.error({ err: error }, "unexpected error");
    return reply.code(500).send({ error: { code: "INTERNAL", message: "Something went wrong. Please try again." } });
  });

  // Readiness probe: fails when the DB is unreachable, so a load balancer stops routing here.
  app.get("/health", async () => {
    await db.$queryRaw`SELECT 1`;
    return { status: "ok" };
  });

  /** Every order response carries what the customer can do with it right now and the refund deadline (ADR-0004, R-18). */
  const present = (order: OrderView) => ({
    ...order,
    availableActions: availableActions(order, now(), policy),
    refundableUntil: refundableUntil(order, policy),
  });

  app.get("/products", async () => ({ products: await listProducts(db) }));

  // Demo back-office view (ADR-0010), outside the customer scope. With no auth (G-17) anyone could
  // list flagged customers, so it only exists when switched on (DEMO_STAFF_VIEWS=on, set by `pnpm dev`).
  // Production: behind staff authentication.
  // Also lists refunds the worker gave up on: they stay "refund_pending" until a person checks the provider.
  if (demoStaffViews) {
    app.get("/alerts", async () => {
      const failed = await listFailedRefunds(db);
      const contacts = await findCustomerContacts(db, failed.map((r) => r.customerId));
      return {
        alerts: await listRiskAlerts(db),
        failedRefunds: failed.map(({ customerId, ...r }) => ({
          ...r, customerName: contacts.get(customerId)?.name ?? "", customerEmail: contacts.get(customerId)?.email ?? "",
        })),
      };
    });
  }

  // Everything under /orders is scoped to the calling customer (ADR-0008).
  app.register(async (orders) => {
    orders.addHook("preHandler", customerScope(db));

    const routes = orders.withTypeProvider<ZodTypeProvider>();

    // Lets the UI check the email and learn the preferred currency. Seed coupons are not listed (entered
    // by code); earned loyalty coupons are, since nothing else tells the customer about them (ADR-0010).
    routes.get("/me", async (request) => {
      const { name, email, deliveryCountry, orderCurrency, completedOrdersCount, abandonedOrdersCount, coupons } = request.customer;
      const loyaltyCoupons = coupons
        .filter((c) => c.source === "loyalty" && !c.expired && !c.inUse)
        .map(({ code, discountPercentage }) => ({ code, discountPercentage }));
      return { customer: { name, email, deliveryCountry, orderCurrency, completedOrdersCount, abandonedOrdersCount, loyaltyCoupons } };
    });

    routes.get("/orders", { schema: { querystring: ListOrdersQuery } }, async (request, reply) => {
      const { createdFrom, cursor, limit } = request.query;
      const result = await listOrders(db, request.customer, { createdFrom: createdFrom ? new Date(createdFrom) : undefined, cursor, limit });
      return result.ok
        ? { orders: result.orders.map(present), nextCursor: result.nextCursor }
        : reply.code(400).send({ error: result.error });
    });

    routes.post("/orders/quote", { schema: { body: QuoteRequest } }, async (request, reply) => {
      const result = await quoteForCustomer(db, request.customer, request.body);
      return result.ok ? { quote: result.quote } : reply.code(errorStatus(result.error.code)).send({ error: result.error });
    });

    routes.post("/orders", { schema: { body: CreateOrderRequest } }, async (request, reply) => {
      const result = await createOrder(db, request.customer, request.body, now());
      if (!result.ok) return reply.code(errorStatus(result.error.code)).send({ error: result.error });
      // ADR-0011: the order is always priced from scratch; tell the client if that differs from the preview it showed.
      const { expected } = request.body;
      const totalChanged = !!expected && (expected.totalMinor !== result.order.totalMinor || expected.currency !== result.order.currency);
      return reply.code(result.replayed ? 200 : 201).send({ order: present(result.order), totalChanged });
    });

    // The demo failure trigger (the Dev button, ADR-0003) exists only in the demo: elsewhere asking for it is a 400.
    const demoOnly = { error: { code: "DEMO_ONLY", message: "Simulated failures are only available in the demo" } };

    routes.post("/orders/:id/payments", { schema: { params: OrderIdParams, body: PayRequest } }, async (request, reply) => {
      if (request.body.simulate && !demoStaffViews) return reply.code(400).send(demoOnly);
      const result = await payOrder(db, request.customer, request.params.id, request.body, now());
      return result.ok
        ? reply.code(result.replayed ? 200 : 201).send({ attempt: result.attempt, order: present(result.order) })
        : reply.code(errorStatus(result.error.code)).send({ error: result.error });
    });

    // G-24: cancel an unpaid order. 200 with the cancelled order, also when it was already cancelled (ADR-0006).
    // The stock and the coupon are released by the worker a moment later (order.cancelled).
    routes.post("/orders/:id/cancel", { schema: { params: OrderIdParams } }, async (request, reply) => {
      const result = await cancelOrder(db, request.customer, request.params.id, now());
      return result.ok ? { order: present(result.order) } : reply.code(errorStatus(result.error.code)).send({ error: result.error });
    });

    // 202: the refund is accepted and runs in the background (ADR-0004); 200 when it was already requested.
    routes.post("/orders/:id/refund", { schema: { params: OrderIdParams } }, async (request, reply) => {
      const result = await refundOrder(db, request.customer, request.params.id, now(), policy);
      return result.ok
        ? reply.code(result.replayed ? 200 : 202).send({ order: present(result.order) })
        : reply.code(errorStatus(result.error.code)).send({ error: result.error });
    });

    // The demo Mailbox for one order: what was sent, and whether delivery is still being retried or failed.
    routes.get("/orders/:id/emails", { schema: { params: OrderIdParams } }, async (request, reply) => {
      const order = await getOrder(db, request.customer, request.params.id);
      if (!order) return reply.code(404).send({ error: { code: "ORDER_NOT_FOUND", message: "Order not found" } });
      // lastError can hold internal details (stack messages, hosts): operators read it in the outbox,
      // customers get a fixed reason (security review, step 4).
      const emails = await listEmailsForOrder(db, order.id);
      return {
        emails: emails.map(({ lastError: _, ...email }) => ({
          ...email,
          failureReason: email.status === "dead" ? "We couldn't deliver this email." : null,
        })),
      };
    });

    // Demo delivery log (DEMO_STAFF_VIEWS): every email send try with its raw error, so a reviewer can watch
    // the retries happen. Raw errors are operator data, so it only exists in the demo (production: tracing).
    if (demoStaffViews) {
      routes.get("/orders/:id/delivery-log", { schema: { params: OrderIdParams } }, async (request, reply) => {
        const order = await getOrder(db, request.customer, request.params.id);
        if (!order) return reply.code(404).send({ error: { code: "ORDER_NOT_FOUND", message: "Order not found" } });
        const runs = await listHandlerRunsForOrder(db, order.id, "notifications.");
        return {
          tries: runs.map((r) => ({
            kind: r.eventType === PAYMENT_SUCCEEDED ? "order_confirmation" : "refund_confirmation",
            eventType: r.eventType, attempt: r.attempt, outcome: r.outcome, error: r.error,
            retryAt: r.retryAt?.toISOString() ?? null, gaveUp: r.gaveUp, at: r.at.toISOString(),
          })),
        };
      });
    }

    routes.get("/orders/:id", { schema: { params: OrderIdParams } }, async (request, reply) => {
      const order = await getOrder(db, request.customer, request.params.id);
      return order ? { order: present(order) } : reply.code(404).send({ error: { code: "ORDER_NOT_FOUND", message: "Order not found" } });
    });
  });

  return app;
}
