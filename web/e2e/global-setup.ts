import { reseedDemo } from "../scripts/stack.mjs";

// Runs once before the e2e tests: a fresh, known state every run, so the tests are
// repeatable (one of them acknowledges an alert).
export default async function globalSetup() {
  await reseedDemo();
}
