/**
 * HTML mail the way senders actually build it: nested tables, inline styles,
 * a 600px card on a grey page, a hero image, a bulletproof button and a
 * footer nobody reads. The sample mailbox uses these so the reader is
 * exercised by real-world markup, not just paragraphs.
 *
 * Images are inline SVG data URIs so they render with remote images off.
 */

type Brand = {
  name: string;
  /** Solid accent used for buttons and links. */
  color: string;
  /** Dark text colour on light surfaces. */
  ink?: string;
  /** Page background behind the card. */
  page?: string;
  /** Short line under the footer logo. */
  address?: string;
  /** Wordmark drawn as text; a `logo` data URI wins when set. */
  logo?: string;
};

const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

function esc(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function svgImage(width: number, height: number, inner: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${inner}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** A soft two-tone gradient block, the shape of most hero images. */
export function heroImage(
  from: string,
  to: string,
  options: { width?: number; height?: number; label?: string; shapes?: string } = {},
) {
  const width = options.width ?? 600;
  const height = options.height ?? 280;
  const label = options.label
    ? `<text x="${width / 2}" y="${height / 2 + 12}" text-anchor="middle" font-family="${FONT}" font-size="34" font-weight="700" fill="rgba(255,255,255,0.92)" letter-spacing="-0.5">${esc(options.label)}</text>`
    : "";
  return svgImage(
    width,
    height,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="${width}" height="${height}" fill="url(#g)"/>${options.shapes ?? ""}${label}`,
  );
}

/** A product tile: rounded square with a simple mark on it. */
export function productImage(background: string, mark: string, size = 120) {
  return svgImage(
    size,
    size,
    `<rect width="${size}" height="${size}" rx="${size / 8}" fill="${background}"/><text x="${size / 2}" y="${size / 2 + 10}" text-anchor="middle" font-family="${FONT}" font-size="${size / 4}" font-weight="700" fill="rgba(255,255,255,0.9)">${esc(mark)}</text>`,
  );
}

/** A monogram avatar, like the ones notification mail draws for people. */
export function avatarImage(background: string, initials: string, size = 40) {
  return svgImage(
    size,
    size,
    `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${background}"/><text x="${size / 2}" y="${size / 2 + 5}" text-anchor="middle" font-family="${FONT}" font-size="${size * 0.4}" font-weight="600" fill="#fff">${esc(initials)}</text>`,
  );
}

function wordmark(brand: Brand, size = 22, color?: string) {
  if (brand.logo) {
    return `<img src="${brand.logo}" width="${size * 5}" height="${size * 1.4}" alt="${esc(brand.name)}" style="display:block;border:0;height:${size * 1.4}px;width:auto;" />`;
  }
  return `<span class="wordmark" style="font-family:${FONT};font-size:${size}px;font-weight:800;letter-spacing:-0.5px;color:${color ?? brand.ink ?? "#111111"};">${esc(brand.name)}</span>`;
}

export function button(label: string, href: string, color: string, options: { block?: boolean; radius?: number } = {}) {
  const radius = options.radius ?? 8;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="${options.block ? "width:100%;" : ""}border-collapse:separate;">
  <tr><td align="center" bgcolor="${color}" style="border-radius:${radius}px;background:${color};">
    <a href="${href}" style="display:block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:${radius}px;">${esc(label)}</a>
  </td></tr>
</table>`;
}

function page(brand: Brand, body: string, options: { preheader?: string; footer?: string } = {}) {
  const pageColor = brand.page ?? "#f4f4f5";
  const preheader = options.preheader
    ? `<div class="preheader" style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${pageColor};opacity:0;">${esc(options.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`
    : "";
  const footer =
    options.footer ??
    `<p style="margin:0 0 6px;font-family:${FONT};font-size:12px;line-height:18px;color:#8a8a8f;">${esc(brand.address ?? `${brand.name}`)}</p>
<p style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:#8a8a8f;">You are receiving this because you have an account with ${esc(brand.name)}. <a href="https://example.com/preferences" style="color:#8a8a8f;text-decoration:underline;">Email preferences</a> · <a href="https://example.com/unsubscribe" style="color:#8a8a8f;text-decoration:underline;">Unsubscribe</a></p>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(brand.name)}</title>
<style>
  body { margin:0; padding:0; background:${pageColor}; -webkit-text-size-adjust:100%; }
  table { border-collapse:collapse; }
  img { border:0; outline:none; text-decoration:none; }
  a { color:${brand.color}; }
  @media only screen and (max-width: 620px) {
    .container { width:100% !important; }
    .card { border-radius:0 !important; }
    .pad { padding-left:20px !important; padding-right:20px !important; }
    .stack { display:block !important; width:100% !important; }
    .stack-gap { height:20px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${pageColor};">
${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${pageColor}" style="background:${pageColor};">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">
      ${body}
      <tr><td align="center" class="pad" style="padding:24px 32px 0;">${footer}</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function card(brand: Brand, inner: string, options: { header?: string } = {}) {
  const ink = brand.ink ?? "#111111";
  const header =
    options.header ??
    `<tr><td class="pad" style="padding:24px 32px;border-bottom:1px solid #ececef;background:#fafafa;border-radius:14px 14px 0 0;">${wordmark(brand, 22, ink)}</td></tr>`;
  return `<tr><td>
  <table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="background:#ffffff;border-radius:14px;border:1px solid #e6e6ea;overflow:hidden;">
    ${header}
    ${inner}
  </table>
</td></tr>`;
}

/** A verify-your-email, reset-password or sign-in style message. */
export function transactionalMail(input: {
  brand: Brand;
  title: string;
  greeting?: string;
  paragraphs: string[];
  button?: { label: string; href: string };
  linkNote?: string;
  signoff?: string;
  preheader?: string;
}) {
  const { brand } = input;
  const ink = brand.ink ?? "#111111";
  const body = card(
    brand,
    `<tr><td class="pad" style="padding:36px 32px 12px;">
      <h1 style="margin:0 0 12px;font-family:${FONT};font-size:28px;line-height:34px;font-weight:700;letter-spacing:-0.4px;color:${ink};">${esc(input.title)}</h1>
      ${input.greeting ? `<p style="margin:0 0 22px;font-family:${FONT};font-size:17px;line-height:26px;color:#3c3c43;">${esc(input.greeting)}</p>` : ""}
      ${input.paragraphs.map((text) => `<p style="margin:0 0 20px;font-family:${FONT};font-size:17px;line-height:26px;color:#3c3c43;">${text}</p>`).join("\n")}
    </td></tr>
    ${
      input.button
        ? `<tr><td class="pad" style="padding:4px 32px 24px;">${button(input.button.label, input.button.href, brand.color, { block: true })}</td></tr>`
        : ""
    }
    ${
      input.linkNote && input.button
        ? `<tr><td class="pad" align="center" style="padding:0 32px 24px;">
        <p style="margin:0 0 4px;font-family:${FONT};font-size:15px;line-height:22px;color:#6e6e73;">${esc(input.linkNote)}</p>
        <a href="${input.button.href}" style="font-family:${FONT};font-size:15px;line-height:22px;color:#2563eb;word-break:break-all;">${esc(input.button.href)}</a>
      </td></tr>`
        : ""
    }
    ${
      input.signoff
        ? `<tr><td class="pad" align="center" style="padding:8px 32px 36px;">
        <p style="margin:0;font-family:${FONT};font-size:15px;line-height:22px;color:#3c3c43;">${input.signoff}</p>
      </td></tr>`
        : ""
    }`,
  );
  return page(brand, body, { preheader: input.preheader });
}

/** A campaign: hero, headline, a few blocks and a call to action. */
export function marketingMail(input: {
  brand: Brand;
  hero?: { src: string; alt: string; height?: number };
  eyebrow?: string;
  headline: string;
  intro: string;
  blocks?: Array<{ title: string; text: string; image?: string; href?: string }>;
  cta?: { label: string; href: string };
  closing?: string;
  preheader?: string;
}) {
  const { brand } = input;
  const ink = brand.ink ?? "#111111";
  const blocks = (input.blocks ?? [])
    .map(
      (block) => `<tr><td class="pad" style="padding:0 32px 24px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          ${
            block.image
              ? `<td class="stack" width="120" valign="top" style="width:120px;padding-right:20px;"><img src="${block.image}" width="120" height="120" alt="" style="display:block;border-radius:12px;width:120px;height:120px;" /></td>`
              : ""
          }
          <td class="stack" valign="top">
            <h3 style="margin:0 0 6px;font-family:${FONT};font-size:18px;line-height:24px;font-weight:700;color:${ink};">${esc(block.title)}</h3>
            <p style="margin:0;font-family:${FONT};font-size:15px;line-height:23px;color:#4a4a50;">${block.text}</p>
            ${block.href ? `<p style="margin:8px 0 0;"><a href="${block.href}" style="font-family:${FONT};font-size:15px;font-weight:600;color:${brand.color};text-decoration:none;">Learn more →</a></p>` : ""}
          </td>
        </tr>
      </table>
    </td></tr>`,
    )
    .join("\n");
  const body = card(
    brand,
    `${
      input.hero
        ? `<tr><td><img src="${input.hero.src}" width="600" height="${input.hero.height ?? 280}" alt="${esc(input.hero.alt)}" style="display:block;width:100%;height:auto;" /></td></tr>`
        : ""
    }
    <tr><td class="pad" style="padding:36px 32px 8px;">
      ${input.eyebrow ? `<p style="margin:0 0 10px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:${brand.color};">${esc(input.eyebrow)}</p>` : ""}
      <h1 style="margin:0 0 14px;font-family:${FONT};font-size:30px;line-height:36px;font-weight:800;letter-spacing:-0.6px;color:${ink};">${esc(input.headline)}</h1>
      <p style="margin:0 0 24px;font-family:${FONT};font-size:17px;line-height:27px;color:#3c3c43;">${input.intro}</p>
    </td></tr>
    ${blocks}
    ${
      input.cta
        ? `<tr><td class="pad" style="padding:8px 32px 32px;">${button(input.cta.label, input.cta.href, brand.color)}</td></tr>`
        : ""
    }
    ${
      input.closing
        ? `<tr><td class="pad" style="padding:0 32px 36px;border-top:1px solid #ececef;"><p style="margin:24px 0 0;font-family:${FONT};font-size:15px;line-height:23px;color:#6e6e73;">${input.closing}</p></td></tr>`
        : ""
    }`,
    {
      header: `<tr><td class="pad" style="padding:22px 32px;">${wordmark(brand, 22, ink)}</td></tr>`,
    },
  );
  return page(brand, body, { preheader: input.preheader });
}

/** An order confirmation with line items and totals. */
export function receiptMail(input: {
  brand: Brand;
  title: string;
  intro: string;
  /** The reference line under the intro, printed as given. */
  orderNumber: string;
  items: Array<{ name: string; detail?: string; quantity: number; price: string; image?: string }>;
  rows: Array<{ label: string; value: string; strong?: boolean }>;
  shipping?: { name: string; lines: string[] };
  cta?: { label: string; href: string };
  preheader?: string;
}) {
  const { brand } = input;
  const ink = brand.ink ?? "#111111";
  const items = input.items
    .map(
      (item) => `<tr>
      <td style="padding:14px 0;border-bottom:1px solid #ececef;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          ${item.image ? `<td width="64" valign="top" style="width:64px;padding-right:16px;"><img src="${item.image}" width="64" height="64" alt="" style="display:block;border-radius:10px;" /></td>` : ""}
          <td valign="top">
            <p style="margin:0;font-family:${FONT};font-size:16px;line-height:22px;font-weight:600;color:${ink};">${esc(item.name)}</p>
            ${item.detail ? `<p style="margin:2px 0 0;font-family:${FONT};font-size:14px;line-height:20px;color:#6e6e73;">${esc(item.detail)}</p>` : ""}
            <p style="margin:2px 0 0;font-family:${FONT};font-size:14px;line-height:20px;color:#6e6e73;">Qty ${item.quantity}</p>
          </td>
          <td valign="top" align="right" style="white-space:nowrap;"><p style="margin:0;font-family:${FONT};font-size:16px;line-height:22px;font-weight:600;color:${ink};">${esc(item.price)}</p></td>
        </tr></table>
      </td>
    </tr>`,
    )
    .join("\n");
  const rows = input.rows
    .map(
      (row) => `<tr>
      <td style="padding:6px 0;font-family:${FONT};font-size:${row.strong ? 17 : 15}px;line-height:22px;font-weight:${row.strong ? 700 : 400};color:${row.strong ? ink : "#6e6e73"};">${esc(row.label)}</td>
      <td align="right" style="padding:6px 0;font-family:${FONT};font-size:${row.strong ? 17 : 15}px;line-height:22px;font-weight:${row.strong ? 700 : 400};color:${ink};">${esc(row.value)}</td>
    </tr>`,
    )
    .join("\n");
  const body = card(
    brand,
    `<tr><td class="pad" style="padding:36px 32px 8px;">
      <h1 style="margin:0 0 10px;font-family:${FONT};font-size:26px;line-height:32px;font-weight:700;letter-spacing:-0.4px;color:${ink};">${esc(input.title)}</h1>
      <p style="margin:0 0 6px;font-family:${FONT};font-size:16px;line-height:25px;color:#3c3c43;">${input.intro}</p>
      <p style="margin:0 0 20px;font-family:${FONT};font-size:14px;line-height:20px;color:#6e6e73;">${esc(input.orderNumber)}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #ececef;">${items}</table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px;">${rows}</table>
    </td></tr>
    ${
      input.shipping
        ? `<tr><td class="pad" style="padding:8px 32px 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f7f7f8;border-radius:10px;"><tr><td style="padding:16px 18px;">
          <p style="margin:0 0 4px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#8a8a8f;">Shipping to</p>
          <p style="margin:0;font-family:${FONT};font-size:15px;line-height:22px;color:${ink};">${esc(input.shipping.name)}<br />${input.shipping.lines.map(esc).join("<br />")}</p>
        </td></tr></table>
      </td></tr>`
        : ""
    }
    ${
      input.cta
        ? `<tr><td class="pad" style="padding:20px 32px 36px;">${button(input.cta.label, input.cta.href, brand.color)}</td></tr>`
        : `<tr><td style="padding:0 0 28px;"></td></tr>`
    }`,
  );
  return page(brand, body, { preheader: input.preheader });
}

/** Someone-did-something mail from a product: avatar, action, quoted body. */
export function notificationMail(input: {
  brand: Brand;
  actor: { name: string; initials: string; color: string };
  action: string;
  context?: string;
  quote?: string;
  cta?: { label: string; href: string };
  footnote?: string;
  preheader?: string;
}) {
  const { brand } = input;
  const ink = brand.ink ?? "#111111";
  const body = card(
    brand,
    `<tr><td class="pad" style="padding:28px 32px 8px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="44" valign="top" style="width:44px;padding-right:12px;"><img src="${avatarImage(input.actor.color, input.actor.initials, 40)}" width="40" height="40" alt="" style="display:block;border-radius:20px;" /></td>
        <td valign="middle">
          <p style="margin:0;font-family:${FONT};font-size:16px;line-height:22px;color:${ink};"><strong>${esc(input.actor.name)}</strong> ${input.action}</p>
          ${input.context ? `<p style="margin:2px 0 0;font-family:${FONT};font-size:14px;line-height:20px;color:#6e6e73;">${esc(input.context)}</p>` : ""}
        </td>
      </tr></table>
    </td></tr>
    ${
      input.quote
        ? `<tr><td class="pad" style="padding:12px 32px 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:14px 18px;border-left:3px solid ${brand.color};background:#f7f7f8;border-radius:0 10px 10px 0;">
          <p style="margin:0;font-family:${FONT};font-size:16px;line-height:25px;color:#3c3c43;white-space:pre-line;">${input.quote}</p>
        </td></tr></table>
      </td></tr>`
        : ""
    }
    ${
      input.cta
        ? `<tr><td class="pad" style="padding:16px 32px 28px;">${button(input.cta.label, input.cta.href, brand.color)}</td></tr>`
        : `<tr><td style="padding:0 0 20px;"></td></tr>`
    }
    ${
      input.footnote
        ? `<tr><td class="pad" style="padding:0 32px 24px;"><p style="margin:0;font-family:${FONT};font-size:13px;line-height:19px;color:#8a8a8f;">${input.footnote}</p></td></tr>`
        : ""
    }`,
    {
      header: `<tr><td class="pad" style="padding:20px 32px 0;">${wordmark(brand, 18, "#6e6e73")}</td></tr>`,
    },
  );
  return page(brand, body, { preheader: input.preheader });
}

/** A calendar invitation as Google and Outlook render them. */
export function inviteMail(input: {
  brand: Brand;
  title: string;
  when: string;
  where?: string;
  organizer: string;
  guests: string[];
  description?: string;
  href?: string;
}) {
  const { brand } = input;
  const ink = brand.ink ?? "#111111";
  const [month, day] = input.when.split("|");
  const row = (label: string, value: string) => `<tr>
    <td width="90" valign="top" style="width:90px;padding:6px 0;font-family:${FONT};font-size:14px;line-height:21px;color:#8a8a8f;">${esc(label)}</td>
    <td valign="top" style="padding:6px 0;font-family:${FONT};font-size:15px;line-height:21px;color:${ink};">${value}</td>
  </tr>`;
  const body = card(
    brand,
    `<tr><td class="pad" style="padding:28px 32px 8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="64" valign="top" style="width:64px;padding-right:18px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e6e6ea;border-radius:10px;overflow:hidden;width:60px;">
            <tr><td align="center" bgcolor="${brand.color}" style="background:${brand.color};padding:4px 0;font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:1px;color:#fff;">${esc(month.trim())}</td></tr>
            <tr><td align="center" style="padding:8px 0 6px;font-family:${FONT};font-size:24px;font-weight:700;color:${ink};">${esc(day.trim())}</td></tr>
          </table>
        </td>
        <td valign="top">
          <h1 style="margin:0 0 4px;font-family:${FONT};font-size:22px;line-height:28px;font-weight:700;color:${ink};">${esc(input.title)}</h1>
          <p style="margin:0;font-family:${FONT};font-size:15px;line-height:22px;color:#3c3c43;">${esc(input.when.split("|")[2]?.trim() ?? "")}</p>
        </td>
      </tr></table>
    </td></tr>
    <tr><td class="pad" style="padding:12px 32px 8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        ${input.where ? row("Where", esc(input.where)) : ""}
        ${row("Organizer", esc(input.organizer))}
        ${row("Guests", input.guests.map(esc).join("<br />"))}
      </table>
      ${input.description ? `<p style="margin:14px 0 0;font-family:${FONT};font-size:15px;line-height:23px;color:#3c3c43;">${input.description}</p>` : ""}
    </td></tr>
    <tr><td class="pad" style="padding:20px 32px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="padding-right:10px;">${button("Yes", input.href ?? "https://example.com/calendar", brand.color)}</td>
        <td style="padding-right:10px;">${button("Maybe", input.href ?? "https://example.com/calendar", "#8a8a8f")}</td>
        <td>${button("No", input.href ?? "https://example.com/calendar", "#8a8a8f")}</td>
      </tr></table>
    </td></tr>`,
  );
  return page(brand, body, {
    footer: `<p style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:#8a8a8f;">Invitation from ${esc(brand.name)}. Replying to this email updates your response.</p>`,
  });
}

