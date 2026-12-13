import crypto from 'node:crypto';
import type { SubscriptionBillingCycle, SubscriptionPlanTier } from './types.ts';

export type PaymentProviderId = 'stripe' | 'paddle' | 'tranzila';

export type CanonicalBillingEventType =
  | 'payment.succeeded'
  | 'payment.failed'
  | 'subscription.renewed'
  | 'subscription.cancelled'
  | 'subscription.past_due'
  | 'refund.issued';

export interface VerifiedWebhookEvent {
  readonly provider: PaymentProviderId;
  readonly externalEventId: string;
  readonly eventType: CanonicalBillingEventType;
  readonly organizationId: string;
  readonly amountUsd: number;
  readonly currency: string;
  readonly providerTransactionId?: string;
  readonly providerCustomerId?: string;
  readonly providerSubscriptionId?: string;
  readonly billingCycle?: SubscriptionBillingCycle;
  readonly planTier?: SubscriptionPlanTier;
  readonly additionalSeats?: number;
  readonly seatPurchaseId?: string;
  readonly pendingUpgradeId?: string;
  readonly invoiceNumber?: string;
  readonly receiptUrl?: string;
  readonly failureReason?: string;
  readonly occurredAt: string;
  readonly payloadSha256: string;
}

export interface PaymentGatewayStatus {
  readonly configured: boolean;
  readonly activeProvider: PaymentProviderId | null;
  readonly strictMode: boolean;
  readonly providers: {
    stripe: { apiKeyConfigured: boolean; webhookSecretConfigured: boolean };
    paddle: { apiKeyConfigured: boolean; webhookSecretConfigured: boolean };
    tranzila: { terminalConfigured: boolean; webhookSecretConfigured: boolean };
  };
}

export const PAYMENT_RETRY_SCHEDULE_DAYS = [1, 3, 7] as const;
const WEBHOOK_TOLERANCE_SECONDS = 300; // 5-minute replay protection window

export function isPaymentGatewayStrictMode(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.PAYMENT_GATEWAY_STRICT_MODE === 'true'
  );
}

export function getPaymentGatewayStatus(): PaymentGatewayStatus {
  const stripe = {
    apiKeyConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    webhookSecretConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
  };
  const paddle = {
    apiKeyConfigured: Boolean(process.env.PADDLE_API_KEY?.trim()),
    webhookSecretConfigured: Boolean(process.env.PADDLE_WEBHOOK_SECRET?.trim()),
  };
  const tranzila = {
    terminalConfigured: Boolean(process.env.TRANZILA_TERMINAL_NAME?.trim()),
    webhookSecretConfigured: Boolean(process.env.TRANZILA_WEBHOOK_SECRET?.trim()),
  };

  const rawProvider = process.env.PAYMENT_PROVIDER?.trim().toLowerCase();
  let activeProvider: PaymentProviderId | null = null;
  if (rawProvider === 'stripe' && stripe.apiKeyConfigured && stripe.webhookSecretConfigured) {
    activeProvider = 'stripe';
  } else if (rawProvider === 'paddle' && paddle.apiKeyConfigured && paddle.webhookSecretConfigured) {
    activeProvider = 'paddle';
  } else if (rawProvider === 'tranzila' && tranzila.terminalConfigured && tranzila.webhookSecretConfigured) {
    activeProvider = 'tranzila';
  } else if (!rawProvider) {
    if (stripe.apiKeyConfigured && stripe.webhookSecretConfigured) activeProvider = 'stripe';
    else if (paddle.apiKeyConfigured && paddle.webhookSecretConfigured) activeProvider = 'paddle';
    else if (tranzila.terminalConfigured && tranzila.webhookSecretConfigured) activeProvider = 'tranzila';
  }

  return {
    configured: activeProvider !== null,
    activeProvider,
    strictMode: isPaymentGatewayStrictMode(),
    providers: { stripe, paddle, tranzila },
  };
}

function getWebhookSecret(provider: PaymentProviderId): string | null {
  switch (provider) {
    case 'stripe':
      return process.env.STRIPE_WEBHOOK_SECRET?.trim() || null;
    case 'paddle':
      return process.env.PADDLE_WEBHOOK_SECRET?.trim() || null;
    case 'tranzila':
      return process.env.TRANZILA_WEBHOOK_SECRET?.trim() || null;
  }
}

