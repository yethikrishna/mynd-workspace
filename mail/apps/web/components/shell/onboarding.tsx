import { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button } from "@/components/ui/button";
import { DnsRecords } from "@/components/shell/dns-records";
import { Icons } from "@/components/ui/icons";
import { colors, elevation, fonts, radius, space } from "@/theme/tokens.stylex";
import { authClient } from "@redakt/core/auth-client";
import { getGmailAuthorizationOptions } from "@redakt/core/google/oauth";
import type { DomainSetup } from "@redakt/core/mail/types";

const steps = ["domain", "mailbox", "name", "dns"] as const;
type CustomDomainStep = (typeof steps)[number];
type Step = "provider" | CustomDomainStep;

const copy: Record<Step, { title: string; lead: string }> = {
  provider: {
    title: "How do you want to use Redakt?",
    lead: "Connect Gmail or set up email on a domain you own.",
  },
  domain: {
    title: "What domain should receive mail?",
    lead: "Enter a domain you already own.",
  },
  mailbox: {
    title: "Create your first mailbox",
    lead: "You’ll sign in with this address.",
  },
  name: {
    title: "What’s your name?",
    lead: "This name appears on mail you send.",
  },
  dns: {
    title: "Add DNS records",
    lead: "Add the four required records first. Recommended settings can improve delivery.",
  },
};

const styles = stylex.create({
  stage: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.shell,
    paddingInline: space[5],
    paddingBlock: space[6],
  },
  stack: {
    width: "min(400px, 100%)",
    display: "flex",
    flexDirection: "column",
    gap: space[4],
  },
  wide: {
    width: "min(560px, 100%)",
  },
  meta: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
  },
  mark: {
    fontSize: fonts.microSize,
    lineHeight: fonts.microLine,
    letterSpacing: fonts.microTrack,
    color: colors.textFaint,
    fontWeight: 550,
    textTransform: "uppercase",
  },
  progress: {
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    color: colors.textFaint,
    fontVariantNumeric: "tabular-nums",
  },
  copy: {
    display: "flex",
    flexDirection: "column",
    gap: space[2],
  },
  title: {
    fontSize: fonts.displaySize,
    lineHeight: 1.15,
    fontWeight: 500,
    color: colors.text,
    letterSpacing: "-0.03em",
    textWrap: "balance",
  },
  lead: {
    fontSize: fonts.bodySize,
    lineHeight: fonts.bodyLine,
    color: colors.textMuted,
    maxWidth: "48ch",
    textWrap: "pretty",
  },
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
    width: "100%",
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
  hint: {
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    color: colors.textFaint,
    fontVariantNumeric: "tabular-nums",
  },
  error: {
    fontSize: fonts.captionSize,
    color: colors.text,
  },
  actions: {
    display: "flex",
    flexDirection: "column",
    gap: space[3],
  },
  providerList: {
    display: "flex",
    flexDirection: "column",
    gap: space[2],
  },
  providerChoice: {
    display: "flex",
    alignItems: "center",
    gap: space[3],
    width: "100%",
    minHeight: 76,
    padding: space[3],
    borderWidth: 0,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceGlass,
    backgroundImage: colors.raised,
    backdropFilter: "blur(16px)",
    boxShadow: elevation.control,
    color: colors.text,
    cursor: "pointer",
    fontFamily: "inherit",
    textAlign: "start",
    ":disabled": { opacity: 0.45, cursor: "not-allowed" },
    ":active:not(:disabled)": { transform: "scale(0.96)" },
    ":focus-visible": {
      outlineWidth: 2,
      outlineStyle: "solid",
      outlineColor: colors.text,
      outlineOffset: 2,
    },
    "@media (prefers-reduced-motion: no-preference)": {
      transitionProperty: "box-shadow, transform",
      transitionDuration: "150ms",
      transitionTimingFunction: "ease-out",
    },
    "@media (hover: hover)": {
      ":hover:not(:disabled)": { boxShadow: elevation.lift },
    },
  },
  providerIcon: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 40,
    height: 40,
    flexShrink: 0,
    borderRadius: radius.lg,
    color: colors.textMuted,
  },
  providerLogo: {
    display: "block",
  },
  providerDetails: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
    minWidth: 0,
  },
  providerTitle: {
    fontSize: fonts.uiSize,
    lineHeight: fonts.uiLine,
    fontWeight: 600,
  },
  providerDescription: {
    color: colors.textMuted,
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    textWrap: "pretty",
  },
  switch: {
    borderWidth: 0,
    backgroundColor: "transparent",
    color: colors.textMuted,
    fontFamily: "inherit",
    fontSize: fonts.captionSize,
    lineHeight: fonts.captionLine,
    cursor: "pointer",
    padding: 0,
    textAlign: "center",
    ":disabled": { opacity: 0.45, cursor: "not-allowed" },
    "@media (hover: hover)": {
      ":hover": { color: colors.text },
    },
  },
});

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={id} {...stylex.props(styles.field)}>
      <span {...stylex.props(styles.label)}>{label}</span>
      {children}
    </label>
  );
}

