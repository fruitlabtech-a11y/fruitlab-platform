import { listOutlets } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { Fact } from "../labels";
import { FILES, parseFilter, readFile, type FileName } from "./files";

export default async function DownloadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db } = await requireOwner();
  const [query, outlets] = await Promise.all([searchParams, listOutlets(db)]);
  const parsed = parseFilter(query);
  const filter = parsed.data ?? parseFilter({}).data!;
  const names = Object.keys(FILES) as FileName[];
  const files = await Promise.all(
    names.map(async (name) => ({ name, ...FILES[name], totals: (await readFile(db, name, filter)).totals })),
  );
  const chosen = new URLSearchParams({ outlet: filter.outlet ?? "", from: filter.from, to: filter.to });

  return (
    <>
      <h1 className="text-2xl font-bold">Downloads</h1>
      <form className="card flex flex-wrap items-end gap-3">
        <label className="field">
          Outlet
          <select name="outlet" defaultValue={filter.outlet ?? ""}>
            <option value="">All outlets</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          From
          <input name="from" type="date" defaultValue={filter.from} required />
        </label>
        <label className="field">
          To
          <input name="to" type="date" defaultValue={filter.to} required />
        </label>
        <button className="button-quiet">Show</button>
        <p className="w-full text-sm text-neutral-600">The dates count for deliveries and payments only.</p>
        {parsed.error && (
          <p role="alert" className="w-full font-medium text-crimson">
            {parsed.error.issues[0]?.message}. This month is shown instead.
          </p>
        )}
      </form>

      {files.map(({ name, title, about, totals }) => (
        <section key={name} className="card flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            <p className="text-sm text-neutral-600">{about}</p>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            {totals.map(([label, value]) => (
              <Fact key={label} name={label} value={value} />
            ))}
          </dl>
          {/* Not a <Link>: that could fetch the file before it is clicked. */}
          <a className="button self-start" href={`/admin/downloads/${name}?${chosen}`}>
            Download {title.toLowerCase()}
          </a>
        </section>
      ))}
      <p>
        These files hold your customers&apos; details. Keep them safe, and delete them when you no longer need them.
      </p>
    </>
  );
}
