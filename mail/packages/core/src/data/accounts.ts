import { and, eq } from "drizzle-orm";
import {
  decryptSecret,
  encryptSecret,
  storedSecretNeedsRotation,
} from "../crypto/secret";
import {
  findDemoUser,
  getDemoDomain,
  listDemoDomains,
  listDemoSent,
  saveDemoDomain,
  saveDemoSent,
  updateDemoMailboxSecret,
  updateDemoUserName,
} from "../demo/store";
import { getDb } from "../db";
import { domains, mailboxes } from "../db/schema";
import { summarizeRequiredDnsChecks } from "../dns/records";
import { isDemoMode } from "../env";
import type { DomainSetup, ThreadDetail } from "../mail/types";
import type { SessionUser } from "../session-user";
import { StalwartClient } from "../stalwart/client";

function db() {
  return getDb();
}

export async function updateUserName(user: SessionUser, name: string) {
  if (isDemoMode()) {
    const next = updateDemoUserName(user.id, name);
    return next ? { ...user, name: next.name } : user;
  }
  return { ...user, name };
}

export async function listUserDomains(user: SessionUser) {
  if (isDemoMode()) return listDemoDomains(user.id);
  const rows = await db().select().from(domains).where(eq(domains.userId, user.id));
  return rows.map(rowToDomain);
}

export async function getUserDomain(user: SessionUser, id: string) {
  if (isDemoMode()) return getDemoDomain(user.id, id);
  const [row] = await db().select().from(domains).where(eq(domains.id, id));
  if (!row || row.userId !== user.id) return null;
  return rowToDomain(row);
}

export async function saveUserDomain(user: SessionUser, domain: DomainSetup) {
  if (isDemoMode()) return saveDemoDomain(user.id, domain);
  const required = summarizeRequiredDnsChecks(domain.checks, domain.name);
  const cached = JSON.stringify({
    records: domain.records,
    checks: domain.checks,
    mailbox: domain.mailbox,
  });
  await db()
    .insert(domains)
    .values({
      id: domain.id,
      userId: user.id,
      name: domain.name,
      status: domain.status,
      stalwartId: domain.id,
      zoneCache: cached,
      lastCheckedAt: domain.lastCheckedAt ? new Date(domain.lastCheckedAt) : null,
      okCount: required.okCount,
    })
    .onConflictDoUpdate({
      target: domains.id,
      set: {
        status: domain.status,
        zoneCache: cached,
        lastCheckedAt: domain.lastCheckedAt
          ? new Date(domain.lastCheckedAt)
          : null,
        okCount: required.okCount,
      },
    });
  return domain;
}

export async function setMailboxSecret(
  user: SessionUser,
  email: string,
  secret: string,
  stalwartAccountId?: string,
) {
  if (isDemoMode()) {
    updateDemoMailboxSecret(user.id, secret);
    return;
  }
  const encrypted = encryptSecret(secret);
  const [existing] = await db().select().from(mailboxes).where(eq(mailboxes.userId, user.id));
  if (existing) {
    await db()
      .update(mailboxes)
      .set({ email, secret: encrypted, stalwartAccountId })
      .where(eq(mailboxes.id, existing.id));
    return;
  }
  await db().insert(mailboxes).values({
    id: `mbx_${user.id}`,
    userId: user.id,
    email,
    secret: encrypted,
    stalwartAccountId,
  });
}

export async function deleteUserMailData(userId: string) {
  const [domainRows, mailboxRows] = await Promise.all([
    db().select().from(domains).where(eq(domains.userId, userId)),
    db().select().from(mailboxes).where(eq(mailboxes.userId, userId)),
  ]);
  if (domainRows.length === 0 && mailboxRows.length === 0) return;

  const admin = StalwartClient.fromEnv();
  const storedAccountIds = mailboxRows.flatMap((mailbox) =>
    mailbox.stalwartAccountId ? [mailbox.stalwartAccountId] : [],
  );
  const storedAccounts = await admin.getAccounts(storedAccountIds);
  const accountIds = new Set((storedAccounts.list ?? []).map((account) => account.id));
  const domainIds = new Set<string>();
  const dkimSignatureIds = new Set<string>();
  for (const domain of domainRows) {
    const matchingDomains = await admin.queryDomain(domain.name);
    for (const domainId of matchingDomains.ids ?? []) {
      const fetched = await admin.getDomain(domainId);
      if (!fetched.list?.some((item) => item.id === domainId && item.name === domain.name)) {
        continue;
      }
      domainIds.add(domainId);
      const [accounts, dkimSignatures] = await Promise.all([
        admin.queryAccounts(domainId),
        admin.queryDkimSignatures(domainId),
      ]);
      for (const id of accounts.ids ?? []) accountIds.add(id);
      for (const id of dkimSignatures.ids ?? []) dkimSignatureIds.add(id);
    }
  }

  await admin.deleteAccounts([...accountIds]);
  await admin.deleteDkimSignatures([...dkimSignatureIds]);
  await admin.deleteDomains([...domainIds]);
}

export async function getMailboxSecret(user: SessionUser) {
  if (isDemoMode()) {
    return findDemoUser(user.id)?.mailboxSecret ?? null;
  }
  const [row] = await db().select().from(mailboxes).where(eq(mailboxes.userId, user.id));
  if (!row) return null;
  const secret = decryptSecret(row.secret);
  if (storedSecretNeedsRotation(row.secret)) {
    await db()
      .update(mailboxes)
      .set({ secret: encryptSecret(secret) })
      .where(and(eq(mailboxes.id, row.id), eq(mailboxes.secret, row.secret)));
  }
  return secret;
}

export async function getMailboxMetadata(user: SessionUser) {
  if (isDemoMode()) {
    const demo = findDemoUser(user.id);
    return demo ? { email: demo.email } : null;
  }
  const [row] = await db()
    .select({ email: mailboxes.email })
    .from(mailboxes)
    .where(eq(mailboxes.userId, user.id));
  return row ?? null;
}

export async function listUserSent(user: SessionUser) {
  if (!isDemoMode()) return [];
  return listDemoSent(user.id);
}

export async function saveUserSent(user: SessionUser, thread: ThreadDetail) {
  if (!isDemoMode()) return thread;
  return saveDemoSent(user.id, thread);
}

function rowToDomain(row: typeof domains.$inferSelect): DomainSetup {
  const cached = row.zoneCache
    ? (JSON.parse(row.zoneCache) as Pick<DomainSetup, "records" | "checks" | "mailbox">)
    : { records: [], checks: [], mailbox: undefined };
  return {
    id: row.id,
    name: row.name,
    status: (row.status as DomainSetup["status"]) ?? "pending",
    records: cached.records ?? [],
    checks: cached.checks ?? [],
    mailbox: cached.mailbox,
    lastCheckedAt: row.lastCheckedAt?.toISOString(),
  };
}
