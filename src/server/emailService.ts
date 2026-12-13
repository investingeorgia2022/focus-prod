export type EmailProviderId = 'resend' | 'sendgrid' | 'postmark';

export type TransactionalEmailType =
  | 'business_owner_invitation'
  | 'employee_invitation'
  | 'email_verification'
  | 'password_recovery'
  | 'subscription_receipt'
  | 'payment_failure'
  | 'subscription_renewal_reminder'
  | 'security_alert';

export interface EmailDeliveryResult {
  readonly delivered: boolean;
  readonly status: 'sent' | 'not_configured' | 'failed';
  readonly provider: EmailProviderId | 'none';
  readonly messageId?: string;
  readonly reason?: string;
}

export interface EmailServiceStatus {
  readonly configured: boolean;
  readonly provider: EmailProviderId | null;
  readonly fromAddressConfigured: boolean;
  readonly appPublicUrlConfigured: boolean;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpsOrRelativeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

export function getEmailServiceStatus(): EmailServiceStatus {
  const rawProvider = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  const provider: EmailProviderId | null =
    rawProvider === 'resend' || rawProvider === 'sendgrid' || rawProvider === 'postmark'
      ? rawProvider
      : null;
  const apiKey = process.env.EMAIL_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  return {
    configured: Boolean(provider && apiKey && from),
    provider,
    fromAddressConfigured: Boolean(from),
    appPublicUrlConfigured: Boolean(process.env.APP_PUBLIC_URL?.trim()),
  };
}

export function renderTransactionalEmail(
  type: TransactionalEmailType,
  vars: Record<string, string>
): { subject: string; html: string; text: string } {
  const brand = escapeHtml(vars.platformName || 'FOCUS Rewards');
  const recipient = escapeHtml(vars.recipientName || 'there');
  const orgName = escapeHtml(vars.organizationName || '');
  const actionUrl = vars.actionUrl ? safeHttpsOrRelativeUrl(vars.actionUrl) : '';

  const wrap = (title: string, bodyHtml: string) =>
    `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#0A0A0A;color:#F5F5F5;padding:24px;">` +
    `<div style="max-width:560px;margin:0 auto;background:#141414;border:1px solid #2A2A2A;border-radius:12px;padding:24px;">` +
    `<h2 style="color:#F5C518;margin-top:0;">${brand} — ${escapeHtml(title)}</h2>` +
    `${bodyHtml}` +
    `<p style="font-size:12px;color:#888888;margin-top:24px;">This automated message was sent by ${brand}. Never share verification codes or passwords with anyone.</p>` +
    `</div></body></html>`;

  switch (type) {
    case 'business_owner_invitation': {
      const code = escapeHtml(vars.inviteCode || '');
      const expiresAt = escapeHtml(vars.expiresAt || '');
      return {
        subject: `${vars.platformName || 'FOCUS Rewards'}: Business Owner Invitation for ${vars.organizationName || 'Your Organization'}`,
        html: wrap(
          'Business Owner Invitation',
          `<p>Hello ${recipient},</p>` +
            `<p>You have been invited as the <strong>Business Owner</strong> for <strong>${orgName}</strong>.</p>` +
            `<p>Invitation Code: <strong style="font-family:monospace;color:#F5C518;">${code}</strong></p>` +
            (actionUrl ? `<p><a href="${escapeHtml(actionUrl)}" style="color:#F5C518;">Complete Business Setup</a></p>` : '') +
            `<p style="font-size:12px;color:#A3A3A3;">Expires: ${expiresAt}</p>`
        ),
        text: `You have been invited as Business Owner for ${vars.organizationName || 'your organization'}. Code: ${vars.inviteCode || ''}. Expires: ${vars.expiresAt || ''}.`,
      };
    }
    case 'employee_invitation': {
      const code = escapeHtml(vars.inviteCode || '');
      const roleLabel = escapeHtml(vars.roleLabel || 'Employee');
      return {
        subject: `Join ${vars.organizationName || 'your team'} on ${vars.platformName || 'FOCUS Rewards'}`,
        html: wrap(
          `${roleLabel} Invitation`,
          `<p>Hello ${recipient},</p>` +
            `<p><strong>${orgName}</strong> invited you to join as <strong>${roleLabel}</strong>.</p>` +
            `<p>Access Code: <strong style="font-family:monospace;color:#F5C518;">${code}</strong></p>` +
            (actionUrl ? `<p><a href="${escapeHtml(actionUrl)}" style="color:#F5C518;">Activate Account</a></p>` : '')
        ),
        text: `${vars.organizationName || 'Your organization'} invited you to join as ${vars.roleLabel || 'Employee'}. Access code: ${vars.inviteCode || ''}.`,
      };
    }
    case 'email_verification': {
      const token = escapeHtml(vars.verificationCode || '');
      return {
        subject: `Verify your email address — ${vars.platformName || 'FOCUS Rewards'}`,
        html: wrap(
          'Verify Your Email',
          `<p>Hello ${recipient},</p>` +
            `<p>Please verify your email address to complete account security setup.</p>` +
            `<p>Verification Code: <strong style="font-family:monospace;color:#F5C518;">${token}</strong></p>` +
            (actionUrl ? `<p><a href="${escapeHtml(actionUrl)}" style="color:#F5C518;">Verify Email</a></p>` : '') +
            `<p style="font-size:12px;color:#A3A3A3;">This code expires in 24 hours.</p>`
        ),
        text: `Verify your email for ${vars.platformName || 'FOCUS Rewards'}. Verification code: ${vars.verificationCode || ''}. Expires in 24 hours.`,
      };
    }
    case 'password_recovery': {
      const code = escapeHtml(vars.recoveryCode || '');
      return {
        subject: `Password recovery code — ${vars.platformName || 'FOCUS Rewards'}`,
        html: wrap(
          'Password Recovery',
          `<p>Hello ${recipient},</p>` +
            `<p>Use this single-use recovery code to reset your password:</p>` +
            `<p><strong style="font-size:20px;font-family:monospace;color:#F5C518;">${code}</strong></p>` +
            `<p style="font-size:12px;color:#A3A3A3;">If you did not request a password reset, you can safely ignore this message.</p>`
        ),
        text: `Your single-use password recovery code is: ${vars.recoveryCode || ''}. It expires in 15 minutes.`,
      };
    }
    case 'subscription_receipt': {
      const amount = escapeHtml(vars.amountFormatted || '$0.00');
      const invoice = escapeHtml(vars.invoiceNumber || '');
      return {
        subject: `Payment Receipt ${vars.invoiceNumber || ''} — ${vars.organizationName || ''}`,
        html: wrap(
          'Subscription Payment Receipt',
          `<p>Hello ${recipient},</p>` +
            `<p>We received your subscription payment for <strong>${orgName}</strong>.</p>` +
            `<p>Amount Paid: <strong>${amount}</strong> · Invoice: <code>${invoice}</code></p>` +
            (actionUrl ? `<p><a href="${escapeHtml(actionUrl)}" style="color:#F5C518;">View Hosted Receipt</a></p>` : '')
        ),
        text: `Payment receipt for ${vars.organizationName || ''}: ${vars.amountFormatted || '$0.00'} (Invoice ${vars.invoiceNumber || ''}).`,
      };
    }
    case 'payment_failure': {
      const reason = escapeHtml(vars.reason || 'Payment could not be processed.');
      const nextRetry = escapeHtml(vars.nextRetryAt || 'scheduled retry');
      return {
        subject: `Action Required: Subscription payment failed for ${vars.organizationName || ''}`,
        html: wrap(
          'Payment Failed',
          `<p>Hello ${recipient},</p>` +
            `<p>The latest billing attempt for <strong>${orgName}</strong> did not succeed.</p>` +
            `<p>Reason: ${reason}</p>` +
            `<p>Next automatic retry: <strong>${nextRetry}</strong>.</p>`
        ),
        text: `Payment failed for ${vars.organizationName || ''}. Reason: ${vars.reason || 'Payment declined'}. Next retry: ${vars.nextRetryAt || 'soon'}.`,
      };
    }
    case 'subscription_renewal_reminder': {
      const renewDate = escapeHtml(vars.renewalDate || '');
      return {
        subject: `Upcoming subscription renewal — ${vars.organizationName || ''}`,
        html: wrap(
          'Subscription Renewal Reminder',
          `<p>Hello ${recipient},</p>` +
            `<p>The subscription for <strong>${orgName}</strong> is scheduled to renew on <strong>${renewDate}</strong>.</p>`
        ),
        text: `Your ${vars.organizationName || ''} subscription renews on ${vars.renewalDate || ''}.`,
      };
    }
    case 'security_alert': {
      const eventSummary = escapeHtml(vars.eventSummary || 'A security change occurred on your account.');
      return {
        subject: `Security Alert — ${vars.platformName || 'FOCUS Rewards'}`,
        html: wrap(
          'Security Alert',
          `<p>Hello ${recipient},</p>` +
            `<p>${eventSummary}</p>` +
            `<p style="font-size:12px;color:#A3A3A3;">If you did not authorize this activity, reset your password and contact your administrator immediately.</p>`
        ),
        text: `Security alert: ${vars.eventSummary || 'A security change occurred on your account.'}`,
      };
    }
  }
}

/**
 * Sends a transactional email via configured HTTP email provider (Resend, SendGrid, Postmark).
 * Honestly returns `status: 'not_configured'` when no provider credentials exist in env vars.
 * Never logs plaintext verification codes, recovery codes, or invitation secrets.
 */
export async function sendTransactionalEmail(params: {
  to: string;
  type: TransactionalEmailType;
  variables: Record<string, string>;
}): Promise<EmailDeliveryResult> {
  const status = getEmailServiceStatus();
  if (!status.configured || !status.provider) {
    return {
      delivered: false,
      status: 'not_configured',
      provider: 'none',
      reason: 'No transactional email provider configured (set EMAIL_PROVIDER, EMAIL_API_KEY, EMAIL_FROM).',
    };
  }

  const apiKey = process.env.EMAIL_API_KEY!.trim();
  const from = process.env.EMAIL_FROM!.trim();
  const rendered = renderTransactionalEmail(params.type, params.variables);

  try {
    if (status.provider === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        }),
      });
      if (!res.ok) {
        return {
          delivered: false,
          status: 'failed',
          provider: 'resend',
          reason: `Resend HTTP ${res.status}`,
        };
      }
      const data = (await res.json().catch(() => ({}))) as { id?: string };
      return { delivered: true, status: 'sent', provider: 'resend', messageId: data.id };
    }

    if (status.provider === 'sendgrid') {
      const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: params.to }] }],
          from: { email: from },
          subject: rendered.subject,
          content: [
            { type: 'text/plain', value: rendered.text },
            { type: 'text/html', value: rendered.html },
          ],
        }),
      });
      if (!res.ok) {
        return {
          delivered: false,
          status: 'failed',
          provider: 'sendgrid',
          reason: `SendGrid HTTP ${res.status}`,
        };
      }
      return {
        delivered: true,
        status: 'sent',
        provider: 'sendgrid',
        messageId: res.headers.get('x-message-id') ?? undefined,
      };
    }

    // Postmark
    const res = await fetch('https://api.postmarkapp.com/email', {
      method: 'POST',
      headers: {
        'X-Postmark-Server-Token': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        From: from,
        To: params.to,
        Subject: rendered.subject,
        HtmlBody: rendered.html,
        TextBody: rendered.text,
      }),
    });
    if (!res.ok) {
      return {
        delivered: false,
        status: 'failed',
        provider: 'postmark',
        reason: `Postmark HTTP ${res.status}`,
      };
    }
    const data = (await res.json().catch(() => ({}))) as { MessageID?: string };
    return { delivered: true, status: 'sent', provider: 'postmark', messageId: data.MessageID };
  } catch (err) {
    return {
      delivered: false,
      status: 'failed',
      provider: status.provider,
      reason: err instanceof Error ? err.message : 'Network error sending email.',
    };
  }
}
