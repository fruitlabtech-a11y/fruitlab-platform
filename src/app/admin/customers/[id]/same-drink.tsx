"use client";

import { useState, type ReactNode } from "react";

/** Puts the drink chosen in `children` on every day of the form that can still change. Nothing is saved yet. */
export function SameDrink({ children }: { children: ReactNode }) {
  const [filled, setFilled] = useState("");
  return (
    <label
      className="field rounded-md border border-neutral-300 p-3"
      onChange={(event) => {
        const all = event.target;
        if (!(all instanceof HTMLSelectElement) || !all.form || !all.value) return;
        const days = [...all.form.querySelectorAll("select")].filter((select) => select !== all);
        for (const day of days) day.value = all.value;
        setFilled(`${all.selectedOptions[0]?.text} on ${days.length} days. Change any day below, then press Save drinks.`);
        all.value = ""; // so that the same drink can be chosen again
      }}
    >
      Same drink every day
      {children}
      <span role="status" className="text-sm font-normal text-green-800 empty:hidden">
        {filled}
      </span>
    </label>
  );
}