function timingSafeHexEquals(providedHex: string, expectedHex: string): boolean {
  const cleanA = providedHex.trim().toLowerCase();
  const cleanB = expectedHex.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(cleanA) || !/^[0-9a-f]+$/.test(cleanB)) return false;
  if (cleanA.length !== cleanB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(cleanA, 'hex'), Buffer.from(cleanB, 'hex'));
}

function assertFreshTimestamp(timestampSec: number, nowMs = Date.now()): boolean {
  if (!Number.isFinite(timestampSec) || timestampSec <= 0) return false;
  const nowSec = Math.floor(nowMs / 1000);
  return Math.abs(nowSec - timestampSec) <= WEBHOOK_TOLERANCE_SECONDS;
}

/**
 * Cryptographically verifies Stripe (`Stripe-Signature`), Paddle (`Paddle-Signature`),
 * or Tranzila (`X-Tranzila-Signature` + `X-Tranzila-Timestamp`) webhook payloads
 * against raw request body bytes. Never trusts unsigned payloads.
 */
export function verifyPaymentWebhookSignature(params: {
  provider: PaymentProviderId;
  rawBody: Buffer;
  headers: Record<string, string | string[] | undefined>;
  nowMs?: number;
}): { valid: boolean; reason?: string } {
  const secret = getWebhookSecret(params.provider);
  if (!secret) {
    return {
      valid: false,
      reason: `Webhook secret for ${params.provider} is not configured on the server.`,
    };
  }

  const readHeader = (name: string): string => {
    const val = params.headers[name.toLowerCase()];
    if (Array.isArray(val)) return val[0] ?? '';
    return typeof val === 'string' ? val : '';
  };

  const nowMs = params.nowMs ?? Date.now();

  if (params.provider === 'stripe') {
    const sigHeader = readHeader('stripe-signature');
    if (!sigHeader) return { valid: false, reason: 'Missing Stripe-Signature header.' };
    const parts = sigHeader.split(',').map((s) => s.trim());
    let timestamp = 0;
    const v1Sigs: string[] = [];
    for (const part of parts) {
      const [k, v] = part.split('=');
      if (k === 't' && v) timestamp = Number(v);
      if (k === 'v1' && v) v1Sigs.push(v);
    }
    if (!assertFreshTimestamp(timestamp, nowMs)) {
      return { valid: false, reason: 'Stripe webhook timestamp is missing or outside the 5-minute replay window.' };
    }
    if (v1Sigs.length === 0) {
      return { valid: false, reason: 'Stripe webhook signature v1 is missing.' };
    }
    const signedPayload = Buffer.concat([
      Buffer.from(`${timestamp}.`, 'utf8'),
      params.rawBody,
    ]);
    const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
    const matched = v1Sigs.some((sig) => timingSafeHexEquals(sig, expected));
    return matched ? { valid: true } : { valid: false, reason: 'Invalid Stripe webhook HMAC signature.' };
  }

  if (params.provider === 'paddle') {
    const sigHeader = readHeader('paddle-signature');
    if (!sigHeader) return { valid: false, reason: 'Missing Paddle-Signature header.' };
    const parts = sigHeader.split(';').map((s) => s.trim());
    let timestamp = 0;
    const h1Sigs: string[] = [];
    for (const part of parts) {
      const [k, v] = part.split('=');
      if (k === 'ts' && v) timestamp = Number(v);
      if (k === 'h1' && v) h1Sigs.push(v);
    }
    if (!assertFreshTimestamp(timestamp, nowMs)) {
      return { valid: false, reason: 'Paddle webhook timestamp is missing or outside the 5-minute replay window.' };
    }
    if (h1Sigs.length === 0) {
      return { valid: false, reason: 'Paddle webhook signature h1 is missing.' };
    }
    const signedPayload = Buffer.concat([
      Buffer.from(`${timestamp}:`, 'utf8'),
      params.rawBody,
    ]);
    const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
    const matched = h1Sigs.some((sig) => timingSafeHexEquals(sig, expected));
    return matched ? { valid: true } : { valid: false, reason: 'Invalid Paddle webhook HMAC signature.' };
  }

  // Tranzila verified HMAC callback
  const sigHeader = readHeader('x-tranzila-signature');
  const tsHeader = readHeader('x-tranzila-timestamp');
  if (!sigHeader || !tsHeader) {
    return { valid: false, reason: 'Missing X-Tranzila-Signature or X-Tranzila-Timestamp headers.' };
  }
  const timestamp = Number(tsHeader);
  if (!assertFreshTimestamp(timestamp, nowMs)) {
    return { valid: false, reason: 'Tranzila webhook timestamp is outside the 5-minute replay window.' };
  }
  const signedPayload = Buffer.concat([
    Buffer.from(`${timestamp}.`, 'utf8'),
    params.rawBody,
  ]);
  const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
  return timingSafeHexEquals(sigHeader, expected)
    ? { valid: true }
    : { valid: false, reason: 'Invalid Tranzila webhook HMAC signature.' };
}

