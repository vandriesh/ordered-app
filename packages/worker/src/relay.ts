import { claimNextEvent, markEventDone, markProcessed, recordEventFailure, recordHandlerRun, wasProcessed, type OutboxEventView, type PrismaClient, type Tx } from "@fena/db";

/** A module's reaction to an event. Runs inside the relay's transaction, so its writes and "done" commit together. */
export interface EventHandler {
  /** Stable name: the dedupe key in infra.ProcessedEvent, so renaming one re-runs it on old events. */
  name: string;
  handle(tx: Tx, event: OutboxEventView, ctx: HandlerContext): Promise<void>;
  /** Optional: runs once, in the same transaction, when the relay gives up on the event after this handler failed. */
  onGiveUp?(tx: Tx, event: OutboxEventView, failure: { attempts: number; error: string; now: Date }): Promise<void>;
}

export interface HandlerContext {
  /** 1 on first delivery, 2 on the first retry, … */
  attempt: number;
  now: Date;
}

export type HandlerRegistry = Record<string, EventHandler[]>;

export interface RetryPolicy {
  maxAttempts: number;
  /** Delay after the 1st failure; doubles after each further one, plus up to 50% random jitter. */
  baseDelayMs: number;
}

export const defaultRetryPolicy: RetryPolicy = { maxAttempts: 2, baseDelayMs: 2000 };

export function backoffMs(attempts: number, policy: RetryPolicy, random = Math.random): number {
  const exponential = policy.baseDelayMs * 2 ** (attempts - 1);
  return Math.round(exponential * (1 + random() * 0.5));
}

/**
 * One pass of the outbox relay (ADR-0003): handles every due event, one transaction per event.
 * The event row stays locked (SKIP LOCKED) while its handlers run. Each handler runs in its own
 * savepoint: if it throws, only its writes roll back. Handlers that succeeded are recorded in
 * ProcessedEvent and skipped when the event is retried. Any failure reschedules the event with backoff.
 * Every handler try, failed or not, is recorded in infra.HandlerRun for the demo delivery log.
 * Returns how many events it took (handled or failed).
 */
export async function runRelayOnce(
  db: PrismaClient,
  handlers: HandlerRegistry,
  now: Date = new Date(),
  policy: RetryPolicy = defaultRetryPolicy,
): Promise<number> {
  let taken = 0;
  for (;;) {
    const found = await db.$transaction(async (tx) => {
      const event = await claimNextEvent(tx, now);
      if (!event) return false;
      const attempt = event.attempts + 1;
      const errors: string[] = [];
      const failed: { handler: EventHandler; error: string }[] = [];
      for (const handler of handlers[event.type] ?? []) {
        if (await wasProcessed(tx, event.id, handler.name)) continue;
        await tx.$executeRawUnsafe("SAVEPOINT handler");
        try {
          await handler.handle(tx, event, { attempt, now });
          await markProcessed(tx, event.id, handler.name, now);
          await tx.$executeRawUnsafe("RELEASE SAVEPOINT handler");
          await recordHandlerRun(tx, event, { handler: handler.name, attempt, outcome: "ok", at: now });
        } catch (err) {
          await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT handler");
          const error = err instanceof Error ? err.message : String(err);
          errors.push(`${handler.name}: ${error}`);
          failed.push({ handler, error });
        }
      }
      if (errors.length === 0) {
        await markEventDone(tx, event.id, now);
      } else {
        const gaveUp = attempt >= policy.maxAttempts;
        const nextRunAt = new Date(now.getTime() + backoffMs(attempt, policy));
        await recordEventFailure(tx, event.id, { attempts: attempt, maxAttempts: policy.maxAttempts, nextRunAt, error: errors.join("; ") });
        for (const { handler, error } of failed) {
          await recordHandlerRun(tx, event, { handler: handler.name, attempt, outcome: "failed", error, retryAt: gaveUp ? undefined : nextRunAt, gaveUp, at: now });
          if (gaveUp) await handler.onGiveUp?.(tx, event, { attempts: attempt, error, now });
        }
      }
      return true;
    });
    if (!found) return taken;
    taken++;
  }
}