/** Parcel tracking with a progress strip. */
export function shippingMail(input: {
  brand: Brand;
  title: string;
  intro: string;
  steps: Array<{ label: string; done: boolean }>;
  tracking: string;
  eta: string;
  cta?: { label: string; href: string };
}) {
  const { brand } = input;
  const ink = brand.ink ?? "#111111";
  const width = Math.floor(100 / input.steps.length);
  const steps = input.steps
    .map(
      (step, index) => `<td width="${width}%" align="center" valign="top" style="padding:0 4px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="6" bgcolor="${step.done ? brand.color : "#e6e6ea"}" style="height:6px;background:${step.done ? brand.color : "#e6e6ea"};border-radius:3px;font-size:0;line-height:0;">&nbsp;</td></tr></table>
      <p style="margin:8px 0 0;font-family:${FONT};font-size:12px;line-height:16px;font-weight:${step.done && !input.steps[index + 1]?.done ? 700 : 500};color:${step.done ? ink : "#8a8a8f"};">${esc(step.label)}</p>
    </td>`,
    )
    .join("");
  const body = card(
    brand,
    `<tr><td class="pad" style="padding:36px 32px 8px;">
      <h1 style="margin:0 0 10px;font-family:${FONT};font-size:26px;line-height:32px;font-weight:700;letter-spacing:-0.4px;color:${ink};">${esc(input.title)}</h1>
      <p style="margin:0 0 24px;font-family:${FONT};font-size:16px;line-height:25px;color:#3c3c43;">${input.intro}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${steps}</tr></table>
    </td></tr>
    <tr><td class="pad" style="padding:24px 32px 8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f7f7f8;border-radius:10px;"><tr>
        <td style="padding:16px 18px;"><p style="margin:0 0 2px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#8a8a8f;">Estimated delivery</p><p style="margin:0;font-family:${FONT};font-size:17px;font-weight:600;color:${ink};">${esc(input.eta)}</p></td>
        <td align="right" style="padding:16px 18px;"><p style="margin:0 0 2px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#8a8a8f;">Tracking</p><p style="margin:0;font-family:${FONT};font-size:15px;color:${ink};">${esc(input.tracking)}</p></td>
      </tr></table>
    </td></tr>
    ${input.cta ? `<tr><td class="pad" style="padding:20px 32px 36px;">${button(input.cta.label, input.cta.href, brand.color)}</td></tr>` : `<tr><td style="padding:0 0 28px;"></td></tr>`}`,
  );
  return page(brand, body);
}

