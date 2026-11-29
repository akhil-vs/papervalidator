import ExcelJS from "exceljs";
import { studentsFromSheet } from "./drafts";
import { ExamError } from "./errors";

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) return value.richText.map((part) => part.text).join("");
    if ("text" in value && value.text != null) return String(value.text);
    if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
  }
  return "";
}

export async function studentsFromWorkbook(bytes: Uint8Array): Promise<{ rollNo: string; name: string }[]> {
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(Buffer.from(bytes) as unknown as Parameters<ExcelJS.Xlsx["load"]>[0]);
  } catch {
    throw new ExamError(400, "That spreadsheet could not be read.");
  }
  const sheet = book.worksheets[0];
  if (!sheet) throw new ExamError(400, "The spreadsheet is empty.");
  const matrix: unknown[][] = [];
  const width = Math.max(sheet.columnCount, 1);
  sheet.eachRow({ includeEmpty: true }, (row) => {
    const line: string[] = [];
    for (let column = 1; column <= width; column += 1) line.push(cellText(row.getCell(column).value));
    matrix.push(line);
  });
  const parsed = studentsFromSheet(matrix);
  if (parsed.error) throw new ExamError(400, parsed.error);
  return parsed.students;
}
