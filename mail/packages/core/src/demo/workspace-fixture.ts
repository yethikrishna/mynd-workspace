import type { MailCollection, MailViewId } from "../mail/types.ts";

export const demoWorkspaceSeedVersion = 2;

export const demoWorkspaceCollections: MailCollection[] = [
  {
    id: "demo-projects",
    name: "Projects",
    kind: "folder",
    icon: "briefcase",
    color: "#6f7dc9",
  },
  {
    id: "demo-finance",
    name: "Finance",
    kind: "folder",
    icon: "chart",
    color: "#c9a34f",
  },
  {
    id: "demo-travel",
    name: "Travel",
    kind: "folder",
    icon: "globe",
    color: "#52a9c2",
  },
  {
    id: "demo-reading",
    name: "Reading",
    kind: "folder",
    icon: "idea",
    color: "#a66fc2",
  },
  {
    id: "demo-people",
    name: "People",
    kind: "folder",
    icon: "users",
    color: "#d9788b",
  },
  {
    id: "demo-security-ops",
    name: "Security & Ops",
    kind: "folder",
    icon: "shield",
    color: "#d76565",
  },
  {
    id: "demo-personal",
    name: "Personal",
    kind: "folder",
    icon: "home",
    color: "#67a979",
  },
];

const threadIdsByCollection: Record<string, string[]> = {
  "demo-projects": [
    "thr_w_pricing_copy",
    "thr_design",
    "thr_notes",
    "thr_files_only",
    "thr_bulk_0",
    "thr_bulk_11",
    "thr_bulk_16",
    "thr_project_copy",
    "thr_project_research",
    "thr_project_launch",
    "thr_project_mobile",
    "thr_project_tokens",
  ],
  "demo-finance": [
    "thr_w_expense_returned",
    "thr_w_domain_renewal",
    "thr_invoice",
    "thr_bulk_23",
    "thr_finance_railway",
    "thr_finance_card",
    "thr_finance_expenses",
    "thr_finance_vat",
    "thr_finance_renewal",
  ],
  "demo-travel": [
    "thr_bulk_3",
    "thr_bulk_28",
    "thr_travel_itinerary",
    "thr_travel_hotel",
    "thr_travel_boarding",
    "thr_travel_dinner",
    "thr_travel_train",
  ],
  "demo-reading": [
    "thr_w_webinar",
    "thr_newsletter",
    "thr_bulk_19",
    "thr_reading_dense",
    "thr_reading_browser",
    "thr_reading_queueing",
    "thr_reading_privacy",
    "thr_reading_weekend",
  ],
  "demo-people": [
    "thr_w_mentoring",
    "thr_w_nia_intro",
    "thr_w_late_files",
    "thr_hire",
    "thr_bulk_9",
    "thr_bulk_14",
    "thr_bulk_17",
    "thr_people_one_to_one",
    "thr_people_offer",
    "thr_people_dinner",
    "thr_people_intro",
  ],
  "demo-security-ops": [
    "thr_w_oncall",
    "thr_postmortem",
    "thr_nosubject",
    "thr_bulk_1",
    "thr_bulk_4",
    "thr_bulk_8",
    "thr_bulk_10",
    "thr_bulk_18",
    "thr_bulk_21",
    "thr_ops_dmarc",
    "thr_ops_oauth",
    "thr_ops_backup",
    "thr_ops_maintenance",
    "thr_ops_certificate",
  ],
  "demo-personal": [
    "thr_bulk_5",
    "thr_bulk_13",
    "thr_personal_library",
    "thr_personal_dinner",
    "thr_personal_order",
    "thr_personal_parcel",
    "thr_personal_photobook",
  ],
};

export const demoWorkspaceThreadFolders: Record<string, MailViewId> =
  Object.fromEntries(
    Object.entries(threadIdsByCollection).flatMap(([collectionId, threadIds]) =>
      threadIds.map((threadId) => [threadId, `collection:${collectionId}`]),
    ),
  );

/** Labels on the personal Gmail account. */
export const demoGmailCollections: MailCollection[] = [
  { id: "gmail-receipts", name: "Receipts", kind: "label", icon: "file", color: "#c9a34f" },
  { id: "gmail-newsletters", name: "Newsletters", kind: "label", icon: "mail", color: "#a66fc2" },
  { id: "gmail-family", name: "Friends & family", kind: "label", icon: "heart", color: "#d9788b" },
  { id: "gmail-travel", name: "Travel", kind: "label", icon: "globe", color: "#52a9c2" },
  { id: "gmail-home", name: "Home", kind: "label", icon: "home", color: "#67a979" },
];

const gmailThreadIdsByCollection: Record<string, string[]> = {
  "gmail-receipts": [
    "gm_aurora_books",
    "gm_tickets",
    "gm_printworks",
    "gm_dishy",
  ],
  "gmail-newsletters": [
    "gm_norrland",
    "gm_wavelength",
    "gm_google_storage",
    "gm_backers",
  ],
  "gmail-family": [
    "gm_yara_recipe",
    "gm_mum_photos",
    "gm_teo_loan",
    "gm_reunion",
  ],
  "gmail-travel": [
    "gm_lena_porto",
    "gm_skylane_booking",
    "gm_homestay_reservation",
    "gm_skylane_checkin",
  ],
  "gmail-home": [
    "gm_insurance",
    "gm_surgery",
    "gm_council",
    "gm_bank_statement",
  ],
};

export const demoGmailThreadFolders: Record<string, MailViewId> =
  Object.fromEntries(
    Object.entries(gmailThreadIdsByCollection).flatMap(
      ([collectionId, threadIds]) =>
        threadIds.map((threadId) => [threadId, `collection:${collectionId}`]),
    ),
  );

/** Labels on the studio Workspace account. */
export const demoStudioCollections: MailCollection[] = [
  { id: "studio-clients", name: "Clients", kind: "label", icon: "briefcase", color: "#6f7dc9" },
  { id: "studio-money", name: "Invoices & payments", kind: "label", icon: "chart", color: "#c9a34f" },
  { id: "studio-inspiration", name: "Inspiration", kind: "label", icon: "brush", color: "#d9788b" },
];

const studioThreadIdsByCollection: Record<string, string[]> = {
  "studio-clients": ["st_fjordline", "st_meg_proofs"],
  "studio-money": [
    "st_paylane_payout",
    "st_sitecraft_renewal",
    "st_accountant",
    "st_workspace",
  ],
  "studio-inspiration": ["st_typewell", "st_dribs"],
};

export const demoStudioThreadFolders: Record<string, MailViewId> =
  Object.fromEntries(
    Object.entries(studioThreadIdsByCollection).flatMap(
      ([collectionId, threadIds]) =>
        threadIds.map((threadId) => [threadId, `collection:${collectionId}`]),
    ),
  );