function mapEventType(provider: PaymentProviderId, rawType: string): CanonicalBillingEventType | null {
  const t = rawType.trim().toLowerCase();
  if (
    t === 'payment.succeeded' ||
    t === 'invoice.paid' ||
    t === 'invoice.payment_succeeded' ||
    t === 'transaction.completed' ||
    t === 'charge.succeeded'
  ) {
    return 'payment.succeeded';
  }
  if (
    t === 'subscription.renewed' ||
    t === 'subscription.activated' ||
    t === 'customer.subscription.updated'
  ) {
    return 'subscription.renewed';
  }
  if (
    t === 'payment.failed' ||
    t === 'invoice.payment_failed' ||
    t === 'transaction.payment_failed' ||
    t === 'charge.failed'
  ) {
    return 'payment.failed';
  }
  if (
    t === 'subscription.cancelled' ||
    t === 'subscription.canceled' ||
    t === 'customer.subscription.deleted'
  ) {
    return 'subscription.cancelled';
  }
  if (t === 'subscription.past_due') {
    return 'subscription.past_due';
  }
  if (t === 'refund.issued' || t === 'charge.refunded' || t === 'adjustment.created') {
    return 'refund.issued';
  }
  void provider;
  return null;
}

function sanitizeReceiptUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

/**
 * Parses a verified webhook payload into a canonical billing event.
 * Supports Stripe, Paddle, and Tranzila event structures.
 */
