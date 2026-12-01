import type { Address, ThreadDetail } from "../mail/types";
import {
  heroImage,
  inviteMail,
  marketingMail,
  notificationMail,
  productImage,
  receiptMail,
  transactionalMail,
} from "./html-mail.ts";
import { createSeedBuilder, portrait } from "./seed.ts";

/** Ada's side studio, a Google Workspace mailbox connected as Gmail. */
export const STUDIO_OWNER_EMAIL = "hello@meridian.studio";

const ada: Address = { name: "Ada Meridian", email: STUDIO_OWNER_EMAIL };
const thread = createSeedBuilder(ada);

const oona: Address = { name: "Oona Fitzgerald", email: "oona@saltandtide.example", image: portrait("oona@saltandtide.example") };
const rafael: Address = { name: "Rafael Costa", email: "rafael@bairro.example", image: portrait("rafael@bairro.example") };
const meg: Address = { name: "Meg Whitlock", email: "meg@whitlockceramics.example", image: portrait("meg@whitlockceramics.example") };
const halvard: Address = { name: "Halvard Berg", email: "halvard@fjordline.example", image: portrait("halvard@fjordline.example") };
const cal: Address = { name: "Cal.com", email: "notifications@cal.com" };
const stripe: Address = { name: "Stripe", email: "receipts@stripe.com" };
const typewell: Address = { name: "Typewell Foundry", email: "hello@typewell.example" };
const framer: Address = { name: "Framer", email: "billing@framer.com" };
const dribbble: Address = { name: "Dribbble", email: "no-reply@dribbble.com" };
const accountant: Address = { name: "Farah Nasser", email: "farah@nasseraccounting.example", image: portrait("farah@nasseraccounting.example") };
const workspace: Address = { name: "Google Workspace", email: "workspace-noreply@google.com" };

const calBrand = { name: "Cal.com", color: "#111111", address: "Cal.com, Inc. · 2261 Market St, San Francisco, CA" };
const stripeBrand = { name: "Stripe", color: "#635bff", address: "Stripe Payments Europe · 1 Grand Canal Street Lower, Dublin" };
const typewellBrand = { name: "Typewell Foundry", color: "#111111", page: "#ffffff", address: "Typewell Foundry · Berlin" };
const framerBrand = { name: "Framer", color: "#0055ff", address: "Framer B.V. · Rozengracht 207B, Amsterdam" };
const dribbbleBrand = { name: "Dribbble", color: "#ea4c89", address: "Dribbble Holdings · Made with love in Toronto" };
const workspaceBrand = { name: "Google Workspace", color: "#1a73e8", address: "Google Workspace · 1600 Amphitheatre Parkway, Mountain View, CA" };

const day = (d: number, h: number, m = 0) =>
  new Date(Date.UTC(2026, 8, d, h, m)).toISOString();

