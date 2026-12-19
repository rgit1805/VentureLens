
import Link from "next/link";
import {
  ArrowUpRight,
  FileSearch,
  ChartNoAxesCombined,
  Globe2,
  Network,
  ShieldCheck,
  FileBarChart,
} from "lucide-react";

import { OpticalLens } from "@/components/brand/optical-lens";

const capabilities = [
  {
    number: "01",
    title: "Document Intelligence",
    description:
      "Extract, organise and retrieve information from company documents.",
    icon: FileSearch,
  },
  {
    number: "02",
    title: "Financial Analysis",
    description:
      "Examine financial performance, assumptions and underlying figures.",
    icon: ChartNoAxesCombined,
  },
  {
    number: "03",
    title: "Market Intelligence",
    description:
      "Understand market dynamics, industry context and growth opportunities.",
    icon: Globe2,
  },
  {
    number: "04",
    title: "Competitive Analysis",
    description:
      "Explore positioning, competitors and the wider business landscape.",
    icon: Network,
  },
  {
    number: "05",
    title: "Risk Assessment",
    description:
      "Identify potential concerns, uncertainties and areas requiring scrutiny.",
    icon: ShieldCheck,
  },
  {
    number: "06",
    title: "Investment Reporting",
    description:
      "Bring research findings together into structured investment reports.",
    icon: FileBarChart,
  },
];

const workflow = [
  {
    number: "01",
    title: "Collect",
    description: "Bring company documents and supporting information together.",
  },
  {
    number: "02",
    title: "Extract",
    description: "Turn source material into structured, searchable information.",
  },
  {
    number: "03",
    title: "Examine",
    description: "Retrieve evidence and investigate important questions.",
  },
  {
    number: "04",
    title: "Evaluate",
    description: "Assess financials, market context and potential risks.",
  },
  {
    number: "05",
    title: "Report",
    description: "Build a clearer, evidence-backed investment perspective.",
  },
];

const principles = [
  {
    number: "01",
    title: "Evidence over assumption",
    description:
      "Material findings should connect to supporting source information.",
  },
  {
    number: "02",
    title: "Transparency over certainty",
    description:
      "Missing information and unsupported claims should remain visible.",
  },
  {
    number: "03",
    title: "Judgement stays human",
    description:
      "AI supports the research process. Investment decisions remain with the analyst.",
  },
];

const primaryButtonStyle = {
  backgroundColor: "#657C66",
  color: "#FFFFFF",
};

function Header() {
  return (
    <header className="relative z-20 border-b border-[#1C3027]/10 bg-[#F3F0E7]">
      <div className="container-editorial flex min-h-[76px] items-center justify-between gap-6">
        <Link
          href="/"
          aria-label="VentureLens home"
          className="font-editorial text-[30px] tracking-[-0.04em] text-[#1C3027]"
        >
          VentureLens<span className="text-[#657C66]">.</span>
        </Link>

        <nav className="hidden items-center gap-9 text-[12px] font-medium text-[#505C52] md:flex">
          <Link href="#capabilities" className="transition-colors hover:text-[#1C3027]">
            Product
          </Link>
          <Link href="#method" className="transition-colors hover:text-[#1C3027]">
            Our Method
          </Link>
          <Link href="#principles" className="transition-colors hover:text-[#1C3027]">
            Principles
          </Link>
        </nav>

        <div className="flex items-center gap-4">
          <Link
            href="/login"
            className="hidden text-[12px] font-medium text-[#35443A] transition-colors hover:text-[#657C66] sm:block"
          >
            Sign in
          </Link>

          <Link
            href="/register"
            className="inline-flex min-h-10 items-center gap-3 rounded-sm px-4 text-[11px] font-semibold tracking-wide transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#657C66]"
            style={primaryButtonStyle}
          >
            Get Started
            <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
    </header>
  );
}



