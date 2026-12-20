"use client";

import { startTransition, useActionState, type ReactNode } from "react";

export type FormState = { message: string; ok?: boolean } | null;
export type FormAction = (state: FormState, data: FormData) => Promise<FormState>;

/** A form that shows the server's answer, keeps what was typed, and cannot be sent twice while waiting. */
export function ActionForm({
  action,
  children,
  className,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
}) {
  const [state, send, pending] = useActionState(action, null);
  return (
    <form
      action={send}
      className={className}
      onSubmit={(event) => {
        // Without this, React empties the form after every answer. The pressed button is sent too.
        event.preventDefault();
        const button = (event.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(event.currentTarget, button);
        startTransition(() => send(data));
      }}
    >
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
      <p role="status" className={`text-sm font-medium empty:hidden ${state?.ok ? "text-green-800" : "text-crimson"}`}>
        {pending ? "Please wait…" : state?.message}
      </p>
    </form>
  );
}
