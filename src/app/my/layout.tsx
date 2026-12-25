import { logout } from "../login/actions";

// Only the frame. The page checks who it is itself, because a layout does not run on every visit.
export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-lg p-4">
      <header className="mb-4 flex items-center justify-between">
        <span className="text-xl font-bold">Fruit Lab</span>
        <form action={logout}>
          <button className="min-h-11 px-2 font-semibold underline-offset-4 hover:underline">Log out</button>
        </form>
      </header>
      <main className="flex flex-col gap-4">{children}</main>
    </div>
  );
}