function Hero() {
  return (
    <section
      id="overview"
      className="relative overflow-hidden bg-[var(--color-ivory)]"
    >
      <div className="pointer-events-none absolute inset-0 opacity-[0.28]">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(to right, var(--color-mist) 1px, transparent 1px), linear-gradient(to bottom, var(--color-mist) 1px, transparent 1px)",
            backgroundSize: "72px 72px",
          }}
        />
      </div>

      <div className="container-editorial relative grid min-h-[680px] items-center gap-12 py-24 lg:grid-cols-[1fr_1.05fr] lg:py-28">
        <div className="relative z-10 max-w-[650px]">
          <p className="type-overline mb-8 text-[var(--color-optical-green)]">
            INVESTMENT INTELLIGENCE
          </p>

          <h1 className="type-display-xl max-w-[700px] font-editorial text-[var(--color-forest)]">
            See Beyond
            <br />
            the <span className="italic text-[var(--color-optical-green)]">Pitch.</span>
          </h1>

          <p className="type-body-lg mt-8 max-w-[490px] text-[var(--color-charcoal)]">
            Evaluate opportunities through evidence, not hype. Bring documents,
            financials, market intelligence, and risk into one clearer
            investment perspective.
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-4">
            <a
              href="/register"
              className="inline-flex min-h-12 items-center gap-3 rounded-sm px-7 text-sm font-medium transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
              style={{
                backgroundColor: "#657C66",
                color: "#FFFFFF",
              }}
            >
              Explore Platform
              <span aria-hidden="true">↗</span>
            </a>

            <a
              href="#method"
              className="inline-flex min-h-12 items-center gap-3 rounded-sm border px-7 text-sm font-medium transition-colors duration-200"
              style={{
                borderColor: "#657C66",
                color: "#1C3027",
              }}
            >
              Discover Our Method
              <span aria-hidden="true">↓</span>
            </a>
          </div>

          <div className="mt-16 flex flex-wrap gap-x-8 gap-y-3 border-t border-[var(--color-mist)] pt-6">
            <span className="type-caption text-[var(--color-neutral)]">
              EVIDENCE-LED RESEARCH
            </span>
            <span className="type-caption text-[var(--color-neutral)]">
              TRACEABLE ANALYSIS
            </span>
            <span className="type-caption text-[var(--color-neutral)]">
              HUMAN OVERSIGHT
            </span>
          </div>
        </div>

        <div className="relative flex min-h-[440px] items-center justify-center lg:min-h-[580px]">
          <div className="pointer-events-none absolute h-[440px] w-[440px] rounded-full bg-[var(--color-optical-green)] opacity-[0.07] blur-[90px] lg:h-[560px] lg:w-[560px]" />
          <OpticalLens size="lg" showAnnotations={false} />
        </div>
      </div>

      <div className="relative border-t border-[var(--color-mist)]">
        <div className="container-editorial flex min-h-16 items-center justify-between gap-4">
          <p className="type-overline text-[var(--color-neutral)]">
            INDEPENDENT THINKING. CLEARER PERSPECTIVES.
          </p>
          <span className="type-caption text-[var(--color-neutral)]">
            VENTURELENS
          </span>
        </div>
      </div>
    </section>
  );
}



