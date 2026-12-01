import { createServerFn } from "@tanstack/react-start";
import {
  applyMailCollectionAppearances,
  listMailCollectionAppearances,
} from "@redakt/core/data/collection-appearances";
import { getAiSettings } from "@redakt/core/data/ai-settings";
import {
  getUserPreferences,
  rememberMailAccount,
} from "@redakt/core/data/preferences";
import { isDemoMode, isDemoSandboxMode } from "@redakt/core/env";
import {
  HOSTED_MAIL_ACCOUNT_ID,
  listMailAccounts,
  resolveMailAccount,
} from "@redakt/core/mail/accounts";
import { getDomainProvider } from "@redakt/core/mail/get-domain-provider";
import { requiresGmailReauthorization } from "@redakt/core/gmail/reauthorization";
import {
  markGmailAccountConnected,
  markGmailReauthorizationRequired,
} from "@redakt/core/gmail/sync";
import { PAGE_SIZE } from "@redakt/core/mail/list-query";
import { threadQueryFromSearch } from "@redakt/core/mail/query-params";
import {
  folderTitle,
  isKnownMailView,
  isMailFolder,
  mailAccountsHref,
  mailFolderIds,
  mailViewFromSegment,
} from "@redakt/core/mail/routes";
import type { FolderCounts, ThreadDetail } from "@redakt/core/mail/types";
import { getStartSessionUser } from "./auth.server";
import { getStartMailProvider } from "./mail-provider.server";

const emptyFolderCounts = Object.fromEntries(
  mailFolderIds.map((folder) => [folder, 0]),
) as FolderCounts;

const gmailReauthorizationRedirect = {
  status: "redirect" as const,
  href: `${mailAccountsHref}?error=reauthorize`,
};

async function recoverGmailAuthorization(
  account: Awaited<ReturnType<typeof resolveMailAccount>>,
  error: unknown,
) {
  if (
    account.connector !== "gmail" ||
    !requiresGmailReauthorization(error)
  ) {
    throw error;
  }
  await markGmailReauthorizationRequired(account.id);
  return gmailReauthorizationRedirect;
}

async function requireStartUser() {
  const user = await getStartSessionUser();
  if (!user) throw new Error("Unauthorized");
  return user;
}

function serializableThreadDetail(detail: ThreadDetail) {
  return {
    ...detail,
    messages: detail.messages.map((message) => ({
      ...message,
      attachments: message.attachments.map((attachment) => ({
        ...attachment,
        content:
          attachment.content instanceof ArrayBuffer
            ? new Uint8Array(attachment.content)
            : attachment.content,
      })),
    })),
  };
}

function validateAccountInput(input: unknown) {
  if (
    !input ||
    typeof input !== "object" ||
    typeof (input as { accountId?: unknown }).accountId !== "string"
  ) {
    throw new Error("A mail account is required.");
  }
  return input as { accountId: string };
}

function validateFolderInput(input: unknown) {
  if (!input || typeof input !== "object") {
    throw new Error("A mail folder is required.");
  }
  const value = input as {
    accountId?: unknown;
    folderSegment?: unknown;
    queryString?: unknown;
  };
  if (
    typeof value.accountId !== "string" ||
    typeof value.folderSegment !== "string" ||
    typeof value.queryString !== "string"
  ) {
    throw new Error("A mail folder is required.");
  }
  return {
    accountId: value.accountId,
    folderSegment: value.folderSegment,
    queryString: value.queryString,
  };
}

function validateThreadInput(input: unknown) {
  const folder = validateFolderInput(input);
  const threadId = (input as { threadId?: unknown }).threadId;
  if (typeof threadId !== "string") {
    throw new Error("A conversation is required.");
  }
  return { ...folder, threadId };
}

export const getDefaultMailAccount = createServerFn({ method: "GET" }).handler(
  async () => resolveMailAccount(await requireStartUser()),
);

/** Records the inbox the user opened so plain /mail links return to it. */
export const rememberActiveMailAccount = createServerFn({ method: "POST" })
  .validator(validateAccountInput)
  .handler(async ({ data }) => {
    const user = await requireStartUser();
    const account = await resolveMailAccount(user, data.accountId);
    await rememberMailAccount(user, account.id);
    return account;
  });

