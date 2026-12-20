"use client";

import Link from "next/link";
import { useState } from "react";

type Customer = { id: string; name: string; mobile: string; status: string; outlet: string };

// Searching happens in the browser, so names and numbers never end up in a web address.
export function CustomerList({ customers }: { customers: Customer[] }) {
  const [search, setSearch] = useState("");
  const text = search.trim().toLowerCase();
  const digits = text.replace(/\D/g, "");
  const found = customers.filter(
    (c) => c.name.toLowerCase().includes(text) || (digits !== "" && c.mobile.includes(digits)),
  );
  return (
    <section className="card flex flex-col gap-3">
      <label className="field">
        Search by name or mobile number
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {found.length === 0 && <p>{customers.length === 0 ? "There are no customers yet." : "No customer found."}</p>}
      <ul className="divide-y divide-neutral-200">
        {found.map((c) => (
          <li key={c.id}>
            <Link className="flex items-center justify-between gap-3 py-3 hover:bg-neutral-50" href={`/admin/customers/${c.id}`}>
              <span>
                <span className="block font-semibold">{c.name}</span>
                <span className="text-sm text-neutral-600">{c.mobile}</span>
              </span>
              <span className="text-right text-sm text-neutral-600">
                {c.outlet}
                {c.status !== "active" && <span className="block font-semibold">{c.status}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
