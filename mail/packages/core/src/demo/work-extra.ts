import type { Address, ThreadDetail } from "../mail/types";
import {
  digestMail,
  heroImage,
  inviteMail,
  marketingMail,
  notificationMail,
  productImage,
  receiptMail,
  shippingMail,
  transactionalMail,
} from "./html-mail.ts";
import {
  aisha,
  elena,
  finance,
  jordan,
  kenji,
  luis,
  mira,
  noah,
  noreply,
  ops,
  priya,
  samir,
} from "./people.ts";
import { createSeedBuilder, portrait } from "./seed.ts";

const ada: Address = { name: "Ada Meridian", email: "ada@redakt.local" };
const thread = createSeedBuilder(ada);

const linear: Address = { name: "Linear", email: "notifications@linear.app" };
const figma: Address = { name: "Figma", email: "comments@figma.com" };
const railway: Address = { name: "Railway", email: "billing@railway.com" };
const railwayNews: Address = { name: "Railway", email: "team@railway.com" };
const summit: Address = { name: "Deliverability Summit", email: "team@deliverability-summit.example" };
const registrar: Address = { name: "Cloudflare", email: "noreply@notify.cloudflare.com" };
const yubi: Address = { name: "Yubico Store", email: "orders@yubico.example" };
const readingList: Address = { name: "The Reading List", email: "issue@readinglist.example" };
const statuspage: Address = { name: "Redakt Status", email: "status@redakt.dev" };
const journalist: Address = { name: "Tomas Lindqvist", email: "tomas@wiredthings.example", image: portrait("tomas@wiredthings.example") };
const beta: Address = { name: "Hana Sato", email: "hana@rotary.example", image: portrait("hana@rotary.example") };
const nia: Address = { name: "Nia Okafor", email: "nia.okafor@proton.example", image: portrait("nia.okafor@proton.example") };

const linearBrand = { name: "Linear", color: "#5e6ad2", address: "Linear Orbit, Inc. · 2261 Market St, San Francisco, CA" };
const figmaBrand = { name: "Figma", color: "#1e1e1e", address: "Figma, Inc. · 760 Market St, San Francisco, CA" };
const githubBrand = { name: "GitHub", color: "#1f883d", address: "GitHub, Inc. · 88 Colin P Kelly Jr St · San Francisco, CA 94107" };
const railwayBrand = { name: "Railway", color: "#7c3aed", address: "Railway Corp · 548 Market St, San Francisco, CA" };
const summitBrand = { name: "Deliverability Summit", color: "#e11d48", address: "Deliverability Summit · Lisbon, 12–13 November 2026" };
const cloudflareBrand = { name: "Cloudflare", color: "#f6821f", address: "Cloudflare, Inc. · 101 Townsend St, San Francisco, CA" };
const yubiBrand = { name: "Yubico", color: "#84cc16", ink: "#0f172a", address: "Yubico · Kungsgatan 44 · Stockholm" };
const readingBrand = { name: "The Reading List", color: "#b45309", page: "#f7f3ea", address: "The Reading List · Sent every other Thursday" };
const statusBrand = { name: "Redakt Status", color: "#f59e0b", address: "status.redakt.dev" };
const financeBrand = { name: "Meridian Finance", color: "#1d4ed8", address: "Meridian Finance · Internal" };
const calendarBrand = { name: "Redakt Calendar", color: "#2563eb" };

const day = (d: number, h: number, m = 0) =>
  new Date(Date.UTC(2026, 8, d, h, m)).toISOString();

