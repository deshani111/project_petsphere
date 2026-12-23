"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import styles from "./page.module.css";

const initialFormState = {
  email: "",
  password: "",
  rememberMe: false,
};

const isValidEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const VERIFICATION_REQUIRED_MESSAGE =
  "Please verify your email address before logging in.";

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.5 6.5h17v11h-17z" />
      <path d="m4.5 7.5 7.5 5.5 7.5-5.5" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function EyeIcon({ hidden }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2.5 12s3.4-5.5 9.5-5.5 9.5 5.5 9.5 5.5-3.4 5.5-9.5 5.5S2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.5" />
      {hidden ? <path d="m4 4 16 16" /> : null}
    </svg>
  );
}

export default function LoginPage() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  const [formData, setFormData] = useState(initialFormState);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ email: "", password: "" });

  const [status, setStatus] = useState({
    state: "idle",
    message: "",
  });

  const [showResend, setShowResend] = useState(false);

  const [resendStatus, setResendStatus] = useState({
    state: "idle",
    message: "",
  });

  function handleChange(event) {
    const { checked, name, type, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));

    if (status.state === "error") {
      setStatus({ state: "idle", message: "" });
    }

    setFieldErrors((previous) => ({ ...previous, [name]: "" }));

    setShowResend(false);
    setResendStatus({ state: "idle", message: "" });
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setShowResend(false);
    setResendStatus({ state: "idle", message: "" });

    const errors = {
      email: !formData.email ? "Enter your email address." : "",
      password: !formData.password ? "Enter your password." : "",
    };

    if (errors.email || errors.password) {
      setFieldErrors(errors);
      return setStatus({
        state: "error",
        message: "Please enter your email address and password.",
      });
    }

    if (!isValidEmail(formData.email)) {
      setFieldErrors({ email: "Enter a valid email address.", password: "" });
      return setStatus({
        state: "error",
        message: "Please enter a valid email address.",
      });
    }

    setFieldErrors({ email: "", password: "" });

    setStatus({
      state: "loading",
      message: "Signing you in…",
    });

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...formData,
          next: nextPath,
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        setStatus({
          state: "error",
          message:
            payload.message ||
            "We could not sign you in. Please try again.",
        });
        setFieldErrors({ email: "", password: "" });

        setShowResend(
          response.status === 403 &&
            payload.message === VERIFICATION_REQUIRED_MESSAGE
        );

        return;
      }

      setStatus({
        state: "success",
        message: payload.message || "Login successful.",
      });

      window.location.replace(payload.redirectTo || "/");
    } catch {
      setStatus({
        state: "error",
        message:
          "We could not reach PetSphere. Please try again in a moment.",
      });
    }
  }

  async function handleResendVerification() {
    setResendStatus({
      state: "loading",
      message: "Sending verification email…",
    });

    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: formData.email,
        }),
      });

      const payload = await response.json();

      setResendStatus({
        state: response.ok ? "success" : "error",
        message:
          payload.message || "We could not send a verification email.",
      });
    } catch {
      setResendStatus({
        state: "error",
        message:
          "We could not reach PetSphere. Please try again in a moment.",
      });
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.shell}>
        <aside className={styles.welcomePanel}>
          <Image
            src="/login-pet-care.webp"
            alt="A pet owner spending time with her two dogs at home"
            className={styles.welcomeImage}
            fill
            sizes="(max-width: 760px) 0px, 46vw"
            priority
          />

          <div className={styles.imageOverlay} />
          <div className={styles.photoCaption}>
            <span>PetSphere care</span>
            <p>Better care. Happier pets.</p>
          </div>
        </aside>

        <section className={styles.formPanel}>
          <div className={styles.formInner}>
            <div className={styles.brand}>
              <Image src="/petsphere-mark.svg" alt="" width={25} height={25} />
              <span>PetSphere</span>
            </div>
            <h1>Welcome back!</h1>

            <p className={styles.subtitle}>
              Your pet&apos;s care, all in one place.
            </p>

            <form
              onSubmit={handleSubmit}
              className={styles.form}
              noValidate
            >
              <label htmlFor="email">Email address</label>

              <div className={styles.inputWrap}>
                <MailIcon />

                <input
                  id="email"
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="name@example.com"
                  autoComplete="email"
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? "email-error" : undefined}
                  required
                />
              </div>
              {fieldErrors.email ? <span className={styles.fieldError} id="email-error">{fieldErrors.email}</span> : null}

              <div className={styles.labelRow}>
                <label htmlFor="password">Password</label>

                <Link href="/forgot-password">
                  Forgot password?
                </Link>
              </div>

              <div className={styles.inputWrap}>
                <LockIcon />

                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? "password-error" : undefined}
                  required
                />

                <button
                  className={styles.eyeButton}
                  type="button"
                  onClick={() =>
                    setShowPassword((value) => !value)
                  }
                  aria-label={
                    showPassword ? "Hide password" : "Show password"
                  }
                >
                  <EyeIcon hidden={showPassword} />
                </button>
              </div>
              {fieldErrors.password ? <span className={styles.fieldError} id="password-error">{fieldErrors.password}</span> : null}

              <label className={styles.remember}>
                <input
                  name="rememberMe"
                  type="checkbox"
                  checked={formData.rememberMe}
                  onChange={handleChange}
                />

                <span>Keep me signed in on this device</span>
              </label>

              {status.message ? (
                <p
                  className={`${styles.message} ${
                    styles[status.state] || ""
                  }`}
                  role="status"
                  aria-live="polite"
                >
                  {status.message}
                </p>
              ) : null}

              {showResend ? (
                <div className={styles.resend}>
                  <p>Your email address still needs verification.</p>

                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={resendStatus.state === "loading"}
                  >
                    {resendStatus.state === "loading"
                      ? "Sending…"
                      : "Resend verification email"}
                  </button>

                  {resendStatus.message ? (
                    <span
                      className={
                        styles[resendStatus.state]
                      }
                      role="status"
                    >
                      {resendStatus.message}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <button
                className={styles.submit}
                type="submit"
                disabled={status.state === "loading"}
              >
                {status.state === "loading"
                  ? "Signing you in…"
                  : "Sign in"}
              </button>
            </form>

            <p className={styles.createAccount}>
              New to PetSphere?{" "}
              <Link href="/register">Create an account</Link>
            </p>
          </div>
        </section>
      </section>
    </main>
  );
}
