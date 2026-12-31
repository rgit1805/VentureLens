"use client";

import { useEffect, useState } from "react";
import { Pencil, X } from "lucide-react";

import type { Startup } from "@/lib/api";

import { StartupForm } from "./startup-form";
import { secondaryButtonClassName } from "./ui";

export function EditStartupModalButton({ startup }: { startup: Startup }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={secondaryButtonClassName}
      >
        <Pencil size={13} />
        Edit
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close edit startup dialog"
            onClick={() => setOpen(false)}
            className="fixed inset-0 bg-[#101113]/55 backdrop-blur-[2px]"
          />

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-startup-dialog-title"
            className="relative z-10 w-full max-w-[540px] overflow-hidden rounded-2xl border border-[#E5E3DE] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E3DE] px-5 py-4">
              <div>
                <p className="type-overline text-[#6C747B]">COMPANY PROFILE</p>
                <h2
                  id="edit-startup-dialog-title"
                  className="mt-1 font-editorial text-[20px] leading-tight text-[#111315]"
                >
                  Edit {startup.name}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6C747B] transition-colors hover:bg-[#F4F2ED] hover:text-[#111315] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
              >
                <X size={16} />
              </button>
            </div>

            <StartupForm mode="edit" startup={startup} />
          </div>
        </div>
      )}
    </>
  );
}
