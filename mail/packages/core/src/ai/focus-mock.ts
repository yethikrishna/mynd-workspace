import type { ComposeSuggestion } from "./compose";
import {
  focusCategoryReasons,
  type FocusCategory,
  type FocusResult,
} from "./focus.ts";
import type {
  MailCollection,
  MailConnectorId,
  Thread,
} from "../mail/types";

type MockProfile = {
  category: FocusCategory;
  confidence: number;
};

const mockProfiles: Record<string, MockProfile> = {
  // The sample inbox, sorted the way a reader would sort it.
  thr_bulk_2: { category: "deadline", confidence: 0.88 },
  thr_bulk_6: { category: "waiting", confidence: 0.8 },
  thr_bulk_7: { category: "needs_reply", confidence: 0.95 },
  thr_bulk_12: { category: "needs_reply", confidence: 0.9 },
  thr_bulk_15: { category: "informational", confidence: 0.93 },
  thr_bulk_20: { category: "informational", confidence: 0.86 },
  thr_bulk_22: { category: "needs_reply", confidence: 0.82 },
  thr_bulk_24: { category: "low_priority", confidence: 0.9 },
  thr_bulk_25: { category: "low_priority", confidence: 0.95 },
  thr_bulk_26: { category: "informational", confidence: 0.7 },
  thr_bulk_27: { category: "low_priority", confidence: 0.92 },
  thr_design: { category: "needs_reply", confidence: 0.96 },
  thr_postmortem: { category: "needs_reply", confidence: 0.74 },
  thr_hire: { category: "deadline", confidence: 0.93 },
  thr_invoice: { category: "deadline", confidence: 0.98 },
  thr_nosubject: { category: "deadline", confidence: 0.91 },
  thr_notes: { category: "waiting", confidence: 0.78 },
  thr_files_only: { category: "informational", confidence: 0.94 },
  thr_welcome: { category: "informational", confidence: 0.76 },
  thr_early: { category: "low_priority", confidence: 0.97 },
  thr_newsletter: { category: "low_priority", confidence: 0.99 },
  thr_w_today_standup: { category: "informational", confidence: 0.9 },
  thr_w_today_ci: { category: "deadline", confidence: 0.87 },
  thr_w_verify: { category: "low_priority", confidence: 0.94 },
  thr_w_canvas_comment: { category: "waiting", confidence: 0.81 },
  thr_w_offsite_invite: { category: "deadline", confidence: 0.9 },
  thr_w_northstar_launch: { category: "low_priority", confidence: 0.96 },
  thr_w_summit: { category: "low_priority", confidence: 0.93 },
  thr_w_reading_list: { category: "low_priority", confidence: 0.98 },
  thr_w_dmarc_weekly: { category: "informational", confidence: 0.92 },
  thr_w_roadmap: { category: "waiting", confidence: 0.84 },
  thr_w_reference: { category: "waiting", confidence: 0.8 },
  thr_w_search_bug: { category: "needs_reply", confidence: 0.93 },
  thr_w_press: { category: "waiting", confidence: 0.77 },
  thr_w_beta_feedback: { category: "needs_reply", confidence: 0.9 },
  thr_w_ja_qa: { category: "needs_reply", confidence: 0.85 },
  thr_w_domain_renewal: { category: "deadline", confidence: 0.9 },
  thr_w_yubikeys: { category: "informational", confidence: 0.95 },
  thr_w_lunch_talk: { category: "informational", confidence: 0.88 },
  // The personal Gmail account.
  gm_today_mum: { category: "needs_reply", confidence: 0.97 },
  gm_teo_flat: { category: "deadline", confidence: 0.9 },
  gm_marcus_birthday: { category: "needs_reply", confidence: 0.92 },
  gm_run_club: { category: "informational", confidence: 0.86 },
  gm_google_security: { category: "informational", confidence: 0.9 },
  gm_volt_bill: { category: "informational", confidence: 0.93 },
  gm_council: { category: "deadline", confidence: 0.88 },
  gm_dentist: { category: "deadline", confidence: 0.94 },
  gm_skylane_checkin: { category: "deadline", confidence: 0.95 },
  gm_wardrobe_sold: { category: "deadline", confidence: 0.86 },
  gm_object_house_shipped: { category: "informational", confidence: 0.92 },
  gm_lingo: { category: "low_priority", confidence: 0.97 },
  gm_today_pace: { category: "low_priority", confidence: 0.9 },
  gm_slow_sundays: { category: "low_priority", confidence: 0.96 },
  gm_ground: { category: "low_priority", confidence: 0.95 },
  gm_today_ledger: { category: "informational", confidence: 0.91 },
  gm_landlord: { category: "waiting", confidence: 0.7 },
  gm_vet: { category: "waiting", confidence: 0.72 },
  // The studio account.
  st_today_lead: { category: "needs_reply", confidence: 0.98 },
  st_slot_booking: { category: "informational", confidence: 0.9 },
  st_slot_verify: { category: "low_priority", confidence: 0.92 },
  st_meg_proofs: { category: "informational", confidence: 0.85 },
  st_salt_tide: { category: "waiting", confidence: 0.8 },
  st_paylane_payment: { category: "informational", confidence: 0.94 },
  st_fjordline: { category: "waiting", confidence: 0.78 },
  st_typewell: { category: "low_priority", confidence: 0.95 },
  st_dribs: { category: "low_priority", confidence: 0.93 },
};

