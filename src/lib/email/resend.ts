/**
 * @title Resend mail
 * @notice Sends the work-domain confirmation code through Resend.
 */

export async function sendDomainVerificationEmail(input: {
  to: string;
  domain: string;
  code: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Work email codes are not configured yet. Connect Resend and set RESEND_API_KEY.",
    );
  }

  const from =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "TeamCheatSheet <onboarding@resend.dev>";

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: `Your TeamCheatSheet code for ${input.domain}`,
      text: [
        `Enter this code to confirm you can receive mail at ${input.to}.`,
        "",
        input.code,
        "",
        `It expires in 15 minutes. TeamCheatSheet uses it before an organisation can claim @${input.domain}.`,
        "If you did not ask for this, you can ignore the email.",
      ].join("\n"),
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("[resend] domain code send failed", response.status, detail);
    throw new Error("Could not email that code. Try again in a minute.");
  }
}
