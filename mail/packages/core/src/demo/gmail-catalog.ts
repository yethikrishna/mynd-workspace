import type { Address, ThreadDetail } from "../mail/types";
import {
  digestMail,
  heroImage,
  marketingMail,
  notificationMail,
  productImage,
  receiptMail,
  shippingMail,
  svgImage,
  transactionalMail,
} from "./html-mail.ts";
import { createSeedBuilder, portrait } from "./seed.ts";

/** The personal Gmail account; swapped for the signed-in name at read time. */
export const GMAIL_OWNER_EMAIL = "ada.meridian@gmail.com";

const ada: Address = { name: "Ada Meridian", email: GMAIL_OWNER_EMAIL };
const thread = createSeedBuilder(ada);

const mum: Address = { name: "Rosa Meridian", email: "rosa.meridian@gmail.com", image: portrait("rosa.meridian@gmail.com") };
const teo: Address = { name: "Teo Meridian", email: "teo.meridian@gmail.com", image: portrait("teo.meridian@gmail.com") };
const lena: Address = { name: "Lena Hartmann", email: "lena.hartmann@gmail.com", image: portrait("lena.hartmann@gmail.com") };
const marcus: Address = { name: "Marcus Bell", email: "marcusbell@outlook.example", image: portrait("marcusbell@outlook.example") };
const yara: Address = { name: "Yara Haddad", email: "yara.haddad@gmail.com", image: portrait("yara.haddad@gmail.com") };
const google: Address = { name: "Google", email: "no-reply@accounts.google.com" };
const googleOne: Address = { name: "Google One", email: "googleone-noreply@google.com" };
const ledger: Address = { name: "Ledger", email: "hello@ledger-bank.example" };
const skylane: Address = { name: "Skylane", email: "bookings@skylane.example" };
const airbnb: Address = { name: "Airbnb", email: "automated@airbnb.com" };
const objectHouse: Address = { name: "Object House", email: "orders@objecthouse.example" };
const norrland: Address = { name: "Norrland", email: "news@norrland.example" };
const wardrobe: Address = { name: "Wardrobe", email: "no-reply@wardrobe.example" };
const volt: Address = { name: "Volt Energy", email: "billing@volt.example" };
const council: Address = { name: "Hackney Council", email: "counciltax@hackney.example" };
const dentist: Address = { name: "Bell Street Dental", email: "reception@bellstreetdental.example" };
const vet: Address = { name: "Dr Anaya Kapoor", email: "anaya@northsidevets.example", image: portrait("anaya@northsidevets.example") };
const runClub: Address = { name: "Bell Street Runners", email: "hello@bellstreetrunners.example" };
const slowSundays: Address = { name: "Slow Sundays", email: "letter@slowsundays.example" };
const lingo: Address = { name: "Lingo", email: "hello@lingo.example" };
const spotify: Address = { name: "Spotify", email: "no-reply@spotify.com" };
const backers: Address = { name: "Backers", email: "updates@backers.example" };
const tickets: Address = { name: "Tickets", email: "orders@tickets.example" };
const landlord: Address = { name: "Priya Nair (Nair Lettings)", email: "priya@nairlettings.example", image: portrait("priya@nairlettings.example") };
const uberEats: Address = { name: "Uber Eats", email: "noreply@uber.com" };
const pace: Address = { name: "Pace", email: "no-reply@pace.example" };
const printworks: Address = { name: "Printworks", email: "orders@printworks.example" };
const insurer: Address = { name: "Hearth Insurance", email: "renewals@hearth.example" };
const reunion: Address = { name: "Dev Patel", email: "dev.patel@gmail.com", image: portrait("dev.patel@gmail.com") };
const surgery: Address = { name: "Bell Street Surgery", email: "noreply@bellstreetsurgery.example" };
const aurora: Address = { name: "Aurora Books", email: "orders@aurorabooks.example" };
const ground: Address = { name: "Ground Coffee Roasters", email: "hello@groundcoffee.example" };

const googleBrand = { name: "Google", color: "#1a73e8", address: "Google LLC · 1600 Amphitheatre Parkway, Mountain View, CA 94043" };
const ledgerBrand = { name: "Ledger", color: "#ff5a5f", address: "Ledger Bank Ltd · Authorised by the FCA · 28 Finsbury Sq, London" };
const skylaneBrand = { name: "Skylane", color: "#0f4c81", address: "Skylane Airways · Booking reference in every email" };
const airbnbBrand = { name: "Airbnb", color: "#ff385c", address: "Airbnb Ireland UC · 8 Hanover Quay, Dublin 2" };
const objectHouseBrand = { name: "Object House", color: "#111111", address: "Object House · 14 Redchurch St, London E2 7DP" };
const norrlandBrand = { name: "Norrland", color: "#0058a3", page: "#fff8e1", address: "Norrland UK · Wembley, London HA9 0DQ" };
const wardrobeBrand = { name: "Wardrobe", color: "#09b1ba", address: "Wardrobe · Vilnius, Lithuania" };
const voltBrand = { name: "Volt Energy", color: "#7c3aed", address: "Volt Energy Ltd · 33 Holborn, London EC1N 2HT" };
const dentalBrand = { name: "Bell Street Dental", color: "#0d9488" };
const slowBrand = { name: "Slow Sundays", color: "#8b5e34", page: "#f3ede4", address: "Slow Sundays · A letter every Sunday morning" };
const lingoBrand = { name: "Lingo", color: "#58cc02", ink: "#3c3c3c", address: "Lingo · Pittsburgh, PA" };
const spotifyBrand = { name: "Spotify", color: "#1db954", page: "#121212", ink: "#ffffff" };
const backersBrand = { name: "Backers", color: "#05ce78", address: "Backers PBC · 58 Kent St, Brooklyn, NY" };
const ticketsBrand = { name: "Tickets", color: "#f05537" };
const uberEatsBrand = { name: "Uber Eats", color: "#06c167", address: "Uber Eats · 1455 Market St, San Francisco, CA" };
const paceBrand = { name: "Pace", color: "#fc4c02", address: "Pace Inc · 208 Utah St, San Francisco, CA" };
const printworksBrand = { name: "Printworks", color: "#d946ef" };
const hearthBrand = { name: "Hearth Insurance", color: "#b91c1c" };
const surgeryBrand = { name: "Bell Street Surgery", color: "#005eb8" };
const auroraBrand = { name: "Aurora Books", color: "#7c2d12", page: "#fdf6ec" };
const groundBrand = { name: "Ground Coffee Roasters", color: "#3f2a1d", page: "#efe6dc" };

