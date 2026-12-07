function escapeHtml(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function linkifyLine(escapedLine: string): string {
  return escapedLine.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" style="color:#CC0000;text-decoration:underline;">$1</a>'
  );
}

/**
 * Builds a clean, personal-looking B2B email with a refined Media Bar Productions
 * executive signature (real logo + 3x Lone Star Emmy, 15x Telly, Effie Finalist).
 * Designed to look like a real founder email (not a heavy marketing blast) while
 * establishing immediate broadcast-grade credibility.
 */
export function buildOutreachEmailHtml(bodyText: string): string {
  const paragraphs = (bodyText || "")
    .trim()
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block
        .split(/\n/)
        .map((line) => linkifyLine(escapeHtml(line.trimEnd())))
        .join("<br />");
      return `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1a1a1a;">${lines}</p>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
  </head>
  <body style="margin:0;padding:0;background-color:#ffffff;color:#1a1a1a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="max-width:600px;padding:16px 8px 24px 8px;">
      <!-- Personal Message Body -->
      <div>
        ${paragraphs}
      </div>

      <!-- Executive Media Bar Productions Signature -->
      <table cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;width:100%;max-width:520px;border-collapse:collapse;border:1px solid #e5e5e5;border-radius:6px;overflow:hidden;">
        <tr>
          <td style="background-color:#111111;padding:14px 18px;border-bottom:3px solid #CC0000;">
            <table cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
              <tr>
                <td style="vertical-align:middle;">
                  <a href="https://www.mediabarproductions.com" style="text-decoration:none;display:inline-block;">
                    <img
                      src="https://www.mediabarproductions.com/images/mediabar-logo.png"
                      alt="Media Bar Productions"
                      width="148"
                      style="display:block;width:148px;height:auto;border:0;"
                    />
                  </a>
                </td>
                <td style="text-align:right;vertical-align:middle;font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#C9A84C;">
                  San Antonio, TX
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="background-color:#fafafa;padding:14px 18px;">
            <p style="margin:0 0 2px 0;font-size:14px;font-weight:700;color:#111111;">
              Ruben Garcia
            </p>
            <p style="margin:0 0 10px 0;font-size:12px;color:#555555;">
              Founder &amp; Executive Producer &middot; Commercial &amp; Corporate Video Production
            </p>
            <div style="padding:8px 10px;background-color:#111111;border-left:3px solid #C9A84C;margin-bottom:10px;">
              <span style="font-size:11px;font-weight:700;letter-spacing:0.04em;color:#C9A84C;">
                &#9733; 3&times; Lone Star Emmy&reg; Winner
              </span>
              <span style="font-size:11px;color:#888888;"> &nbsp;&middot;&nbsp; </span>
              <span style="font-size:11px;font-weight:600;color:#f5f5f5;">
                15&times; Telly Award Winner
              </span>
              <span style="font-size:11px;color:#888888;"> &nbsp;&middot;&nbsp; </span>
              <span style="font-size:11px;font-weight:600;color:#f5f5f5;">
                Effie Finalist
              </span>
            </div>
            <p style="margin:0;font-size:12px;color:#555555;">
              <a href="https://www.mediabarproductions.com" style="color:#CC0000;font-weight:600;text-decoration:none;">mediabarproductions.com</a>
              &nbsp;&middot;&nbsp;
              <a href="https://www.mediabarproductions.com/work" style="color:#111111;font-weight:600;text-decoration:underline;">Watch Our Reel</a>
              &nbsp;&middot;&nbsp;
              <a href="https://www.mediabarproductions.com/about/awards" style="color:#111111;text-decoration:underline;">Awards</a>
            </p>
          </td>
        </tr>
      </table>
    </div>
  </body>
</html>`;
}
