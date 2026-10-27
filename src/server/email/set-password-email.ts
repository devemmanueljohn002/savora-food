/**
 * "Set your password" email sent when an admin approves a vendor kitchen.
 * Rendered on the shared Savora layout and delivered through the existing
 * Brevo/Resend dispatcher; the caller passes the one-time link and the exact
 * token lifetime so the wording can never disagree with the DB expiry.
 */
import { getEnv } from "../env";
import { sendEmail } from "./index";
import {
  EMAIL_SANS,
  EMAIL_TOKENS,
  emailCentered,
  emailHeadline,
  emailShell,
  emailSupportLine,
  emailTextLink,
  esc,
  primaryButton,
  type BuiltEmail,
} from "./layout";

export type SetPasswordEmailInput = {
  businessName?: string | null;
  setPasswordUrl: string;
  expiresHours: number;
  appUrl: string;
};

export function buildSetPasswordEmail(input: SetPasswordEmailInput): BuiltEmail {
  const name = input.businessName?.trim() || "your kitchen";
  const subject = `Set your Savora Food password for ${name}`;
  const bodyHtml = `
${emailHeadline("You're approved 🎉")}
${emailCentered(`${name} passed review. Choose a password to finish setting up your kitchen and start taking orders.`)}
${primaryButton(input.setPasswordUrl, "Set your password")}
${emailCentered(`This link expires in ${input.expiresHours} hours and can only be used once.`, true)}
${emailTextLink(input.setPasswordUrl, "Button not working? Paste this link into your browser")}
<p style="margin:18px 0 0 0;padding-top:16px;border-top:1px solid ${EMAIL_TOKENS.line};font-family:${EMAIL_SANS};font-size:13px;line-height:20px;color:${EMAIL_TOKENS.muted};text-align:center;">
  Didn't apply to sell on Savora Food? You can safely ignore this email.
</p>
${emailSupportLine(input.appUrl)}`;

  return {
    subject,
    htmlContent: emailShell({
      preheader: `Set your password for ${name} — link expires in ${input.expiresHours} hours.`,
      title: subject,
      bodyHtml,
      appUrl: input.appUrl,
    }),
    textContent: [
      `Good news — ${name} is approved on Savora Food.`,
      "",
      "Choose your password to finish setting up your kitchen and start taking orders:",
      input.setPasswordUrl,
      "",
      `This link expires in ${input.expiresHours} hours and can only be used once.`,
      "",
      "Didn't apply to sell on Savora Food? You can safely ignore this email.",
    ].join("\n"),
  };
}

/**
 * Sends the set-password link. Errors are logged and never thrown so an
 * approval is never rolled back by an email outage; a failed send is logged
 * (recipient redacted in production) and can be retried via "Resend".
 */
export async function sendSetPasswordEmail(
  to: string,
  input: Omit<SetPasswordEmailInput, "appUrl">,
): Promise<void> {
  const { appUrl } = getEnv();
  const built = buildSetPasswordEmail({ ...input, appUrl });
  try {
    await sendEmail({ to, subject: built.subject, text: built.textContent, html: built.htmlContent });
  } catch (error) {
    const who = process.env.NODE_ENV === "production" ? "(redacted)" : esc(to);
    console.error(`[email] set-password to ${who} failed:`, error);
  }
}
