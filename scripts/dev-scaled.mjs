/**
 * `pnpm dev:scaled`: the production shape on one machine (docs/architecture.md, "Run it scaled").
 *
 *   web (static build, :4173) → lb (nginx in Docker, :3010) → orders-api ×2 (:3011, :3012)
 *   worker ×2 (outbox relay + expiry sweep)
 *   all on the same Postgres.
 *
 * Every output line starts with the copy that wrote it. If one copy stops, the others keep running,
 * so you can kill an API or a worker and watch the rest carry on. Ctrl-C stops everything.
 * Uses its own ports, so it can run next to `pnpm dev`. Needs `pnpm db:up`, `db:migrate` and `db:seed` first.
 */
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { createInterface } from "node:readline";

const LB_PORT = 3010; // must match docker-compose.yml (lb) and infra/nginx-lb.conf
const API_PORTS = [3011, 3012];
const WORKERS = 2;
const WEB_PORT = 4173;

const isFree = (port) =>
  new Promise((resolve) => {
    const server = createServer()
      .once("error", () => resolve(false))
      .once("listening", () => server.close(() => resolve(true)));
    server.listen(port);
  });

for (const port of [LB_PORT, ...API_PORTS, WEB_PORT]) {
  if (!(await isFree(port))) {
    console.error(`Port ${port} is in use. Is \`pnpm dev:scaled\` already running?`);
    process.exit(1);
  }
}

function run(command, args) {
  const { status } = spawnSync(command, args, { stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}

run("docker", ["compose", "--profile", "scaled", "up", "-d", "--wait", "postgres", "lb"]);
// Static build, as a CDN would serve it. Skips the typecheck `pnpm --filter @fena/web build` runs.
run("pnpm", ["--filter", "@fena/web", "exec", "vite", "build", "--logLevel", "warn"]);

const COLORS = [36, 33, 35, 32, 34];
const children = [];

function start(label, args, env = {}) {
  const color = COLORS[children.length % COLORS.length];
  const prefix = process.stdout.isTTY ? `\x1b[${color}m${label.padEnd(8)}\x1b[0m` : label.padEnd(8);
  // Own process group: Ctrl-C reaches only this script, which then stops each copy once (see stopAll).
  const child = spawn("pnpm", ["--silent", ...args], { env: { ...process.env, ...env }, detached: true });
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on("line", (line) => console.log(`${prefix} ${line}`));
  }
  child.on("exit", (code, signal) => {
    console.log(`${prefix} exited (${signal ?? `code ${code}`})`);
    if (children.every((c) => c.exitCode !== null || c.signalCode !== null)) finish();
  });
  children.push(child);
}

API_PORTS.forEach((port, i) =>
  start(`api-${i + 1}`, ["--filter", "@fena/orders-api", "start"], { PORT: String(port), DEMO_STAFF_VIEWS: "on" }),
);
for (let i = 1; i <= WORKERS; i++) start(`worker-${i}`, ["--filter", "@fena/worker", "start"]);
start("web", ["--filter", "@fena/web", "exec", "vite", "preview", "--port", String(WEB_PORT), "--strictPort"], {
  API_URL: `http://localhost:${LB_PORT}`,
});

console.log(`
  Web            http://localhost:${WEB_PORT}
  Load balancer  http://localhost:${LB_PORT}  (round robin; the X-Upstream header names the copy)
  APIs           ${API_PORTS.map((p) => `:${p}`).join(", ")}
  Workers        ${WORKERS}
  Ctrl-C stops everything.
`);

let stopping = false;
function stopAll() {
  if (stopping) return;
  stopping = true;
  console.log("\nStopping all copies…");
  for (const child of children) {
    // The whole group (pnpm → tsx → node), so nothing is left behind. Each copy shuts down gracefully.
    if (child.exitCode === null && child.signalCode === null) process.kill(-child.pid, "SIGTERM");
  }
  // A copy that hangs on shutdown is killed after 20 s (the worker finishes its current 15 s sweep pause first).
  setTimeout(() => children.forEach((c) => c.exitCode === null && c.signalCode === null && process.kill(-c.pid, "SIGKILL")), 20_000).unref();
}

function finish() {
  spawnSync("docker", ["compose", "--profile", "scaled", "stop", "lb"], { stdio: "inherit" });
  process.exit(0);
}

process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);