/** A digest: numbered stories with a short blurb each. */
export function digestMail(input: {
  brand: Brand;
  issue: string;
  headline: string;
  intro: string;
  stories: Array<{ title: string; text: string; href?: string; source?: string }>;
  closing?: string;
}) {
  const { brand } = input;
  const ink = brand.ink ?? "#111111";
  const stories = input.stories
    .map(
      (story, index) => `<tr><td class="pad" style="padding:0 32px 22px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="36" valign="top" style="width:36px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:28px;color:${brand.color};">${index + 1}</td>
        <td valign="top">
          <h3 style="margin:0 0 4px;font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:26px;font-weight:700;color:${ink};">${story.href ? `<a href="${story.href}" style="color:${ink};text-decoration:none;">${esc(story.title)}</a>` : esc(story.title)}</h3>
          <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:25px;color:#3c3c43;">${story.text}</p>
          ${story.source ? `<p style="margin:6px 0 0;font-family:${FONT};font-size:12px;line-height:16px;letter-spacing:0.6px;text-transform:uppercase;color:#8a8a8f;">${esc(story.source)}</p>` : ""}
        </td>
      </tr></table>
    </td></tr>`,
    )
    .join("\n");
  const body = card(
    brand,
    `<tr><td class="pad" style="padding:32px 32px 6px;">
      <p style="margin:0 0 8px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#8a8a8f;">${esc(input.issue)}</p>
      <h1 style="margin:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:36px;font-weight:700;color:${ink};">${esc(input.headline)}</h1>
      <p style="margin:0 0 26px;font-family:Georgia,'Times New Roman',serif;font-size:17px;line-height:27px;color:#3c3c43;">${input.intro}</p>
    </td></tr>
    ${stories}
    ${input.closing ? `<tr><td class="pad" style="padding:4px 32px 32px;border-top:1px solid #ececef;"><p style="margin:22px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:25px;color:#3c3c43;">${input.closing}</p></td></tr>` : ""}`,
    {
      header: `<tr><td class="pad" align="center" style="padding:26px 32px 0;">${wordmark(brand, 26, ink)}</td></tr>`,
    },
  );
  return page(brand, body);
}
