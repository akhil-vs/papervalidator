import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

function boot(url: string) {
  return spawnSync(process.execPath, ["--import", "tsx", "test/schema-boot-runner.ts"], {
    env: { ...process.env, DATABASE_URL: url, NODE_ENV: "production" },
    encoding: "utf8",
  });
}

test("an empty database accepts the first exam", (t) => {
  const url = process.env.PAPERVALIDATOR_TEST_DATABASE_URL?.trim() ?? "";
  if (!url) return t.skip("PAPERVALIDATOR_TEST_DATABASE_URL is not set");
  const result = boot(url);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});

test("a database that presents its own certificate accepts the first exam", (t) => {
  const url = process.env.PAPERVALIDATOR_TEST_SSL_DATABASE_URL?.trim() ?? "";
  if (!url) return t.skip("PAPERVALIDATOR_TEST_SSL_DATABASE_URL is not set");
  const result = boot(url);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
