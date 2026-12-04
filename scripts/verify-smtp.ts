import { isSmtpConfigured, sendEmail, verifySmtpConnection } from "@/lib/email";
import { validateServerEnv } from "@/lib/env";

try {
  process.loadEnvFile(".env");
} catch {
  void 0;
}

async function main() {
  validateServerEnv();

  if (!isSmtpConfigured()) {
    console.error("SMTP is not configured in .env (SMTP_HOST, SMTP_USER, SMTP_PASS required).");
    process.exit(1);
  }

  await verifySmtpConnection();
  console.log(
    `SMTP connection & auth verified (host=${process.env.SMTP_HOST}, port=${process.env.SMTP_PORT || 587}).`,
  );

  const toArg = process.argv.find((arg) => arg.startsWith("--to="));
  const recipient = toArg?.slice("--to=".length).trim();
  if (recipient) {
    await sendEmail({
      to: recipient,
      subject: "Invoice Studio SMTP Verification",
      text: "This confirms Invoice Studio SMTP delivery is configured and working.",
      html: "<p>This confirms <strong>Invoice Studio</strong> SMTP delivery is configured and working.</p>",
    });
    console.log(`Test email dispatched to ${recipient}.`);
  }
}

main().catch((err) => {
  console.error("SMTP verification failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