export function Onboarding({
  authenticated,
  addingAccount = false,
  googleEnabled,
  initialError,
  initialName,
}: {
  authenticated: boolean;
  addingAccount?: boolean;
  googleEnabled: boolean;
  initialError?: string;
  initialName?: string;
}) {
  const [step, setStep] = useState<Step>(
    googleEnabled ? "provider" : "domain",
  );
  const [name, setName] = useState(initialName ?? "");
  const [password, setPassword] = useState("");
  const [domainName, setDomainName] = useState("");
  const [mailbox, setMailbox] = useState("");
  const [domain, setDomain] = useState<DomainSetup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError ?? "");
  const [invalid, setInvalid] = useState(false);
  const [accountReady, setAccountReady] = useState(!addingAccount);

  const index = step === "provider" ? -1 : steps.indexOf(step);
  const text = copy[step];

  const go = (next: Step) => {
    setError("");
    setInvalid(false);
    setStep(next);
  };

  const back = () => {
    if (step === "provider") {
      window.location.assign(addingAccount ? "/?add=account" : "/");
      return;
    }
    if (index === 0) {
      if (googleEnabled) go("provider");
      else window.location.assign("/");
      return;
    }
    go(steps[index - 1]);
  };

  const finish = () => {
    window.location.replace("/mail/inbox");
  };

  const startGmail = async () => {
    if (!googleEnabled || busy || !accountReady) return;
    setBusy(true);
    setError("");
    try {
      const options = getGmailAuthorizationOptions(
        addingAccount
          ? "/onboarding?add=account&auth=gmail"
          : "/onboarding?auth=gmail",
      );
      const result = authenticated
        ? await authClient.linkSocial(options)
        : await authClient.signIn.social(options);
      if (!result.error) return;
    } catch {
      // Keep failed popup and network starts recoverable in place.
    }
    setBusy(false);
    setError("Unable to connect Gmail. Check your connection and try again.");
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accountReady) return;
    setError("");

    if (step === "domain") {
      if (!domainName.trim() || !domainName.includes(".")) {
        setInvalid(true);
        setError("Enter a domain like acme.com.");
        return;
      }
      go("mailbox");
      return;
    }

    if (step === "mailbox") {
      if (!mailbox.trim() || !password) {
        setInvalid(true);
        setError("Enter a mailbox name and a password.");
        return;
      }
      const host = domainName.trim().toLowerCase();
      const local = mailbox.trim().toLowerCase();
      const address = `${local}@${host}`;
      setBusy(true);
      if (!authenticated) {
        const demo = await fetch("/api/auth/demo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: address, password, name: local }),
        });
        if (!demo.ok) {
          const created = await authClient.signUp.email({
            name: local,
            email: address,
            password,
          });
          if (created.error) {
            const signedIn = await authClient.signIn.email({
              email: address,
              password,
            });
            if (signedIn.error) {
              setBusy(false);
              setError(
                created.error.message ===
                  "User already exists. Use another email."
                  ? "This mailbox already exists. Sign in from the login screen, or pick a different name."
                  : "Unable to create this mailbox. Use at least 8 characters for the password, then try again.",
              );
              setInvalid(true);
              return;
            }
          }
        }
      }
      const res = await fetch("/api/domains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: host, mailbox: local, password }),
      });
      setBusy(false);
      if (!res.ok) {
        setError("Unable to add this domain. Check the name, then try again.");
        setInvalid(true);
        return;
      }
      const json = (await res.json()) as { domain: DomainSetup };
      setDomain(json.domain);
      go("name");
      return;
    }

    if (step === "name") {
      if (!name.trim()) {
        setInvalid(true);
        setError("Enter the name that should appear on mail you send.");
        return;
      }
      await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      go("dns");
    }
  };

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

  useEffect(() => {
    if (!authenticated) return;
    let cancelled = false;
    void (async () => {
      const list = await fetch("/api/domains");
      if (!list.ok) return;
      const json = (await list.json()) as { domains: DomainSetup[] };
      const next = json.domains[0];
      if (cancelled || !next) return;
      setDomain(next);
      setStep("dns");
      const res = await fetch(`/api/domains/${next.id}/verify`, { method: "POST" });
      if (cancelled || !res.ok) return;
      const body = (await res.json()) as { domain: DomainSetup };
      setDomain(body.domain);
    })();
    return () => {
      cancelled = true;
    };
  }, [authenticated]);

  const checkDns = async () => {
    if (!domain) return;
    setBusy(true);
    setError("");
    const res = await fetch(`/api/domains/${domain.id}/verify`, { method: "POST" });
    setBusy(false);
    if (!res.ok) {
      setError("Unable to refresh DNS. Try again.");
      return;
    }
    const json = (await res.json()) as { domain: DomainSetup };
    setDomain(json.domain);
  };

  const mailboxPreview = domainName.trim()
    ? `${(mailbox.trim() || "you").toLowerCase()}@${domainName.trim().toLowerCase()}`
    : null;

  return (
    <main id="main" {...stylex.props(styles.stage)}>
      <div {...stylex.props(styles.stack, step === "dns" && styles.wide)}>
        <div {...stylex.props(styles.meta)}>
          <div {...stylex.props(styles.mark)}>Redakt</div>
          <div {...stylex.props(styles.progress)}>
            {step === "provider"
              ? "Choose email"
              : `Step ${index + 1} of ${steps.length}`}
          </div>
        </div>
        <div {...stylex.props(styles.copy)}>
          <h1 {...stylex.props(styles.title)}>{text.title}</h1>
          <p {...stylex.props(styles.lead)}>{text.lead}</p>
        </div>

        {step === "provider" ? (
          <div {...stylex.props(styles.form)}>
            <div {...stylex.props(styles.providerList)}>
              {googleEnabled ? (
                <button
                  type="button"
                  disabled={busy || !accountReady}
                  onClick={startGmail}
                  {...stylex.props(styles.providerChoice)}
                >
                  <span {...stylex.props(styles.providerIcon)}>
                    <img
                      src="/providers/gmail.svg"
                      alt=""
                      width={24}
                      height={19}
                      {...stylex.props(styles.providerLogo)}
                    />
                  </span>
                  <span {...stylex.props(styles.providerDetails)}>
                    <span {...stylex.props(styles.providerTitle)}>
                      {busy ? "Opening Google…" : "Connect Gmail"}
                    </span>
                    <span {...stylex.props(styles.providerDescription)}>
                      Use your Google account to read, send, and organize Gmail.
                    </span>
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                disabled={busy || !accountReady}
                onClick={() => go("domain")}
                {...stylex.props(styles.providerChoice)}
              >
                <span {...stylex.props(styles.providerIcon)}>
                  <Icons.world size={20} />
                </span>
                <span {...stylex.props(styles.providerDetails)}>
                  <span {...stylex.props(styles.providerTitle)}>
                    Set up a custom domain
                  </span>
                  <span {...stylex.props(styles.providerDescription)}>
                    Create a mailbox on a domain you own and configure its DNS.
                  </span>
                </span>
              </button>
            </div>
            {addingAccount && !accountReady && !error ? (
              <div role="status" {...stylex.props(styles.hint)}>
                Preparing account switcher…
              </div>
            ) : null}
            {error ? (
              <div role="alert" {...stylex.props(styles.error)}>
                {error}
              </div>
            ) : null}
            <button
              type="button"
              disabled={busy}
              {...stylex.props(styles.switch)}
              onClick={back}
            >
              Sign in instead
            </button>
          </div>
        ) : step === "dns" ? (
          <div {...stylex.props(styles.form)}>
            {domain ? (
              <DnsRecords
                domain={domain}
                busy={busy}
                error={error}
                onDomain={setDomain}
                onRefresh={checkDns}
              />
            ) : null}
            <div {...stylex.props(styles.actions)}>
              <Button type="button" onClick={finish}>
                Open inbox
              </Button>
              <button type="button" {...stylex.props(styles.switch)} onClick={back}>
                Back
              </button>
            </div>
          </div>
        ) : (
          <form {...stylex.props(styles.form)} onSubmit={onSubmit}>
            {step === "domain" ? (
              <Field id="onboard-domain" label="Domain">
                <input
                  id="onboard-domain"
                  {...stylex.props(styles.input, invalid && styles.invalid)}
                  value={domainName}
                  onChange={(event) => setDomainName(event.target.value)}
                  name="domain"
                  placeholder="acme.com"
                  autoComplete="url"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus
                  aria-invalid={invalid || undefined}
                  aria-describedby={error ? "onboard-error" : undefined}
                />
              </Field>
            ) : null}
            {step === "mailbox" ? (
              <>
                <Field id="onboard-mailbox" label="Mailbox">
                  <input
                    id="onboard-mailbox"
                    {...stylex.props(styles.input, invalid && styles.invalid)}
                    value={mailbox}
                    onChange={(event) => setMailbox(event.target.value)}
                    name="mailbox"
                    placeholder="you"
                    autoComplete="username"
                    autoFocus
                    aria-invalid={invalid || undefined}
                    aria-describedby={error ? "onboard-error" : undefined}
                  />
                </Field>
                {mailboxPreview ? (
                  <div {...stylex.props(styles.hint)}>{mailboxPreview}</div>
                ) : null}
                <Field id="onboard-password" label="Password">
                  <input
                    id="onboard-password"
                    {...stylex.props(styles.input, invalid && styles.invalid)}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    type="password"
                    name="password"
                    autoComplete="new-password"
                    aria-invalid={invalid || undefined}
                    aria-describedby={error ? "onboard-error" : undefined}
                  />
                </Field>
              </>
            ) : null}
            {step === "name" ? (
              <Field id="onboard-name" label="Name">
                <input
                  id="onboard-name"
                  {...stylex.props(styles.input, invalid && styles.invalid)}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  name="name"
                  placeholder="Ada Meridian"
                  autoComplete="name"
                  autoFocus
                  aria-invalid={invalid || undefined}
                  aria-describedby={error ? "onboard-error" : undefined}
                />
              </Field>
            ) : null}
            {error ? (
              <div id="onboard-error" role="alert" {...stylex.props(styles.error)}>
                {error}
              </div>
            ) : null}
            <div {...stylex.props(styles.actions)}>
              <Button type="submit" disabled={busy}>
                Continue
              </Button>
              <button type="button" {...stylex.props(styles.switch)} onClick={back}>
                Back
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