export const workExtraThreads: ThreadDetail[] = [
  // Today
  thread({
    id: "thr_w_today_standup",
    subject: "Standup notes, 27 Sep",
    from: mira,
    to: [ada, jordan, priya, kenji],
    date: day(27, 7, 12),
    unread: true,
    text: `Short one.

Jordan: reader header is in review, wants eyes on the hover states before end of day.
Priya: cursor pagination merged, cleaning up the three call sites that still expect offsets.
Kenji: JMAP push is stable on staging overnight, will write it up.
Me: DMARC weekly is in your inbox, nothing alarming.

Blockers: none. Ada, Jordan needs a yes/no on the shadow under the toolbar before he can close the PR.`,
  }),
  thread({
    id: "thr_w_today_ci",
    subject: "[redakt/redakt] Run failed: CI on main (a3f9c1e)",
    from: noreply,
    date: day(27, 9, 40),
    unread: true,
    html: notificationMail({
      brand: githubBrand,
      actor: { name: "github-actions", initials: "GA", color: "#24292f" },
      action: "reported a failed workflow run on <strong>main</strong>",
      context: "CI · a3f9c1e · Merge pull request #418 from priya/list-cursor",
      quote: "typecheck (apps/web)\n  src/routes/_authenticated/mail/$folder/index.tsx:212:9\n  Property 'offset' does not exist on type 'ThreadListQuery'.",
      cta: { label: "View workflow run", href: "https://github.com/redakt/redakt/actions/runs/1180023" },
      footnote: "You are receiving this because you are watching this repository. <a href=\"https://github.com/settings/notifications\" style=\"color:#8a8a8f;\">Manage notifications</a>.",
    }),
  }),

  // Rich HTML from products and services
  thread({
    id: "thr_w_verify",
    subject: "Verify your email address",
    from: linear,
    date: day(26, 15, 1),
    unread: true,
    html: transactionalMail({
      brand: linearBrand,
      title: "Verify your email address",
      greeting: "Hi ada-meridian!",
      paragraphs: ["Please verify your email address by clicking the button below."],
      button: { label: "Verify email", href: "https://linear.app/verify-email?token=1cf0e8b3a4d9…511" },
      linkNote: "Here's the link in case you don't like clicking buttons:",
      signoff: "Happy shipping,<br /><a href=\"https://linear.app\" style=\"color:#5e6ad2;\">The Linear team</a>",
      preheader: "One more step to finish setting up your Linear workspace.",
    }),
  }),
  thread({
    id: "thr_w_canvas_comment",
    subject: "Jordan Vale commented in Reader v3 (Figma)",
    from: figma,
    date: day(26, 10, 22),
    unread: true,
    html: notificationMail({
      brand: figmaBrand,
      actor: { name: "Jordan Vale", initials: "JV", color: "#a259ff" },
      action: "left a comment on <strong>Reader v3 / Header states</strong>",
      context: "Redakt · Product design",
      quote: "@Ada the 1px hairline under the toolbar reads as a border in dark mode but a shadow in light. Pick one? I'd go hairline in both and drop the shadow entirely.",
      cta: { label: "Reply in Figma", href: "https://figma.com/file/reader-v3?node=812" },
      footnote: "Reply to this email to answer directly in the thread.",
    }),
    replies: [
      {
        from: ada,
        date: day(26, 11, 5),
        text: `Hairline in both. The shadow was a leftover from when the toolbar floated; it doesn't any more.`,
      },
    ],
  }),
  thread({
    id: "thr_w_pr_review",
    subject: "[redakt/redakt] List query: cursor pagination (PR #418)",
    from: noreply,
    date: day(24, 16, 30),
    unread: false,
    html: notificationMail({
      brand: githubBrand,
      actor: { name: "priya-shah", initials: "PS", color: "#0969da" },
      action: "requested your review on <strong>#418 List query: cursor pagination</strong>",
      context: "redakt/redakt · 14 files changed · +612 −388",
      quote: "Replaces offset paging with an opaque cursor so the list survives new mail arriving while you scroll. Offsets are still accepted for one release and logged when used.\n\nReviewers: @ada-meridian @kenji-mori",
      cta: { label: "Review changes", href: "https://github.com/redakt/redakt/pull/418" },
    }),
    replies: [
      {
        from: noreply,
        date: day(25, 9, 15),
        html: notificationMail({
          brand: githubBrand,
          actor: { name: "kenji-mori", initials: "KM", color: "#8250df" },
          action: "approved <strong>#418</strong>",
          quote: "LGTM. One nit inline about the cursor encoding; not blocking.",
          cta: { label: "View review", href: "https://github.com/redakt/redakt/pull/418#pullrequestreview-77" },
        }),
      },
      {
        from: noreply,
        date: day(25, 17, 48),
        html: notificationMail({
          brand: githubBrand,
          actor: { name: "priya-shah", initials: "PS", color: "#0969da" },
          action: "merged <strong>#418</strong> into <strong>main</strong>",
          context: "Squashed 9 commits into a3f9c1e",
          cta: { label: "View pull request", href: "https://github.com/redakt/redakt/pull/418" },
        }),
      },
    ],
  }),
  thread({
    id: "thr_w_offsite_invite",
    subject: "Invitation: Q4 offsite planning @ Thu 8 Oct 14:00 – 15:30",
    from: { name: "Mira Chen (Calendar)", email: "calendar@redakt.local" },
    date: day(25, 8, 2),
    unread: true,
    html: inviteMail({
      brand: calendarBrand,
      title: "Q4 offsite planning",
      when: "OCT | 8 | Thursday 8 October · 14:00 – 15:30 (Europe/London)",
      where: "Room 2 · Bell Street, and Meet for remote folks",
      organizer: "Mira Chen",
      guests: ["Ada Meridian", "Jordan Vale", "Priya Shah", "Kenji Mori", "Samir Okonkwo"],
      description: "Pick the dates, the city, and the two things we actually want to leave the offsite having decided. Bring one proposal each; we'll vote in the room.",
    }),
  }),
  thread({
    id: "thr_w_northstar_launch",
    subject: "Introducing usage-based volumes",
    from: railwayNews,
    date: day(23, 13, 0),
    unread: true,
    html: marketingMail({
      brand: railwayBrand,
      hero: {
        src: heroImage("#7c3aed", "#1e1b4b", {
          label: "Volumes, metered",
          shapes: '<circle cx="480" cy="90" r="120" fill="rgba(255,255,255,0.08)"/><circle cx="120" cy="240" r="80" fill="rgba(255,255,255,0.06)"/>',
        }),
        alt: "Usage-based volumes",
      },
      eyebrow: "Product update",
      headline: "Pay for the disk you use, not the disk you reserved.",
      intro: "Volumes now bill by the gigabyte-hour. Your mail hosts were reserving 400 GB and using 130; from next month you pay for 130.",
      blocks: [
        {
          title: "Grow without resizing",
          text: "Volumes expand automatically up to the ceiling you set. No maintenance window, no restart.",
          image: productImage("#6d28d9", "∞"),
          href: "https://docs.railway.com/volumes",
        },
        {
          title: "Snapshots included",
          text: "Hourly snapshots for 7 days and daily for 30, at no extra cost. Restores take about a minute.",
          image: productImage("#7c3aed", "7d"),
          href: "https://docs.railway.com/backups",
        },
        {
          title: "Cheaper for you specifically",
          text: "We ran the numbers on your account: about <strong>€41 less</strong> a month at current usage.",
          image: productImage("#4c1d95", "−€41"),
        },
      ],
      cta: { label: "See your projected bill", href: "https://railway.com/account/billing" },
      closing: "Questions? Reply to this email and a human answers, usually within a working day.",
      preheader: "Your projected bill drops by about €41 a month.",
    }),
  }),
  thread({
    id: "thr_w_northstar_invoice",
    subject: "Your Railway receipt for September",
    from: railway,
    date: day(22, 4, 30),
    html: receiptMail({
      brand: railwayBrand,
      title: "Thanks for your payment",
      intro: "Your card ending in 4421 was charged on 22 September. This receipt covers 22 August to 21 September.",
      orderNumber: "Receipt RW-2026-09-88412",
      items: [
        { name: "mail-1 · 4 vCPU / 8 GB", detail: "EU West · 720 hours", quantity: 1, price: "€38.40", image: productImage("#7c3aed", "M1") },
        { name: "mail-2 · 4 vCPU / 8 GB", detail: "EU West · 720 hours", quantity: 1, price: "€38.40", image: productImage("#7c3aed", "M2") },
        { name: "Volume · 400 GB reserved", detail: "Switches to metered next cycle", quantity: 1, price: "€60.00", image: productImage("#6d28d9", "400") },
        { name: "Egress", detail: "412 GB", quantity: 1, price: "€8.24", image: productImage("#5b21b6", "↗") },
      ],
      rows: [
        { label: "Subtotal", value: "€145.04" },
        { label: "VAT (21%)", value: "€30.46" },
        { label: "Total charged", value: "€175.50", strong: true },
      ],
      cta: { label: "Download invoice (PDF)", href: "https://railway.com/account/billing/invoices/88412" },
    }),
    attachments: [
      { id: "att_w_ns_invoice", filename: "railway-2026-09.pdf", mimeType: "application/pdf", size: 61230 },
    ],
  }),
  thread({
    id: "thr_w_summit",
    subject: "Early-bird tickets end Friday",
    from: summit,
    date: day(21, 9, 0),
    unread: true,
    html: marketingMail({
      brand: summitBrand,
      hero: {
        src: heroImage("#e11d48", "#7c2d12", {
          label: "Lisbon · 12–13 Nov",
          shapes: '<rect x="40" y="40" width="200" height="200" rx="24" fill="rgba(255,255,255,0.08)" transform="rotate(12 140 140)"/>',
        }),
        alt: "Deliverability Summit 2026",
      },
      eyebrow: "Deliverability Summit 2026",
      headline: "Two days on the unglamorous parts of email.",
      intro: "Forty talks on authentication, reputation, bounce handling and the postmaster tools nobody documents. Early-bird pricing ends <strong>Friday 25 September</strong>.",
      blocks: [
        { title: "Keynote: the year DMARC became mandatory", text: "What changed when the big receivers started rejecting instead of quarantining, with numbers from both sides.", image: productImage("#be123c", "K") },
        { title: "Workshop: moving a domain without losing reputation", text: "A hands-on half day for teams leaving Workspace or Microsoft 365 for their own infrastructure.", image: productImage("#9f1239", "W") },
        { title: "Hallway track", text: "The reason most people come. Postmasters from six of the largest receivers have confirmed.", image: productImage("#881337", "☕") },
      ],
      cta: { label: "Get early-bird tickets — €390", href: "https://deliverability-summit.example/tickets" },
      closing: "Group rates for three or more. Reply and we'll sort it out.",
      preheader: "€390 until Friday, €540 after.",
    }),
  }),
  thread({
    id: "thr_w_signin_alert",
    subject: "New sign-in from Safari on iPhone",
    from: ops,
    date: day(20, 18, 47),
    html: transactionalMail({
      brand: { name: "Redakt", color: "#f25a1f", address: "Redakt · security@redakt.dev" },
      title: "New sign-in to your account",
      paragraphs: [
        "Your Redakt account was signed in to from a new device.",
        "<strong>Device</strong> Safari on iPhone<br /><strong>Location</strong> London, United Kingdom (approximate)<br /><strong>Time</strong> 20 September 2026, 19:47 BST",
        "If this was you, there is nothing to do. If it wasn't, end the session and change your password. Ending the session alone won't stop a second sign-in with the same credentials.",
      ],
      button: { label: "Review sessions", href: "https://app.redakt.dev/mail/settings/security" },
      preheader: "Safari on iPhone · London · 19:47",
    }),
  }),
  thread({
    id: "thr_w_dmarc_weekly",
    subject: "DMARC weekly: redakt.dev, 14–20 Sep",
    from: mira,
    date: day(21, 6, 15),
    unread: true,
    html: `<p>Aggregate reports for last week, rolled up. Pass rate is up again now that the newsletter is signing with s2.</p>
<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;max-width:560px;font-size:14px;">
  <thead>
    <tr style="text-align:left;">
      <th style="padding:8px 10px;border-bottom:2px solid #d0d0d5;">Source</th>
      <th style="padding:8px 10px;border-bottom:2px solid #d0d0d5;text-align:right;">Messages</th>
      <th style="padding:8px 10px;border-bottom:2px solid #d0d0d5;text-align:right;">SPF</th>
      <th style="padding:8px 10px;border-bottom:2px solid #d0d0d5;text-align:right;">DKIM</th>
      <th style="padding:8px 10px;border-bottom:2px solid #d0d0d5;text-align:right;">Aligned</th>
    </tr>
  </thead>
  <tbody>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;">mail-1.redakt.dev</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">18,204</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">100%</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">100%</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;color:#15803d;">100%</td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;">mail-2.redakt.dev</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">17,911</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">100%</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">99.9%</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;color:#15803d;">99.9%</td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;">newsletter (s2)</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">42,380</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">99.7%</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">99.8%</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;color:#15803d;">99.8%</td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;">Unknown (forwarders)</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">611</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">3%</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">88%</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;color:#b45309;">88%</td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;color:#b91c1c;">Unknown (spoofed)</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">1,204</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">0%</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;">0%</td><td style="padding:8px 10px;border-bottom:1px solid #e6e6ea;text-align:right;color:#b91c1c;">rejected</td></tr>
  </tbody>
</table>
<p>The spoofed volume is a campaign out of two hosting ranges in Ashburn, all rejected at the receivers because we're at <code>p=reject</code>. Nothing to do; noting it because it's the first week over a thousand.</p>
<p>Full XML is in the reports bucket if anyone wants to dig.</p>
<p>Mira</p>`,
  }),
  thread({
    id: "thr_w_incident",
    subject: "Resolved: delayed outbound delivery (19 Sep)",
    from: statuspage,
    date: day(19, 15, 55),
    html: transactionalMail({
      brand: statusBrand,
      title: "Incident resolved",
      paragraphs: [
        "<strong>Delayed outbound delivery</strong> · 19 September, 13:02 – 15:41 UTC",
        "Outbound mail from hosted mailboxes queued for up to 38 minutes after a certificate on the relay was renewed with the wrong chain. Receivers rejected the TLS handshake and the relay retried on its normal backoff. No mail was lost; everything in the queue delivered by 15:41.",
        "<strong>What we changed</strong><br />The renewal job now verifies the full chain against three public resolvers before installing it, and the relay alerts at five minutes of queue growth rather than thirty.",
      ],
      button: { label: "View on status page", href: "https://status.redakt.dev/incidents/2026-09-19" },
    }),
  }),
  thread({
    id: "thr_w_reading_list",
    subject: "The Reading List, №84: interfaces that get out of the way",
    from: readingList,
    date: day(18, 6, 0),
    unread: true,
    html: digestMail({
      brand: readingBrand,
      issue: "Issue 84 · 18 September 2026",
      headline: "Interfaces that get out of the way",
      intro: "Five pieces on restraint: why the best tools this year removed things, and how they decided what to remove.",
      stories: [
        { title: "The feature 40% of users touched", text: "A product lead on deleting a weekly-used feature because the metric was measuring the wrong thing, and what happened to retention afterwards (it went up).", source: "Talk transcript · 38 min read", href: "https://example.com/reading/40-percent" },
        { title: "Paper, not a settings page", text: "A short essay on reading surfaces: the argument that a message at rest should be nothing but the text the sender wrote, with the controls elsewhere.", source: "Essay · 9 min read", href: "https://example.com/reading/paper" },
        { title: "Threading is a UI problem, not a data problem", text: "JMAP gives you the graph for free. The hard part is deciding which of the eleven quoted replies to show, and when.", source: "Engineering blog · 14 min read", href: "https://example.com/reading/threading" },
        { title: "On the 10-lookup limit", text: "Why SPF's lookup ceiling exists, why everyone hits it, and the three ways out that don't involve flattening every Tuesday.", source: "Postmaster notes · 7 min read", href: "https://example.com/reading/spf" },
        { title: "Slow is smooth", text: "An interaction designer on spring animations: the case for one curve used everywhere, and the arithmetic for picking it.", source: "Design · 6 min read", href: "https://example.com/reading/springs" },
      ],
      closing: "Forwarded this? <a href=\"https://example.com/subscribe\" style=\"color:#b45309;\">Get your own copy</a>. Back in two weeks.",
    }),
  }),
  thread({
    id: "thr_w_domain_renewal",
    subject: "meridian.work renews in 14 days",
    from: registrar,
    date: day(17, 3, 10),
    html: transactionalMail({
      brand: cloudflareBrand,
      title: "Your domain renews soon",
      greeting: "Hello Ada,",
      paragraphs: [
        "<strong>meridian.work</strong> is set to renew automatically on <strong>1 October 2026</strong> for one year at €28.40 including VAT, charged to the card ending 4421.",
        "Nothing to do if you want to keep it. If the card has changed, update it before the renewal date so the domain doesn't lapse; a lapsed domain takes mail down with it.",
      ],
      button: { label: "Manage renewal", href: "https://dash.cloudflare.com/domains/meridian.work" },
    }),
  }),
  thread({
    id: "thr_w_payslip",
    subject: "Your September payslip is available",
    from: finance,
    date: day(25, 6, 0),
    html: notificationMail({
      brand: financeBrand,
      actor: { name: "Payroll", initials: "PR", color: "#1d4ed8" },
      action: "published your payslip for <strong>September 2026</strong>",
      context: "Paid on 25 September · Meridian Finance",
      cta: { label: "Open payslip", href: "https://finance.meridian.work/payslips/2026-09" },
      footnote: "Payslips are kept for seven years. Download a copy if you need one for a mortgage or visa application.",
    }),
  }),
  thread({
    id: "thr_w_yubikeys",
    subject: "Your order has shipped",
    from: yubi,
    date: day(24, 11, 20),
    html: shippingMail({
      brand: yubiBrand,
      title: "On its way",
      intro: "Your order <strong>#YB-330912</strong> (6 × YubiKey 5C NFC) left our Stockholm warehouse this morning with DHL Express.",
      steps: [
        { label: "Ordered", done: true },
        { label: "Packed", done: true },
        { label: "Shipped", done: true },
        { label: "Out for delivery", done: false },
        { label: "Delivered", done: false },
      ],
      tracking: "DHL 4487 2210 9931",
      eta: "Friday 26 September",
      cta: { label: "Track package", href: "https://dhl.example/track/448722109931" },
    }),
  }),
  thread({
    id: "thr_w_webinar",
    subject: "Webinar: moving 10,000 mailboxes off Workspace",
    from: railwayNews,
    date: day(15, 14, 0),
    html: marketingMail({
      brand: railwayBrand,
      eyebrow: "Live · Thursday 2 October · 16:00 CEST",
      headline: "How Kite Legal moved 10,000 mailboxes without a single bounce.",
      intro: "Samir Okonkwo walks through the eight-week migration plan: the DNS choreography, the warm-up schedule, and the one thing they'd do differently.",
      blocks: [
        { title: "Who it's for", text: "Teams running mail on Workspace or Microsoft 365 who own their domain and want to keep owning it." },
        { title: "What you'll leave with", text: "The runbook, the DNS checklist, and a warm-up calculator you can point at your own sending volume." },
      ],
      cta: { label: "Save your seat", href: "https://railway.com/webinars/kite" },
      closing: "Can't make it live? Register anyway and we'll send the recording.",
    }),
  }),

  // Conversations
  thread({
    id: "thr_w_roadmap",
    subject: "Q4 roadmap draft",
    from: priya,
    to: [ada, mira],
    date: day(22, 9, 5),
    unread: true,
    favorite: true,
    text: `First draft attached. It's deliberately too long; I'd rather we cut together than have me guess what matters.

Three big bets, in the order I'd do them:

1. Cursor pagination everywhere (list, search, collections). Mostly done, ships this week.
2. JMAP push for hosted mailboxes, so the client stops polling. Kenji has it working on staging.
3. The mobile app. This is the one I want to argue about; see the doc.

Then a long tail of small things I'd happily drop.

Priya`,
    attachments: [
      { id: "att_w_roadmap", filename: "Q4-roadmap-draft.pdf", mimeType: "application/pdf", size: 412300 },
    ],
    replies: [
      {
        from: mira,
        date: day(22, 13, 40),
        text: `Read it. Agree on 1 and 2. On 3 I'd push back on "argue about" — the question isn't whether, it's whether we build it or wait for the web client on a phone to be good enough, and I don't think it ever will be. Swipe actions alone make the case.

I'd cut the import tooling from the long tail. It's a one-off per customer and we can keep running it by hand.`,
      },
      {
        from: ada,
        date: day(23, 8, 20),
        text: `Same read as Mira. Let's do it: 1, 2, and the native app as the quarter's headline. Everything else goes in a "when someone asks twice" list.

Priya, can you turn the draft into a one-pager by Thursday? I want to share it at the offsite planning call rather than after.`,
      },
      {
        from: priya,
        date: day(23, 10, 2),
        text: `Will do. One-pager by Thursday morning.`,
      },
    ],
  }),
  thread({
    id: "thr_w_reference",
    subject: "Reference check for Nia Okafor",
    from: samir,
    date: day(19, 11, 30),
    unread: true,
    text: `Nia listed you as a reference and I'm doing her checks this week. Fifteen minutes on a call would be ideal; failing that, a few lines by email is fine.

What I'd like to know: what she owned end to end, how she handled a disagreement with you, and whether you'd hire her again without hesitation.

Samir`,
    replies: [
      {
        from: ada,
        date: day(19, 16, 12),
        text: `Happy to. Short version so you have it in writing: she owned our DNS onboarding rebuild end to end, including the parts nobody wanted; she disagreed with me about the verification UX, was right, and told me so in a way that made it easy to change my mind; and yes, without hesitation.

Call is fine too if you want colour. Tomorrow after two.`,
      },
      {
        from: samir,
        date: day(20, 9, 0),
        text: `That's plenty. I'll take the call anyway because I like colour. 14:30 tomorrow, I'll send an invite.`,
      },
    ],
  }),
  thread({
    id: "thr_w_pricing_copy",
    subject: "Pricing page copy",
    from: kenji,
    to: [ada, jordan],
    cc: [mira],
    date: day(16, 10, 15),
    text: `Current draft says "Unlimited mailboxes". We can't say that; the plan has a 50-mailbox soft cap and I'd rather be honest than have someone find out at 51.

Suggest "Up to 50 mailboxes, then talk to us."`,
    replies: [
      {
        from: jordan,
        date: day(16, 10, 48),
        text: `"Talk to us" reads like a sales trap. What about "50 mailboxes included. Need more? Reply to any invoice." It says there's a person on the other end.`,
      },
      {
        from: ada,
        date: day(16, 11, 30),
        text: `Jordan's. Shorten to "50 mailboxes included. Need more? Just ask." The invoice thing is true but too specific for a pricing page.`,
      },
      {
        from: kenji,
        date: day(16, 11, 41),
        text: `Done. Also fixed "per user per month" to "per mailbox per month" while I was in there, since that's what we actually bill.`,
      },
      {
        from: mira,
        date: day(16, 14, 5),
        text: `Late, but: the comparison table still says we don't do push. We do as of last week. I've flagged the cell.`,
      },
    ],
  }),
  thread({
    id: "thr_w_search_bug",
    subject: "Search misses accented names",
    from: aisha,
    date: day(18, 14, 22),
    unread: true,
    text: `Searching "Jose" doesn't find mail from José, and searching "José" doesn't find mail where he's written it without the accent. Half my team is Spanish or Portuguese so this bites daily.

Expected: either spelling finds both. Fastmail does this; Gmail does this.

Happy to test a fix on our account.`,
    replies: [
      {
        from: ada,
        date: day(18, 17, 5),
        text: `You're right and it's embarrassing. The full-text index is built with the default collation, which is accent-sensitive. Kenji is switching it to a folding collation this week; reindexing your account takes a couple of minutes.

I'll write back when it's live on your server.`,
      },
      {
        from: aisha,
        date: day(18, 17, 20),
        text: `Thanks. Bonus points if "Muller" finds "Müller" too, but I'll take what I can get.`,
      },
    ],
  }),
  thread({
    id: "thr_w_msa",
    subject: "MSA redlines, round 2",
    from: samir,
    date: day(15, 16, 45),
    text: `Attached is round two on the Kite master services agreement. Their changes are in red, mine in blue.

The only one worth your attention is 9.3 (data residency). They want a contractual commitment that mail never leaves the EU, including backups. We can meet it today with the Rotterdam region, but it constrains where we can add capacity later. I've proposed "EU or a jurisdiction with an adequacy decision" as middle ground.

Everything else is boilerplate they'll accept.`,
    attachments: [
      { id: "att_w_msa", filename: "Kite-MSA-round2-redline.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 188540 },
    ],
    replies: [
      {
        from: ada,
        date: day(16, 9, 10),
        text: `Your middle ground is fine. If they push back, give them the EU-only clause; we're not adding a region outside Europe this year and I'd rather sign than optimise for a hypothetical.`,
      },
    ],
  }),
  thread({
    id: "thr_w_press",
    subject: "Quick questions for a piece on self-hosted email",
    from: journalist,
    date: day(14, 12, 0),
    unread: true,
    text: `Hi Ada,

I'm writing a piece for Wired Things on the small wave of teams moving email back onto their own domains and infrastructure, and Redakt has come up in three separate conversations.

Three questions, answer as briefly as you like:

1. Why now? What changed to make self-hosting mail viable again for a small team?
2. What's the thing people get wrong when they try it?
3. What would make you tell someone not to do it?

Deadline is next Wednesday. Happy to do it by email or a twenty-minute call.

Tomas`,
    replies: [
      {
        from: ada,
        date: day(15, 8, 30),
        text: `Hi Tomas,

By email is easiest.

1. Two things: the big providers started enforcing authentication strictly, which levelled the field (a correctly configured small sender now delivers as well as a large one), and open-source servers like Stalwart got good enough that the operational burden is a weekend, not a job.

2. They treat DNS as a checklist instead of the product. Every failure I've seen traces back to a record that was "done" but wrong, and no tooling that would have told them.

3. If they don't own the domain, or if nobody on the team will read a DMARC report once a month. Both are dealbreakers.

Happy to expand on any of those.

Ada`,
      },
    ],
  }),
  thread({
    id: "thr_w_oncall",
    subject: "On-call rota, October",
    from: ops,
    date: day(24, 8, 0),
    html: `<p>October rota below. Swaps are fine, just update the calendar so the pager follows.</p>
<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;">
  <tr><th style="text-align:left;padding:6px 12px 6px 0;border-bottom:1px solid #d0d0d5;">Week</th><th style="text-align:left;padding:6px 12px;border-bottom:1px solid #d0d0d5;">Primary</th><th style="text-align:left;padding:6px 12px;border-bottom:1px solid #d0d0d5;">Secondary</th></tr>
  <tr><td style="padding:6px 12px 6px 0;">29 Sep – 5 Oct</td><td style="padding:6px 12px;">Kenji</td><td style="padding:6px 12px;">Mira</td></tr>
  <tr><td style="padding:6px 12px 6px 0;">6 – 12 Oct</td><td style="padding:6px 12px;">Mira</td><td style="padding:6px 12px;">Ada</td></tr>
  <tr><td style="padding:6px 12px 6px 0;">13 – 19 Oct</td><td style="padding:6px 12px;">Priya</td><td style="padding:6px 12px;">Kenji</td></tr>
  <tr><td style="padding:6px 12px 6px 0;">20 – 26 Oct</td><td style="padding:6px 12px;">Ada</td><td style="padding:6px 12px;">Priya</td></tr>
</table>
<p>Ada is off 12–16 Oct, which is why she's secondary that week rather than primary; Mira has agreed to take any page in that window.</p>`,
  }),
  thread({
    id: "thr_w_okr",
    subject: "OKR check-in notes",
    from: mira,
    date: day(12, 15, 30),
    text: `Notes from this morning, for the record.

O1 (delivery you can trust): 99.97% on the month against 99.95% target. Green.
O2 (a reader people prefer): the paper redesign shipped; NPS from the beta cohort went from 31 to 52. Green, and honestly better than I expected.
O3 (self-serve onboarding): median time to first delivered message is still 41 minutes, target was 15. Red. Almost all of it is DNS propagation, which we don't control, so the question is whether the target was wrong or the measurement is.

Proposal: measure O3 from "DNS verified" rather than "signed up". We'd be at 6 minutes.`,
  }),
  thread({
    id: "thr_w_late_files",
    subject: "Sorry about the late files",
    from: luis,
    date: day(11, 17, 50),
    text: `The reader assets were due at noon and it's nearly six. Entirely on me; I had the export set to the wrong artboard and didn't check before sending.

Correct files are on the shared drive now, under reader-v3/final. The earlier ones should be deleted; I've removed them but if anyone downloaded a copy please throw it away.

Luis`,
    replies: [
      {
        from: ada,
        date: day(11, 18, 15),
        text: `No harm done, Jordan wasn't going to get to them until tomorrow anyway. Thanks for saying so plainly.`,
      },
      {
        from: luis,
        date: day(11, 18, 20),
        text: `Appreciated. I've added a checklist step so it doesn't happen twice.`,
      },
    ],
  }),
  thread({
    id: "thr_w_lunch_talk",
    subject: "Lunch talk Friday: how JMAP threading actually works",
    from: noah,
    date: day(23, 12, 0),
    html: `<p>Friday 12:30, room 2, food provided.</p>
<p>Kenji is going to walk through how the server builds threads from <code>References</code> and <code>In-Reply-To</code>, what happens when a client mangles them (Outlook, mostly), and why our threading differs from Gmail's in three specific cases. Forty minutes plus questions.</p>
<p>If you've ever wondered why a reply landed in the wrong conversation, this is the one.</p>`,
  }),
  thread({
    id: "thr_w_expense_returned",
    subject: "Expense report EXP-2291 returned",
    from: finance,
    date: day(10, 9, 30),
    html: `<p>Your expense report <strong>EXP-2291</strong> (Lisbon, 3–7 Sep) has been returned for one correction.</p>
<p>Line 4, "Team dinner, €186.00", is missing the attendee list. Policy needs names for any meal over €100. Add them and resubmit; everything else is approved.</p>
<p>— Meridian Finance</p>`,
    replies: [
      {
        from: ada,
        date: day(10, 10, 5),
        text: `Added: Ada Meridian, Mira Chen, Kenji Mori, Priya Shah, and two guests from Kite Legal (Samir Okonkwo, Dana Reyes). Resubmitted.`,
      },
    ],
  }),
  thread({
    id: "thr_w_mentoring",
    subject: "Mentoring pairing for the autumn cohort",
    from: elena,
    date: day(9, 14, 0),
    text: `We've matched you with Nia for the autumn cohort, on the basis that you asked for someone who'd push back and she asked for someone who'd let her.

Format is the usual: forty-five minutes every other week, her agenda, your calendar. First session should happen before 10 October.

Elena`,
    replies: [
      {
        from: ada,
        date: day(9, 16, 22),
        text: `Great match. I'll reach out to her today and get the first one booked for next week.`,
      },
    ],
  }),
  thread({
    id: "thr_w_beta_feedback",
    subject: "Beta feedback: keyboard shortcuts",
    from: beta,
    date: day(13, 21, 15),
    unread: true,
    text: `Two weeks in. Overall: I've stopped opening Gmail, which is the highest praise I have.

Shortcuts, in order of how much they bother me:

- j/k move between threads but the selection doesn't scroll into view when it goes past the bottom of the list. I end up navigating blind.
- e archives, which is right, but there's no shortcut to move to a folder. I'd take v like Gmail, or anything.
- Escape in the composer closes it without asking, and I lost a long draft that way. I know the draft is auto-saved, but I didn't know that in the moment, and the panic was real.
- ? should show the shortcut list. Right now it does nothing.

Smaller: the reader's "Reply all" keyboard hint says ⌘⇧R but it's ⌘⌥R on my machine.

None of this is stopping me using it. Keep going.

Hana`,
  }),
  thread({
    id: "thr_w_ja_qa",
    subject: "日本語ローカライズのQA結果",
    from: kenji,
    date: day(8, 8, 45),
    text: `日本語UIの確認が終わりました。大きな問題はありませんが、いくつか気になった点をまとめます。

1. 「アーカイブ」ボタンのラベルが長く、狭い画面では折り返されます。「保存」では意味が変わるので、アイコンのみにするのが良さそうです。
2. 日付の表示が "9月8日" ではなく "8 9月" になっています。ロケールのフォーマットが英語のまま適用されているようです。
3. Focus の "Needs reply" は「要返信」で問題ありません。

スクリーンショットは共有ドライブの qa/ja に置きました。

Kenji`,
  }),
  thread({
    id: "thr_w_nia_intro",
    subject: "Mentoring: first session",
    from: nia,
    date: day(10, 12, 30),
    text: `Hi Ada,

Elena said you'd be in touch, so I thought I'd save you the email. I'm free most afternoons next week except Tuesday. Forty-five minutes, and I'll come with an agenda.

The thing I most want to talk about is how you decide what not to build. I'm good at building; I'm bad at stopping.

Nia`,
    replies: [
      {
        from: ada,
        date: day(10, 13, 1),
        text: `Wednesday 15:00? And that's a good first topic; I'm bad at it too, I've just had more practice at being bad at it.`,
      },
      {
        from: nia,
        date: day(10, 13, 4),
        text: `Wednesday 15:00 works. See you then.`,
      },
    ],
  }),

  // Sent, drafts, archived, spam, trash
  thread({
    id: "thr_w_sent_staging",
    folder: "sent",
    subject: "Staging domain access",
    from: ada,
    to: [priya],
    cc: [ops],
    date: day(17, 9, 40),
    text: `Priya,

You now have admin on staging.redakt.dev. Ops copied so it's on record.

Sorry it took two tickets. Next time message me directly; it's a one-line change and shouldn't need a queue.

Ada`,
  }),
  thread({
    id: "thr_w_sent_offsite",
    folder: "sent",
    subject: "Offsite: two things to decide",
    from: ada,
    to: [mira, jordan, priya, kenji, samir],
    date: day(25, 10, 15),
    text: `Before the planning call on 8 October, I want us to agree on the two decisions the offsite exists to make. My nominations:

1. Whether the native app ships before or after JMAP push.
2. Whether we open a second region in 2027 or stay EU-only and say so on the pricing page.

Reply with yours; we'll take the top two.

Ada`,
  }),
  thread({
    id: "thr_w_draft_roadmap",
    folder: "drafts",
    subject: "Re: Q4 roadmap draft",
    from: ada,
    to: [priya, mira],
    date: day(23, 8, 25),
    text: `One more thought on the mobile app: we should decide up front whether it's iOS first or both. My instinct is iOS first, ship in eight weeks, and use what we learn to`,
  }),
  thread({
    id: "thr_w_archived_survey",
    folder: "archived",
    subject: "How was your first week with Linear?",
    from: linear,
    date: day(5, 10, 0),
    html: marketingMail({
      brand: linearBrand,
      headline: "How's it going so far?",
      intro: "You've been on Linear for a week. Two minutes of your time would help us make the next week better.",
      cta: { label: "Take the survey", href: "https://linear.app/survey/first-week" },
      closing: "Not for you? <a href=\"https://linear.app/unsubscribe\" style=\"color:#8a8a8f;\">Skip these emails</a>.",
    }),
  }),
  thread({
    id: "thr_w_archived_recording",
    folder: "archived",
    subject: "Recording: design critique, 10 Sep",
    from: jordan,
    date: day(10, 17, 30),
    text: `Recording and the board are linked below for anyone who missed it. Forty minutes; the useful part is the last fifteen when we got into the reader header.

https://figma.com/file/reader-v3?board=critique-10-sep`,
  }),
  thread({
    id: "thr_w_spam_selected",
    folder: "spam",
    subject: "You've been selected: exclusive partner programme",
    from: { name: "Partner Team", email: "partners@growthmail.invalid" },
    date: day(22, 2, 12),
    html: marketingMail({
      brand: { name: "GrowthMail", color: "#16a34a" },
      hero: { src: heroImage("#16a34a", "#065f46", { label: "You're in!" }), alt: "" },
      headline: "Congratulations, Redakt has been selected.",
      intro: "Only <strong>50 companies</strong> are invited to our exclusive partner programme each quarter. Confirm your place within <strong>48 hours</strong> to lock in lifetime benefits.",
      cta: { label: "Claim your spot", href: "https://example.invalid/claim" },
    }),
  }),
  thread({
    id: "thr_w_spam_invoice",
    folder: "spam",
    subject: "Overdue invoice INV-88213 — action required",
    from: { name: "Accounts", email: "accounts@billing-notice.invalid" },
    date: day(20, 6, 40),
    html: `<p>Dear customer,</p><p>Our records show invoice <b>INV-88213</b> for $2,470.00 is 30 days overdue. To avoid service interruption please review the attached document and remit payment immediately.</p><p><a href="https://example.invalid/invoice">View invoice</a></p><p>Accounts Receivable</p>`,
    attachments: [
      { id: "att_w_spam_invoice", filename: "INV-88213.html", mimeType: "text/html", size: 4210 },
    ],
  }),
  thread({
    id: "thr_w_trash_webinar",
    folder: "trash",
    subject: "Your webinar recording is ready",
    from: railwayNews,
    date: day(4, 16, 0),
    html: marketingMail({
      brand: railwayBrand,
      headline: "Missed it? Here's the recording.",
      intro: "\"Observability for mail servers\" is available on demand for the next 30 days.",
      cta: { label: "Watch the recording", href: "https://railway.com/webinars/observability" },
    }),
  }),
  thread({
    id: "thr_w_trash_parking",
    folder: "trash",
    subject: "Parking permit renewal",
    from: { name: "Building Management", email: "management@bellstreet.example" },
    date: day(3, 9, 0),
    text: `Permits for the Bell Street car park expire on 30 September. Renewals are £84/month, same as last year, payable through the tenant portal.`,
  }),
];
