import pg from "pg";

const url = process.env.DATABASE_URL ?? "";
if (!url) throw new Error("DATABASE_URL is required for the schema boot runner.");

function adminConfig() {
  const parsed = new URL(url);
  parsed.searchParams.delete("sslmode");
  const insecure = (process.env.DATABASE_URL ?? "").includes("sslmode=require");
  return insecure
    ? { connectionString: parsed.toString(), ssl: { rejectUnauthorized: false as const } }
    : { connectionString: parsed.toString() };
}

async function main() {
  const admin = new pg.Client(adminConfig());
  await admin.connect();
  await admin.query("drop schema if exists public cascade");
  await admin.query("create schema public");
  await admin.end();

  const exams = await import("../src/app/api/exams/route");
  const response = await exams.POST(
    new Request("http://localhost/api/exams", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Midterm",
        className: "10 A",
        subject: "Mathematics",
        teacherName: "Meera Nair",
        questions: [{ label: "1", maxMarks: 5 }],
        students: [{ rollNo: "1401", name: "Meera" }],
      }),
    }),
  );
  if (response.status !== 201) throw new Error(`Expected 201, got ${response.status} ${await response.text()}`);
  const created = (await response.json()) as { teacherKey?: string; studentCount?: number };
  if (!created.teacherKey || created.studentCount !== 1) throw new Error("Exam was not created.");
  const { sql } = await import("../src/lib/db");
  const rows = await sql<{ count: number }>("select count(*)::int as count from exams");
  if (Number(rows[0]?.count) !== 1) throw new Error(`Expected one exam, got ${rows[0]?.count}`);
  console.log("ok");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
