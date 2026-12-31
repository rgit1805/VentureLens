"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CircleAlert,
  Eye,
  EyeOff,
  LoaderCircle,
} from "lucide-react";

type FieldErrors = {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(
  fullName: string,
  email: string,
  password: string,
  confirmPassword: string
): FieldErrors {
  const errors: FieldErrors = {};
  const trimmedEmail = email.trim();

  if (fullName.trim().length > 255) {
    errors.fullName = "Name must be 255 characters or fewer.";
  }

  if (!trimmedEmail) {
    errors.email = "Enter your email address.";
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = "Enter a valid email address.";
  }

  if (!password) {
    errors.password = "Choose a password.";
  } else if (password.length < 8) {
    errors.password = "Use at least 8 characters.";
  } else if (password.length > 128) {
    errors.password = "Password must be 128 characters or fewer.";
  }

  if (!confirmPassword) {
    errors.confirmPassword = "Confirm your password.";
  } else if (confirmPassword !== password) {
    errors.confirmPassword = "Passwords do not match.";
  }

  return errors;
}

async function readErrorMessage(response: Response): Promise<string> {
  if (response.status === 409) {
    return "An account with this email already exists.";
  }

  try {
    const data: unknown = await response.json();

    if (data && typeof data === "object" && "detail" in data) {
      const detail = (data as { detail: unknown }).detail;

      if (typeof detail === "string" && detail.trim()) {
        return detail;
      }

      if (Array.isArray(detail) && detail.length > 0) {
        const first: unknown = detail[0];

        if (
          first &&
          typeof first === "object" &&
          "msg" in first &&
          typeof (first as { msg: unknown }).msg === "string"
        ) {
          return (first as { msg: string }).msg;
        }
      }
    }
  } catch {
    // The response body was not valid JSON; fall through to generic messaging.
  }

  if (response.status === 502) {
    return "The authentication service is unavailable. Please try again shortly.";
  }

  return "Unable to create your account right now. Please try again.";
}

function BrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-[#101113] px-8 py-10 lg:flex lg:flex-col 2xl:px-12 2xl:py-14">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
      >
        <div
          className="absolute inset-0 opacity-[0.4]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(196, 202, 208, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(196, 202, 208, 0.06) 1px, transparent 1px)",
            backgroundSize: "72px 72px",
          }}
        />
        <div
          className="absolute -left-1/4 -top-1/3 h-[70%] w-[70%]"
          style={{
            background:
              "radial-gradient(circle at center, rgba(196, 202, 208, 0.1), transparent 70%)",
          }}
        />
      </div>

      <header className="relative z-10 shrink-0">
        <Link
          href="/"
          aria-label="VentureLens home"
          className="font-editorial text-[clamp(1.5rem,1.8vw,1.75rem)] tracking-[-0.04em] text-[#F3F2EE]"
        >
          VentureLens<span className="text-[#C4CAD0]">.</span>
        </Link>
      </header>

      <div className="relative z-10 mt-10 max-w-[440px] 2xl:mt-16">
        <p className="type-overline text-[#C4CAD0]">CREATE AN ACCOUNT</p>

        <h2 className="mt-5 font-editorial text-[clamp(1.875rem,3.2vw,3.25rem)] leading-[1.02] tracking-[-0.045em] text-[#F3F2EE]">
          Begin the
          <br />
          research<span className="text-[#C4CAD0]">.</span>
        </h2>

        <p className="mt-5 max-w-[380px] type-body-sm leading-[1.8] text-[#8D969F]">
          Create a workspace to collect company documents, run evidence-backed
          research and build a traceable investment perspective.
        </p>
      </div>

      <footer className="relative z-10 mt-auto flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
        <span className="type-caption text-[#8D969F]">
          EVIDENCE-LED RESEARCH
        </span>
        <span className="type-caption text-[#8D969F]">
          See Beyond the Pitch.
        </span>
      </footer>
    </aside>
  );
}

