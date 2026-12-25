"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

export type FormState = { message: string; ok?: boolean } | null;
export type FormAction = (state: FormState, data: FormData) => Promise<FormState>;

/** Without this, React empties the form after every answer. The pressed button is sent too. */
function submit(event: FormEvent<HTMLFormElement>, send: (data: FormData) => void) {
  event.preventDefault();
  const button = (event.nativeEvent as SubmitEvent).submitter;
  const data = new FormData(event.currentTarget, button);
  startTransition(() => send(data));
}

/** The answer to show. A good answer goes away when another form in the same part of the page is sent. */
function useAnswer<Box extends HTMLElement>(state: FormState) {
  const box = useRef<Box>(null);
  const [old, setOld] = useState<FormState>(null);
  useEffect(() => {
    const onSubmit = ({ target }: Event) => {
      if (!(target instanceof Node) || box.current?.contains(target)) return;
      if (box.current?.parentElement?.contains(target)) setOld(state);
    };
    document.addEventListener("submit", onSubmit);
    return () => document.removeEventListener("submit", onSubmit);
  }, [state]);
  return { box, answer: state?.ok && state === old ? null : state };
}

function Answer({ state, pending }: { state: FormState; pending: boolean }) {
  return (
    <p role="status" className={`text-sm font-medium empty:hidden ${state?.ok ? "text-green-800" : "text-crimson"}`}>
      {pending ? "Please wait…" : state?.message}
    </p>
  );
}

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
  const { box, answer } = useAnswer<HTMLFormElement>(state);
  return (
    <form ref={box} action={send} className={className} onSubmit={(event) => submit(event, send)}>
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
      <Answer state={answer} pending={pending} />
    </form>
  );
}

/**
 * A form behind a title that opens it. It closes when the action worked and leaves the answer under the title.
 * When something is wrong it stays open with what was typed. Without children only the last answer is shown,
 * so keep the menu on the page when its action is no longer possible.
 */
export function MenuForm({
  action,
  title,
  titleClass = "py-2 font-semibold",
  className = "",
  children,
}: {
  action: FormAction;
  title: string;
  titleClass?: string;
  className?: string;
  children?: ReactNode;
}) {
  const [state, send, pending] = useActionState(action, null);
  /** The answer that was already there when the menu was opened. Only a newer one closes it. */
  const [opened, setOpened] = useState<{ after: FormState } | null>(null);
  const [round, setRound] = useState(0);
  const { box, answer } = useAnswer<HTMLDivElement>(state);
  const answered = opened !== null && state !== opened.after;
  const open = opened !== null && !(answered && state?.ok);
  const shown = open && !answered ? null : answer;

  useEffect(() => {
    // A long form that closes can leave its title and answer above the screen.
    if (state?.ok) box.current?.scrollIntoView({ block: "nearest" });
  }, [box, state]);

  return (
    <div ref={box} className={children || shown || pending ? `scroll-my-4 ${className}` : "hidden"}>
      {children && (
        <details
          open={open}
          onToggle={(event) => {
            if (!event.currentTarget.open) return setOpened(null);
            if (opened) return;
            setOpened({ after: state });
            if (state?.ok) setRound(round + 1); // start with fresh fields after something was saved
          }}
        >
          <summary className={`cursor-pointer ${titleClass}`}>{title}</summary>
          <form
            action={send}
            className="flex flex-col gap-3 pb-1"
            onSubmit={(event) => {
              setOpened({ after: state });
              submit(event, send);
            }}
          >
            <fieldset key={round} disabled={pending} className="contents">
              {children}
            </fieldset>
          </form>
        </details>
      )}
      <Answer state={shown} pending={pending} />
    </div>
  );
}
