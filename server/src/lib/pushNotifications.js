'use strict';
/**
 * pushNotifications.js — FCM push foundation (stage-3b).
 *
 * Same gating philosophy as lib/smsNotifications.js: sends NOTHING
 * until Issa provides a Firebase project. In-app Notification rows +
 * SSE (lib/notifications.js) remain the always-on channel; push is an
 * additional wake-up signal for closed apps — couriers first.
 *
 * Activation (Issa, one-time):
 *   1. Create a Firebase project (console.firebase.google.com), add the
 *      Android apps (com.yobou.market / com.yobou.partner), download
 *      google-services.json into each android/app/ folder.
 *   2. Project settings → Service accounts → Generate new private key.
 *   3. Set on the server (Render env, never in git):
 *        FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY
 *      (private key with literal \n escapes is accepted).
 *   4. Client apps register their token via POST /api/devices.
 *
 * No SDK dependency: FCM HTTP v1 with a service-account JWT signed
 * via node:crypto. Best-effort everywhere — push failure must never
 * fail an order/dispatch action.
 */
const crypto = require('crypto');
const { prisma } = require('../prisma');

const PROJECT_ID = (process.env.FCM_PROJECT_ID || '').trim();
const CLIENT_EMAIL = (process.env.FCM_CLIENT_EMAIL || '').trim();
const PRIVATE_KEY = (process.env.FCM_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();

function providerStatus() {
  const missing = [];
  if (!PROJECT_ID) missing.push('FCM_PROJECT_ID');
  if (!CLIENT_EMAIL) missing.push('FCM_CLIENT_EMAIL');
  if (!PRIVATE_KEY) missing.push('FCM_PRIVATE_KEY');
  if (missing.length) {
    return {
      enabled: false,
      provider: 'fcm',
      reason: `Push disabled — missing ${missing.join(', ')} (Firebase project not configured yet). In-app notifications still work.`,
    };
  }
  return { enabled: true, provider: 'fcm', reason: null };
}

function isEnabled() {
  return providerStatus().enabled;
}

function base64url(input) {
  return Buffer.from(input).toString('base64url');
}

/** Build the FCM HTTP v1 message body. Pure — unit-tested. */
function buildFcmMessage({ token, title, body, data = {} }) {
  const stringData = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v !== undefined && v !== null) stringData[k] = String(v);
  }
  return {
    message: {
      token,
      notification: { title: String(title || 'Yobou'), body: String(body || '') },
      data: stringData,
      android: {
        priority: 'high',
        notification: { channel_id: 'yobou_orders', sound: 'default' },
      },
      apns: {
        headers: { 'apns-priority': '10' },
        payload: { aps: { sound: 'default' } },
      },
    },
  };
}

let cachedAccessToken = null; // { value, expiresAt }

async function getAccessToken() {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.value;
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({
    iss: CLIENT_EMAIL,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const signingInput = `${header}.${claims}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), PRIVATE_KEY).toString('base64url');
  const assertion = `${signingInput}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) throw new Error(`FCM OAuth failed: HTTP ${res.status}`);
  const json = await res.json();
  cachedAccessToken = {
    value: json.access_token,
    expiresAt: Date.now() + (json.expires_in || 3600) * 1000,
  };
  return cachedAccessToken.value;
}

async function sendToToken(accessToken, token, payload) {
  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildFcmMessage({ token, ...payload })),
    },
  );
  if (res.ok) return { ok: true };
  let code = '';
  try {
    const json = await res.json();
    code = json?.error?.details?.[0]?.errorCode || json?.error?.status || '';
  } catch { /* non-JSON error body */ }
  return { ok: false, status: res.status, code };
}

/**
 * Push to every registered device of a user. Best-effort, never throws.
 * @returns {Promise<{sent:number, failed:number, reason?:string}>}
 */
async function sendPushToUser(userId, { title, body, data } = {}) {
  const status = providerStatus();
  if (!status.enabled) return { sent: 0, failed: 0, reason: status.reason };
  try {
    const tokens = await prisma.deviceToken.findMany({
      where: { userId },
      select: { id: true, token: true },
    });
    if (tokens.length === 0) return { sent: 0, failed: 0, reason: 'no_devices' };
    const accessToken = await getAccessToken();
    let sent = 0;
    let failed = 0;
    for (const row of tokens) {
      const r = await sendToToken(accessToken, row.token, { title, body, data });
      if (r.ok) {
        sent += 1;
      } else {
        failed += 1;
        // Token dead (app uninstalled / rotated): prune it so we stop
        // paying a request per notification for a ghost device.
        if (r.code === 'UNREGISTERED' || r.status === 404) {
          await prisma.deviceToken.delete({ where: { id: row.id } }).catch(() => {});
        }
      }
    }
    return { sent, failed };
  } catch (err) {
    console.error('[push] sendPushToUser failed:', err.message);
    return { sent: 0, failed: 0, reason: 'send_failed' };
  }
}

/** Push to many users (e.g. all admins). Best-effort, never throws. */
async function sendPushToUsers(userIds, payload) {
  const results = await Promise.allSettled(
    [...new Set(userIds)].map((id) => sendPushToUser(id, payload)),
  );
  return results.reduce(
    (acc, r) => {
      if (r.status === 'fulfilled') {
        acc.sent += r.value.sent || 0;
        acc.failed += r.value.failed || 0;
      }
      return acc;
    },
    { sent: 0, failed: 0 },
  );
}

module.exports = { isEnabled, providerStatus, buildFcmMessage, sendPushToUser, sendPushToUsers };
