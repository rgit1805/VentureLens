"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  MessageSquareText,
  Plus,
  Search,
  X,
} from "lucide-react";

import type { Startup } from "@/lib/api";
import { formatDate } from "@/lib/format";

import { StartupForm } from "./startup-form";
import {
  EmptyState,
  Panel,
  primaryButtonClassName,
  secondaryButtonClassName,
} from "./ui";

export type PortfolioResearchStatus =
  | "active"
  | "ready"
  | "processing"
  | "no_evidence";

export type PortfolioStartupRow = {
  startup: Startup;
  totalDocs: number;
  completedDocs: number;
  processingDocs: number;
  conversationCount: number;
  researchStatus: PortfolioResearchStatus;
};

type SortKey = "created_desc" | "updated_desc" | "name_asc";

const STATUS_META: Record<
  PortfolioResearchStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  active: {
    label: "Research active",
    badgeClass: "border-[#258568]/35 text-[#1F6B54]",
    dotClass: "bg-[#258568]",
  },
  ready: {
    label: "Evidence ready",
    badgeClass: "border-[#C9A477]/60 text-[#8A6420]",
    dotClass: "bg-[#C9A477]",
  },
  processing: {
    label: "Processing",
    badgeClass: "border-[#C28B3C]/40 text-[#8A6420]",
    dotClass: "bg-[#C28B3C]",
  },
  no_evidence: {
    label: "No evidence",
    badgeClass: "border-[#C4CAD0] text-[#6C747B]",
    dotClass: "bg-[#8D969F]",
  },
};

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function AddStartupModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close add startup dialog"
        onClick={onClose}
        className="fixed inset-0 bg-[#101113]/55 backdrop-blur-[2px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-startup-dialog-title"
        className="relative z-10 w-full max-w-[540px] overflow-hidden rounded-2xl border border-[#E5E3DE] bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E5E3DE] px-5 py-4">
          <div>
            <p className="type-overline text-[#6C747B]">PORTFOLIO</p>
            <h2
              id="add-startup-dialog-title"
              className="mt-1 font-editorial text-[20px] leading-tight text-[#111315]"
            >
              Add startup
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6C747B] transition-colors hover:bg-[#F4F2ED] hover:text-[#111315] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9A477]"
          >
            <X size={16} />
          </button>
        </div>

        <StartupForm mode="create" />
      </div>
    </div>
  );
}

const filterSelectClassName =
  "h-9 rounded-lg border border-[#E5E3DE] bg-white px-3 text-[12px] text-[#24272C] transition-colors focus:border-[#C9A477] focus:outline-none focus:ring-2 focus:ring-[#C9A477]/20";

