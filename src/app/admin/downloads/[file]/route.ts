import { requireOwner } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { indianDate } from "@/lib/pricing/price";
import { isFileName, parseFilter, readFile, recordDownload } from "../files";

/** Sends one file. The page must link here with <a>, not <Link>, which could fetch it before a click. */
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { db, actor } = await requireOwner();
  const { file } = await params;
  if (!isFileName(file)) return new Response("There is no such file.", { status: 404 });
  const filter = parseFilter(Object.fromEntries(new URL(request.url).searchParams));
  if (!filter.success) return new Response("Go back and choose the outlet and dates again.", { status: 400 });

  const { header, rows } = await readFile(db, file, filter.data);
  await recordDownload(db, actor, file, filter.data, rows.length);

  const { from, to } = filter.data;
  const period = file === "deliveries" || file === "payments" ? `${from}-to-${to}` : indianDate(new Date());
  return new Response(toCsv([header, ...rows]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fruitlab-${file}-${period}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
