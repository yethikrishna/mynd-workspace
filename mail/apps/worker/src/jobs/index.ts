import { gmailWatchRenew, gmailWatchSweep } from "./gmail-watch.ts";
import type { AnyJobDefinition } from "./job.ts";
import { mailIngest, mailSweep } from "./mail-ingest.ts";
import { maintenanceCleanup } from "./maintenance.ts";
import { replyDraft } from "./reply-draft.ts";

export const jobs: readonly AnyJobDefinition[] = [
  gmailWatchSweep,
  gmailWatchRenew,
  mailSweep,
  mailIngest,
  replyDraft,
  maintenanceCleanup,
];
