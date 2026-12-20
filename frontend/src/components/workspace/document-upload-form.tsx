"use client";

import { useActionState, useEffect, useRef } from "react";
import { LoaderCircle, Upload } from "lucide-react";

import { uploadDocumentAction } from "@/app/workspace/actions";
import { initialFormState } from "@/lib/action-state";

import { labelClassName, primaryButtonClassName } from "./ui";

export function DocumentUploadForm({ startupId }: { startupId: string }) {
  const [state, formAction, pending] = useActionState(
    uploadDocumentAction,
    initialFormState
  );

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.status === "success" && inputRef.current) {
      inputRef.current.value = "";
    }
  }, [state]);

  return (
    <form action={formAction} className="flex flex-col gap-4 px-5 py-5">
      <input type="hidden" name="startupId" value={startupId} />

      <div>
        <label className={labelClassName} htmlFor="document-file">
          DOCUMENT
        </label>

        <input
          ref={inputRef}
          id="document-file"
          name="file"
          type="file"
          accept=".pdf,.docx,.txt"
          required
          className="block w-full text-[12px] text-[#24272C] file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-[#E2E1DB] file:bg-white file:px-3 file:py-1.5 file:text-[12px] file:font-medium file:text-[#24272C] file:transition-colors hover:file:bg-[#EAEAE4]"
        />

        <p className="mt-1.5 type-caption text-[#6C747B]">
          PDF, DOCX, or TXT · up to 25 MB. Processing runs in the background.
        </p>
      </div>

      {state.status === "error" && (
        <p role="alert" className="text-[12px] text-[#A04444]">
          {state.message}
        </p>
      )}

      {state.status === "success" && (
        <p role="status" className="text-[12px] text-[#1F6B54]">
          {state.message}
        </p>
      )}

      <div>
        <button
          type="submit"
          disabled={pending}
          className={primaryButtonClassName}
        >
          {pending ? (
            <LoaderCircle size={15} className="animate-spin" />
          ) : (
            <Upload size={15} />
          )}
          Upload document
        </button>
      </div>
    </form>
  );
}
