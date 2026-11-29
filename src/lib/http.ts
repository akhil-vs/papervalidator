import { ExamError } from "./errors";
import { LIMITS } from "./limits";

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function fail(error: unknown): Response {
  if (error instanceof ExamError) return json({ error: error.message }, error.status);
  const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
  console.error(error instanceof Error ? `${error.name}${code ? ` ${code}` : ""}` : "Error");
  return json({ error: "Something went wrong. Try again." }, 500);
}

export async function readLimited(request: Request, max: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > max) throw new ExamError(413, "That request is too large.");
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel();
        throw new ExamError(413, "That request is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function readJson(request: Request): Promise<unknown> {
  const text = new TextDecoder().decode(await readLimited(request, LIMITS.maxJsonBytes));
  if (!text.trim()) throw new ExamError(400, "The request body must be an object.");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ExamError(400, "The request body must be an object.");
  }
}

export async function readForm(request: Request): Promise<FormData> {
  const body = await readLimited(request, LIMITS.maxUploadRequestBytes);
  const type = request.headers.get("content-type") ?? "";
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  return new Request(request.url, { method: "POST", headers, body: new Blob([body as unknown as BlobPart], { type }) }).formData();
}