const fallbackCategories: FocusCategory[] = [
  "needs_reply",
  "deadline",
  "waiting",
  "informational",
  "low_priority",
];

export function createMockFocusCollections(
  connector: MailConnectorId,
  collections: MailCollection[],
) {
  if (collections.length > 0) return collections;
  const kind = connector === "gmail" ? "label" : "folder";
  return [
    { id: "focus-sample-projects", name: "Projects", kind },
    { id: "focus-sample-receipts", name: "Receipts", kind },
  ] satisfies MailCollection[];
}

export function createMockFocusResult(
  threads: Thread[],
  _collections: MailCollection[],
  now = new Date(),
): FocusResult {
  const items = threads.slice(0, 20).map((thread, index) => {
    const fallbackCategory =
      fallbackCategories[index % fallbackCategories.length];
    const profile = mockProfiles[thread.id] ?? {
      category: fallbackCategory,
      confidence: index % 3 === 0 ? 0.91 : 0.76,
    };
    return {
      threadId: `sample-${index + 1}`,
      category: profile.category,
      reason: focusCategoryReasons[profile.category],
      confidence: profile.confidence,
      replyProbability: profile.category === "needs_reply" ? 0.9 : 0.1,
      thread,
    };
  });
  return {
    items,
    analyzedAt: now.toISOString(),
    total: items.length,
  };
}

/** A drafted reply for the sample conversations that need one. */
const mockReplies: Record<string, string> = {
  thr_bulk_7:
    "Hi Aisha,\n\nThursday 16:00 works for me. I’ll bring the reader and list explorations and the notes from the last critique so we can compare.\n\nBest,\nAda",
  thr_bulk_22:
    "Hi Mira,\n\nHappy to talk to Aisha. Deliverability follows the domain, not the provider, so a careful move keeps her reputation intact; I can walk her through the warm-up plan. Feel free to introduce us.\n\nBest,\nAda",
  thr_bulk_12:
    "Hi Jordan,\n\nLet’s go with paperhour. The single press pass is worth the extra per unit, and two weeks lands before the launch. Please confirm the quote and I’ll approve it today.\n\nThanks,\nAda",
  thr_design:
    "Hi Aisha,\n\nThursday 16:00 works for me. I’ll bring the reader and list explorations and the notes from the last critique so we can compare.\n\nBest,\nAda",
  thr_postmortem:
    "Hi,\n\nThanks for pulling the post-mortem together. I agree with the two follow-ups; I’ll own the alerting change and have a draft of the runbook update by Friday.\n\nBest,\nAda",
  thr_w_search_bug:
    "Hi Aisha,\n\nThe accent-folding collation is live on your server and your account has been reindexed. “Jose” now finds José and the other way round, and yes, Muller finds Müller too.\n\nThanks for the clear report.\n\nAda",
  thr_w_beta_feedback:
    "Hi Hana,\n\nThank you, this is exactly the kind of feedback that’s useful. The scroll-into-view bug is fixed in tomorrow’s build; v for move and ? for the shortcut list are both coming this week; and I agree Escape shouldn’t close a composer with unsaved text without asking.\n\nKeep them coming.\n\nAda",
  thr_w_ja_qa:
    "Kenjiさん\n\nQAありがとうございます。1はアイコンのみに変更、2は日付フォーマットをロケールに合わせて修正します。今週中に反映します。\n\nAda",
  gm_today_mum:
    "Yes to Sunday, and yes to the lamb. Teo’s coming too. I’ll bring the drill and something for pudding.\n\nA x",
  gm_teo_flat:
    "Reference sent to Nair Lettings this morning. I said you were a model tenant and only slightly exaggerated. See you Saturday at 11.",
  gm_marcus_birthday:
    "Cake is sorted: the big lemon one, two tiers. I’ll bring it over at 6 so it’s there before she is. Transferred you £40 for the room.\n\nA",
  st_today_lead:
    "Olá Rafael,\n\nThank you, and thank you for being upfront about budget. €6,000 works if we keep the scope tight: name mark, sign artwork, one bag and one box, and a single-page site. The sign can be first so your landlord has it by mid-November.\n\nI’ve set up a short intro call for Monday; if that doesn’t suit, pick any slot here: cal.com/ada/intro.\n\nAda",
};

const paragraphBreak = /\n+/;

export function createMockPreparedReply(
  threadId: string,
): ComposeSuggestion | null {
  const text = mockReplies[threadId];
  if (!text) {
    return null;
  }
  return {
    blocks: text.split(paragraphBreak).map((line) => ({
      runs: [{ styles: [], text: line }],
    })),
  };
}
