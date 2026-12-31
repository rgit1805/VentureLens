"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  LoaderCircle,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import {
  deleteDocumentAction,
  uploadDocumentAction,
} from "@/app/workspace/actions";
import { initialFormState } from "@/lib/action-state";
import type { DocumentProcessingStatus, StartupDocument } from "@/lib/api";
import { formatDate } from "@/lib/format";

import {
  EmptyState,
  Panel,
  StatusPill,
  primaryButtonClassName,
  secondaryButtonClassName,
} from "./ui";

const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt"];
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

type QueueItemStatus =
  | "uploading"
  | "uploaded"
  | "error"
  | "unsupported"
  | "oversized";

type UploadQueueItem = {
  localId: string;
  file: File;
  status: QueueItemStatus;
  error?: string;
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot).toLowerCase() : "";
}

function validateFile(file: File): {
  status: "ok" | "unsupported" | "oversized" | "error";
  error?: string;
} {
  const ext = getExtension(file.name);
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      status: "unsupported",
      error: "Unsupported format. Upload a PDF, DOCX, or TXT file.",
    };
  }
  if (file.size === 0) {
    return {
      status: "error",
      error: "File is empty.",
    };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      status: "oversized",
      error: "File exceeds the 25 MB upload limit.",
    };
  }
  return { status: "ok" };
}

