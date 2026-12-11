/**
 * smsNotifications.js — SMS / WhatsApp order notifications (NS-009, SCAFFOLD ONLY).
 *
 * The app today notifies buyers by e-mail / in-app inbox only. This module
 * is the interface a real SMS/WhatsApp provider will plug into. It sends
 * NOTHING by itself:
 *   - Disabled by default (SMS_PROVIDER unset or empty).
 *   - With a provider named but no credentials, it logs a warning and
 *     returns { sent: false, reason: 'not_configured' } — it never fails
 *     an order because notifications are unavailable.
 *   - No provider SDK is imported here, so no new dependency is needed
 *     until Issa chooses a provider (Twilio, Vonage, Orange SMS, …) and
 *     supplies its keys.
 *
 * Callers: order status changes (placed / shipped / delivered / refunded)
 * should call notifyOrderUpdate(...) best-effort and ignore a false result.
 * The customer's phone number comes from their address / profile — never
 * invent or guess one.
 */
'use strict';

const PROVIDER = (process.env.SMS_PROVIDER || '').toLowerCase().trim();
const WHATSAPP_ENABLED = process.env.WHATSAPP_NOTIFICATIONS === '1';

function isEnabled() {
  return Boolean(PROVIDER);
}

function providerStatus() {
  if (!PROVIDER) return { enabled: false, provider: null, reason: 'SMS_PROVIDER is not set — SMS/WhatsApp notifications are disabled.' };
  const required = {
    twilio: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER'],
    vonage: ['VONAGE_API_KEY', 'VONAGE_API_SECRET', 'VONAGE_FROM_NUMBER'],
    orange: ['ORANGE_SMS_CLIENT_ID', 'ORANGE_SMS_CLIENT_SECRET'],
  }[PROVIDER];
  if (!required) {
    return { enabled: false, provider: PROVIDER, reason: `Unknown SMS_PROVIDER "${PROVIDER}" — no sender is wired for it.` };
  }
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) {
    return { enabled: false, provider: PROVIDER, reason: `Missing credentials: ${missing.join(', ')}` };
  }
  return { enabled: true, provider: PROVIDER, reason: null };
}

/**
 * Send an order-status SMS. Best-effort: never throws for a missing provider.
 * @returns {Promise<{sent: boolean, reason?: string}>}
 */
async function sendOrderSms({ to, orderId, status, message }) {
  const statusInfo = providerStatus();
  if (!statusInfo.enabled) {
    console.warn(`[sms] not sent (order ${orderId || '?'} -> ${to || '?'}): ${statusInfo.reason}`);
    return { sent: false, reason: statusInfo.reason };
  }
  // Provider SDK wiring goes here once credentials exist. Until then this
  // branch is unreachable (providerStatus() is false without credentials).
  console.warn(`[sms] provider "${PROVIDER}" configured but no sender is wired yet — message not sent (order ${orderId || '?'})`);
  return { sent: false, reason: 'sender_not_wired' };
}

/** WhatsApp variant of the same notification (opt-in only, same gating). */
async function sendOrderWhatsApp(args) {
  if (!WHATSAPP_ENABLED) {
    return { sent: false, reason: 'WHATSAPP_NOTIFICATIONS is not enabled (set to 1 to opt in).' };
  }
  return sendOrderSms(args);
}

module.exports = { isEnabled, providerStatus, sendOrderSms, sendOrderWhatsApp };
