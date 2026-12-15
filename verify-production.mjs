// Production deployment guard. Read-only; no network, secret access, or DB writes.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const fail = message => { throw new Error(message); };

try {
  // Strict JSON is intentional: ambiguous configuration must fail closed.
  const cfg = JSON.parse(read("./wrangler.jsonc"));
  assert.equal(cfg.name, "nihonsekai", "Worker name must stay unchanged");
  assert.equal(cfg.main, "src/worker.js", "Worker entry point must stay unchanged");
  assert.equal(cfg.assets?.directory, "./public", "Assets directory must remain ./public");
  assert.equal(cfg.assets?.binding, "ASSETS", "Assets binding must remain ASSETS");
  assert.equal(cfg.assets?.run_worker_first, true, "Protected assets must run through the Worker");
  assert.deepEqual(cfg.d1_databases, [{
    binding: "DB",
    database_name: "nihonsekai",
    database_id: "a88f0e29-793b-4de7-8dbc-83e8ec397fcf"
  }], "Production database binding or ID changed");
  assert.equal(cfg.vars?.ADMIN_EMAILS, "siapakitee@gmail.com", "Admin identity changed");
  if (Object.hasOwn(cfg.vars ?? {}, "ADMIN_KEY")) fail("ADMIN_KEY must never be a plaintext variable");
  assert.equal(cfg.keep_vars, true, "Cloudflare dashboard variables must be preserved");
  assert.ok(cfg.secrets?.required?.includes("ADMIN_KEY"), "ADMIN_KEY must remain a required Cloudflare Secret");
  assert.deepEqual(cfg.durable_objects?.bindings, [{ name: "SESI", class_name: "Sesi" }], "Session binding changed");
  assert.deepEqual(cfg.migrations, [{ tag: "v1", new_sqlite_classes: ["Sesi"] }], "Durable Object migration history changed");
  assert.deepEqual(cfg.routes, [{ pattern: "nihonsekai.my.id", custom_domain: true }], "Production domain changed");
  assert.equal(cfg.build?.command, "node verify-production.mjs", "Safety build command changed");
  if (cfg.env && Object.keys(cfg.env).length) fail("New environment overrides require owner approval");
  const schema = read("./schema.sql").replace(/\r\n/g, "\n").trim();
  const hash = createHash("sha256").update(schema).digest("hex");
  assert.equal(hash, "adbbdf4f55da0399a1fbb26dbbbb8d9a76e63ed22c19bb0ac686fd80097e8dd4", "Schema changed; approved non-destructive migration required");
  console.log("Production guard passed: D1, admin identity, secret requirement, domain and schema preserved.");
} catch (error) {
  // Do not print assert actual/expected values: config can contain sensitive values.
  const message = error.code === "ERR_ASSERTION" ? error.message.split("\n")[0] : "Invalid protected configuration or missing required files";
  console.error("Production guard blocked deploy: " + message);
  process.exitCode = 1;
}