const day = (d: number, h: number, m = 0, month = 8) =>
  new Date(Date.UTC(2026, month, d, h, m)).toISOString();

const qrImage = svgImage(
  160,
  160,
  `<rect width="160" height="160" fill="#fff"/>${Array.from({ length: 16 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) =>
      (x * 7 + y * 13 + ((x * y) % 5)) % 3 === 0
        ? `<rect x="${x * 10}" y="${y * 10}" width="10" height="10" fill="#111"/>`
        : "",
    ).join(""),
  ).join("")}<rect x="0" y="0" width="40" height="40" fill="#111"/><rect x="10" y="10" width="20" height="20" fill="#fff"/><rect x="120" y="0" width="40" height="40" fill="#111"/><rect x="130" y="10" width="20" height="20" fill="#fff"/><rect x="0" y="120" width="40" height="40" fill="#111"/><rect x="10" y="130" width="20" height="20" fill="#fff"/>`,
);

export const gmailThreads: ThreadDetail[] = [
  // Today
  thread({
    id: "gm_today_mum",
    subject: "Sunday lunch?",
    from: mum,
    date: day(27, 8, 5),
    unread: true,
    text: `Are you and Teo coming on Sunday? I'm doing the lamb if so, otherwise it's not worth the oven.

Dad says bring the drill back.

Mum x`,
  }),
  thread({
    id: "gm_today_ledger",
    subject: "You spent £42.10 at Object House",
    from: ledger,
    date: day(27, 9, 31),
    unread: true,
    html: transactionalMail({
      brand: ledgerBrand,
      title: "£42.10 at Object House",
      paragraphs: [
        "Just now · Card ending 0913 · Shopping",
        "That's <strong>£186.40</strong> on Shopping this month, about the same as last month at this point.",
      ],
      button: { label: "See transaction", href: "https://ledger-bank.example/tx/9f21" },
      preheader: "Card ending 0913 · Shopping",
    }),
  }),
  thread({
    id: "gm_today_pace",
    subject: "Your week in review",
    from: pace,
    date: day(27, 6, 0),
    unread: true,
    html: marketingMail({
      brand: paceBrand,
      hero: {
        src: heroImage("#fc4c02", "#7f1d1d", {
          label: "38.2 km this week",
          shapes: '<polyline points="0,220 80,180 160,200 240,120 320,150 400,90 480,110 600,40" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="4"/>',
        }),
        alt: "38.2 km this week",
      },
      eyebrow: "Week 39",
      headline: "Your longest week since May.",
      intro: "Four runs, 38.2 km, 3h 21m moving. Sunday's long run was your fastest 15 km of the year.",
      blocks: [
        { title: "Sunday long run · 15.1 km", text: "5:12 /km · 142 bpm avg · 3 kudos", image: productImage("#fc4c02", "15") },
        { title: "Thursday intervals · 8.4 km", text: "6 × 800 m at 4:05 /km. Your splits were within four seconds of each other.", image: productImage("#ea580c", "6×") },
      ],
      cta: { label: "See your week", href: "https://pace.example/athlete/week/39" },
    }),
  }),

  // Google
  thread({
    id: "gm_google_security",
    subject: "Security alert",
    from: google,
    date: day(26, 19, 12),
    unread: true,
    html: transactionalMail({
      brand: googleBrand,
      title: "New sign-in on iPhone",
      greeting: "ada.meridian@gmail.com",
      paragraphs: [
        "Your Google Account was just signed in to from a new Apple iPhone device. You're getting this email to make sure it was you.",
        "<strong>iPhone</strong><br />26 September 2026, 20:12 BST<br />London, United Kingdom",
      ],
      button: { label: "Check activity", href: "https://myaccount.google.com/notifications" },
      linkNote: "You can also see security activity at",
      signoff: "You received this email to let you know about important changes to your Google Account and services.",
    }),
  }),
  thread({
    id: "gm_google_storage",
    subject: "You've used 90% of your storage",
    from: googleOne,
    date: day(21, 12, 30),
    html: marketingMail({
      brand: { ...googleBrand, name: "Google One" },
      headline: "You're running out of storage",
      intro: "You've used <strong>13.6 GB of 15 GB</strong> across Gmail, Drive and Photos. When it's full you won't be able to send or receive email.",
      blocks: [
        { title: "Gmail · 6.1 GB", text: "Mostly attachments from 2019 to 2022.", image: productImage("#ea4335", "M") },
        { title: "Photos · 5.8 GB", text: "Backed up from two phones.", image: productImage("#fbbc04", "P") },
        { title: "Drive · 1.7 GB", text: "Shared files count against the owner, not you.", image: productImage("#34a853", "D") },
      ],
      cta: { label: "Get 100 GB for £1.59/month", href: "https://one.google.com/upgrade" },
      closing: "Or <a href=\"https://one.google.com/storage/management\" style=\"color:#1a73e8;\">free up space</a> by deleting large files.",
    }),
  }),

  // Family and friends
  thread({
    id: "gm_teo_flat",
    subject: "Flat viewing Saturday",
    from: teo,
    date: day(24, 18, 20),
    unread: true,
    text: `Viewing is 11am Saturday, the one on Chatsworth Road with the weird kitchen. Can you come? You notice things I don't, like damp.

Also they want a reference from a "professional contact" and I've put you down, sorry. It's just a form.`,
    replies: [
      {
        from: ada,
        date: day(24, 18, 45),
        text: `I can do 11. I'll bring the damp meter Dad gave me that we all laughed at.

Reference is fine, send me the link.`,
      },
      {
        from: teo,
        date: day(24, 18, 47),
        text: `You kept the damp meter??`,
      },
      {
        from: ada,
        date: day(24, 18, 50),
        text: `It has paid for itself twice.`,
      },
      {
        from: teo,
        date: day(25, 9, 15),
        text: `Link: https://nairlettings.example/reference/8821. Deadline is Monday. Thanks, genuinely.`,
      },
    ],
  }),
  thread({
    id: "gm_lena_porto",
    subject: "Porto in October??",
    from: lena,
    to: [ada, marcus],
    date: day(14, 20, 10),
    favorite: true,
    text: `Flights are £38 return on the 16th–19th and I have a very bad case of the autumn sads. Who's in?

I've found a place near Ribeira with a roof terrace that sleeps four. Yara's a maybe.`,
    replies: [
      { from: marcus, date: day(14, 20, 30), text: `In. I have leave to burn and no plans to burn it on.` },
      { from: ada, date: day(14, 21, 2), text: `In, on the condition that at least one day has no plan whatsoever.` },
      { from: lena, date: day(14, 21, 6), text: `That's the whole itinerary. Booking the flights now, send me passport names.` },
      { from: yara, date: day(15, 8, 40), text: `Late but YES. Sorry, was asleep. Yara Haddad, as on the passport.` },
      { from: lena, date: day(15, 9, 12), text: `All four booked. Confirmation coming from Skylane. Roof terrace is ours, I'll forward it.` },
    ],
  }),
  thread({
    id: "gm_marcus_birthday",
    subject: "Yara's 40th — she does NOT know",
    from: marcus,
    to: [ada, lena],
    date: day(20, 21, 0),
    unread: true,
    text: `Plan: Saturday 11 October, the back room at Bell Street Tavern, 7pm. I've told her it's dinner with me, so she'll be dressed for dinner with me, i.e. not very.

Need from you two:
- Guest list additions (I've got 22)
- Someone to make the cake or know someone who can
- Lena to keep her out of the house from 4pm

Reply here, not the group chat, she reads over my shoulder.`,
    replies: [
      { from: lena, date: day(20, 21, 30), text: `Add her sister and Dev. I can do 4pm; I'll invent an errand. Ada, cake?` },
      { from: ada, date: day(20, 22, 5), text: `Cake yes. Lemon, obviously. I'll do the big one from that recipe she sent me and pretend it's a coincidence.` },
      { from: marcus, date: day(21, 7, 45), text: `Perfect. 24 confirmed. I've booked the room and paid the deposit; split three ways is £40 each, no rush.` },
    ],
  }),
  thread({
    id: "gm_yara_recipe",
    subject: "That lemon thing",
    from: yara,
    date: day(6, 16, 30),
    text: `The cake from Sunday, as promised. It's forgiving; I've forgotten the zest before and it was fine.

225g butter, 225g sugar, 4 eggs, 225g self-raising, zest of 2 lemons. Cream butter and sugar, eggs one at a time, fold flour and zest. 160 fan for 40–45 min.

Drizzle: juice of the lemons + 100g caster, poured over while hot, holes poked with a skewer.

Do not skimp on the drizzle. The drizzle is the point.`,
    replies: [
      { from: ada, date: day(6, 18, 0), text: `Saved. I will not skimp on the drizzle.` },
    ],
  }),
  thread({
    id: "gm_mum_photos",
    subject: "Photos from the weekend",
    from: mum,
    date: day(8, 10, 15),
    text: `Some from the garden on Sunday. The one of Teo with the wheelbarrow is my favourite. Dad wants the one of the roses printed for the hall.

Mum x`,
    attachments: [
      { id: "att_gm_photo1", filename: "IMG_4412.jpeg", mimeType: "image/jpeg", size: 2841000 },
      { id: "att_gm_photo2", filename: "IMG_4418.jpeg", mimeType: "image/jpeg", size: 3120400 },
      { id: "att_gm_photo3", filename: "IMG_4423.jpeg", mimeType: "image/jpeg", size: 2650100 },
    ],
    replies: [
      { from: ada, date: day(8, 12, 40), text: `These are lovely. I've ordered the roses one as a 10×8 from Printworks, it'll come to you directly.` },
    ],
  }),
  thread({
    id: "gm_teo_loan",
    subject: "Paid you back",
    from: teo,
    date: day(11, 13, 0),
    text: `£120 sent for the festival tickets. Sorry it took a month. Reference is "SORRY".`,
  }),
  thread({
    id: "gm_reunion",
    subject: "Class of 2011 — 15 years, somehow",
    from: reunion,
    to: [ada],
    date: day(17, 19, 0),
    text: `Hello strangers,

It's been fifteen years since we left Oakfield, which is a horrifying sentence to type. A few of us are getting together on Saturday 22 November at The Anchor, from 7pm, and it would be good to see everyone who can make it.

No tickets, no speeches, no name badges. Just turn up.

Reply so I have a rough number, and forward to anyone I've missed; I'm working from a very old address list.

Dev`,
    replies: [
      { from: ada, date: day(18, 8, 20), text: `I'll be there. Forwarding to Lena, who you've definitely lost.` },
    ],
  }),

  // Travel
  thread({
    id: "gm_skylane_booking",
    subject: "Booking confirmed: London to Porto, 16 Oct",
    from: skylane,
    date: day(15, 9, 14),
    html: receiptMail({
      brand: skylaneBrand,
      title: "You're going to Porto",
      intro: "Booking reference <strong>SK7Q2M</strong>. Keep this email; you'll need the reference to check in.",
      orderNumber: "Booking reference SK7Q2M",
      items: [
        { name: "SL 2214 · London Stansted → Porto", detail: "Fri 16 Oct · 06:55 → 09:40 · 4 passengers", quantity: 4, price: "£76.00", image: productImage("#0f4c81", "→") },
        { name: "SL 2217 · Porto → London Stansted", detail: "Mon 19 Oct · 20:15 → 22:55 · 4 passengers", quantity: 4, price: "£76.00", image: productImage("#0f4c81", "←") },
        { name: "Cabin bag · 10 kg", detail: "Per passenger, each way", quantity: 8, price: "£0.00", image: productImage("#1e5a8a", "10") },
      ],
      rows: [
        { label: "Fares", value: "£152.00" },
        { label: "Taxes and fees", value: "£0.00" },
        { label: "Total paid", value: "£152.00", strong: true },
      ],
      cta: { label: "Manage booking", href: "https://skylane.example/manage/SK7Q2M" },
    }),
  }),
  thread({
    id: "gm_homestay_reservation",
    subject: "Reservation confirmed: Roof terrace apartment in Ribeira",
    from: airbnb,
    date: day(15, 9, 40),
    html: marketingMail({
      brand: airbnbBrand,
      hero: {
        src: heroImage("#f59e0b", "#ff385c", {
          shapes: '<rect x="60" y="120" width="480" height="140" rx="8" fill="rgba(255,255,255,0.18)"/><rect x="90" y="150" width="80" height="80" rx="6" fill="rgba(255,255,255,0.35)"/><rect x="200" y="150" width="80" height="80" rx="6" fill="rgba(255,255,255,0.35)"/><rect x="310" y="150" width="80" height="80" rx="6" fill="rgba(255,255,255,0.35)"/><rect x="420" y="150" width="80" height="80" rx="6" fill="rgba(255,255,255,0.35)"/>',
        }),
        alt: "Roof terrace apartment in Ribeira",
      },
      eyebrow: "Confirmed · HM-4K8N2P",
      headline: "Roof terrace apartment in Ribeira",
      intro: "<strong>Fri 16 Oct → Mon 19 Oct</strong> · 4 guests · Hosted by Inês<br />Check-in from 15:00 · Checkout by 11:00",
      blocks: [
        { title: "Getting in", text: "Self check-in with a lockbox. Inês sends the code the morning of arrival.", image: productImage("#ff385c", "🔑") },
        { title: "Address", text: "Rua da Fonte Taurina 42, 3º, 4050-269 Porto. The stairs are steep; there is no lift.", image: productImage("#be185d", "42") },
      ],
      cta: { label: "View reservation", href: "https://airbnb.com/trips/HM-4K8N2P" },
      closing: "Total paid £412.00 · Free cancellation until 9 October.",
    }),
  }),
  thread({
    id: "gm_skylane_checkin",
    subject: "Check-in opens tomorrow for SL 2214",
    from: skylane,
    date: day(14, 6, 55, 9),
    unread: true,
    html: transactionalMail({
      brand: skylaneBrand,
      title: "Check-in opens in 24 hours",
      paragraphs: [
        "Online check-in for <strong>SL 2214 London Stansted → Porto</strong> on Friday 16 October opens tomorrow at 06:55.",
        "Check in on the app to skip the desk. Boarding passes go to your wallet automatically.",
      ],
      button: { label: "Set a reminder", href: "https://skylane.example/checkin/SK7Q2M" },
    }),
  }),

  // Shopping and receipts
  thread({
    id: "gm_object_house_order",
    subject: "Order confirmed #OH-118204",
    from: objectHouse,
    date: day(22, 13, 25),
    html: receiptMail({
      brand: objectHouseBrand,
      title: "Thanks for your order",
      intro: "We'll email you when it ships. Most orders leave within two working days.",
      orderNumber: "Order #OH-118204",
      items: [
        { name: "Stoneware pour-over set", detail: "Ash grey · 02", quantity: 1, price: "£64.00", image: productImage("#6b7280", "◯") },
        { name: "Linen tea towel, set of 2", detail: "Natural / charcoal stripe", quantity: 1, price: "£28.00", image: productImage("#9ca3af", "≡") },
      ],
      rows: [
        { label: "Subtotal", value: "£92.00" },
        { label: "Delivery", value: "£4.95" },
        { label: "Total", value: "£96.95", strong: true },
      ],
      shipping: { name: "Ada Meridian", lines: ["Flat 3, 18 Bell Street", "London E8 4RU"] },
      cta: { label: "View order", href: "https://objecthouse.example/orders/118204" },
    }),
  }),
  thread({
    id: "gm_object_house_shipped",
    subject: "Your order is on its way",
    from: objectHouse,
    date: day(24, 15, 10),
    unread: true,
    html: shippingMail({
      brand: objectHouseBrand,
      title: "Shipped",
      intro: "Order <strong>#OH-118204</strong> is with Royal Mail Tracked 48.",
      steps: [
        { label: "Ordered", done: true },
        { label: "Packed", done: true },
        { label: "In transit", done: true },
        { label: "Delivered", done: false },
      ],
      tracking: "RM 9931 4402 11GB",
      eta: "Fri 26 – Sat 27 Sep",
      cta: { label: "Track parcel", href: "https://royalmail.example/track/RM993144021GB" },
    }),
  }),
  thread({
    id: "gm_norrland",
    subject: "The autumn catalogue is here",
    from: norrland,
    date: day(19, 7, 0),
    html: marketingMail({
      brand: norrlandBrand,
      hero: {
        src: heroImage("#0058a3", "#ffcd00", {
          label: "Autumn 2026",
          shapes: '<rect x="380" y="60" width="180" height="160" rx="10" fill="rgba(255,255,255,0.2)"/><rect x="60" y="180" width="240" height="60" rx="8" fill="rgba(0,0,0,0.12)"/>',
        }),
        alt: "Autumn catalogue",
      },
      eyebrow: "New season",
      headline: "Small rooms, big ideas.",
      intro: "Two hundred new products for homes that don't have a spare room. Plus the return of the FÄRG lamp, in three new colours.",
      blocks: [
        { title: "FÄRG table lamp · £29", text: "Back by demand, now in moss, rust and chalk.", image: productImage("#ffcd00", "F"), href: "https://norrland.example/farg" },
        { title: "SKÅP modular shelving · from £85", text: "Wall-mounted, no drilling into the studs required. Ships flat, obviously.", image: productImage("#0058a3", "S"), href: "https://norrland.example/skap" },
        { title: "Kitchen event · 15% off", text: "Until 12 October on all kitchen fronts and worktops.", image: productImage("#003d73", "15%"), href: "https://norrland.example/kitchens" },
      ],
      cta: { label: "Browse the catalogue", href: "https://norrland.example/autumn" },
    }),
  }),
  thread({
    id: "gm_wardrobe_sold",
    subject: "Your item sold! 🎉",
    from: wardrobe,
    date: day(23, 11, 45),
    unread: true,
    html: notificationMail({
      brand: wardrobeBrand,
      actor: { name: "sofia_k", initials: "SK", color: "#09b1ba" },
      action: "bought your <strong>Wool overcoat, camel, size M</strong> for <strong>£45.00</strong>",
      context: "Ship within 5 days to keep your seller rating",
      cta: { label: "Print shipping label", href: "https://wardrobe.example/orders/77120/label" },
      footnote: "Your earnings are held until the buyer confirms delivery, then paid to your Wardrobe balance.",
    }),
  }),
  thread({
    id: "gm_dishy",
    subject: "Your Uber Eats order is on its way",
    from: uberEats,
    date: day(25, 19, 20),
    html: shippingMail({
      brand: uberEatsBrand,
      title: "Ali is on the way",
      intro: "Your order from <strong>Mangal Ocakbaşı</strong> was picked up and is about 12 minutes away.",
      steps: [
        { label: "Order placed", done: true },
        { label: "Preparing", done: true },
        { label: "Picked up", done: true },
        { label: "Delivered", done: false },
      ],
      tracking: "Order #DZ-30912",
      eta: "19:32 – 19:38",
      cta: { label: "Track live", href: "https://ubereats.com/orders/DZ-30912" },
    }),
  }),
  thread({
    id: "gm_aurora_books",
    subject: "Your Aurora Books order",
    from: aurora,
    date: day(12, 17, 0),
    html: receiptMail({
      brand: auroraBrand,
      title: "Order received",
      intro: "Thank you for shopping with an independent bookshop. We'll dispatch on Monday.",
      orderNumber: "Order AB-2026-5518",
      items: [
        { name: "The Maniac", detail: "Benjamín Labatut · Paperback", quantity: 1, price: "£9.99", image: productImage("#7c2d12", "M") },
        { name: "Orbital", detail: "Samantha Harvey · Paperback", quantity: 1, price: "£9.99", image: productImage("#9a3412", "O") },
      ],
      rows: [
        { label: "Subtotal", value: "£19.98" },
        { label: "Delivery", value: "Free" },
        { label: "Total", value: "£19.98", strong: true },
      ],
    }),
  }),
  thread({
    id: "gm_tickets",
    subject: "Your tickets: The Low Tide at EartH, 30 Oct",
    from: tickets,
    date: day(2, 10, 5),
    favorite: true,
    html: transactionalMail({
      brand: ticketsBrand,
      title: "The Low Tide",
      greeting: "EartH Hackney · Friday 30 October 2026 · Doors 19:00",
      paragraphs: [
        "<strong>2 × General admission (standing)</strong> · Order #TK-88Z2Q1",
        `<img src="${qrImage}" width="160" height="160" alt="Ticket QR code" style="display:block;margin:8px auto;border:1px solid #e6e6ea;border-radius:8px;" />`,
        "Show this code at the door. It works for both tickets; scan once, enter together. No printing needed.",
      ],
      button: { label: "Add to Apple Wallet", href: "https://tickets.example/wallet/TK-88Z2Q1" },
      preheader: "Doors 19:00 · EartH Hackney",
    }),
  }),
  thread({
    id: "gm_printworks",
    subject: "Your print is being made",
    from: printworks,
    date: day(9, 8, 30),
    html: transactionalMail({
      brand: printworksBrand,
      title: "In production",
      paragraphs: [
        "Your 10×8 print (<em>IMG_4423.jpeg</em>) is on the press. It'll be posted to <strong>Rosa Meridian, 4 Orchard Close</strong> within two working days.",
      ],
      button: { label: "View order", href: "https://printworks.example/orders/551209" },
    }),
  }),

  // Home, bills and admin
  thread({
    id: "gm_volt_bill",
    subject: "Your September energy bill",
    from: volt,
    date: day(26, 5, 30),
    unread: true,
    html: receiptMail({
      brand: voltBrand,
      title: "£71.12 for September",
      intro: "Based on smart meter readings. We'll take payment by direct debit on <strong>10 October</strong>.",
      orderNumber: "Account 2200 4481 91",
      items: [
        { name: "Electricity", detail: "212 kWh × 24.5p", quantity: 1, price: "£51.94", image: productImage("#7c3aed", "⚡") },
        { name: "Gas", detail: "118 kWh × 6.1p", quantity: 1, price: "£7.20", image: productImage("#6d28d9", "🔥") },
        { name: "Standing charges", detail: "30 days", quantity: 1, price: "£11.98", image: productImage("#5b21b6", "30") },
      ],
      rows: [
        { label: "Usage", value: "£71.12" },
        { label: "Compared with August", value: "−£4.30" },
        { label: "Total", value: "£71.12", strong: true },
      ],
      cta: { label: "See usage breakdown", href: "https://volt.example/bills/2026-09" },
    }),
  }),
  thread({
    id: "gm_council",
    subject: "Council tax: instalment due 1 October",
    from: council,
    date: day(24, 8, 0),
    text: `Dear Ms Meridian,

This is a reminder that your council tax instalment of £148.00 for account 7710 2245 is due on 1 October 2026 and will be collected by direct debit.

No action is needed. If your circumstances have changed, for example if you now live alone, you may be eligible for a 25% discount; apply online.

Hackney Council Revenues`,
  }),
  thread({
    id: "gm_landlord",
    subject: "Boiler service Tuesday",
    from: landlord,
    date: day(18, 11, 10),
    text: `Hi Ada,

The annual gas safety check is due. The engineer can do Tuesday 30 September between 8 and 12. Will someone be in? If not, I can let him in with the spare key, just say.

Priya`,
    replies: [
      { from: ada, date: day(18, 12, 30), text: `I'll be in Tuesday morning, working from home. He can knock.` },
      { from: landlord, date: day(18, 12, 44), text: `Great, booked. He'll text when he's twenty minutes away.` },
    ],
  }),
  thread({
    id: "gm_insurance",
    subject: "Your renewal quote: contents insurance",
    from: insurer,
    date: day(16, 9, 0),
    html: transactionalMail({
      brand: hearthBrand,
      title: "Your policy renews on 14 October",
      greeting: "Hello Ada,",
      paragraphs: [
        "Your contents insurance renews automatically unless you tell us otherwise. Here's what's changing.",
        `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:15px;">
<tr><td style="padding:8px 0;border-bottom:1px solid #ececef;color:#6e6e73;">Last year</td><td align="right" style="padding:8px 0;border-bottom:1px solid #ececef;">£118.40</td></tr>
<tr><td style="padding:8px 0;border-bottom:1px solid #ececef;color:#6e6e73;">This year</td><td align="right" style="padding:8px 0;border-bottom:1px solid #ececef;"><strong>£131.90</strong></td></tr>
<tr><td style="padding:8px 0;color:#6e6e73;">Cover</td><td align="right" style="padding:8px 0;">£40,000 contents · £2,500 single item</td></tr>
</table>`,
        "The increase reflects claims inflation in your area. You can shop around; we'd rather you stayed, but we'd also rather you knew.",
      ],
      button: { label: "Review or change your policy", href: "https://hearth.example/renewal/HRT-20931" },
    }),
  }),
  thread({
    id: "gm_dentist",
    subject: "Appointment reminder: Thu 2 Oct, 09:20",
    from: dentist,
    date: day(25, 9, 20),
    html: transactionalMail({
      brand: dentalBrand,
      title: "See you Thursday",
      paragraphs: [
        "<strong>Check-up and hygienist</strong><br />Thursday 2 October · 09:20 · Dr Osei<br />Bell Street Dental, 71 Bell Street",
        "Please arrive five minutes early. If you need to cancel, give us 24 hours' notice to avoid a £30 fee.",
      ],
      button: { label: "Confirm appointment", href: "https://bellstreetdental.example/confirm/33021" },
    }),
  }),
  thread({
    id: "gm_vet",
    subject: "Juniper's booster is due",
    from: vet,
    date: day(19, 14, 0),
    text: `Hi Ada,

Juniper's annual booster and health check are due this month. We have space on Saturday 4 October at 10:40 or Wednesday 8 October at 17:30.

She was 4.6 kg at her last visit; if she's been on the lighter side lately, mention it and we'll weigh her first.

Anaya`,
    replies: [
      { from: ada, date: day(19, 16, 25), text: `Saturday 10:40 please. She's fine, if anything she's been stealing Teo's toast.` },
      { from: vet, date: day(19, 16, 40), text: `Booked. Bring her in the carrier she hates, not the bag she likes; the bag doesn't close properly and she knows it.` },
    ],
  }),
  thread({
    id: "gm_surgery",
    subject: "Flu vaccination: book your appointment",
    from: surgery,
    date: day(13, 7, 30),
    html: transactionalMail({
      brand: surgeryBrand,
      title: "Your flu jab is available",
      paragraphs: [
        "Autumn flu vaccinations are now available at Bell Street Surgery. You're eligible this year.",
        "Walk-in clinics run Saturdays 9–12 through October, or book a slot below.",
      ],
      button: { label: "Book online", href: "https://bellstreetsurgery.example/flu" },
    }),
  }),
  thread({
    id: "gm_bank_statement",
    subject: "Your September statement is ready",
    from: ledger,
    date: day(26, 3, 0),
    html: notificationMail({
      brand: ledgerBrand,
      actor: { name: "Ledger", initials: "L", color: "#ff5a5f" },
      action: "has your statement for <strong>1 – 30 September</strong> ready",
      context: "Current account · ending 0913",
      quote: "In: £3,240.00\nOut: £2,871.16\nEnd balance: £1,912.44",
      cta: { label: "Download statement", href: "https://ledger-bank.example/statements/2026-09" },
    }),
  }),

  // Clubs, hobbies, newsletters
  thread({
    id: "gm_run_club",
    subject: "Sunday long run: route change",
    from: runClub,
    to: [ada],
    date: day(25, 17, 0),
    unread: true,
    text: `Towpath is closed between Broadway Market and Victoria Park for resurfacing, so Sunday's 15k goes the other way: Bell Street → London Fields → the marshes loop → back along Mare Street. Same distance, slightly more road.

Meet 8:30 as usual. Coffee after at Ground.`,
    replies: [
      { from: ada, date: day(25, 18, 10), text: `Works for me. Is anyone doing the 10k option? Lena's coming back from injury and wants company.` },
      { from: runClub, date: day(25, 18, 30), text: `Yes, Sam's leading a 10k that peels off at the marshes. Tell Lena to find him at the start; tall, orange hat.` },
    ],
  }),
  thread({
    id: "gm_pace_kudos",
    subject: "Lena Hartmann gave you kudos",
    from: pace,
    date: day(21, 9, 0),
    html: notificationMail({
      brand: paceBrand,
      actor: { name: "Lena Hartmann", initials: "LH", color: "#fc4c02" },
      action: "gave you kudos on <strong>Sunday long run</strong>",
      context: "15.1 km · 1:18:32",
      cta: { label: "View activity", href: "https://pace.example/activities/9912" },
    }),
  }),
  thread({
    id: "gm_slow_sundays",
    subject: "Slow Sundays №112: on keeping a notebook",
    from: slowSundays,
    date: day(21, 7, 0),
    unread: true,
    html: digestMail({
      brand: slowBrand,
      issue: "№112 · Sunday 21 September",
      headline: "On keeping a notebook",
      intro: "A friend asked me last week why I still carry a paper notebook when my phone is right there. I gave a bad answer at the time, so here's a better one.",
      stories: [
        { title: "It's slower, which is the point", text: "Writing by hand takes long enough that I decide what I think before I've finished the sentence. Typing lets me find out afterwards, which is a worse order." },
        { title: "Nothing in it is searchable", text: "This sounds like a flaw. It means I re-read old pages to find things, and re-reading is where the good ideas come from." },
        { title: "It doesn't ask anything of me", text: "No badge, no streak, no sync. A page that was blank this morning and now isn't." },
      ],
      closing: "Three things I liked this week: <a href=\"https://example.com/1\" style=\"color:#8b5e34;\">a long essay on tidal power</a>, <a href=\"https://example.com/2\" style=\"color:#8b5e34;\">a recipe for very slow onions</a>, and the fact that it was cold enough for a coat. See you next Sunday.",
    }),
  }),
  thread({
    id: "gm_lingo",
    subject: "40 days! 🔥 Don't lose your streak",
    from: lingo,
    date: day(26, 21, 0),
    html: marketingMail({
      brand: lingoBrand,
      hero: { src: heroImage("#58cc02", "#1cb0f6", { label: "40-day streak" }), alt: "40-day streak" },
      headline: "Quarenta dias, Ada!",
      intro: "You've practised Portuguese every day for 40 days. That's longer than 91% of learners make it. Just <strong>one lesson</strong> keeps it going tonight.",
      blocks: [
        { title: "Up next: at the café", text: "Ordering, paying and asking for the bill without pointing.", image: productImage("#58cc02", "☕") },
      ],
      cta: { label: "Do today's lesson", href: "https://lingo.example/learn" },
      closing: "Streak freezes: 1 remaining. <a href=\"https://lingo.example/settings/notifications\" style=\"color:#8a8a8f;\">Turn off streak reminders</a>.",
    }),
  }),
  thread({
    id: "gm_wavelength",
    subject: "Your year in music, early",
    from: spotify,
    date: day(10, 16, 0),
    html: marketingMail({
      brand: spotifyBrand,
      hero: {
        src: heroImage("#1db954", "#191414", {
          label: "48,211 minutes",
          shapes: '<circle cx="120" cy="140" r="90" fill="rgba(255,255,255,0.08)"/><circle cx="480" cy="140" r="60" fill="rgba(29,185,84,0.35)"/>',
        }),
        alt: "48,211 minutes so far",
      },
      eyebrow: "September check-in",
      headline: "You've listened for 48,211 minutes this year.",
      intro: "Your top artist is still The Low Tide, your top genre moved from indie folk to ambient in June, and you listened to one song 214 times. You know the one.",
      blocks: [
        { title: "Your top song", text: "Undertow · The Low Tide · 214 plays", image: productImage("#1db954", "♫") },
        { title: "Made for you", text: "A new mix of the artists you found this month.", image: productImage("#1ed760", "★"), href: "https://open.spotify.com/mix" },
      ],
      cta: { label: "Open your check-in", href: "https://spotify.com/wrapped" },
    }),
  }),
  thread({
    id: "gm_backers",
    subject: "Update #14: production has started",
    from: backers,
    date: day(11, 15, 30),
    html: notificationMail({
      brand: backersBrand,
      actor: { name: "Field Notebook Co.", initials: "FN", color: "#05ce78" },
      action: "posted an update to <strong>The Everyday Notebook, Vol. 3</strong>",
      context: "Update #14 · You backed this project on 3 June",
      quote: "The paper arrived from the mill on Monday and the first 2,000 books came off the binder yesterday. They look right. Shipping begins the week of 6 October, EU and UK first because the pallets are already here; US backers about ten days later.\n\nSurveys close on Friday. If you haven't confirmed your address, please do; we can't hold books for addresses we don't have.",
      cta: { label: "Read the full update", href: "https://backers.example/projects/everyday-notebook/posts/14" },
    }),
  }),
  thread({
    id: "gm_ground",
    subject: "Weekend only: 20% off the autumn roast",
    from: ground,
    date: day(26, 9, 0),
    html: marketingMail({
      brand: groundBrand,
      hero: { src: heroImage("#6f4e37", "#3f2a1d", { label: "Autumn roast" }), alt: "Autumn roast" },
      headline: "The autumn roast is back.",
      intro: "Colombian Huila and a washed Ethiopian, roasted for filter. Dark chocolate, plum, a long finish. <strong>20% off</strong> this weekend in the shop and online with code <strong>LONGRUN</strong>.",
      blocks: [
        { title: "250 g · £11.20", text: "Whole bean or ground for your brewer.", image: productImage("#3f2a1d", "250") },
        { title: "1 kg · £36.00", text: "For the pour-over set you keep telling us about.", image: productImage("#5b3d2a", "1kg") },
      ],
      cta: { label: "Order for collection", href: "https://groundcoffee.example/shop" },
      closing: "See you Sunday after the long run. We'll have the big pot on.",
    }),
  }),

  // Sent, drafts, archived, spam, trash
  thread({
    id: "gm_sent_reference",
    folder: "sent",
    subject: "Reference for Teo Meridian",
    from: ada,
    to: [landlord],
    date: day(26, 8, 40),
    text: `Hello,

I'm writing in support of Teo Meridian's application for the flat on Chatsworth Road. I've known Teo for 31 years, which is to say he's my brother, and I appreciate that limits how professional this reference can be.

For what it's worth: he has never missed rent in the eight years he's lived away from home, he fixed the sink in his last place rather than reporting it, and he leaves places cleaner than he finds them. He is also, annoyingly, better with neighbours than I am.

Happy to answer questions by phone.

Ada Meridian`,
  }),
  thread({
    id: "gm_sent_run",
    folder: "sent",
    subject: "Can't make Sunday",
    from: ada,
    to: [runClub],
    date: day(12, 20, 0),
    text: `Out this Sunday, family thing. Back the week after. Save me a coffee.`,
  }),
  thread({
    id: "gm_draft_birthday",
    folder: "drafts",
    subject: "Re: Yara's 40th — she does NOT know",
    from: ada,
    to: [marcus, lena],
    date: day(21, 8, 0),
    text: `One idea: everyone brings a photo of themselves with Yara, and we string them up in the back room. She'll pretend to hate it and then`,
  }),
  thread({
    id: "gm_draft_gift",
    folder: "drafts",
    subject: "Wedding gift?",
    from: ada,
    to: [lena],
    date: day(7, 22, 15),
    text: `For Dev and Amara. The list is all kitchen stuff and they already have the good knives. Was thinking we go in together on`,
  }),
  thread({
    id: "gm_archived_homestay_welcome",
    folder: "archived",
    subject: "Welcome to Airbnb",
    from: airbnb,
    date: day(30, 12, 0, 7),
    html: marketingMail({
      brand: airbnbBrand,
      headline: "Welcome, Ada",
      intro: "Your account is ready. Here are three things worth knowing before your first trip.",
      blocks: [
        { title: "Verified hosts", text: "Every host on Airbnb has confirmed their identity and address.", image: productImage("#ff385c", "✓") },
        { title: "Free cancellation", text: "Most places let you cancel for free up to a week before check-in. It's shown on every listing.", image: productImage("#be185d", "↺") },
        { title: "Help, any hour", text: "If something's wrong when you arrive, message us and a person answers in minutes.", image: productImage("#9d174d", "24") },
      ],
      cta: { label: "Find a place", href: "https://airbnb.com" },
    }),
  }),
  thread({
    id: "gm_archived_tax",
    folder: "archived",
    subject: "Your tax return has been submitted",
    from: { name: "HMRC", email: "noreply@hmrc.example" },
    date: day(28, 14, 0, 7),
    text: `Your Self Assessment tax return for the year ending 5 April 2026 was received on 28 August 2026 at 15:00.

Reference: 1120 4482 9931 X

You do not need to do anything else. If you owe tax, pay it by 31 January 2027.`,
  }),
  thread({
    id: "gm_archived_flight_receipt",
    folder: "archived",
    subject: "Your receipt: Skylane booking SK7Q2M",
    from: skylane,
    date: day(15, 9, 16),
    text: `Receipt for booking SK7Q2M.

Payment of £152.00 was taken on 15 September 2026 from a card ending 0913. This is your receipt; your itinerary was sent separately.

Skylane Airways`,
  }),
  thread({
    id: "gm_spam_parcel",
    folder: "spam",
    subject: "Your parcel could not be delivered",
    from: { name: "Royal Mai1", email: "delivery@rm-redelivery.invalid" },
    date: day(23, 4, 30),
    html: transactionalMail({
      brand: { name: "Royal Mail", color: "#e30613" },
      title: "Delivery attempt failed",
      paragraphs: [
        "We tried to deliver your parcel today but nobody was available. A redelivery fee of £1.99 is required to reschedule.",
        "Your parcel will be returned to sender in 48 hours if the fee is not paid.",
      ],
      button: { label: "Pay redelivery fee", href: "https://rm-redelivery.invalid/pay" },
    }),
  }),
  thread({
    id: "gm_spam_crypto",
    folder: "spam",
    subject: "Re: your account balance (URGENT)",
    from: { name: "Wallet Support", email: "support@coin-secure.invalid" },
    date: day(19, 1, 12),
    text: `Dear user, unusual activity was detected on your wallet. Your funds of 0.42 BTC have been temporarily frozen. Verify your seed phrase at the link below within 24 hours to restore access.`,
  }),
  thread({
    id: "gm_trash_reset",
    folder: "trash",
    subject: "Reset your Lingo password",
    from: lingo,
    date: day(5, 20, 0),
    html: transactionalMail({
      brand: lingoBrand,
      title: "Reset your password",
      paragraphs: ["Someone asked to reset the password for this account. If it was you, use the button below within an hour. If not, you can ignore this email."],
      button: { label: "Reset password", href: "https://lingo.example/reset/ab12" },
    }),
  }),
  thread({
    id: "gm_trash_sale",
    folder: "trash",
    subject: "LAST CHANCE: 50% off ends midnight",
    from: norrland,
    date: day(1, 6, 0),
    html: marketingMail({
      brand: norrlandBrand,
      headline: "50% off summer, ends tonight.",
      intro: "Garden furniture, parasols and everything we'd rather not store over winter.",
      cta: { label: "Shop the sale", href: "https://norrland.example/sale" },
    }),
  }),
];
