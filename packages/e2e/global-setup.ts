import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer } from "@testcontainers/postgresql";

const API_PORT = 3100;
const WEB_PORT = 5174;
const pkg = (name: string) => fileURLToPath(new URL(`../${name}`, import.meta.url));

/**
 * Starts the whole stack for the E2E run and returns its teardown:
 * throwaway Postgres (real migrations + seed) → orders-api → worker → web (Vite).
 *
 * Simulated failures stay ON, with the demo views (DEMO_STAFF_VIEWS) so the Dev buttons show (ADR-0003, G-26):
 * "Pay, email fails 1st try" → the 1st email attempt fails; bounce@… → every attempt fails; "declined" → payment fails.
 * Fast relay and backoff so retries and the dead letter happen within seconds.
 */
export default async function globalSetup() {
  const container = await new PostgreSqlContainer("postgres:17-alpine").start();
  const DATABASE_URL = container.getConnectionUri();
  const env = { ...process.env, DATABASE_URL };
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], { cwd: pkg("db"), env, stdio: "ignore" });
  execFileSync("pnpm", ["exec", "prisma", "db", "seed"], { cwd: pkg("db"), env, stdio: "ignore" });
  // Tests read it to set up what the UI can't reach in a test's time, e.g. an order 5 s before its deadline.
  process.env.E2E_DATABASE_URL = DATABASE_URL;

  // --bypass-lock: Vite refuses a 2nd dev server for the same project; this one has its own port and
  // API, so the tests can run while `pnpm dev` is up.
  const procs: ChildProcess[] = [
    start("orders-api", ["exec", "tsx", "src/server.ts"], { ...env, PORT: String(API_PORT), DEMO_STAFF_VIEWS: "on" }),
    start("worker", ["exec", "tsx", "src/main.ts"], {
      ...env, SIMULATE_FAILURES: "on", RELAY_INTERVAL_MS: "200", OUTBOX_BASE_DELAY_MS: "200", SWEEP_INTERVAL_MS: "1000",
    }),
    start("web", ["exec", "vite", "--port", String(WEB_PORT), "--strictPort", "--bypass-lock"], { ...env, API_URL: `http://localhost:${API_PORT}` }),
  ];
  const stop = async () => {
    // Each server runs in its own process group: kill the group, so pnpm's children (tsx, vite) stop too.
    for (const p of procs) if (p.pid) try { process.kill(-p.pid, "SIGTERM"); } catch { /* already gone */ }
    await container.stop();
  };
  try {
    await waitFor(`http://localhost:${API_PORT}/health`);
    await waitFor(`http://localhost:${WEB_PORT}/`);
  } catch (err) {
    await stop();
    throw err;
  }
  return stop;
}

function start(name: string, args: string[], env: NodeJS.ProcessEnv): ChildProcess {
  const child = spawn("pnpm", args, { cwd: pkg(name), env, stdio: ["ignore", "ignore", "inherit"], detached: true });
  child.on("exit", (code) => code && code !== 143 && console.error(`[e2e] ${name} exited with ${code}`));
  return child;
}

async function waitFor(url: string, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`[e2e] ${url} did not come up within ${timeoutMs} ms`);
}
