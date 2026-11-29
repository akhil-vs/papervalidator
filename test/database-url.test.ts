import assert from "node:assert/strict";
import { test } from "node:test";
import { connectionStringFrom } from "../src/lib/db";

test("connection string falls back to the host settings", () => {
  assert.equal(connectionStringFrom({}), "");
  assert.equal(connectionStringFrom({ DATABASE_URL: " postgres://db " }), "postgres://db");
  assert.equal(connectionStringFrom({ POSTGRES_URL: "postgres://postgres/db", DATABASE_URL: "" }), "postgres://postgres/db");
  assert.equal(
    connectionStringFrom({
      PGHOST: "db.internal",
      PGUSER: "teacher",
      PGPASSWORD: "p@ss",
      PGDATABASE: "exams",
    }),
    "postgresql://teacher:p%40ss@db.internal:5432/exams?sslmode=require",
  );
});