export const getMailShellData = createServerFn({ method: "GET" })
  .validator(validateAccountInput)
  .handler(async ({ data }) => {
    const user = await requireStartUser();
    const accounts = await listMailAccounts(user);
    const account = accounts.find((item) => item.id === data.accountId);

    if (!account) return { status: "not-found" as const };

    const hostedSetup =
      account.connector === "hosted" && account.status === "setup";
    let provider: Awaited<ReturnType<typeof getStartMailProvider>> | null;
    let folderCounts: FolderCounts;
    let collections;
    let domains;
    let preferences;
    let aiSettings;
    try {
      provider = hostedSetup
        ? null
        : await getStartMailProvider(user, account.id);

      [folderCounts, collections, domains, preferences, aiSettings] =
        await Promise.all([
          provider
            ? provider.getFolderCounts()
            : Promise.resolve(emptyFolderCounts),
          provider
            ? Promise.all([
                provider.listCollections(),
                listMailCollectionAppearances(user, account.id),
              ]).then(([listed, appearances]) =>
                applyMailCollectionAppearances(listed, appearances),
              )
            : Promise.resolve([]),
          account.id === HOSTED_MAIL_ACCOUNT_ID
            ? getDomainProvider(user).listDomains()
            : Promise.resolve([]),
          getUserPreferences(user),
          getAiSettings(user),
        ]);
    } catch (error) {
      return recoverGmailAuthorization(account, error);
    }

    // The stored flag can outlive a brief Google failure. Gmail just
    // answered, so the grant works and the account is connected again.
    if (account.status === "reauthorize") {
      await markGmailAccountConnected(account.id);
      account.status = "connected";
    }

    const initialDomain =
      domains.find((domain) => domain.status !== "ok") ?? domains[0] ?? null;
    const demoMode = isDemoMode();

    return {
      status: "ready" as const,
      user,
      accounts,
      account,
      initialDomain,
      folderCounts,
      collections,
      initialPreferences: preferences,
      initialAiSettings: aiSettings,
      showDnsPendingBanner:
        !demoMode && account.id === HOSTED_MAIL_ACCOUNT_ID,
      demoMode,
      sandboxMode: isDemoSandboxMode(),
    };
  });

export const getFolderData = createServerFn({ method: "GET" })
  .validator(validateFolderInput)
  .handler(async ({ data }) => {
    const user = await requireStartUser();
    const folder = mailViewFromSegment(data.folderSegment);
    if (!folder) return { status: "not-found" as const };
    const account = await resolveMailAccount(user, data.accountId);

    try {
      const provider = await getStartMailProvider(user, data.accountId);
      const collections = isMailFolder(folder)
        ? []
        : applyMailCollectionAppearances(
            await provider.listCollections(),
            await listMailCollectionAppearances(user, provider.account.id),
          );
      if (!isKnownMailView(folder, collections)) {
        return { status: "not-found" as const };
      }

      const query = threadQueryFromSearch(
        new URLSearchParams(data.queryString),
      );
      const initialPage = await provider.listThreads(folder, {
        ...query,
        limit: PAGE_SIZE,
        offset: 0,
      });

      return {
        status: "ready" as const,
        folder,
        title: folderTitle(folder, collections),
        query,
        initialPage,
      };
    } catch (error) {
      return recoverGmailAuthorization(account, error);
    }
  });

export const getThreadData = createServerFn({ method: "GET" })
  .validator(validateThreadInput)
  .handler(async ({ data }) => {
    const user = await requireStartUser();
    const folder = mailViewFromSegment(data.folderSegment);
    if (!folder) return { status: "not-found" as const };
    const account = await resolveMailAccount(user, data.accountId);

    try {
      const provider = await getStartMailProvider(user, data.accountId);
      const [detail, collections] = await Promise.all([
        provider.getThread(data.threadId),
        isMailFolder(folder)
          ? Promise.resolve([])
          : Promise.all([
              provider.listCollections(),
              listMailCollectionAppearances(user, provider.account.id),
            ]).then(([listed, appearances]) =>
              applyMailCollectionAppearances(listed, appearances),
            ),
      ]);
      if (!detail || !isKnownMailView(folder, collections)) {
        return { status: "not-found" as const };
      }

      const search = new URLSearchParams(data.queryString);
      return {
        status: "ready" as const,
        folder,
        detail: serializableThreadDetail(detail),
        query: threadQueryFromSearch(search),
        initialReplyMode:
          search.get("reply") === "1" ? ("reply" as const) : undefined,
      };
    } catch (error) {
      return recoverGmailAuthorization(account, error);
    }
  });
