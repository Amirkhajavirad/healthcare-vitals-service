// Helpers for scripts that run against the docker compose stack (e2e tests, Lighthouse).
// Plain Node, no dependencies.
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

// The documented demo (README "Live demo"), with the 12 held-back steps replayed at once,
// so there are open Medium and High alerts when the tests or Lighthouse start.
const DEMO = ["--patients", "20", "--seed", "42", "--hours", "48"];
const SEED = ["python", "-m", "app.seed", "--demo", ...DEMO, "--reset"];
const REPLAY = ["python", "-m", "app.simulate", ...DEMO, "--steps", "12", "--interval", "0.01"];

/** Wait until the API answers through the web container (nginx -> api -> database). */
export async function waitForStack(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  let last = "no answer";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE_URL}/api/v1/health`);
      if (response.ok) return;
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = String(error);
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error(`The stack at ${BASE_URL} did not become healthy (${last}). Is "docker compose up" running?`);
}

function composeExec(command) {
  execFileSync("docker", ["compose", "exec", "-T", "api", ...command], { cwd: REPO_ROOT, stdio: "inherit" });
}

/** WIPES the stack's database, then loads the demo seed and replays the held-back steps. */
export async function reseedDemo() {
  await waitForStack();
  composeExec(SEED);
  composeExec(REPLAY);
}