export default function RegisterPage() {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(false);

  useEffect(() => {
    if (!created) {
      return;
    }

    const timer = window.setTimeout(() => {
      router.replace("/login");
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [created, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    const errors = validate(fullName, email, password, confirmPassword);
    setFieldErrors(errors);

    if (
      errors.fullName ||
      errors.email ||
      errors.password ||
      errors.confirmPassword
    ) {
      setFormError(null);
      return;
    }

    setSubmitting(true);
    setFormError(null);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          full_name: fullName.trim() || null,
        }),
      });

      if (response.ok) {
        setCreated(true);
        return;
      }

      setFormError(await readErrorMessage(response));
      setSubmitting(false);
    } catch {
      setFormError(
        "Unable to reach the authentication service. Please try again."
      );
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-[100dvh] bg-[#F3F2EE] lg:grid lg:grid-cols-2">
      <BrandPanel />

      <section className="flex min-h-[100dvh] flex-col bg-[#F3F2EE] lg:min-h-0">
        <div className="flex items-center justify-between gap-4 px-5 py-5 sm:px-10 sm:py-6 lg:hidden">
          <Link
            href="/"
            aria-label="VentureLens home"
            className="font-editorial text-[20px] tracking-[-0.04em] text-[#101113] sm:text-[24px]"
          >
            VentureLens<span className="text-[#8D969F]">.</span>
          </Link>

          <span className="type-overline shrink-0 text-[#8D969F]">
            CREATE ACCOUNT
          </span>
        </div>

        <div className="flex min-w-0 flex-1 items-center justify-center px-5 pb-[max(3.5rem,env(safe-area-inset-bottom))] pt-2 sm:px-10 lg:px-16 lg:py-[clamp(1rem,3vh,3rem)]">
          <div className="w-full max-w-[400px]">
            {created ? (
              <div>
                <p className="type-overline text-[#258568]">
                  ACCOUNT CREATED
                </p>

                <h1 className="mt-4 font-editorial text-[clamp(1.75rem,5vw,2rem)] leading-tight tracking-[-0.03em] text-[#101113]">
                  Your workspace is ready
                </h1>

                <p className="mt-3 type-body-sm text-[#5C646B]">
                  We&apos;ve created your account. Taking you to sign in…
                </p>

                <Link
                  href="/login"
                  className="group mt-8 inline-flex w-full items-center justify-center gap-3 rounded-sm bg-[#101113] px-6 py-3 text-[13px] font-semibold text-[#F3F2EE] transition-colors hover:bg-[#24272C]"
                >
                  Continue to sign in
                  <ArrowRight
                    size={16}
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </Link>
              </div>
            ) : (
              <>
                <h1 className="font-editorial text-[clamp(1.75rem,5vw,2rem)] leading-tight tracking-[-0.03em] text-[#101113]">
                  Create your account
                </h1>

                <p className="mt-3 type-body-sm text-[#5C646B]">
                  Set up secure access to your investment research workspace.
                </p>

                <form onSubmit={handleSubmit} noValidate className="mt-7">
                  {formError && (
                    <div
                      role="alert"
                      className="mb-6 flex items-start gap-3 border border-[#C65D5D]/40 bg-[#C65D5D]/[0.07] px-4 py-3"
                    >
                      <CircleAlert
                        size={16}
                        className="mt-0.5 shrink-0 text-[#C65D5D]"
                      />
                      <p className="type-body-sm text-[#9C3B3B]">
                        {formError}
                      </p>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="fullName"
                      className="type-label block text-[#3A4046]"
                    >
                      Full name{" "}
                      <span className="font-normal text-[#8D969F]">
                        (optional)
                      </span>
                    </label>

                    <input
                      id="fullName"
                      name="fullName"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      disabled={submitting}
                      aria-invalid={fieldErrors.fullName ? true : undefined}
                      aria-describedby={
                        fieldErrors.fullName ? "fullName-error" : undefined
                      }
                      onChange={(event) => {
                        setFullName(event.target.value);
                        if (fieldErrors.fullName) {
                          setFieldErrors((previous) => ({
                            ...previous,
                            fullName: undefined,
                          }));
                        }
                      }}
                      placeholder="Alex Morgan"
                      className={`mt-2 block w-full rounded-sm border bg-[#FCFCFB] px-4 py-3 text-[14px] text-[#101113] transition-colors placeholder:text-[#A6ADB4] focus:border-[#101113] disabled:cursor-not-allowed disabled:opacity-60 ${
                        fieldErrors.fullName
                          ? "border-[#C65D5D]"
                          : "border-[#D8D8D2] hover:border-[#C4CAD0]"
                      }`}
                    />

                    {fieldErrors.fullName && (
                      <p
                        id="fullName-error"
                        className="mt-2 type-caption text-[#9C3B3B]"
                      >
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>

                  <div className="mt-4">
                    <label
                      htmlFor="email"
                      className="type-label block text-[#3A4046]"
                    >
                      Email address
                    </label>

                    <input
                      id="email"
                      name="email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={email}
                      disabled={submitting}
                      aria-invalid={fieldErrors.email ? true : undefined}
                      aria-describedby={
                        fieldErrors.email ? "email-error" : undefined
                      }
                      onChange={(event) => {
                        setEmail(event.target.value);
                        if (fieldErrors.email) {
                          setFieldErrors((previous) => ({
                            ...previous,
                            email: undefined,
                          }));
                        }
                      }}
                      placeholder="you@firm.com"
                      className={`mt-2 block w-full rounded-sm border bg-[#FCFCFB] px-4 py-3 text-[14px] text-[#101113] transition-colors placeholder:text-[#A6ADB4] focus:border-[#101113] disabled:cursor-not-allowed disabled:opacity-60 ${
                        fieldErrors.email
                          ? "border-[#C65D5D]"
                          : "border-[#D8D8D2] hover:border-[#C4CAD0]"
                      }`}
                    />

                    {fieldErrors.email && (
                      <p
                        id="email-error"
                        className="mt-2 type-caption text-[#9C3B3B]"
                      >
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <div className="mt-4">
                    <label
                      htmlFor="password"
                      className="type-label block text-[#3A4046]"
                    >
                      Password
                    </label>

                    <div className="relative mt-2">
                      <input
                        id="password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        value={password}
                        disabled={submitting}
                        aria-invalid={fieldErrors.password ? true : undefined}
                        aria-describedby={
                          fieldErrors.password
                            ? "password-error"
                            : "password-hint"
                        }
                        onChange={(event) => {
                          setPassword(event.target.value);
                          if (fieldErrors.password) {
                            setFieldErrors((previous) => ({
                              ...previous,
                              password: undefined,
                            }));
                          }
                        }}
                        placeholder="At least 8 characters"
                        className={`block w-full rounded-sm border bg-[#FCFCFB] px-4 py-3 pr-12 text-[14px] text-[#101113] transition-colors placeholder:text-[#A6ADB4] focus:border-[#101113] disabled:cursor-not-allowed disabled:opacity-60 ${
                          fieldErrors.password
                            ? "border-[#C65D5D]"
                            : "border-[#D8D8D2] hover:border-[#C4CAD0]"
                        }`}
                      />

                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        aria-pressed={showPassword}
                        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#8D969F] transition-colors hover:text-[#101113]"
                      >
                        {showPassword ? (
                          <EyeOff size={17} />
                        ) : (
                          <Eye size={17} />
                        )}
                      </button>
                    </div>

                    {fieldErrors.password ? (
                      <p
                        id="password-error"
                        className="mt-2 type-caption text-[#9C3B3B]"
                      >
                        {fieldErrors.password}
                      </p>
                    ) : (
                      <p
                        id="password-hint"
                        className="mt-2 type-caption text-[#8D969F]"
                      >
                        Use at least 8 characters.
                      </p>
                    )}
                  </div>

                  <div className="mt-4">
                    <label
                      htmlFor="confirmPassword"
                      className="type-label block text-[#3A4046]"
                    >
                      Confirm password
                    </label>

                    <input
                      id="confirmPassword"
                      name="confirmPassword"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirmPassword}
                      disabled={submitting}
                      aria-invalid={
                        fieldErrors.confirmPassword ? true : undefined
                      }
                      aria-describedby={
                        fieldErrors.confirmPassword
                          ? "confirmPassword-error"
                          : undefined
                      }
                      onChange={(event) => {
                        setConfirmPassword(event.target.value);
                        if (fieldErrors.confirmPassword) {
                          setFieldErrors((previous) => ({
                            ...previous,
                            confirmPassword: undefined,
                          }));
                        }
                      }}
                      placeholder="Re-enter your password"
                      className={`mt-2 block w-full rounded-sm border bg-[#FCFCFB] px-4 py-3 text-[14px] text-[#101113] transition-colors placeholder:text-[#A6ADB4] focus:border-[#101113] disabled:cursor-not-allowed disabled:opacity-60 ${
                        fieldErrors.confirmPassword
                          ? "border-[#C65D5D]"
                          : "border-[#D8D8D2] hover:border-[#C4CAD0]"
                      }`}
                    />

                    {fieldErrors.confirmPassword && (
                      <p
                        id="confirmPassword-error"
                        className="mt-2 type-caption text-[#9C3B3B]"
                      >
                        {fieldErrors.confirmPassword}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="group mt-6 inline-flex w-full items-center justify-center gap-3 rounded-sm bg-[#101113] px-6 py-3 text-[13px] font-semibold text-[#F3F2EE] transition-colors hover:bg-[#24272C] disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {submitting ? (
                      <>
                        <LoaderCircle size={16} className="animate-spin" />
                        Creating account…
                      </>
                    ) : (
                      <>
                        Create account
                        <ArrowRight
                          size={16}
                          className="transition-transform group-hover:translate-x-0.5"
                        />
                      </>
                    )}
                  </button>
                </form>

                <p className="mt-6 type-body-sm text-[#5C646B]">
                  Already have an account?{" "}
                  <Link
                    href="/login"
                    className="font-medium text-[#101113] underline-offset-4 transition-colors hover:text-[#557DA8] hover:underline"
                  >
                    Sign in
                  </Link>
                </p>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
