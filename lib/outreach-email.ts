export interface MediaBarLead {
  id: string;
  companyName: string;
  email: string;
  vertical: string;
  website?: string;
  phone?: string;
  reviews?: number;
  personalNote?: string;
  status: "READY" | "SENT";
  sendCount: number;
  lastSentAt?: string | null;
}

export function cleanCompanyGreeting(companyName: string): string {
  const cleaned = (companyName || "")
    .replace(/,?\s*\b(llc|inc|ltd|corp|pllc|pc|pa)\.?\s*$/i, "")
    .replace(/\s*[-|•].*$/, "")
    .trim();
  return cleaned || "there";
}

export function getVerticalAngle(vertical: string): string {
  const v = (vertical || "").toLowerCase();
  if (v.includes("law") || v.includes("attorney")) {
    return "We help San Antonio law firms build instant client trust with broadcast-grade attorney profile videos, bilingual TV spots, and real client story films that stand out from generic billboard ads.";
  }
  if (v.includes("med spa") || v.includes("spa")) {
    return "We help San Antonio med spas turn website and Instagram visitors into booked consultations with clean treatment walkthroughs, provider intro films, and short-form social reels.";
  }
  if (v.includes("medical") || v.includes("ortho")) {
    return "We help San Antonio medical and orthopedic groups attract new patients with warm physician bio videos, patient recovery stories, and clinic overview films.";
  }
  if (v.includes("construction") || v.includes("contractor")) {
    return "We help San Antonio commercial builders showcase flagship projects, safety culture, and leadership with cinema-grade drone, timelapse, and company brand films.";
  }
  return "We help San Antonio businesses turn complex services into clear, high-trust brand films, client testimonials, and commercial video campaigns.";
}

function escapeHtml(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildMediaBarEmail(
  lead: MediaBarLead,
  personalNote?: string,
  isFollowUp = false
): { subject: string; html: string } {
  const greetingName = cleanCompanyGreeting(lead.companyName);
  const angle = getVerticalAngle(lead.vertical);
  const note = (personalNote ?? lead.personalNote ?? "").trim();

  const subject = isFollowUp
    ? `Quick follow-up for ${greetingName} (San Antonio video production)`
    : `Quick video idea for ${greetingName}`;

  const noteHtml = note
    ? `<p style="background:#181818;border-left:3px solid #C9A84C;padding:10px 14px;color:#F5F5F5;">${escapeHtml(
        note
      ).replace(/\n/g, "<br/>")}</p>`
    : "";

  const html = `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background:#0A0A0A;color:#F5F5F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#0A0A0A;padding:32px 16px;">
      <tr>
        <td align="center">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#111111;border:1px solid #262626;">
            <tr>
              <td style="padding:22px 30px;border-bottom:1px solid #262626;">
                <span style="font-size:19px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#F5F5F5;">MEDIA BAR</span>
                <span style="font-size:19px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#CC0000;"> PRODUCTIONS</span>
              </td>
            </tr>
            <tr>
              <td style="padding:30px;">
                <p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#C9A84C;">
                  San Antonio Commercial &amp; Brand Video
                </p>
                <h1 style="margin:0 0 18px;font-size:25px;line-height:1.2;font-weight:700;color:#F5F5F5;">
                  Quick hello from Media Bar Productions.
                </h1>
                <div style="font-size:15px;line-height:1.65;color:#D4D4D4;">
                  <p>Hi ${escapeHtml(greetingName)} team,</p>
                  ${noteHtml}
                  <p>We are a San Antonio commercial video production studio right here in town. ${angle}</p>
                  <p>We work with local organizations like RBFCU, Guadalupe Regional Medical Center, and regional healthcare and service brands to handle everything end-to-end (concept, shoot, lighting, editing, and social cutdowns).</p>
                  <p>If refreshing your website video, client testimonials, or 2027 marketing visuals is on your radar, I would love to share a couple of quick ideas tailored to ${escapeHtml(
                    greetingName
                  )}. Feel free to reply directly to this email.</p>
                  <p>Best,<br/><strong style="color:#FFFFFF;">The Media Bar Productions Team</strong><br/><span style="font-size:13px;color:#999999;">San Antonio, Texas · mediabarproductions.com</span></p>
                </div>
                <p style="margin:26px 0 0;">
                  <a href="https://mediabarproductions.com/work" style="display:inline-block;background:#CC0000;color:#FFFFFF;text-decoration:none;padding:12px 22px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
                    Watch Our San Antonio Reel
                  </a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 30px;background:#0C0C0C;border-top:1px solid #262626;font-size:11px;color:#888888;">
                MEDIA BAR PRODUCTIONS · SAN ANTONIO, TX<br/>
                Commercials · Brand Films · Corporate &amp; Healthcare Video
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html };
}
