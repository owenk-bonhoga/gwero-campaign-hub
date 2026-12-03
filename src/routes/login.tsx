import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { bootstrapAdministrator, getAuthStatus, login } from "@/lib/auth.functions";
import { getPublicBranding } from "@/lib/settings.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import loginCss from "@/components/login/login.css?url";

export const Route = createFileRoute("/login")({
  loader: () => getPublicBranding(),
  head: ({ loaderData }) => ({
    meta: [{ title: `${String(loaderData?.["system_name"] || "Gwero OS")} · Sign in` }],
    links: [
      { rel: "stylesheet", href: loginCss },
      ...(loaderData?.["icon_url"] ? [{ rel: "icon", href: String(loaderData["icon_url"]) }] : []),
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["auth-status"],
    queryFn: () => getAuthStatus(),
  });
  const branding = Route.useLoaderData();
  const systemName = String(branding["system_name"] || "Gwero OS");
  const logo = String(branding["logo_url"] || "");
  const icon = String(branding["icon_url"] || logo || "/favicon.svg");
  const customLogo = /^gwero(?: os)?$/i.test(systemName.trim()) ? "" : logo;
  useEffect(() => {
    document.title = `${systemName} · Sign in`;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = icon;
  }, [icon, systemName]);

  const setup = Boolean(data?.bootstrapRequired);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  type Field = "fullName" | "email" | "password";
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || isLoading) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const email = String(values.get("email") || "").trim();
    const password = String(values.get("password") || "");
    const fullName = String(values.get("fullName") || "").trim();
    const nextErrors: typeof errors = {};
    if (setup && !fullName) nextErrors.fullName = "Enter your full name.";
    if (!email) nextErrors.email = "Enter your work email.";
    else if ((form.elements.namedItem("email") as HTMLInputElement).validity.typeMismatch)
      nextErrors.email = "Enter a valid work email.";
    if (!password) nextErrors.password = "Enter your password.";
    setErrors(nextErrors);
    setError("");
    const firstInvalid = Object.keys(nextErrors)[0];
    if (firstInvalid) {
      (form.elements.namedItem(firstInvalid) as HTMLInputElement).focus();
      return;
    }

    submitting.current = true;
    setBusy(true);
    try {
      if (setup) await bootstrapAdministrator({ data: { fullName, email, password } });
      else await login({ data: { email, password } });
      const next = new URLSearchParams(window.location.search).get("next");
      const target =
        next?.startsWith("/") &&
        !next.startsWith("//") &&
        URL.canParse(next, window.location.origin)
          ? new URL(next, window.location.origin)
          : null;
      window.location.assign(target?.origin === window.location.origin ? target.href : "/");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      if (message === "Invalid email or password.")
        setError("Your email or password is incorrect.");
      else if (setup || message.startsWith("Too many login attempts."))
        setError(message || "Please try again.");
      else setError("Unable to sign in. Please try again.");
      submitting.current = false;
      setBusy(false);
    }
  }

  function fieldProps(name: Field) {
    return {
      id: name === "fullName" ? "full-name" : name,
      name,
      required: true,
      "aria-invalid": errors[name] ? true : undefined,
      "aria-describedby": errors[name] ? name + "-error" : undefined,
      onInput: () => {
        if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
        if (error) setError("");
      },
    };
  }

  function fieldError(name: Field) {
    return (
      errors[name] && (
        <p className="login-field-error" id={name + "-error"}>
          {errors[name]}
        </p>
      )
    );
  }

  return (
    <main className="gwero-login">
      <header className="login-brand" aria-label={systemName}>
        <img src={customLogo || "/sign-in/wordmark.svg"} alt={customLogo ? systemName : "Gwero"} />
        {!customLogo && (
          <>
            <span className="login-divider" aria-hidden="true" />
            <span>OS</span>
          </>
        )}
      </header>
      <section className="login-panel" aria-labelledby="login-title">
        <h1 id="login-title">{setup ? `Set up ${systemName}` : "Sign in"}</h1>
        <p className="login-intro">
          {setup
            ? "Create the first administrator account. Future users are managed in Settings."
            : "Use your Gwero work account."}
        </p>
        <form method="post" noValidate onSubmit={submit}>
          {setup && (
            <div className="login-field">
              <Label htmlFor="full-name">Full name</Label>
              <Input {...fieldProps("fullName")} autoComplete="name" />
              {fieldError("fullName")}
            </div>
          )}
          <div className="login-field">
            <Label htmlFor="email">Work email</Label>
            <Input
              {...fieldProps("email")}
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="you@company.com"
            />
            {fieldError("email")}
          </div>
          <div className="login-field">
            <Label htmlFor="password">Password</Label>
            <div className="login-password">
              <Input
                {...fieldProps("password")}
                type={visible ? "text" : "password"}
                autoComplete={setup ? "new-password" : "current-password"}
                placeholder="Enter your password"
                aria-describedby={
                  [errors.password && "password-error", setup && "password-hint"]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
              />
              <button
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                aria-pressed={visible}
                aria-controls="password"
                onClick={() => setVisible(!visible)}
              >
                {visible ? "Hide" : "Show"}
              </button>
            </div>
            {fieldError("password")}
            {setup && <p id="password-hint">Use at least 10 characters.</p>}
          </div>
          {error && (
            <p role="alert" className="login-error">
              {error}
            </p>
          )}
          <Button
            className="login-submit"
            type="submit"
            disabled={isLoading}
            aria-disabled={busy || isLoading}
            aria-busy={busy}
          >
            {busy
              ? setup
                ? "Creating administrator…"
                : "Signing in…"
              : setup
                ? "Create administrator"
                : "Sign in"}
          </Button>
        </form>
      </section>
      <div className="login-art">
        <img src="/sign-in/artwork.svg" alt="" loading="lazy" />
      </div>
    </main>
  );
}