function QueueItemRow({
  item,
  onRetry,
  onDismiss,
}: {
  item: UploadQueueItem;
  onRetry: (item: UploadQueueItem) => void;
  onDismiss: (localId: string) => void;
}) {
  const canRetry = item.status === "error";

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-[#FCFCFB]">
          {item.status === "uploading" ? (
            <LoaderCircle size={15} className="animate-spin text-[#C9A477]" />
          ) : item.status === "uploaded" ? (
            <CheckCircle2 size={15} className="text-[#1F6B54]" />
          ) : (
            <AlertCircle size={15} className="text-[#A04444]" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-medium text-[#111315]">
            {item.file.name}
          </p>
          <p className="mt-0.5 text-[11px] text-[#6C747B]">
            <span className="tabular-nums">{formatFileSize(item.file.size)}</span>
            {" · "}
            {item.status === "uploading" && "Uploading…"}
            {item.status === "uploaded" && "Uploaded — awaiting processing"}
            {item.status === "unsupported" && (item.error ?? "Unsupported file")}
            {item.status === "oversized" && (item.error ?? "File too large")}
            {item.status === "error" && (item.error ?? "Upload failed")}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {canRetry && (
          <button
            type="button"
            onClick={() => onRetry(item)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E3DE] bg-white px-2.5 text-[11.5px] font-medium text-[#24272C] transition-colors hover:bg-[#F4F2ED]"
          >
            <RotateCcw size={12} />
            Retry
          </button>
        )}

        {item.status !== "uploading" && (
          <button
            type="button"
            onClick={() => onDismiss(item.localId)}
            aria-label={`Dismiss ${item.file.name}`}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8D969F] transition-colors hover:bg-[#F4F2ED] hover:text-[#111315]"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </li>
  );
}

function LibraryDeleteButton({
  startupId,
  document,
}: {
  startupId: string;
  document: StartupDocument;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    const confirmed = window.confirm(
      `Delete “${document.filename}”? This will permanently remove the document and its extracted evidence.`
    );
    if (!confirmed) return;

    setDeleting(true);
    setError(null);

    const formData = new FormData();
    formData.set("startupId", startupId);
    formData.set("documentId", document.id);

    const result = await deleteDocumentAction(initialFormState, formData);
    if (result && result.status === "error") {
      setError(result.message);
      setDeleting(false);
      return;
    }

    router.refresh();
  }

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleDelete}
        disabled={deleting}
        aria-label={`Delete ${document.filename}`}
        title={`Delete ${document.filename}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E3DE] bg-white text-[#6C747B] transition-colors hover:border-[#C65D5D]/40 hover:bg-[#C65D5D]/10 hover:text-[#A04444] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {deleting ? (
          <LoaderCircle size={13} className="animate-spin" />
        ) : (
          <Trash2 size={13} />
        )}
      </button>

      {error && (
        <span role="alert" className="text-[10.5px] text-[#A04444]">
          {error}
        </span>
      )}
    </div>
  );
}

const filterSelectClassName =
  "h-9 rounded-lg border border-[#E5E3DE] bg-white px-3 text-[12px] text-[#24272C] transition-colors focus:border-[#C9A477] focus:outline-none focus:ring-2 focus:ring-[#C9A477]/20";

export function DocumentsWorkspaceClient({
  startupId,
  documents,
}: {
  startupId: string;
  documents: StartupDocument[];
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | DocumentProcessingStatus
  >("all");
  const [typeFilter, setTypeFilter] = useState("all");

  async function uploadSingle(localId: string, file: File) {
    const formData = new FormData();
    formData.set("startupId", startupId);
    formData.set("file", file);

    try {
      const result = await uploadDocumentAction(initialFormState, formData);
      if (result.status === "success") {
        setQueue((prev) =>
          prev.map((item) =>
            item.localId === localId ? { ...item, status: "uploaded" } : item
          )
        );
        router.refresh();
      } else {
        setQueue((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  status: "error",
                  error:
                    result.status === "error"
                      ? result.message
                      : "Upload failed.",
                }
              : item
          )
        );
      }
    } catch {
      setQueue((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? {
                ...item,
                status: "error",
                error: "Upload interrupted. Please retry.",
              }
            : item
        )
      );
    }
  }

  async function handleFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const toUpload: { localId: string; file: File }[] = [];
    const newItems: UploadQueueItem[] = [];

    for (const file of files) {
      const localId = crypto.randomUUID();
      const check = validateFile(file);

      if (check.status === "ok") {
        newItems.push({ localId, file, status: "uploading" });
        toUpload.push({ localId, file });
      } else {
        newItems.push({
          localId,
          file,
          status: check.status,
          error: check.error,
        });
      }
    }

    setQueue((prev) => [...newItems, ...prev]);

    for (const entry of toUpload) {
      await uploadSingle(entry.localId, entry.file);
    }

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  function handleRetry(item: UploadQueueItem) {
    setQueue((prev) =>
      prev.map((entry) =>
        entry.localId === item.localId
          ? { ...entry, status: "uploading", error: undefined }
          : entry
      )
    );
    void uploadSingle(item.localId, item.file);
  }

  function handleDismiss(localId: string) {
    setQueue((prev) => prev.filter((item) => item.localId !== localId));
  }

  const fileTypes = useMemo(() => {
    const set = new Set<string>();
    for (const doc of documents) {
      if (doc.file_type) {
        set.add(doc.file_type.replace(/^\./, "").toUpperCase());
      }
    }
    return Array.from(set).sort();
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    return documents.filter((doc) => {
      if (normalized && !doc.filename.toLowerCase().includes(normalized)) {
        return false;
      }
      if (statusFilter !== "all" && doc.processing_status !== statusFilter) {
        return false;
      }
      const docType = doc.file_type.replace(/^\./, "").toUpperCase();
      if (typeFilter !== "all" && docType !== typeFilter) {
        return false;
      }
      return true;
    });
  }, [documents, query, statusFilter, typeFilter]);

  const hasActiveFilters =
    Boolean(query.trim()) || statusFilter !== "all" || typeFilter !== "all";

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Upload Area — primary focus */}
      <section aria-label="Upload documents">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer.files?.length) {
              void handleFiles(event.dataTransfer.files);
            }
          }}
          className={`rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragging
              ? "border-[#C9A477] bg-[#C9A477]/[0.08]"
              : "border-[#C4CAD0] bg-white hover:border-[#C9A477]/70"
          }`}
        >
          <input
            ref={inputRef}
            id="documents-file-picker"
            type="file"
            accept=".pdf,.docx,.txt"
            multiple
            className="sr-only"
            onChange={(event) => {
              if (event.target.files?.length) {
                void handleFiles(event.target.files);
              }
            }}
          />

          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#E5E3DE] bg-[#F4F2ED] text-[#111315]">
            <Upload size={19} strokeWidth={1.7} />
          </div>

          <h2 className="mt-4 font-editorial text-[20px] leading-tight text-[#111315]">
            Upload company documents
          </h2>

          <p className="mt-1.5 text-[13px] text-[#6C747B]">
            Drag and drop files here, or browse your computer.
          </p>

          <div className="mt-5 flex flex-col items-center gap-2.5">
            <label
              htmlFor="documents-file-picker"
              className={`${primaryButtonClassName} cursor-pointer`}
            >
              <Upload size={14} />
              Choose files
            </label>

            <p className="text-[11.5px] text-[#8D969F]">
              PDF, DOCX, or TXT · up to 25 MB per file · background processing
              starts automatically
            </p>
          </div>
        </div>
      </section>

      {/* 2. Upload Queue (shown only when files are queued in this session) */}
      {queue.length > 0 && (
        <Panel className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E5E3DE] px-5 py-3">
            <h3 className="type-overline text-[#6C747B]">UPLOAD QUEUE</h3>
            {queue.every((item) => item.status !== "uploading") && (
              <button
                type="button"
                onClick={() => setQueue([])}
                className="text-[11.5px] font-medium text-[#6C747B] transition-colors hover:text-[#111315]"
              >
                Clear finished
              </button>
            )}
          </div>

          <ul className="divide-y divide-[#E5E3DE]">
            {queue.map((item) => (
              <QueueItemRow
                key={item.localId}
                item={item}
                onRetry={handleRetry}
                onDismiss={handleDismiss}
              />
            ))}
          </ul>
        </Panel>
      )}

      {/* 3. Document Library table */}
      <Panel className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#E5E3DE] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-[13px] font-semibold text-[#111315]">
              Company documents
            </h2>
            <span className="text-[12px] tabular-nums text-[#8D969F]">
              {documents.length}{" "}
              {documents.length === 1 ? "document" : "documents"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-auto sm:min-w-[220px]">
              <Search
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8D969F]"
              />
              <label htmlFor="documents-search" className="sr-only">
                Search documents
              </label>
              <input
                id="documents-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search documents…"
                className="h-9 w-full rounded-lg border border-[#E5E3DE] bg-[#FCFCFB] pl-9 pr-3 text-[12px] text-[#111315] placeholder:text-[#8D969F] transition-colors focus:border-[#C9A477] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C9A477]/20"
              />
            </div>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(
                  event.target.value as "all" | DocumentProcessingStatus
                )
              }
              className={filterSelectClassName}
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="processing">Processing</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
            </select>

            <select
              aria-label="Filter by file type"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              className={filterSelectClassName}
            >
              <option value="all">All types</option>
              {fileTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("all");
                  setTypeFilter("all");
                }}
                className="inline-flex h-9 items-center px-2.5 text-[12px] font-medium text-[#6C747B] transition-colors hover:text-[#111315]"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {documents.length === 0 ? (
          <div className="px-5 py-10">
            <EmptyState
              title="No documents uploaded yet"
              description="Drop PDF, DOCX, or TXT files above to begin building the evidence base for this company."
            />
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="px-5 py-10">
            <EmptyState
              title="No matching documents"
              description="Try adjusting your search query or clearing active filters."
            >
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("all");
                  setTypeFilter("all");
                }}
                className={secondaryButtonClassName}
              >
                Clear filters
              </button>
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E5E3DE] bg-[#FCFCFB] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
                  <th className="px-5 py-3">Document</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#E5E3DE]">
                {filteredDocuments.map((doc) => {
                  const detailHref = `/workspace/startups/${startupId}/documents/${doc.id}`;
                  return (
                    <tr
                      key={doc.id}
                      className="transition-colors hover:bg-[#F4F2ED]/60"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-[#F4F2ED] text-[#6C747B]">
                            <FileText size={14} />
                          </span>

                          <div className="min-w-0">
                            <Link
                              href={detailHref}
                              className="block max-w-[360px] truncate text-[13px] font-medium text-[#111315] hover:underline"
                            >
                              {doc.filename}
                            </Link>

                            {doc.processing_status === "failed" &&
                              doc.processing_error && (
                                <p className="mt-0.5 max-w-[360px] truncate text-[11px] text-[#A04444]">
                                  {doc.processing_error}
                                </p>
                              )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-mono text-[11px] uppercase text-[#6C747B]">
                        {doc.file_type.replace(/^\./, "")}
                      </td>

                      <td className="px-4 py-3.5">
                        <StatusPill status={doc.processing_status} />
                      </td>

                      <td className="px-4 py-3.5 text-[12px] tabular-nums text-[#6C747B]">
                        {formatDate(doc.created_at)}
                      </td>

                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Link
                            href={detailHref}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E3DE] bg-white px-2.5 text-[11.5px] font-medium text-[#24272C] transition-colors hover:bg-[#F4F2ED]"
                          >
                            View
                            <ArrowUpRight size={12} />
                          </Link>

                          <LibraryDeleteButton
                            startupId={startupId}
                            document={doc}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
