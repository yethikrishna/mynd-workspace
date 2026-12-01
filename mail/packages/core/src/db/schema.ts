import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const userPreferences = pgTable("user_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  theme: text("theme").notNull().default("system"),
  density: text("density").notNull().default("comfortable"),
  loadRemoteImages: boolean("load_remote_images").notNull().default(true),
  includeRedaktFooter: boolean("include_redakt_footer").notNull().default(true),
  singleKeyShortcuts: boolean("single_key_shortcuts").notNull().default(true),
  messagePreview: text("message_preview").notNull().default("one"),
  // The inbox the user last opened, so links without an account return there.
  lastMailAccountId: text("last_mail_account_id"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const aiSettings = pgTable("ai_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  composerEnabled: boolean("composer_enabled").notNull().default(false),
  prepareRepliesEnabled: boolean("prepare_replies_enabled")
    .notNull()
    .default(false),
  provider: text("provider").notNull().default("openai"),
  model: text("model").notNull().default("gpt-5.6-luna"),
  encryptedApiKey: text("encrypted_api_key"),
  apiKeyHint: text("api_key_hint"),
  consentVersion: integer("consent_version").notNull().default(0),
  consentedAt: timestamp("consented_at"),
  focusSetupReviewedAt: timestamp("focus_setup_reviewed_at"),
  focusRequestCount: integer("focus_request_count").notNull().default(0),
  focusWindowStartedAt: timestamp("focus_window_started_at"),
  composerRequestCount: integer("composer_request_count").notNull().default(0),
  composerWindowStartedAt: timestamp("composer_window_started_at"),
  // Background AI work the worker did today, capped per user and day.
  backgroundUsageDay: text("background_usage_day"),
  backgroundClassifyCount: integer("background_classify_count")
    .notNull()
    .default(0),
  backgroundDraftCount: integer("background_draft_count").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    issuer: text("issuer").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("account_issuer_accountId_uidx").on(table.issuer, table.accountId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const mailAccounts = pgTable(
  "mail_accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    connector: text("connector").notNull(),
    externalAccountId: text("external_account_id").notNull(),
    authAccountId: text("auth_account_id")
      .references(() => account.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    image: text("image"),
    status: text("status").notNull().default("connected"),
    syncCursor: text("sync_cursor"),
    subscriptionExpiresAt: timestamp("subscription_expires_at"),
    lastSyncedAt: timestamp("last_synced_at"),
    syncRevision: integer("sync_revision").notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("mail_accounts_user_connector_external_uidx").on(
      table.userId,
      table.connector,
      table.externalAccountId,
    ),
    uniqueIndex("mail_accounts_auth_account_uidx").on(table.authAccountId),
    index("mail_accounts_connector_email_idx").on(
      table.connector,
      table.email,
    ),
  ],
);

export const mailCollectionAppearances = pgTable(
  "mail_collection_appearances",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    collectionId: text("collection_id").notNull(),
    icon: text("icon").notNull(),
    color: text("color").notNull(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("mail_collection_appearances_owner_uidx").on(
      table.userId,
      table.accountId,
      table.collectionId,
    ),
  ],
);

// The last Focus result per mailbox, so Focus opens without waiting on AI.
// `items` is encrypted: it holds subjects, senders and snippets. Hosted
// mailboxes share the account ID "hosted", so rows are keyed per user.
export const focusSnapshots = pgTable(
  "focus_snapshots",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    items: text("items").notNull(),
    analyzedAt: timestamp("analyzed_at").notNull(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("focus_snapshots_owner_uidx").on(table.userId, table.accountId),
  ],
);

// What Redakt understood about one conversation. The fingerprint changes with
// new messages, so unchanged conversations are never sent to AI twice.
// Holds labels and scores only, never mail content.
export const threadInsights = pgTable(
  "thread_insights",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    threadId: text("thread_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
    category: text("category").notNull(),
    confidence: real("confidence").notNull(),
    replyProbability: real("reply_probability"),
    senderEmail: text("sender_email").notNull(),
    analyzedAt: timestamp("analyzed_at").notNull(),
    lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("thread_insights_thread_uidx").on(
      table.userId,
      table.accountId,
      table.threadId,
    ),
    index("thread_insights_last_seen_idx").on(table.lastSeenAt),
  ],
);

// A reply drafted before the user opened the conversation. `suggestion` is
// encrypted Smart Compose output. A reply is shown only while the thread's
// fingerprint still matches, so a newer message hides it.
export const preparedReplies = pgTable(
  "prepared_replies",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    threadId: text("thread_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
    senderEmail: text("sender_email").notNull(),
    suggestion: text("suggestion").notNull(),
    // ready | inserted | dismissed | used
    status: text("status").notNull().default("ready"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (table) => [
    uniqueIndex("prepared_replies_thread_uidx").on(
      table.userId,
      table.accountId,
      table.threadId,
    ),
    index("prepared_replies_expires_idx").on(table.expiresAt),
  ],
);

// What happened to each prepared reply, and replies the owner wrote without
// one. Drives per-sender suppression and the used-draft rate. Addresses and
// outcomes only, never mail content.
export const replyOutcomes = pgTable(
  "reply_outcomes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    threadId: text("thread_id").notNull(),
    senderEmail: text("sender_email").notNull(),
    outcome: text("outcome").notNull(),
    similarity: real("similarity"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("reply_outcomes_user_sender_idx").on(
      table.userId,
      table.senderEmail,
      table.createdAt,
    ),
    index("reply_outcomes_created_idx").on(table.createdAt),
  ],
);

export const domains = pgTable("domains", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  status: text("status").notNull().default("pending"),
  stalwartId: text("stalwart_id"),
  zoneCache: text("zone_cache"),
  lastCheckedAt: timestamp("last_checked_at"),
  okCount: integer("ok_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const mailboxes = pgTable("mailboxes", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  secret: text("secret").notNull(),
  stalwartAccountId: text("stalwart_account_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const dnsChecks = pgTable("dns_checks", {
  id: text("id").primaryKey(),
  domainId: text("domain_id")
    .notNull()
    .references(() => domains.id, { onDelete: "cascade" }),
  records: jsonb("records").notNull(),
  checkedAt: timestamp("checked_at").notNull().defaultNow(),
});
