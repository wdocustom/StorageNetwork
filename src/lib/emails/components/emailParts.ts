import { getAppUrl } from "@/lib/url-helper";
import { BUTTON_LABELS } from "./buttonLabels";

// ═══════════════════════════════════════════════════════════════════════════
// The pieces every email is built from, service and marketing alike, so they
// all look like one company sent them. Use these instead of writing a button,
// a row or a colour into a template.
//
// Text passed in is HTML: escape customer values first. Links and button
// labels are escaped here.
// ═══════════════════════════════════════════════════════════════════════════

export const EMAIL_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
export const YELLOW = "#facc15";

/** Escapes for an attribute, leaving an "&amp;" that's already escaped alone. */
const attr = (s: string) => s.replace(/&(?!amp;|#\d+;|quot;|lt;|gt;)/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const paragraph = (html: string) => `<p style="margin:0 0 18px;color:#e5e5e5;font-size:16px;line-height:1.65;">${html}</p>`;

/** The small yellow line over a section or inside a card. */
export const eyebrow = (html: string) => `<p style="margin:0 0 10px;color:${YELLOW};font-size:14px;font-weight:700;">${html}</p>`;

/** "Open my lead pack" → "open-my-lead-pack": the button's file in public/email/buttons. */
export const buttonSlug = (label: string) =>
  label
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const HAS_IMAGE = new Set(BUTTON_LABELS.map(buttonSlug));

/**
 * The one main button. It's an image: Gmail's dark mode turns dark text on a
 * yellow button white, and only images are left alone. With images blocked,
 * the yellow cell and black alt text still read as the button.
 *
 * New label: add it to buttonLabels.ts and run `node scripts/email-buttons.mjs`.
 * A label with a name in it can't have an image, so it gets yellow text in a
 * yellow outline, which Gmail also leaves alone.
 */
export function emailButton(href: string, label: string, image?: string): string {
  const slug = buttonSlug(label);
  const src = image ?? (HAS_IMAGE.has(slug) ? `/email/buttons/${slug}.png` : null);
  const table = (cell: string) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" align="center" style="max-width:450px;margin:0 auto;"><tr>${cell}</tr></table>`;
  if (!src) {
    return table(
      `<td align="center" bgcolor="#000000" style="background-color:#000000;border:2px solid ${YELLOW};border-radius:12px;"><a href="${attr(href)}" target="_blank" style="display:block;padding:16px 20px;color:${YELLOW};font-family:${EMAIL_FONT};font-size:18px;font-weight:800;line-height:24px;text-align:center;text-decoration:none;">${attr(label)}</a></td>`,
    );
  }
  return table(
    `<td align="center" bgcolor="${YELLOW}" style="background-color:${YELLOW};border-radius:12px;"><a href="${attr(href)}" target="_blank" style="display:block;text-decoration:none;"><img src="${getAppUrl()}${src}" alt="${attr(label)}" width="450" style="display:block;width:100%;max-width:450px;height:auto;border:0;border-radius:12px;font-family:${EMAIL_FONT};font-size:18px;font-weight:800;line-height:56px;color:#000000;text-align:center;"></a></td>`,
  );
}

/** A second, quieter choice: a plain link under the main button. */
export const secondaryLink = (href: string, label: string) =>
  `<p style="margin:0;text-align:center;font-size:16px;line-height:1.5;"><a href="${attr(href)}" style="display:inline-block;padding:12px 8px;color:${YELLOW};font-weight:700;text-decoration:underline;">${attr(label)}</a></p>`;

/** One line of a details table. */
export function detailRow(label: string, value: string, opts: { highlight?: boolean; topBorder?: boolean } = {}): string {
  const line = opts.topBorder === false ? "" : "border-top:1px solid #262626;";
  return `<tr><td valign="top" style="padding:12px 12px 12px 0;${line}color:#a3a3a3;font-size:15px;line-height:1.5;">${label}</td><td valign="top" align="right" style="padding:12px 0;${line}color:${opts.highlight ? YELLOW : "#ffffff"};font-size:15px;font-weight:600;line-height:1.5;text-align:right;">${value}</td></tr>`;
}

export const detailsTable = (rows: readonly (readonly [string, string])[]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-bottom:1px solid #262626;">${rows.map(([k, v]) => detailRow(k, v)).join("")}</table>`;

/** Something they need to notice. Never dark text on yellow: Gmail washes it out. */
export const noticeBox = (html: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;"><tr><td style="padding:14px 16px;border:1px solid ${YELLOW};border-radius:12px;color:${YELLOW};font-size:16px;font-weight:700;line-height:1.5;">${html}</td></tr></table>`;
