import "server-only";

import { getMailboxMetadata } from "../data/accounts";
import {
  findStoredMailAccount,
  listStoredMailAccounts,
} from "../data/mail-accounts";
import { getLastMailAccountId } from "../data/preferences";
import { demoConnectedAccounts } from "../demo/accounts";
import { isDemoMode } from "../env";
import type { SessionUser } from "../session-user";
import { getMailConnectorDefinition } from "./connectors";
import type { MailAccount, MailConnectorId } from "./types";

export const HOSTED_MAIL_ACCOUNT_ID = "hosted";

export function createHostedMailAccount(
  user: SessionUser,
  mailbox?: { email: string } | null,
): MailAccount {
  return {
    id: HOSTED_MAIL_ACCOUNT_ID,
    connector: "hosted",
    email: mailbox?.email ?? user.email,
    displayName: user.name,
    image: user.image,
    status: mailbox ? "connected" : "setup",
    capabilities: [
      ...getMailConnectorDefinition("hosted").capabilities,
    ],
    syncRevision: 0,
  };
}

export async function listMailAccounts(user: SessionUser): Promise<MailAccount[]> {
  const [mailbox, connected] = await Promise.all([
    getMailboxMetadata(user),
    isDemoMode() ? Promise.resolve([]) : listStoredMailAccounts(user.id),
  ]);

  const hosted = createHostedMailAccount(user, mailbox);

  // Demo servers have no database, but every demo user has two sample
  // Gmail accounts connected so multi-account flows can be tried.
  if (user.id.startsWith("mynd:")) return [hosted];
  if (isDemoMode()) return [hosted, ...demoConnectedAccounts(user)];

  return [hosted, ...connected.map(storedMailAccountToDescriptor)];
}

export async function resolveMailAccount(
  user: SessionUser,
  accountId?: string | null,
) {
  if (!accountId && user.id.startsWith("mynd:")) {
    return (await listMailAccounts(user))[0];
  }
  if (!accountId) {
    const [accounts, lastAccountId] = await Promise.all([
      listMailAccounts(user),
      getLastMailAccountId(user),
    ]);
    const last = accounts.find((account) => account.id === lastAccountId);
    // A mailbox that needs reconnecting would bounce every plain /mail link
    // to settings, so fall back to one that works.
    if (last && last.status !== "reauthorize") return last;
    return defaultMailAccount(accounts);
  }

  if (accountId === HOSTED_MAIL_ACCOUNT_ID) {
    return (await listMailAccounts(user))[0];
  }

  if (isDemoMode() || user.id.startsWith("mynd:")) {
    const account = (await listMailAccounts(user)).find(
      (item) => item.id === accountId,
    );
    if (!account) throw new Error("Mail account not found.");
    return account;
  }

  const stored = await findStoredMailAccount(user.id, accountId);
  if (!stored) throw new Error("Mail account not found.");
  return storedMailAccountToDescriptor(stored);
}

/**
 * The mailbox to open when none is chosen: a connected Gmail account beats
 * a hosted mailbox that is still being set up. The demo's hosted work inbox
 * is the one worth landing on, so it stays first there.
 */
export function defaultMailAccount(accounts: MailAccount[]) {
  if (isDemoMode()) return accounts[0];
  return (
    accounts.find(
      (account) =>
        account.connector !== "hosted" && account.status === "connected",
    ) ?? accounts[0]
  );
}

function storedMailAccountToDescriptor(
  row: Awaited<ReturnType<typeof listStoredMailAccounts>>[number],
): MailAccount {
  if (row.connector !== "gmail") {
    throw new Error(`Unsupported mail connector: ${row.connector}`);
  }
  const connector = row.connector as MailConnectorId;
  return {
    id: row.id,
    connector,
    email: row.email,
    displayName: row.displayName,
    image: row.image,
    status: row.status === "reauthorize" ? "reauthorize" : "connected",
    capabilities: [...getMailConnectorDefinition(connector).capabilities],
    syncRevision: row.syncRevision,
  };
}
