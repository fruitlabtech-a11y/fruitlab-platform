import { ActionForm } from "../form";
import { login } from "./actions";

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-4">
      <h1 className="text-3xl font-bold">Fruit Lab</h1>
      <ActionForm action={login} className="card flex flex-col gap-4">
        <label className="field">
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label className="field">
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button className="button">Log in</button>
      </ActionForm>
    </main>
  );
}
