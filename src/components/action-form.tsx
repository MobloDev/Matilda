"use client";

// A form that shows the error message its Server Action returns. The other
// forms in MATILDA ignore invalid input silently. That is not good enough for
// recording Decisions, where the user must know whether something was saved.
//
// This is a client component because showing a message without reloading the
// page needs JavaScript in the browser.

import { startTransition, useActionState } from "react";

export type ActionState = { error?: string };

export function ActionForm({
  action,
  submitLabel,
  children,
  primary,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  children?: React.ReactNode;
  primary?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form
      // React clears a form after <form action={...}> runs, even on an error.
      // Submitting by hand keeps what the user typed so they can correct it.
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
      className="flex flex-col gap-3"
    >
      {children}
      {state.error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className={
          "w-fit rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-50 " +
          (primary
            ? "border-brand-ink bg-brand-ink text-background"
            : "border-border text-ink-strong")
        }
      >
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