export const studioThreads: ThreadDetail[] = [
  thread({
    id: "st_today_lead",
    subject: "Identity for a small bakery in Lisbon",
    from: rafael,
    date: day(27, 8, 48),
    unread: true,
    text: `Olá Ada,

I found your work through the Salt & Tide packaging, which I've been staring at on a shelf in my kitchen for a month.

I'm opening a bakery in Alfama in January: sourdough, a few pastries, coffee in the morning. Twelve seats. I need a name mark, a sign, bags and boxes, and probably a very small website. Budget is around €6,000, which I suspect is on the low side for you, but I'd rather ask.

Timeline is flexible on everything except the sign, which the landlord needs approved by mid-November.

Rafael`,
  }),
  thread({
    id: "st_slot_verify",
    subject: "Verify your email address",
    from: cal,
    date: day(26, 11, 1),
    unread: true,
    html: transactionalMail({
      brand: calBrand,
      title: "Verify your email address",
      greeting: "Hi ada-meridian!",
      paragraphs: ["Please verify your email address by clicking the button below."],
      button: { label: "Verify email", href: "https://app.cal.com/api/auth/verify-email?token=8ac1…511" },
      linkNote: "Here's the link in case you don't like clicking buttons:",
      signoff: "Happy scheduling,<br /><a href=\"https://cal.com\" style=\"color:#f97316;\">The Cal.com team</a>",
    }),
  }),
  thread({
    id: "st_slot_booking",
    subject: "New booking: Intro call with Rafael Costa",
    from: cal,
    date: day(27, 9, 30),
    unread: true,
    html: inviteMail({
      brand: calBrand,
      title: "Intro call · 30 min",
      when: "SEP | 29 | Monday 29 September · 10:00 – 10:30 (Europe/London)",
      where: "Google Meet · link in the calendar event",
      organizer: "Ada Meridian (hello@meridian.studio)",
      guests: ["Rafael Costa (rafael@bairro.example)"],
      description: "Booked through your <a href=\"https://cal.com/ada/intro\" style=\"color:#111;\">intro call</a> page. Rafael wrote: “Bakery identity, Lisbon, opening January.”",
    }),
  }),
  thread({
    id: "st_salt_tide",
    subject: "Salt & Tide: second flavour, same packaging?",
    from: oona,
    date: day(23, 14, 20),
    favorite: true,
    text: `Ada,

The seaweed crackers are selling better than the original, which nobody predicted, and the buyer at Wholefoods wants a second flavour on shelf by March.

Question: can the existing system stretch to a second colourway, or does it need a rethink? I'd love to just swap the blue for a rust and be done, but I trust you to tell me if that's lazy.

Oona`,
    replies: [
      {
        from: ada,
        date: day(23, 17, 5),
        text: `It can stretch, and swapping the colour isn't lazy, it's the point of having a system. The one thing I'd change is the illustration: the wave works for the original but a second pack with the same wave in a different colour reads like a mistake on shelf. I'd draw a second motif in the same style, a day's work.

Rough quote: two days including press-ready files. I can start the week after next.`,
      },
      {
        from: oona,
        date: day(24, 8, 12),
        text: `Sold. Send the quote and I'll get a PO raised today. Rust it is.`,
      },
    ],
  }),
  thread({
    id: "st_paylane_payment",
    subject: "You received a payment of £2,400.00",
    from: stripe,
    date: day(22, 10, 5),
    html: notificationMail({
      brand: stripeBrand,
      actor: { name: "Whitlock Ceramics", initials: "WC", color: "#635bff" },
      action: "paid invoice <strong>MS-0142</strong> · <strong>£2,400.00</strong>",
      context: "Paid in full · Card · Paid out to your bank on 24 September",
      cta: { label: "View payment", href: "https://dashboard.stripe.com/payments/py_2Kx9" },
      footnote: "Stripe fee: £35.28. Net payout: £2,364.72.",
    }),
  }),
  thread({
    id: "st_paylane_payout",
    subject: "Your payout of £2,364.72 is on its way",
    from: stripe,
    date: day(24, 6, 0),
    html: transactionalMail({
      brand: stripeBrand,
      title: "Payout sent",
      paragraphs: [
        "<strong>£2,364.72</strong> was sent to your bank account ending <strong>2291</strong>. It usually arrives the same day, occasionally the next working day.",
        "This payout covers one payment: Whitlock Ceramics, invoice MS-0142.",
      ],
      button: { label: "View payout", href: "https://dashboard.stripe.com/payouts/po_88" },
    }),
  }),
  thread({
    id: "st_meg_proofs",
    subject: "Proofs approved (with one tiny thing)",
    from: meg,
    date: day(21, 16, 40),
    unread: true,
    text: `Proofs are gorgeous, approved, print them.

The one tiny thing: on the stockist card the phone number still has my old mobile. Correct one is 07700 900312. Sorry, that's on me, it's been wrong on the website for a year too.

Meg`,
    attachments: [
      { id: "att_st_proof", filename: "whitlock-stockist-card-proof-v3.pdf", mimeType: "application/pdf", size: 1290300 },
    ],
    replies: [
      { from: ada, date: day(21, 17, 0), text: `Fixed and sent to the printer. They'll deliver to the studio on Thursday.` },
    ],
  }),
  thread({
    id: "st_fjordline",
    subject: "Re: Wayfinding for the new terminal",
    from: halvard,
    date: day(18, 9, 30),
    text: `Ada,

Thank you for the proposal. The board liked the thinking and the fee is within range. Two questions before we can sign:

1. Norwegian and English at the same weight, or English secondary? Our current system does the latter and everyone hates it.
2. Can you be in Bergen for the site survey in the second week of October? We'd cover travel.

Halvard`,
    replies: [
      {
        from: ada,
        date: day(18, 13, 15),
        text: `1. Same weight, Norwegian first. Secondary-language systems always end up looking like an apology, and a terminal is the wrong place for one.

2. Yes. 7–9 October works; I'll book flights once you confirm.`,
      },
      {
        from: halvard,
        date: day(19, 7, 50),
        text: `Confirmed on both. Contract coming from legal this week. Welcome aboard.`,
      },
    ],
  }),
  thread({
    id: "st_typewell",
    subject: "New release: Halide, a grotesque with opinions",
    from: typewell,
    date: day(20, 10, 0),
    html: marketingMail({
      brand: typewellBrand,
      hero: {
        src: heroImage("#111111", "#333333", {
          shapes: '<text x="40" y="200" font-family="Georgia, serif" font-size="180" font-weight="700" fill="#fff" letter-spacing="-8">Hg</text><text x="360" y="200" font-family="Helvetica, Arial, sans-serif" font-size="180" font-weight="700" fill="#fff" letter-spacing="-8">Hg</text>',
        }),
        alt: "Halide specimen",
      },
      eyebrow: "New release",
      headline: "Halide",
      intro: "A grotesque in nine weights with a real italic, not a slant. Drawn for signage first, then made to behave at text sizes. Tabular figures, arrows, and the diacritics for 120 languages.",
      blocks: [
        { title: "Introductory price", text: "40% off the family until 31 October. Single weights from €45.", image: productImage("#111", "Aa") },
        { title: "Trial fonts", text: "Full character set, free for pitches and mockups.", image: productImage("#333", "↓"), href: "https://typewell.example/halide/trial" },
      ],
      cta: { label: "See the specimen", href: "https://typewell.example/halide" },
    }),
  }),
  thread({
    id: "st_sitecraft_renewal",
    subject: "Your Framer subscription renews on 5 October",
    from: framer,
    date: day(25, 4, 0),
    html: receiptMail({
      brand: framerBrand,
      title: "Upcoming renewal",
      intro: "Your <strong>Pro</strong> site plan for <strong>meridian.studio</strong> renews on 5 October. No action needed.",
      orderNumber: "Subscription FR-77201",
      items: [
        { name: "Pro site plan · annual", detail: "meridian.studio", quantity: 1, price: "£276.00", image: productImage("#0055ff", "F") },
        { name: "Domain · meridian.studio", detail: "Renews 12 March 2027", quantity: 1, price: "£0.00", image: productImage("#333", ".s") },
      ],
      rows: [
        { label: "Subtotal", value: "£276.00" },
        { label: "VAT (20%)", value: "£55.20" },
        { label: "Total on 5 October", value: "£331.20", strong: true },
      ],
      cta: { label: "Manage subscription", href: "https://framer.com/projects/meridian/billing" },
    }),
  }),
  thread({
    id: "st_dribs",
    subject: "12 people liked your shot",
    from: dribbble,
    date: day(24, 20, 10),
    html: notificationMail({
      brand: dribbbleBrand,
      actor: { name: "Dribbble", initials: "D", color: "#ea4c89" },
      action: "has activity on <strong>Salt & Tide — seaweed crackers</strong>",
      context: "12 likes · 3 saves · 1 comment this week",
      quote: "“That wave. Is the illustration hand drawn or vector? Either way the halftone on the kraft is perfect.” — Jonas Lind",
      cta: { label: "View shot", href: "https://dribbble.com/shots/salt-tide" },
    }),
  }),
  thread({
    id: "st_accountant",
    subject: "Q2 VAT return",
    from: accountant,
    date: day(16, 11, 0),
    text: `Hi Ada,

Q2 VAT is due on 7 October. I have everything from Stripe and the bank feed; the only thing I'm missing is the receipt for the Berlin trip in August (flights and hotel). If you can drop those in the shared folder by Friday I'll file early.

Also: you're about £8k under the threshold where I'd suggest we talk about incorporating. Not urgent, but worth twenty minutes before the end of the tax year.

Farah`,
    replies: [
      { from: ada, date: day(16, 18, 30), text: `Receipts are in the folder now, under 2026-08-berlin. Let's do the twenty minutes in November once the Bergen project has started; it changes the numbers.` },
    ],
  }),
  thread({
    id: "st_workspace",
    subject: "Your Google Workspace invoice for September is available",
    from: workspace,
    date: day(2, 6, 0),
    html: transactionalMail({
      brand: workspaceBrand,
      title: "Invoice available",
      paragraphs: [
        "Your invoice for <strong>meridian.studio</strong> (Business Starter, 1 user) for September 2026 is ready. Amount: <strong>£5.75</strong>, charged to the card on file.",
      ],
      button: { label: "View invoice", href: "https://admin.google.com/billing" },
    }),
  }),
  thread({
    id: "st_sent_quote",
    folder: "sent",
    subject: "Quote: Salt & Tide second colourway",
    from: ada,
    to: [oona],
    date: day(24, 9, 0),
    text: `Oona,

Quote attached. Two days: one for the second motif, one for the colourway, proofs and press files. £1,600 plus VAT, half on PO, half on delivery. Start Monday 6 October, files by the 9th.

Ada`,
    attachments: [
      { id: "att_st_quote", filename: "MS-0143-salt-tide-quote.pdf", mimeType: "application/pdf", size: 88200 },
    ],
  }),
  thread({
    id: "st_draft_rafael",
    folder: "drafts",
    subject: "Re: Identity for a small bakery in Lisbon",
    from: ada,
    to: [rafael],
    date: day(27, 9, 5),
    text: `Olá Rafael,

Thank you, and thank you for asking about budget straight away; it makes everything easier. €6,000 is workable if we're disciplined about scope: name mark, sign artwork, one bag and one box, and a single-page site. I'd`,
  }),
  thread({
    id: "st_archived_contract",
    folder: "archived",
    subject: "Signed: Whitlock Ceramics agreement",
    from: { name: "Signwell", email: "no-reply@signwell.example" },
    date: day(4, 15, 30),
    text: `All parties have signed "Whitlock Ceramics — Brand refresh, 2026". A copy of the completed document is attached.`,
    attachments: [
      { id: "att_st_contract", filename: "whitlock-agreement-signed.pdf", mimeType: "application/pdf", size: 302100 },
    ],
  }),
  thread({
    id: "st_spam_seo",
    folder: "spam",
    subject: "meridian.studio is not ranking on Google",
    from: { name: "Ranking Experts", email: "info@rank-first.invalid" },
    date: day(22, 3, 0),
    text: `Hello, I visited meridian.studio and noticed it is not ranking on the first page for important keywords. Our team can fix this for a low monthly cost. Reply for a free audit.`,
  }),
  thread({
    id: "st_trash_webinar",
    folder: "trash",
    subject: "Webinar: pricing your design work in 2027",
    from: framer,
    date: day(10, 14, 0),
    html: marketingMail({
      brand: framerBrand,
      headline: "Pricing your design work in 2027",
      intro: "A live session with three independent designers on value pricing, retainers and saying no.",
      cta: { label: "Register free", href: "https://framer.com/events/pricing" },
    }),
  }),
];
