import { useState } from "react";
import { useRouter } from "@/components/routing/navigation";
import { useMailShell } from "@/components/shell/app-shell";
import { DomainSetupPane } from "@/components/shell/domain-setup";
import type { DomainSetup } from "@redakt/core/mail/types";
import { SettingsCard, SettingsPage } from "./settings-ui";

export function DomainsSettings() {
  const router = useRouter();
  const { domain, setDomain } = useMailShell();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function readDomain(response: Response | null) {
    const json = response
      ? ((await response.json().catch(() => null)) as {
          domain?: DomainSetup;
          error?: string;
        } | null)
      : null;
    if (!response?.ok || !json?.domain) {
      throw new Error(
        json?.error ??
          "Unable to update the domain. Check your connection and try again.",
      );
    }
    setDomain(json.domain);
    router.refresh();
  }

  return (
    <SettingsPage
      title="Domains & delivery"
      description="Add a mail domain, copy its DNS records, and check delivery readiness."
    >
      <SettingsCard title={domain ? domain.name : "Add a domain"}>
        <DomainSetupPane
          domain={domain}
          busy={busy}
          error={error}
          onDomain={setDomain}
          onCreate={async (name, mailbox) => {
            setBusy(true);
            setError("");
            try {
              await readDomain(
                await fetch("/api/domains", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ name, mailbox }),
                }).catch(() => null),
              );
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Unable to add the domain. Check the address and try again.",
              );
            } finally {
              setBusy(false);
            }
          }}
          onVerify={async () => {
            if (!domain) return;
            setBusy(true);
            setError("");
            try {
              await readDomain(
                await fetch(`/api/domains/${domain.id}/verify`, {
                  method: "POST",
                }).catch(() => null),
              );
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Unable to check DNS. Check your connection and try again.",
              );
            } finally {
              setBusy(false);
            }
          }}
        />
      </SettingsCard>
    </SettingsPage>
  );
}