function Capabilities() {
  return (
    <section
      id="capabilities"
      className="relative overflow-hidden bg-[#FCFBF7] px-6 py-24 sm:px-10 lg:px-14 lg:py-32"
    >
      <div className="container-editorial">
        {/* Section introduction */}
        <div className="grid gap-8 border-b border-[#D9DCD4] pb-12 lg:grid-cols-[1.2fr_0.8fr] lg:items-end">
          <div>
            <p className="type-overline text-[#657C66]">
              RESEARCH CAPABILITIES
            </p>

            <h2 className="mt-6 max-w-[720px] font-editorial text-[clamp(3rem,5.5vw,5.5rem)] leading-[0.98] tracking-[-0.045em] text-[#1C3027]">
              Understand the
              <br />
              <span className="italic text-[#657C66]">
                whole opportunity.
              </span>
            </h2>
          </div>

          <p className="max-w-[390px] pb-2 text-[14px] leading-[1.85] text-[#687269]">
            Investment decisions rarely depend on one metric. Examine a
            company across documents, financials, markets, competition and
            risk — while keeping the evidence in view.
          </p>
        </div>

        {/* Lead capability */}
        <div className="grid gap-10 border-b border-[#D9DCD4] py-12 lg:grid-cols-[0.82fr_1.18fr] lg:gap-16 lg:py-16">
          <div className="flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-4">
                <span className="font-mono text-[11px] text-[#9A9F94]">
                  01 / DOCUMENT INTELLIGENCE
                </span>
                <span className="h-px w-10 bg-[#C5AA7A]" />
              </div>

              <h3 className="mt-8 max-w-[440px] font-editorial text-[clamp(2.5rem,4vw,4rem)] leading-[1.04] tracking-[-0.04em] text-[#1C3027]">
                Start with
                <br />
                <span className="italic text-[#657C66]">
                  the evidence.
                </span>
              </h3>

              <p className="mt-6 max-w-[390px] text-[14px] leading-[1.9] text-[#687269]">
                Company documents hold the details behind the pitch. Extract,
                organise and retrieve relevant information to build a
                traceable foundation for further analysis.
              </p>
            </div>

            <div className="mt-10 flex items-center gap-3 text-[#1C3027]">
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#D9DCD4]">
                <FileSearch size={17} strokeWidth={1.5} />
              </div>
              <span className="text-[12px] font-medium tracking-wide">
                Source-connected research
              </span>
            </div>
          </div>

          {/* Representative document visual */}
          <div className="relative min-w-0 overflow-hidden border border-[#D9DCD4] bg-[#F3F0E7] p-5 sm:p-8">
            <div className="absolute right-0 top-0 h-40 w-40 rounded-full bg-[#657C66]/10 blur-3xl" />

            <div className="relative flex items-center justify-between border-b border-[#D9DCD4] pb-4">
              <div>
                <p className="font-mono text-[10px] tracking-[0.12em] text-[#777D77]">
                  DOCUMENT VIEW
                </p>
                <p className="mt-1 text-[13px] font-medium text-[#1C3027]">
                  Company overview.pdf
                </p>
              </div>

              <span className="border border-[#D9DCD4] bg-[#FCFBF7] px-3 py-1.5 font-mono text-[10px] text-[#657C66]">
                SAMPLE
              </span>
            </div>

            <div className="relative mt-6 grid gap-5 sm:grid-cols-[1fr_190px]">
              {/* Document page */}
              <div className="min-w-0 border border-[#E1E1D8] bg-[#FCFBF7] p-5 shadow-sm sm:p-7">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] tracking-[0.12em] text-[#9A9F94]">
                    COMPANY BRIEF
                  </span>
                  <span className="font-mono text-[9px] text-[#9A9F94]">
                    PAGE 04
                  </span>
                </div>

                <div className="mt-7 h-2 w-24 bg-[#657C66]/70" />

                <div className="mt-4 space-y-2">
                  <div className="h-2 w-full bg-[#D9DCD4]" />
                  <div className="h-2 w-[91%] bg-[#D9DCD4]" />
                  <div className="h-2 w-[76%] bg-[#D9DCD4]" />
                </div>

                <div className="relative mt-7 border-l-2 border-[#C5AA7A] bg-[#F3F0E7] p-4">
                  <p className="font-mono text-[9px] tracking-wide text-[#657C66]">
                    SELECTED EXCERPT
                  </p>
                  <div className="mt-3 space-y-2">
                    <div className="h-2 w-full bg-[#D9DCD4]" />
                    <div className="h-2 w-[88%] bg-[#D9DCD4]" />
                    <div className="h-2 w-[67%] bg-[#D9DCD4]" />
                  </div>
                  <div className="absolute -right-1 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-[#657C66] bg-[#FCFBF7]" />
                </div>

                <div className="mt-7 space-y-2">
                  <div className="h-2 w-full bg-[#D9DCD4]" />
                  <div className="h-2 w-[83%] bg-[#D9DCD4]" />
                  <div className="h-2 w-[94%] bg-[#D9DCD4]" />
                  <div className="h-2 w-[58%] bg-[#D9DCD4]" />
                </div>

                <div className="mt-8 border-t border-[#D9DCD4] pt-3">
                  <span className="font-mono text-[9px] text-[#9A9F94]">
                    ILLUSTRATIVE DOCUMENT LAYOUT
                  </span>
                </div>
              </div>

              {/* Evidence panel */}
              <div className="flex flex-col gap-4">
                <div className="border border-[#D9DCD4] bg-[#FCFBF7] p-4">
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#657C66]" />
                    <p className="font-mono text-[9px] tracking-wide text-[#657C66]">
                      EVIDENCE LINK
                    </p>
                  </div>
                  <p className="mt-3 text-[12px] font-medium text-[#1C3027]">
                    Source reference
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#777D77]">
                    Document excerpt connected to its source location.
                  </p>
                </div>

                <div className="border border-[#D9DCD4] bg-[#FCFBF7] p-4">
                  <p className="font-mono text-[9px] tracking-wide text-[#777D77]">
                    RETRIEVAL
                  </p>
                  <p className="mt-3 text-[12px] font-medium text-[#1C3027]">
                    Relevant passages
                  </p>
                  <div className="mt-3 space-y-2">
                    <div className="h-1.5 w-full bg-[#D9DCD4]" />
                    <div className="h-1.5 w-[75%] bg-[#D9DCD4]" />
                    <div className="h-1.5 w-[88%] bg-[#D9DCD4]" />
                  </div>
                </div>

                <div className="mt-auto border-t border-[#D9DCD4] pt-4">
                  <p className="font-mono text-[9px] leading-relaxed text-[#777D77]">
                    FINDINGS SHOULD REMAIN TRACEABLE TO THEIR SOURCES.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Supporting capabilities */}
        <div className="grid gap-x-12 lg:grid-cols-[0.82fr_1.18fr] lg:gap-16">
          <div className="pt-10">
            <p className="type-overline text-[#657C66]">
              BEYOND THE DOCUMENTS
            </p>
            <h3 className="mt-5 max-w-[340px] font-editorial text-[clamp(2rem,3vw,3rem)] leading-[1.08] text-[#1C3027]">
              Six dimensions.
              <br />
              <span className="italic text-[#657C66]">
                One perspective.
              </span>
            </h3>
          </div>

          <div className="grid sm:grid-cols-2">
            {capabilities.slice(1).map((item) => {
              const Icon = item.icon;

              return (
                <article
                  key={item.number}
                  className="group flex gap-4 border-b border-[#D9DCD4] py-7 sm:px-5 sm:first:pl-0 sm:nth-[2]:pr-0 sm:nth-[2]:border-l sm:nth-[2]:border-[#D9DCD4] sm:nth-[2]:pl-6"
                >
                  <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center border border-[#D9DCD4] text-[#657C66] transition-colors group-hover:border-[#657C66] group-hover:bg-[#F3F0E7]">
                    <Icon size={17} strokeWidth={1.5} />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[10px] text-[#9A9F94]">
                        {item.number}
                      </span>
                      <h4 className="text-[15px] font-medium tracking-[-0.02em] text-[#1C3027]">
                        {item.title}
                      </h4>
                    </div>

                    <p className="mt-2 max-w-[290px] text-[12px] leading-[1.8] text-[#687269]">
                      {item.description}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}


function Method() {
  return (
    <section
      id="method"
      className="relative overflow-hidden bg-[#1C3027] px-6 py-24 text-[#FCFBF7] sm:px-10 lg:px-14 lg:py-32"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-48 top-[-180px] h-[620px] w-[620px] rounded-full border border-white/[0.055]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-[-110px] h-[380px] w-[380px] rounded-full border border-white/[0.055]"
      />

      <div className="container-editorial relative">
        <div className="grid gap-16 lg:grid-cols-[0.85fr_1.15fr] lg:gap-24">
          {/* Introductory statement */}
          <div className="flex flex-col justify-between">
            <div>
              <p className="type-overline text-[#B8C8B5]">
                FROM INFORMATION TO INSIGHT
              </p>

              <h2 className="mt-9 max-w-[520px] type-display-lg font-editorial text-[#FCFBF7]">
                Research with
                <br />
                <span className="italic text-[#B8C8B5]">
                  a clearer direction.
                </span>
              </h2>

              <p className="mt-8 max-w-[360px] type-body text-[#C3CEC4]">
                A structured approach to understanding a company — from its
                underlying documents to the evidence behind an investment
                perspective.
              </p>
            </div>

            <div className="mt-14 border-t border-white/15 pt-6 lg:mt-20">
              <p className="font-mono text-[10px] tracking-[0.16em] text-[#C5AA7A]">
                THE RESEARCH PROCESS
              </p>
              <p className="mt-3 max-w-[290px] text-[12px] leading-[1.8] text-[#AEBCAF]">
                Each stage builds on the information gathered before it.
                Findings remain connected to their supporting evidence.
              </p>
            </div>
          </div>

          {/* Connected workflow */}
          <div className="relative">
            <div
              aria-hidden="true"
              className="absolute bottom-10 left-[19px] top-10 w-px bg-gradient-to-b from-[#C5AA7A]/70 via-white/20 to-transparent"
            />

            <div className="relative">
              {workflow.map((item, index) => (
                <article
                  key={item.number}
                  className="group relative grid grid-cols-[40px_1fr] gap-5 border-b border-white/15 py-7 first:pt-2 last:border-b-0 last:pb-2 sm:grid-cols-[52px_1fr] sm:gap-7"
                >
                  <div className="relative z-10 flex items-start justify-center">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#829889]/60 bg-[#1C3027] font-mono text-[11px] text-[#C5AA7A] transition-colors duration-300 group-hover:border-[#C5AA7A] sm:h-10 sm:w-10">
                      {item.number}
                    </span>
                  </div>

                  <div className="min-w-0 pb-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="font-editorial text-[27px] leading-tight tracking-[-0.025em] text-[#FCFBF7] sm:text-[32px]">
                        {item.title}
                      </h3>

                      {index === 0 && (
                        <span className="border border-[#C5AA7A]/40 px-2 py-1 font-mono text-[9px] tracking-[0.1em] text-[#C5AA7A]">
                          BEGIN
                        </span>
                      )}
                      {index === workflow.length - 1 && (
                        <span className="border border-[#829889]/50 px-2 py-1 font-mono text-[9px] tracking-[0.1em] text-[#B8C8B5]">
                          OUTPUT
                        </span>
                      )}
                    </div>

                    <p className="mt-3 max-w-[390px] type-body-sm text-[#C3CEC4]">
                      {item.description}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}


function Principles() {
  return (
    <section
      id="principles"
      className="relative overflow-hidden bg-[#F3F0E7] px-6 py-24 sm:px-10 lg:px-14 lg:py-32"
    >
      <div className="container-editorial relative">
        <div className="grid gap-16 lg:grid-cols-[0.9fr_1.1fr] lg:gap-24">
          {/* Editorial introduction */}
          <div className="relative">
            <p className="type-overline text-[#657C66]">
              THE VENTURELENS STANDARD
            </p>

            <h2 className="mt-9 max-w-[500px] type-display-lg font-editorial text-[#1C3027]">
              Trust what
              <br />
              you can
              <br />
              <span className="italic text-[#657C66]">trace.</span>
            </h2>

            <p className="mt-8 max-w-[350px] type-body text-[#687269]">
              Investment research is only as useful as the reasoning behind
              it. Every conclusion deserves scrutiny, context and supporting
              evidence.
            </p>

            <div className="relative mt-14 flex h-40 w-40 items-center justify-center sm:mt-20">
              <div className="absolute inset-0 rounded-full border border-[#657C66]/30" />
              <div className="absolute inset-4 rounded-full border border-[#657C66]/40" />
              <div className="absolute inset-8 rounded-full border border-[#C5AA7A]/70" />
              <div className="h-2 w-2 rounded-full bg-[#657C66]" />
              <span className="absolute -bottom-6 font-mono text-[9px] tracking-[0.14em] text-[#687269]">
                EVIDENCE / REASONING
              </span>
            </div>
          </div>

          {/* Research principles */}
          <div className="lg:pt-8">
            {principles.map((item) => (
              <article
                key={item.number}
                className="grid grid-cols-[42px_1fr] gap-5 border-t border-[#C9CEC5] py-8 last:border-b sm:grid-cols-[56px_1fr] sm:gap-7 sm:py-10"
              >
                <span className="pt-2 font-mono text-[11px] text-[#657C66]">
                  {item.number}
                </span>

                <div>
                  <h3 className="font-editorial text-[29px] leading-tight tracking-[-0.025em] text-[#1C3027] sm:text-[35px]">
                    {item.title}
                  </h3>

                  <p className="mt-3 max-w-[390px] type-body-sm text-[#687269]">
                    {item.description}
                  </p>
                </div>
              </article>
            ))}

            {/* Human oversight */}
            <div className="mt-10 bg-[#1C3027] p-6 text-[#FCFBF7] sm:p-8">
              <div className="flex items-center gap-3">
                <ShieldCheck
                  size={19}
                  strokeWidth={1.5}
                  className="shrink-0 text-[#C5AA7A]"
                />
                <p className="font-mono text-[10px] tracking-[0.14em] text-[#C5AA7A]">
                  HUMAN OVERSIGHT
                </p>
              </div>

              <p className="mt-5 max-w-[480px] font-editorial text-[25px] leading-snug sm:text-[30px]">
                AI can strengthen the research. The final investment
                judgement belongs to the analyst.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}


function FinalCTA() {
  return (
    <section className="relative isolate overflow-hidden bg-[#1C3027] px-6 py-24 text-[#FCFBF7] sm:px-10 lg:px-14 lg:py-32">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-32 -top-48 -z-10 h-[600px] w-[600px] rounded-full border border-white/[0.07]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-28 -z-10 h-[360px] w-[360px] rounded-full border border-white/[0.07]"
      />

      <div className="container-editorial">
        <p className="type-overline text-[#B8C8B5]">
          A CLEARER VIEW OF EVERY OPPORTUNITY
        </p>

        <div className="mt-9 grid gap-12 lg:grid-cols-[1fr_0.55fr] lg:items-end">
          <div>
            <h2 className="max-w-[760px] type-display-lg font-editorial">
              Bring Every
              <br />
              Investment Into
              <br />
              <span className="italic text-[#B8C8B5]">Focus.</span>
            </h2>

            <p className="mt-8 max-w-[470px] type-body text-[#C3CEC4]">
              Turn complex company information into clearer investment
              perspectives, grounded in evidence and thoughtful analysis.
            </p>
          </div>

          <div className="lg:justify-self-end">
            <Link
              href="/register"
              className="inline-flex min-h-12 items-center gap-5 rounded-sm bg-[#C5AA7A] px-6 text-[12px] font-semibold text-[#191E1B] transition-all duration-200 hover:-translate-y-1 hover:bg-[#D4BB8E] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C5AA7A]"
            >
              Explore VentureLens
              <ArrowUpRight size={16} />
            </Link>

            <p className="mt-4 text-[10px] text-[#AEBCAF]">
              Evidence before conclusion.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}


function Footer() {
  return (
    <footer className="bg-[#191E1B] px-6 py-9 text-[#FCFBF7] sm:px-10 lg:px-14">
      <div className="container-editorial">
        <div className="flex flex-col justify-between gap-8 sm:flex-row sm:items-center">
          <div>
            <p className="font-editorial text-[32px] tracking-[-0.04em]">
              VentureLens<span className="text-[#C5AA7A]">.</span>
            </p>

            <p className="mt-2 text-[11px] text-[#AEB9AF]">
              Bring Every Investment Into Focus.
            </p>
          </div>

          <div className="flex flex-wrap gap-7 text-[11px] text-[#C5CEC5]">
            <Link href="#capabilities" className="transition-colors hover:text-white">
              Product
            </Link>
            <Link href="#method" className="transition-colors hover:text-white">
              Method
            </Link>
            <Link href="#principles" className="transition-colors hover:text-white">
              Principles
            </Link>
            <Link href="/login" className="transition-colors hover:text-white">
              Sign in
            </Link>
          </div>
        </div>

        <div className="mt-9 flex flex-col justify-between gap-3 border-t border-white/10 pt-5 text-[10px] text-[#9CA99E] sm:flex-row">
          <span>© 2026 VentureLens. All rights reserved.</span>
          <span>Evidence before conclusion.</span>
        </div>
      </div>
    </footer>
  );
}

export default function Home() {
  return (
    <main>
      <Header />
      <Hero />
      <Capabilities />
      <Method />
      <Principles />
      <FinalCTA />
      <Footer />
    </main>
  );
}
