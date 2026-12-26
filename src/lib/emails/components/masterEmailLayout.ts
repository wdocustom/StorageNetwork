import { getAppUrl } from "@/lib/url-helper";
import { EMAIL_FONT, YELLOW } from "./emailParts";

/** A business sending through us under its own brand (tote rental own-brand plan). */
export interface EmailBrand {
  name: string;
  logoUrl: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The page every email sits on: logo, white headline, body, small footer.
 * marketingShell (../marketingLayout) is this same page with an unsubscribe
 * footer and inbox preview text. `title` is HTML: escape customer values.
 */
export function masterEmailLayout(title: string, body: string, brand?: EmailBrand | null): string {
  // A promotional email brings its own footer, with the unsubscribe link
  const promo = body.match(/<div data-footer="promo">[\s\S]*?<\/div>/)?.[0];
  return emailPage({
    title,
    bodyHtml: promo ? body.replace(promo, () => "") : body,
    brand,
    footerHtml: promo ?? `<p style="margin:0;color:#a3a3a3;font-size:13px;line-height:1.6;">${brand ? `Sent for ${esc(brand.name)} by` : "Sent by"} <a href="${getAppUrl()}" style="color:#a3a3a3;text-decoration:underline;">Storage Network</a></p>`,
  });
}

export function emailPage(o: { title: string; bodyHtml: string; footerHtml: string; brand?: EmailBrand | null; preheader?: string; kicker?: string }): string {
  const base = getAppUrl();
  // A business's own logo sits on a light tile, so dark logos read on black.
  const logo = o.brand
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#ffffff" style="background-color:#ffffff;border-radius:14px;padding:10px 14px;"><img src="${esc(o.brand.logoUrl)}" alt="${esc(o.brand.name)}" style="display:block;color:#0f172a;font-size:18px;font-weight:800;max-width:180px;max-height:72px;width:auto;height:auto;border:0;"></td></tr></table>`
    : `<a href="${base}" target="_blank" style="text-decoration:none;"><img src="${base}/landing_page_logo.png" alt="Storage Network" width="130" style="display:block;width:130px;height:auto;border:0;color:${YELLOW};font-size:18px;font-weight:800;"></a>`;

  // color-scheme: the design is already dark, so mail apps shouldn't "dark-mode"
  // it. Without it Outlook and Gmail flip the page to white with gold text.
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<style>:root{color-scheme:light dark;supported-color-schemes:light dark;}</style>
<title>${o.title}</title>
</head>
<body bgcolor="#000000" style="margin:0;padding:0;background-color:#000000;font-family:${EMAIL_FONT};line-height:1.6;">
${o.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#000000;font-size:1px;line-height:1px;">${o.preheader}${"&#8199;&#847;".repeat(40)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="background-color:#000000;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;font-family:${EMAIL_FONT};">
<tr><td align="center" style="padding:32px 20px 24px;">${logo}</td></tr>
<tr><td align="center" style="padding:0 20px 28px;">
${o.kicker ? `<p style="margin:0 0 10px;color:${YELLOW};font-size:14px;font-weight:700;">${o.kicker}</p>` : ""}
<h1 style="margin:0;color:#ffffff;font-size:32px;font-weight:800;line-height:1.15;letter-spacing:-0.5px;">${o.title}</h1>
</td></tr>
<tr><td style="padding:0 20px 28px;color:#e5e5e5;font-size:16px;line-height:1.6;">${o.bodyHtml}</td></tr>
<tr><td align="center" style="padding:24px 20px 40px;border-top:1px solid #262626;">
${o.footerHtml}
</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}
