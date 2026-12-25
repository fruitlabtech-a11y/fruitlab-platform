import Link from "next/link";
import { logout } from "../login/actions";

// Only the frame. Each page checks for the owner itself, because a layout does not run on every visit.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl p-4">
      <header className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="text-xl font-bold">Fruit Lab</span>
        <nav className="flex flex-wrap gap-x-4 font-semibold underline-offset-4">
          <Link className="py-2 hover:underline" href="/admin/deliveries">
            Deliveries
          </Link>
          <Link className="py-2 hover:underline" href="/admin/drinks">
            Drinks
          </Link>
          <Link className="py-2 hover:underline" href="/admin/customers">
            Customers
          </Link>
          <Link className="py-2 hover:underline" href="/admin/payments">
            Payments
          </Link>
          <Link className="py-2 hover:underline" href="/admin/messages">
            Messages
          </Link>
          <Link className="py-2 hover:underline" href="/admin/plans">
            Plans
          </Link>
          <Link className="py-2 hover:underline" href="/admin/closed-days">
            Closed days
          </Link>
          <Link className="py-2 hover:underline" href="/admin/staff">
            Staff
          </Link>
          <Link className="py-2 hover:underline" href="/admin/downloads">
            Downloads
          </Link>
        </nav>
        <form action={logout} className="ml-auto">
          <button className="py-2 font-semibold underline-offset-4 hover:underline">Log out</button>
        </form>
      </header>
      <main className="flex flex-col gap-4">{children}</main>
    </div>
  );
}
