import { teacherKeyFrom } from "@/src/lib/auth";
import { deleteExam, loadDesk } from "@/src/lib/exam";
import { ExamError } from "@/src/lib/errors";
import { fail, json } from "@/src/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function requireKey(request: Request): string {
  const key = teacherKeyFrom(request);
  if (!key) throw new ExamError(401, "That teacher link does not match an exam.");
  return key;
}

export async function GET(request: Request) {
  try {
    return json(await loadDesk(requireKey(request)));
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request) {
  try {
    await deleteExam(requireKey(request));
    return json({ deleted: true });
  } catch (error) {
    return fail(error);
  }
}
