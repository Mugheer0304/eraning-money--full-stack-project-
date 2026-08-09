import nodemailer from "nodemailer";
import { config } from "../config";

let transporter: nodemailer.Transporter | null = null;

export function mailConfigured(): boolean {
  return Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
}

function getTransporter(): nodemailer.Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: { user: config.smtp.user, pass: config.smtp.pass },
    });
  }
  return transporter;
}

/**
 * Sends an email. When SMTP is not configured (dev), prints the email
 * to the server console so flows remain testable without credentials.
 */
export async function sendMail(opts: { to: string; subject: string; html: string }): Promise<void> {
  if (!mailConfigured()) {
    console.log(
      `\n────────────────────────────────────────────\n` +
        `[dev mail] To: ${opts.to}\n[dev mail] Subject: ${opts.subject}\n` +
        opts.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() +
        `\n────────────────────────────────────────────\n`
    );
    return;
  }
  await getTransporter().sendMail({ from: config.smtp.from, to: opts.to, subject: opts.subject, html: opts.html });
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html><body style="font-family:Arial,sans-serif;background:#F1F5F9;padding:32px 0;margin:0">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #E2E8F0">
  <div style="background:#0F172A;color:#fff;padding:20px 24px;font-size:18px;font-weight:bold">Creator Monetization Dashboard</div>
  <div style="padding:24px">
    <h2 style="margin:0 0 12px;font-size:16px;color:#0F172A">${title}</h2>
    ${body}
  </div>
</div></body></html>`;
}

function button(link: string, label: string): string {
  return `<a href="${link}" style="display:inline-block;background:#2563EB;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;margin:12px 0">${label}</a>`;
}

export function verificationEmail(link: string): { subject: string; html: string } {
  return {
    subject: "Verify your email address",
    html: layout(
      "Confirm your email",
      `<p style="color:#475569;font-size:14px;line-height:1.6">Welcome! Please confirm your email address to activate your account.</p>
       ${button(link, "Verify email")}
       <p style="color:#94A3B8;font-size:12px">If the button doesn't work, copy this link:<br/><a href="${link}" style="word-break:break-all">${link}</a></p>`
    ),
  };
}

export function passwordResetEmail(link: string): { subject: string; html: string } {
  return {
    subject: "Reset your password",
    html: layout(
      "Password reset request",
      `<p style="color:#475569;font-size:14px;line-height:1.6">We received a request to reset your password. This link expires in 1 hour.</p>
       ${button(link, "Reset password")}
       <p style="color:#94A3B8;font-size:12px">If you didn't request this, you can safely ignore this email.</p>`
    ),
  };
}
