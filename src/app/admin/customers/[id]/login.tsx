import { MenuForm } from "@/app/form";
import { addLogin, changeLoginPassword } from "../actions";

/** The customer's login for their own page. `email` is null when they have none. */
export function CustomerLogin({ customerId, email }: { customerId: string; email: string | null }) {
  return (
    <section className="card flex flex-col gap-1">
      <h2 className="text-lg font-semibold">Customer&apos;s own page</h2>
      <p className="text-sm text-neutral-600">
        {email ? `They log in with ${email}.` : "They have no login yet."} The page shows only their own subscriptions
        and deliveries. They can change nothing there.
      </p>
      {/* This form stays after the login was made, so that its answer can still be read. */}
      <MenuForm action={addLogin.bind(null, customerId)} title="Give them a login">
        {!email && (
          <>
            <label className="field">
              Email
              <input name="email" type="email" maxLength={254} autoComplete="off" required />
              <span className="text-sm font-normal text-neutral-600">For now, use a made-up email and customer.</span>
            </label>
            <PasswordField />
            <button className="button">Make the login</button>
          </>
        )}
      </MenuForm>
      {email && (
        <MenuForm action={changeLoginPassword.bind(null, customerId)} title="Set a new password">
          <PasswordField />
          <button className="button-quiet">Save password</button>
        </MenuForm>
      )}
    </section>
  );
}

function PasswordField() {
  return (
    <label className="field">
      Password
      <input name="password" type="password" minLength={10} maxLength={72} autoComplete="new-password" required />
      <span className="text-sm font-normal text-neutral-600">At least 10 characters. Tell it to them in person.</span>
    </label>
  );
}