export function normalizeVerifiedWebhookEvent(
  provider: PaymentProviderId,
  rawBody: Buffer,
  parsed: Record<string, unknown>
): VerifiedWebhookEvent {
  const payloadSha256 = crypto.createHash('sha256').update(rawBody).digest('hex');
  const dataObj =
    (parsed.data && typeof parsed.data === 'object'
      ? ((parsed.data as Record<string, unknown>).object as Record<string, unknown> | undefined) ??
        (parsed.data as Record<string, unknown>)
      : parsed) ?? {};

  const rawEventType = String(parsed.type ?? parsed.event_type ?? parsed.eventType ?? '');
  const eventType = mapEventType(provider, rawEventType);
  if (!eventType) {
    throw new Error(`Unsupported ${provider} webhook event type: ${rawEventType || 'unknown'}`);
  }

  const externalEventId = String(parsed.id ?? parsed.event_id ?? parsed.eventId ?? '').trim();
  if (!externalEventId || externalEventId.length < 4) {
    throw new Error('Webhook payload is missing a unique event ID.');
  }

  const metadata =
    (dataObj.metadata && typeof dataObj.metadata === 'object'
      ? (dataObj.metadata as Record<string, unknown>)
      : dataObj.custom_data && typeof dataObj.custom_data === 'object'
      ? (dataObj.custom_data as Record<string, unknown>)
      : parsed.metadata && typeof parsed.metadata === 'object'
      ? (parsed.metadata as Record<string, unknown>)
      : {}) ?? {};

  const organizationId = String(
    metadata.organizationId ??
      metadata.organization_id ??
      dataObj.organizationId ??
      parsed.organizationId ??
      ''
  ).trim();
  if (!organizationId) {
    throw new Error('Webhook payload is missing organizationId metadata.');
  }

  // Amount handling: supports explicit amountUsd or Stripe-style amount_paid / amount_due in cents
  let amountUsd = 0;
  if (typeof dataObj.amountUsd === 'number' && Number.isFinite(dataObj.amountUsd)) {
    amountUsd = Math.max(0, Math.round(dataObj.amountUsd * 100) / 100);
  } else if (typeof parsed.amountUsd === 'number' && Number.isFinite(parsed.amountUsd)) {
    amountUsd = Math.max(0, Math.round(parsed.amountUsd * 100) / 100);
  } else if (typeof dataObj.amount_paid === 'number' && Number.isFinite(dataObj.amount_paid)) {
    amountUsd = Math.max(0, Math.round(dataObj.amount_paid) / 100);
  } else if (typeof dataObj.amount_due === 'number' && Number.isFinite(dataObj.amount_due)) {
    amountUsd = Math.max(0, Math.round(dataObj.amount_due) / 100);
  }

  const currency = String(dataObj.currency ?? parsed.currency ?? 'USD').trim().toUpperCase().slice(0, 8) || 'USD';
  const rawCycle = String(metadata.billingCycle ?? dataObj.billingCycle ?? '').toLowerCase();
  const billingCycle: SubscriptionBillingCycle | undefined =
    rawCycle === 'monthly' || rawCycle === 'quarterly' || rawCycle === 'annual'
      ? rawCycle
      : undefined;
  const rawTier = String(metadata.planTier ?? dataObj.planTier ?? '').toLowerCase();
  const planTier: SubscriptionPlanTier | undefined =
    rawTier === 'starter' || rawTier === 'growth' || rawTier === 'enterprise' || rawTier === 'custom'
      ? rawTier
      : undefined;

  const rawExtraSeats = Number(metadata.additionalSeats ?? dataObj.additionalSeats ?? 0);
  const additionalSeats =
    Number.isFinite(rawExtraSeats) && rawExtraSeats > 0 ? Math.round(rawExtraSeats) : undefined;
  const rawSeatId =
    metadata.seatPurchaseId ??
    metadata.seat_purchase_id ??
    dataObj.seatPurchaseId ??
    dataObj.seat_purchase_id;
  const seatPurchaseId =
    typeof rawSeatId === 'string' && rawSeatId.trim() ? rawSeatId.trim() : undefined;

  const rawUpgradeId =
    metadata.pendingUpgradeId ??
    metadata.pending_upgrade_id ??
    dataObj.pendingUpgradeId ??
    dataObj.pending_upgrade_id;
  const pendingUpgradeId =
    typeof rawUpgradeId === 'string' && rawUpgradeId.trim() ? rawUpgradeId.trim() : undefined;

  return {
    provider,
    externalEventId,
    eventType,
    organizationId,
    amountUsd,
    currency,
    providerTransactionId:
      typeof dataObj.charge === 'string'
        ? dataObj.charge
        : typeof dataObj.transactionId === 'string'
        ? dataObj.transactionId
        : typeof dataObj.id === 'string'
        ? dataObj.id
        : externalEventId,
    providerCustomerId: typeof dataObj.customer === 'string' ? dataObj.customer : undefined,
    providerSubscriptionId:
      typeof dataObj.subscription === 'string' ? dataObj.subscription : undefined,
    billingCycle,
    planTier,
    additionalSeats,
    seatPurchaseId,
    pendingUpgradeId,
    invoiceNumber:
      typeof dataObj.number === 'string'
        ? dataObj.number
        : typeof dataObj.invoiceNumber === 'string'
        ? dataObj.invoiceNumber
        : undefined,
    receiptUrl: sanitizeReceiptUrl(dataObj.hosted_invoice_url ?? dataObj.receiptUrl),
    failureReason:
      typeof dataObj.failure_message === 'string'
        ? dataObj.failure_message
        : typeof dataObj.failureReason === 'string'
        ? dataObj.failureReason
        : undefined,
    occurredAt:
      typeof parsed.created === 'number'
        ? new Date(parsed.created * 1000).toISOString()
        : typeof parsed.occurred_at === 'string'
        ? parsed.occurred_at
        : new Date().toISOString(),
    payloadSha256,
  };
}

export function computeNextRetryIso(retryCount: number, fromMs = Date.now()): string | undefined {
  const days = PAYMENT_RETRY_SCHEDULE_DAYS[retryCount];
  if (!days) return undefined;
  return new Date(fromMs + days * 24 * 60 * 60 * 1000).toISOString();
}
