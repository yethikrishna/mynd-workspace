import { getMailConnectorDefinition } from "../mail/connectors.ts";
import type {
  MailAccount,
  MailCollection,
  MailViewId,
  ThreadDetail,
} from "../mail/types";
import type { SessionUser } from "../session-user";
import { OWNER_EMAIL, demoThreads } from "./catalog.ts";
import { GMAIL_OWNER_EMAIL, gmailThreads } from "./gmail-catalog.ts";
import { STUDIO_OWNER_EMAIL, studioThreads } from "./studio-catalog.ts";
import {
  demoGmailCollections,
  demoGmailThreadFolders,
  demoStudioCollections,
  demoStudioThreadFolders,
  demoWorkspaceCollections,
  demoWorkspaceThreadFolders,
} from "./workspace-fixture.ts";

/** The hosted mailbox keeps the id the rest of the app already uses. */
export const DEMO_HOSTED_ACCOUNT_ID = "hosted";
export const DEMO_GMAIL_ACCOUNT_ID = "demo-gmail";
export const DEMO_STUDIO_ACCOUNT_ID = "demo-studio";

export type DemoWorkspace = {
  collections: MailCollection[];
  threadFolders: Record<string, MailViewId>;
};

export type DemoMailbox = {
  id: string;
  /** The address the catalog is written to; swapped for the account's. */
  ownerEmail: string;
  threads: ThreadDetail[];
  workspace: DemoWorkspace;
  /** Whether `.eml` fixtures on disk are merged in. Only the hosted one. */
  fixtures: boolean;
};

const mailboxes: Record<string, DemoMailbox> = {
  [DEMO_HOSTED_ACCOUNT_ID]: {
    id: DEMO_HOSTED_ACCOUNT_ID,
    ownerEmail: OWNER_EMAIL,
    threads: demoThreads,
    workspace: {
      collections: demoWorkspaceCollections,
      threadFolders: demoWorkspaceThreadFolders,
    },
    fixtures: true,
  },
  [DEMO_GMAIL_ACCOUNT_ID]: {
    id: DEMO_GMAIL_ACCOUNT_ID,
    ownerEmail: GMAIL_OWNER_EMAIL,
    threads: gmailThreads,
    workspace: {
      collections: demoGmailCollections,
      threadFolders: demoGmailThreadFolders,
    },
    fixtures: false,
  },
  [DEMO_STUDIO_ACCOUNT_ID]: {
    id: DEMO_STUDIO_ACCOUNT_ID,
    ownerEmail: STUDIO_OWNER_EMAIL,
    threads: studioThreads,
    workspace: {
      collections: demoStudioCollections,
      threadFolders: demoStudioThreadFolders,
    },
    fixtures: false,
  },
};

export const demoAccountIds = Object.keys(mailboxes);

export function demoMailboxFor(accountId: string): DemoMailbox {
  return mailboxes[accountId] ?? mailboxes[DEMO_HOSTED_ACCOUNT_ID];
}

export function demoWorkspaceFor(accountId: string): DemoWorkspace {
  return demoMailboxFor(accountId).workspace;
}

/**
 * The Gmail accounts every demo user has connected: a personal one and a
 * Workspace one, so the account switcher and per-account state get
 * exercised without Google credentials.
 */
export function demoConnectedAccounts(user: SessionUser): MailAccount[] {
  const gmail = getMailConnectorDefinition("gmail");
  return [
    {
      id: DEMO_GMAIL_ACCOUNT_ID,
      connector: "gmail",
      email: GMAIL_OWNER_EMAIL,
      displayName: user.name,
      image: user.image,
      status: "connected",
      capabilities: [...gmail.capabilities],
      syncRevision: 12,
    },
    {
      id: DEMO_STUDIO_ACCOUNT_ID,
      connector: "gmail",
      email: STUDIO_OWNER_EMAIL,
      displayName: "Meridian Studio",
      image: null,
      status: "connected",
      capabilities: [...gmail.capabilities],
      syncRevision: 4,
    },
  ];
}
