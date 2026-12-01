import { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { Button } from "@/components/ui/button";
import { colors, fonts, radius, space } from "@/theme/tokens.stylex";
import { authClient } from "@redakt/core/auth-client";
import type { LoginFields } from "@redakt/core/login";

const styles = stylex.create({
  form: {
    display: "flex",
    flexDirection: "column",
    gap: space[3],
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: space[1],
  },
  label: {
    fontSize: fonts.captionSize,
    fontWeight: 500,
    color: colors.textMuted,
  },
  input: {
    height: 32,
    borderWidth: 0,
    borderRadius: radius.md,
    paddingInline: space[3],
    fontSize: fonts.uiSize,
    color: colors.text,
    backgroundColor: colors.surface,
    "::placeholder": {
      color: colors.textFaint,
    },
    "@media (max-width: 640px)": {
      fontSize: "16px",
      height: 40,
    },
  },
  invalid: {
    boxShadow: `0 0 0 1px ${colors.danger}`,
  },
  error: {
    fontSize: fonts.captionSize,
    color: colors.text,
  },
  switch: {
    alignItems: "center",
    borderWidth: 0,
    backgroundColor: "transparent",
    color: colors.textMuted,
    display: "inline-flex",
    fontFamily: "inherit",
    fontSize: fonts.captionSize,
    justifyContent: "center",
    lineHeight: fonts.captionLine,
    minHeight: 32,
    cursor: "pointer",
    padding: 0,
    textAlign: "center",
    textDecoration: "none",
    "@media (max-width: 640px)": {
      minHeight: 44,
    },
    "@media (hover: hover)": {
      ":hover": { color: colors.text },
    },
  },
  separator: {
    display: "flex",
    alignItems: "center",
    gap: space[2],
    color: colors.textFaint,
    fontSize: fonts.captionSize,
    "::before": {
      content: '""',
      height: 1,
      flex: 1,
      backgroundColor: colors.line,
    },
    "::after": {
      content: '""',
      height: 1,
      flex: 1,
      backgroundColor: colors.line,
    },
  },
});

export function LoginForm({
  initialLogin,
  initialError,
  googleEnabled,
  addingAccount = false,
}: {
  initialLogin: LoginFields;
  initialError?: string;
  googleEnabled: boolean;
  addingAccount?: boolean;
}) {
  const [email, setEmail] = useState(initialLogin.email);
  const [password, setPassword] = useState(initialLogin.password);
  const [error, setError] = useState(initialError ?? "");
  const [accountReady, setAccountReady] = useState(!addingAccount);

  useEffect(() => {
    if (!addingAccount) return;
    let cancelled = false;
    void fetch("/api/auth/multi-session/preserve-current", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
      .then((response) => {
        if (cancelled) return;
        if (response.ok) {
          setAccountReady(true);
          return;
        }
        setError(
          "Unable to keep your current account signed in. Return to your inbox and try again.",
        );
      })
      .catch(() => {
        if (cancelled) return;
        setError(
          "Unable to keep your current account signed in. Return to your inbox and try again.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [addingAccount]);

  return (
    <form
      {...stylex.props(styles.form)}
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        const demo = await fetch("/api/auth/demo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        if (demo.ok) {
          window.location.replace("/mail/inbox");
          return;
        }
        if (!accountReady) return;
        const result = await authClient.signIn.email({ email, password });
        if (result.error) {
          setError("Unable to sign in. Check email and password, then try again.");
          return;
        }
        window.location.replace("/mail");
      }}
    >
      <label {...stylex.props(styles.field)}>
        <span {...stylex.props(styles.label)}>Email</span>
        <input
          {...stylex.props(styles.input, error ? styles.invalid : null)}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          type="email"
          name="email"
          placeholder="you@acme.com"
          autoComplete="username"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "login-error" : undefined}
        />
      </label>
      <label {...stylex.props(styles.field)}>
        <span {...stylex.props(styles.label)}>Password</span>
        <input
          {...stylex.props(styles.input, error ? styles.invalid : null)}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          type="password"
          name="password"
          autoComplete="current-password"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "login-error" : undefined}
        />
      </label>
      <Button type="submit" disabled={!accountReady}>
        {addingAccount
          ? accountReady
            ? "Add account"
            : "Preparing account switcher…"
          : "Open inbox"}
      </Button>
      {googleEnabled ? (
        <>
          <div aria-hidden="true" {...stylex.props(styles.separator)}>
            or
          </div>
          <GoogleSignInButton
            disabled={!accountReady}
            addingAccount={addingAccount}
            onStart={() => setError("")}
          />
        </>
      ) : null}
      <a
        href={addingAccount ? "/onboarding?add=account" : "/onboarding"}
        {...stylex.props(styles.switch)}
      >
        {addingAccount ? "Create another account" : "Create an account"}
      </a>
      {addingAccount ? (
        <a href="/mail" {...stylex.props(styles.switch)}>
          Back to inbox
        </a>
      ) : null}
      {error ? (
        <div id="login-error" role="alert" {...stylex.props(styles.error)}>
          {error}
        </div>
      ) : null}
    </form>
  );
}
