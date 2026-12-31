"use client";

import { useActionState } from "react";
import { LoaderCircle, Trash2 } from "lucide-react";

import { deleteStartupAction } from "@/app/workspace/actions";
import { initialFormState } from "@/lib/action-state";

import { dangerButtonClassName } from "./ui";

export function DeleteStartupButton({
  startupId,
  startupName,
}: {
  startupId: string;
  startupName: string;
}) {
  const [state, formAction, pending] = useActionState(
    deleteStartupAction,
    initialFormState
  );

  return (
    <form action={formAction} className="flex flex-col items-start gap-2">
      <input type="hidden" name="startupId" value={startupId} />

      <button
        type="submit"
        disabled={pending}
        onClick={(event) => {
          const confirmed = window.confirm(
            `Delete “${startupName}”? This cannot be undone.`
          );

          if (!confirmed) {
            event.preventDefault();
          }
        }}
        className={dangerButtonClassName}
      >
        {pending ? (
          <LoaderCircle size={15} className="animate-spin" />
        ) : (
          <Trash2 size={15} />
        )}
        Delete startup
      </button>

      {state.status === "error" && (
        <p role="alert" className="max-w-[320px] text-[12px] text-[#A04444]">
          {state.message}
        </p>
      )}
    </form>
  );
}