export function StartupPortfolioClient({
  rows,
}: {
  rows: PortfolioStartupRow[];
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [industryFilter, setIndustryFilter] = useState("all");
  const [stageFilter, setStageFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | PortfolioResearchStatus
  >("all");
  const [sortKey, setSortKey] = useState<SortKey>("created_desc");

  const metrics = useMemo(() => {
    let activeResearch = 0;
    let evidenceReady = 0;
    let awaitingEvidence = 0;

    for (const row of rows) {
      if (row.conversationCount > 0) activeResearch += 1;
      if (row.completedDocs > 0) {
        evidenceReady += 1;
      } else {
        awaitingEvidence += 1;
      }
    }

    return {
      total: rows.length,
      activeResearch,
      evidenceReady,
      awaitingEvidence,
    };
  }, [rows]);

  const industries = useMemo(() => {
    const set = new Set<string>();
    for (const row of rows) {
      if (row.startup.industry?.trim()) {
        set.add(row.startup.industry.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const stages = useMemo(() => {
    const set = new Set<string>();
    for (const row of rows) {
      if (row.startup.stage?.trim()) {
        set.add(row.startup.stage.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    const matched = rows.filter((row) => {
      if (
        normalizedQuery &&
        !row.startup.name.toLowerCase().includes(normalizedQuery)
      ) {
        return false;
      }

      if (
        industryFilter !== "all" &&
        (row.startup.industry?.trim() ?? "") !== industryFilter
      ) {
        return false;
      }

      if (
        stageFilter !== "all" &&
        (row.startup.stage?.trim() ?? "") !== stageFilter
      ) {
        return false;
      }

      if (statusFilter !== "all" && row.researchStatus !== statusFilter) {
        return false;
      }

      return true;
    });

    return [...matched].sort((a, b) => {
      if (sortKey === "name_asc") {
        return a.startup.name.localeCompare(b.startup.name);
      }

      if (sortKey === "updated_desc") {
        return (
          new Date(b.startup.updated_at).getTime() -
          new Date(a.startup.updated_at).getTime()
        );
      }

      return (
        new Date(b.startup.created_at).getTime() -
        new Date(a.startup.created_at).getTime()
      );
    });
  }, [rows, query, industryFilter, stageFilter, statusFilter, sortKey]);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    industryFilter !== "all" ||
    stageFilter !== "all" ||
    statusFilter !== "all";

  function clearFilters() {
    setQuery("");
    setIndustryFilter("all");
    setStageFilter("all");
    setStatusFilter("all");
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Compact page header */}
      <header className="flex items-center justify-between gap-3 border-b border-[#E5E3DE] pb-3.5">
        <h1 className="min-w-0 truncate font-editorial text-[clamp(1.4rem,2.2vw,1.85rem)] leading-tight tracking-[-0.03em] text-[#111315]">
          Startup Portfolio
        </h1>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className={primaryButtonClassName}
        >
          <Plus size={14} />
          Add Startup
        </button>
      </header>

      {/* Compact real-data portfolio overview */}
      <section
        aria-label="Portfolio overview"
        className="grid grid-cols-2 divide-x divide-y divide-[#E5E3DE] overflow-hidden rounded-xl border border-[#E5E3DE] bg-white shadow-[0_1px_2px_rgba(16,17,19,0.04)] sm:grid-cols-4 sm:divide-y-0"
      >
        {[
          { label: "Total Startups", value: metrics.total },
          { label: "Active Research", value: metrics.activeResearch },
          { label: "Evidence Ready", value: metrics.evidenceReady },
          { label: "Awaiting Evidence", value: metrics.awaitingEvidence },
        ].map((metric) => (
          <div key={metric.label} className="px-5 py-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
              {metric.label}
            </p>
            <p className="mt-1.5 font-mono text-[24px] font-semibold leading-none tabular-nums text-[#111315]">
              {String(metric.value).padStart(2, "0")}
            </p>
          </div>
        ))}
      </section>

      {/* Primary table-first Startup directory */}
      <Panel className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#E5E3DE] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-[280px]">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8D969F]"
            />
            <label htmlFor="portfolio-search" className="sr-only">
              Search startups
            </label>
            <input
              id="portfolio-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search startups…"
              className="h-9 w-full rounded-lg border border-[#E5E3DE] bg-[#FCFCFB] pl-9 pr-3 text-[12px] text-[#111315] placeholder:text-[#8D969F] transition-colors focus:border-[#C9A477] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C9A477]/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by industry"
              value={industryFilter}
              onChange={(event) => setIndustryFilter(event.target.value)}
              className={filterSelectClassName}
            >
              <option value="all">All industries</option>
              {industries.map((industry) => (
                <option key={industry} value={industry}>
                  {industry}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by funding stage"
              value={stageFilter}
              onChange={(event) => setStageFilter(event.target.value)}
              className={filterSelectClassName}
            >
              <option value="all">All stages</option>
              {stages.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by research status"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(
                  event.target.value as "all" | PortfolioResearchStatus
                )
              }
              className={filterSelectClassName}
            >
              <option value="all">All statuses</option>
              <option value="active">Research active</option>
              <option value="ready">Evidence ready</option>
              <option value="processing">Processing</option>
              <option value="no_evidence">No evidence</option>
            </select>

            <select
              aria-label="Sort startups"
              value={sortKey}
              onChange={(event) => setSortKey(event.target.value as SortKey)}
              className={filterSelectClassName}
            >
              <option value="created_desc">Sort: Recently added</option>
              <option value="updated_desc">Sort: Last updated</option>
              <option value="name_asc">Sort: Name (A–Z)</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex h-9 items-center px-2.5 text-[12px] font-medium text-[#6C747B] transition-colors hover:text-[#111315]"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="px-5 py-10">
            <EmptyState
              title="No startups in your portfolio yet"
              description="Add your first startup to start organizing documents and running evidence-backed due diligence."
            >
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className={primaryButtonClassName}
              >
                <Plus size={14} />
                Add Startup
              </button>
            </EmptyState>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="px-5 py-10">
            <EmptyState
              title="No matching startups"
              description="Try adjusting your search query or clearing active filters."
            >
              <button
                type="button"
                onClick={clearFilters}
                className={secondaryButtonClassName}
              >
                Clear filters
              </button>
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E5E3DE] bg-[#FCFCFB] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8D969F]">
                  <th className="px-5 py-3">Startup</th>
                  <th className="px-4 py-3">Industry</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">Research Status</th>
                  <th className="px-4 py-3">Added</th>
                  <th className="px-4 py-3">Last Updated</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#E5E3DE]">
                {filteredRows.map((row) => {
                  const { startup, researchStatus, totalDocs } = row;
                  const statusMeta = STATUS_META[researchStatus];
                  const href = `/workspace/startups/${startup.id}`;

                  return (
                    <tr
                      key={startup.id}
                      onClick={() => router.push(href)}
                      className="cursor-pointer transition-colors hover:bg-[#F4F2ED]/65"
                    >
                      <td className="px-5 py-3.5">
                        <Link
                          href={href}
                          onClick={(event) => event.stopPropagation()}
                          className="flex min-w-0 items-center gap-3"
                        >
                          <span
                            aria-hidden="true"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DE] bg-[#F4F2ED] font-mono text-[11px] font-semibold text-[#111315]"
                          >
                            {getInitials(startup.name)}
                          </span>

                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium text-[#111315]">
                              {startup.name}
                            </p>
                            <p className="truncate text-[11px] text-[#8D969F]">
                              <span className="tabular-nums">{totalDocs}</span>{" "}
                              {totalDocs === 1 ? "document" : "documents"}
                            </p>
                          </div>
                        </Link>
                      </td>

                      <td className="px-4 py-3.5 text-[12.5px] text-[#24272C]">
                        {startup.industry || (
                          <span className="text-[#8D969F]">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-[12.5px] text-[#24272C]">
                        {startup.stage || (
                          <span className="text-[#8D969F]">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium ${statusMeta.badgeClass}`}
                        >
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                          />
                          {statusMeta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-[12px] tabular-nums text-[#6C747B]">
                        {formatDate(startup.created_at)}
                      </td>

                      <td className="px-4 py-3.5 text-[12px] tabular-nums text-[#6C747B]">
                        {formatDate(startup.updated_at)}
                      </td>

                      <td
                        className="px-5 py-3.5 text-right"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Link
                            href={`${href}/research`}
                            title={`Open Research Assistant for ${startup.name}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E3DE] bg-white px-2.5 text-[11.5px] font-medium text-[#24272C] transition-colors hover:border-[#C9A477]/70 hover:bg-[#F4F2ED]"
                          >
                            <MessageSquareText size={13} />
                            Research
                          </Link>

                          <Link
                            href={href}
                            aria-label={`Open ${startup.name}`}
                            title={`Open ${startup.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E3DE] bg-white text-[#24272C] transition-colors hover:bg-[#F4F2ED]"
                          >
                            <ArrowUpRight size={14} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {rows.length > 0 && (
          <div className="flex items-center justify-between border-t border-[#E5E3DE] bg-[#FCFCFB] px-5 py-2.5 text-[11px] text-[#8D969F]">
            <span>
              Showing <span className="tabular-nums">{filteredRows.length}</span>{" "}
              of <span className="tabular-nums">{rows.length}</span>{" "}
              {rows.length === 1 ? "startup" : "startups"}
            </span>
          </div>
        )}
      </Panel>

      <AddStartupModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
}
