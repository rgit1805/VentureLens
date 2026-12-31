"use client";

import { useActionState } from "react";
import { LoaderCircle, Trash2 } from "lucide-react";

import { deleteDocumentAction } from "@/app/workspace/actions";
import { initialFormState } from "@/lib/action-state";

import { dangerButtonClassName } from "./ui";

export function DeleteDocumentButton({
  startupId,
  documentId,
  filename,
}: {
  startupId: string;
  documentId: string;
  filename: string;
}) {
  const [state, formAction, pending] = useActionState(
    deleteDocumentAction,
    initialFormState
  );

  return (
    <form action={formAction} className="flex flex-col items-end gap-2">
      <input type="hidden" name="startupId" value={startupId} />
      <input type="hidden" name="documentId" value={documentId} />

      <button
        type="submit"
        disabled={pending}
        onClick={(event) => {
          const confirmed = window.confirm(
            `Delete “${filename}”? This will permanently remove the document and its extracted evidence. This cannot be undone.`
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
        Delete document
      </button>

      {state.status === "error" && (
        <p role="alert" className="max-w-[320px] text-right text-[12px] text-[#A04444]">
          {state.message}
        </p>
      )}
    </form>
  );
}
