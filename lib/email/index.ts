import nodemailer, { type Transporter } from "nodemailer";
import { after } from "next/server";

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

export function isSmtpConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.SMTP_HOST?.trim() &&
      env.SMTP_USER?.trim() &&
      env.SMTP_PASS?.trim(),
  );
}

/**
 * Development-only fallback: when no SMTP transport is available, the reset
 * code cannot be emailed. Returning it to the local UI is safe because this is
 * explicitly gated to NODE_ENV=development (never `next start`/production).
 */
export function shouldExposeDevResetCode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "development" && !isSmtpConfigured(env);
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
  const task = sendEmail(input).catch((error) => {
    console.error("Background email dispatch failed", error);
  });

  // Register with the request lifecycle so serverless platforms keep the
  // invocation alive until delivery finishes. Outside a request (tests or
  // scripts) `after` throws, and the promise runs normally instead.
  try {
    after(task);
  } catch {
    void task;
  }
}
