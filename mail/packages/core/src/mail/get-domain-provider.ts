import {
  getMailboxSecret,
  getUserDomain,
  listUserDomains,
  saveUserDomain,
  setMailboxSecret,
} from "../data/accounts";
import { verifyRecords } from "../dns/doh";
import { parseZoneFile, synthesizeZone } from "../dns/parse-zone";
import { summarizeRequiredDnsChecks } from "../dns/records";
import {
  getMailHostname,
  isDemoMode,
  isDemoSandboxMode,
} from "../env";
import { StalwartClient } from "../stalwart/client";
import type { SessionUser } from "../session-user";
import type { DomainProvider } from "./provider";
import type { DomainSetup } from "./types";

export function getDomainProvider(user: SessionUser): DomainProvider {
  return isDemoMode() ? createDemoDomainProvider(user) : createStalwartDomainProvider(user);
}

function domainStatus(checks: DomainSetup["checks"], name: string) {
  const required = summarizeRequiredDnsChecks(checks, name);
  return required.ready ? "ok" : required.okCount > 0 ? "partial" : "pending";
}

function createDemoDomainProvider(user: SessionUser): DomainProvider {
  return {
    listDomains: () => listUserDomains(user),
    async addDomain(name, mailboxLocalPart, password) {
      const records = parseZoneFile(synthesizeZone(name, getMailHostname()));
      const setup: DomainSetup = {
        id: `dom_${name.replace(/\W/g, "_")}`,
        name,
        status: "pending",
        records,
        checks: records.map((record) => ({ ...record, ok: false })),
        mailbox: `${mailboxLocalPart}@${name}`,
      };
      if (password) {
        await setMailboxSecret(user, setup.mailbox ?? user.email, password);
      }
      return saveUserDomain(user, setup);
    },
    async verifyDomain(id) {
      const current = await getUserDomain(user, id);
      if (!current) throw new Error("Domain not found");
      const checks = isDemoSandboxMode()
        ? current.records.map((record) => ({ ...record, ok: true }))
        : await verifyRecords(current.records, current.name);
      return saveUserDomain(user, {
        ...current,
        checks,
        status: domainStatus(checks, current.name),
        lastCheckedAt: new Date().toISOString(),
      });
    },
  };
}

function createStalwartDomainProvider(user: SessionUser): DomainProvider {
  const admin = StalwartClient.fromEnv();
  return {
    listDomains: () => listUserDomains(user),
    async addDomain(name, mailboxLocalPart, password) {
      const created = await admin.createDomain(name);
      let entry = created.created?.new1;
      if (!entry?.id) {
        const existing = await admin.queryDomain(name);
        const id = existing.ids?.[0];
        if (id) entry = (await admin.getDomain(id)).list?.[0];
      }

      const records = parseZoneFile(
        entry?.dnsZoneFile ?? synthesizeZone(name, getMailHostname()),
      );
      const secret =
        password ?? (await getMailboxSecret(user)) ?? crypto.randomUUID();
      let stalwartAccountId: string | undefined;
      if (entry?.id) {
        const account = await admin.createAccount(
          mailboxLocalPart,
          entry.id,
          secret,
        );
        stalwartAccountId = account.created?.new1?.id;
      }

      const setup: DomainSetup = {
        id: entry?.id ?? `dom_${name.replace(/\W/g, "_")}`,
        name,
        status: "pending",
        records,
        checks: records.map((record) => ({ ...record, ok: false })),
        mailbox: `${mailboxLocalPart}@${name}`,
      };
      await setMailboxSecret(
        user,
        setup.mailbox ?? user.email,
        secret,
        stalwartAccountId,
      );
      return saveUserDomain(user, setup);
    },
    async verifyDomain(id) {
      const current = await getUserDomain(user, id);
      if (!current) throw new Error("Domain not found");
      let records = current.records;
      try {
        const zone = (await admin.getDomain(id)).list?.[0]?.dnsZoneFile;
        if (zone) records = parseZoneFile(zone);
      } catch {
        // Cached records keep verification available if Stalwart is unreachable.
      }
      const checks = await verifyRecords(records, current.name);
      return saveUserDomain(user, {
        ...current,
        records,
        checks,
        status: domainStatus(checks, current.name),
        lastCheckedAt: new Date().toISOString(),
      });
    },
  };
}
