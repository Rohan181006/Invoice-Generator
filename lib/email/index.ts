import nodemailer, { type Transporter } from "nodemailer";

export type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

type EmailSendHook = (message: SendEmailInput) => Promise<void> | void;

let cachedTransporter: Transporter | null = null;
let testEmailHook: EmailSendHook | null = null;

export function setEmailHookForTest(hook: EmailSendHook | null): void {
  testEmailHook = hook;
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  );
}

function getTransporter(): Transporter {
  if (cachedTransporter) {
    return cachedTransporter;
  }
  const port = Number(process.env.SMTP_PORT || 587);
  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  return cachedTransporter;
}

export async function sendEmail(input: SendEmailInput): Promise<void> {
  if (testEmailHook) {
    await testEmailHook(input);
    return;
  }

  if (!isSmtpConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      console.info(
        `[email:dev] To: ${input.to} | Subject: ${input.subject}\n${input.text}`,
      );
      return;
    }
    throw new Error("SMTP is not configured in production");
  }

  const from =
    process.env.EMAIL_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    "no-reply@invoicestudio.local";
  await getTransporter().sendMail({
    from,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });
}

export function sendEmailAsync(input: SendEmailInput): void {
  void sendEmail(input).catch((error) => {
    console.error("Background email dispatch failed", error);
  });
}
