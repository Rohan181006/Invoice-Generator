const BRAND = {
  candle: "#EFE9D7",
  card: "#F7F4EA",
  juniper: "#343723",
  leaf: "#898861",
  coral: "#7D2826",
} as const;

export function verificationCodeEmailTemplate(input: { code: string; purpose?: "signup" }): {
  subject: string;
  html: string;
  text: string;
} {
  const safeCode = input.code.replace(/[^0-9]/g, "").slice(0, 6);
  const subject = "Your Invoice Studio verification code";
  const instruction = input.purpose === "signup"
    ? "Use this 6-digit code to verify your email and create your Invoice Studio account."
    : "Use this 6-digit code to verify your email and reset your password.";

  const text = [
    "Your Invoice Studio verification code",
    "",
    `Verification code: ${safeCode}`,
    "",
    ...(input.purpose === "signup" ? [instruction, ""] : []),
    "This code expires in 10 minutes.",
    "If you didn't request this, you can ignore this email.",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:${BRAND.candle};color:${BRAND.juniper};font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:${BRAND.card};border:1px solid ${BRAND.leaf};border-radius:18px;overflow:hidden;">
      <tr>
        <td style="padding:32px 28px;text-align:center;">
          <div style="display:inline-block;padding:8px 16px;border-radius:999px;background-color:${BRAND.coral};color:${BRAND.candle};font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;">
            Invoice Studio
          </div>
          <h1 style="margin:20px 0 10px;font-size:22px;line-height:1.3;font-weight:700;color:${BRAND.juniper};">
            Your verification code
          </h1>
          <p style="margin:0 0 22px;font-size:15px;line-height:1.5;color:${BRAND.juniper};">
            ${instruction}
          </p>
          <div style="margin:0 auto 22px;max-width:260px;padding:18px 20px;background-color:${BRAND.candle};border:2px solid ${BRAND.coral};border-radius:14px;font-size:32px;font-weight:700;letter-spacing:0.28em;color:${BRAND.juniper};">
            ${safeCode}
          </div>
          <p style="margin:0 0 8px;font-size:14px;font-weight:600;color:${BRAND.coral};">
            This code expires in 10 minutes.
          </p>
          <p style="margin:0;font-size:13px;line-height:1.5;color:${BRAND.juniper};opacity:0.85;">
            If you didn't request this, you can ignore this email.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}

export function passwordChangedEmailTemplate(): {
  subject: string;
  html: string;
  text: string;
} {
  const subject = "Your password was changed";

  const text = [
    "Your password was changed",
    "",
    "The password for your Invoice Studio account was recently updated and all previous sessions have been signed out.",
    "If you did not make this change, contact your workspace administrator immediately.",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:${BRAND.candle};color:${BRAND.juniper};font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:${BRAND.card};border:1px solid ${BRAND.leaf};border-radius:18px;overflow:hidden;">
      <tr>
        <td style="padding:32px 28px;text-align:left;">
          <div style="display:inline-block;padding:8px 16px;border-radius:999px;background-color:${BRAND.coral};color:${BRAND.candle};font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;">
            Invoice Studio
          </div>
          <h1 style="margin:20px 0 10px;font-size:22px;line-height:1.3;font-weight:700;color:${BRAND.juniper};">
            Your password was changed
          </h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:${BRAND.juniper};">
            The password for your Invoice Studio account was just updated and existing sessions were signed out.
          </p>
          <p style="margin:0;font-size:13px;line-height:1.55;color:${BRAND.juniper};opacity:0.85;">
            If you did not make this change, please contact your workspace administrator immediately.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}
