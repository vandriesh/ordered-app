/**
 * Transactional outbox (ADR-0003), owned by @fena/db because every module writes to it.
 * Modules call enqueueEvent() inside their business transaction: if the write commits, the event exists.
 * The worker's relay claims events with claimNextEvent() and dispatches them to module handlers.
 */
import type { Prisma } from "./generated/prisma/client";

type Tx = Prisma.TransactionClient;

export interface OutboxEventView {
  id: string;
  type: string;
  payload: unknown;
  attempts: number;
}

export async function enqueueEvent(tx: Tx, type: string, payload: Prisma.InputJsonValue, now: Date): Promise<void> {
  await tx.outboxEvent.create({ data: { type, payload, createdAt: now, nextRunAt: now } });
}

/**
 * Locks the next due event for the rest of the caller's transaction. SKIP LOCKED: a second worker
 * skips rows the first one holds instead of waiting, so each event is handled by one worker at a time.
 */
export async function claimNextEvent(tx: Tx, now: Date): Promise<OutboxEventView | null> {
  const rows = await tx.$queryRaw<OutboxEventView[]>`
    SELECT id, type, payload, attempts FROM "infra"."OutboxEvent"
    WHERE status = 'pending' AND "nextRunAt" <= ${now}
    ORDER BY "nextRunAt"
    LIMIT 1
    FOR UPDATE SKIP LOCKED`;
  return rows[0] ?? null;
}

export async function markEventDone(tx: Tx, id: string, now: Date): Promise<void> {
  await tx.outboxEvent.update({ where: { id }, data: { status: "done", processedAt: now } });
}

/** After a failed try: schedule the next one, or give up ("dead") once maxAttempts is reached. Kept for inspection and replay. */
export async function recordEventFailure(
  tx: Tx,
  id: string,
  failure: { attempts: number; maxAttempts: number; nextRunAt: Date; error: string },
): Promise<void> {
  await tx.outboxEvent.update({
    where: { id },
    data: {
      attempts: failure.attempts,
      status: failure.attempts >= failure.maxAttempts ? "dead" : "pending",
      nextRunAt: failure.nextRunAt,
      lastError: failure.error.slice(0, 2000),
    },
  });
}

/** Events the relay gave up on, oldest first: for an operator to inspect and replay. */
export async function listDeadEvents(db: Tx): Promise<(OutboxEventView & { lastError: string | null; createdAt: Date })[]> {
  return db.outboxEvent.findMany({
    where: { status: "dead" },
    orderBy: { createdAt: "asc" },
    select: { id: true, type: true, payload: true, attempts: true, lastError: true, createdAt: true },
  });
}

/** Handler dedupe (infra.ProcessedEvent): at-least-once delivery, but each handler's effect applies once. */
export async function wasProcessed(tx: Tx, eventId: string, handler: string): Promise<boolean> {
  return (await tx.processedEvent.findUnique({ where: { eventId_handler: { eventId, handler } } })) !== null;
}

export async function markProcessed(tx: Tx, eventId: string, handler: string, now: Date): Promise<void> {
  await tx.processedEvent.create({ data: { eventId, handler, processedAt: now } });
}

export interface HandlerRunView {
  eventId: string;
  eventType: string;
  handler: string;
  attempt: number;
  outcome: "ok" | "failed";
  error: string | null;
  retryAt: Date | null;
  gaveUp: boolean;
  at: Date;
}

/** The order an event is about, when its payload names one (every order event carries `orderId`). */
const orderIdOf = (payload: unknown): string | null =>
  payload && typeof payload === "object" && "orderId" in payload && typeof payload.orderId === "string" ? payload.orderId : null;

/** Records one handler try. The relay calls it after the handler's savepoint, so a failed try's row survives the rollback. */
export async function recordHandlerRun(
  tx: Tx,
  event: OutboxEventView,
  run: { handler: string; attempt: number; outcome: "ok" | "failed"; error?: string; retryAt?: Date; gaveUp?: boolean; at: Date },
): Promise<void> {
  await tx.handlerRun.create({
    data: {
      eventId: event.id, eventType: event.type, orderId: orderIdOf(event.payload),
      handler: run.handler, attempt: run.attempt, outcome: run.outcome, error: run.error?.slice(0, 2000) ?? null,
      retryAt: run.retryAt ?? null, gaveUp: run.gaveUp ?? false, at: run.at,
    },
  });
}

/** Every handler try for one order, oldest first; `handlerPrefix` narrows it (e.g. "notifications."). */
export async function listHandlerRunsForOrder(db: Tx, orderId: string, handlerPrefix = ""): Promise<HandlerRunView[]> {
  return db.handlerRun.findMany({
    where: { orderId, handler: { startsWith: handlerPrefix } },
    orderBy: [{ at: "asc" }, { attempt: "asc" }],
    select: { eventId: true, eventType: true, handler: true, attempt: true, outcome: true, error: true, retryAt: true, gaveUp: true, at: true },
  });
}
