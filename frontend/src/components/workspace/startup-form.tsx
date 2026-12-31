"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";

import {
  createStartupAction,
  updateStartupAction,
} from "@/app/workspace/actions";
import { initialFormState } from "@/lib/action-state";

import {
  inputClassName,
  labelClassName,
  primaryButtonClassName,
} from "./ui";

type StartupFormValues = {
  id: string;
  name: string;
  description: string | null;
  industry: string | null;
  stage: string | null;
  website: string | null;
};

export function StartupForm({
  mode,
  startup,
}: {
  mode: "create" | "edit";
  startup?: StartupFormValues;
}) {
  const action = mode === "edit" ? updateStartupAction : createStartupAction;
  const [state, formAction, pending] = useActionState(action, initialFormState);

  return (
    <form action={formAction} className="flex flex-col gap-4 px-5 py-5">
      {mode === "edit" && startup && (
        <input type="hidden" name="startupId" value={startup.id} />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={labelClassName} htmlFor="startup-name">
            NAME
          </label>

          <input
            id="startup-name"
            name="name"
            type="text"
            required
            maxLength={255}
            defaultValue={startup?.name ?? ""}
            placeholder="Company name"
            className={inputClassName}
          />
        </div>

        <div>
          <label className={labelClassName} htmlFor="startup-industry">
            INDUSTRY
          </label>

          <input
            id="startup-industry"
            name="industry"
            type="text"
            maxLength={100}
            defaultValue={startup?.industry ?? ""}
            placeholder="e.g. Fintech"
            className={inputClassName}
          />
        </div>

        <div>
          <label className={labelClassName} htmlFor="startup-stage">
            STAGE
          </label>

          <input
            id="startup-stage"
            name="stage"
            type="text"
            maxLength={50}
            defaultValue={startup?.stage ?? ""}
            placeholder="e.g. Seed"
            className={inputClassName}
          />
        </div>

        <div className="sm:col-span-2">
          <label className={labelClassName} htmlFor="startup-website">
            WEBSITE
          </label>

          <input
            id="startup-website"
            name="website"
            type="url"
            defaultValue={startup?.website ?? ""}
            placeholder="https://example.com"
            className={inputClassName}
          />
        </div>
      </div>

      <div>
        <label className={labelClassName} htmlFor="startup-description">
          DESCRIPTION
        </label>

        <textarea
          id="startup-description"
          name="description"
          rows={3}
          defaultValue={startup?.description ?? ""}
          placeholder="What does this company do?"
          className={inputClassName}
        />
      </div>

      {state.status === "error" && (
        <p role="alert" className="text-[12px] text-[#A04444]">
          {state.message}
        </p>
      )}

      <div>
        <button
          type="submit"
          disabled={pending}
          className={primaryButtonClassName}
        >
          {pending && <LoaderCircle size={15} className="animate-spin" />}
          {mode === "edit" ? "Save changes" : "Create startup"}
        </button>
      </div>
    </form>
  );
}
