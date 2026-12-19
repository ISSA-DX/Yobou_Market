/**
 * Transactional email (password reset, order confirmation).
 *
 * Configure with SMTP_URL (e.g. smtps://user:pass@smtp.provider.com:465 —
 * works with Brevo, Mailgun, SendGrid, Gmail app passwords…) and
 * MAIL_FROM ("Yobou <no-reply@yourdomain.com>"). Without SMTP_URL, emails
 * are printed to the server log so development and demos still work.
 * Under NODE_ENV=test they are captured in `outbox` for assertions.
 *
 * sendMail never throws: a mail outage must not fail an order or a reset.
 */
const outbox = [];
let transport = null;

function getTransport() {
  if (transport !== null) return transport;
  if (!process.env.SMTP_URL) {
    transport = false;
    return transport;
  }
  // Lazy require so the dependency is only needed where email is enabled.
  // eslint-disable-next-line global-require
  const nodemailer = require('nodemailer');
  transport = nodemailer.createTransport(process.env.SMTP_URL);
  return transport;
}

const FROM = () => process.env.MAIL_FROM || 'Yobou <no-reply@yobou.app>';

async function sendMail({ to, subject, text, html }) {
  if (!to || /@guest\.local$/i.test(to)) return { skipped: true };
  const mail = { from: FROM(), to, subject, text, html };
  if (process.env.NODE_ENV === 'test') {
    outbox.push(mail);
    return { captured: true };
  }
  const t = getTransport();
  if (!t) {
    console.log(`[mail] (no SMTP_URL — not sent)\n  to: ${to}\n  subject: ${subject}\n  ${text.replace(/\n/g, '\n  ')}`);
    return { logged: true };
  }
  try {
    await t.sendMail(mail);
    return { sent: true };
  } catch (err) {
    console.error('[mail] send failed:', err.message);
    return { error: err.message };
  }
}

// Minimal branded HTML wrapper shared by every template.
function layout(title, bodyHtml) {
  return `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#1b1f2a">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
  <table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden">
    <tr><td style="background:#1d4ed8;color:#fff;padding:16px 24px;font-size:20px;font-weight:bold">Yobou</td></tr>
    <tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 12px">${title}</h1>${bodyHtml}</td></tr>
    <tr><td style="padding:16px 24px;font-size:12px;color:#6b7280;border-top:1px solid #eef0f4">
      Vous recevez cet e-mail car vous avez un compte Yobou. / You receive this email because you have a Yobou account.</td></tr>
  </table></td></tr></table></body></html>`;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Stored amounts are whole FCFA (historical *Cents field names).
const { formatFCFA: money } = require('./currency');
// French is the default language; English only when the user chose it.
const isEn = (language) => typeof language === 'string' && language.toLowerCase().startsWith('en');

function resetPasswordEmail({ name, url, minutes, language }) {
  if (!isEn(language)) {
    return {
      subject: 'Réinitialisez votre mot de passe Yobou',
      text: `Bonjour ${name},\n\nUtilisez ce lien pour choisir un nouveau mot de passe (valable ${minutes} minutes) :\n${url}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail — votre mot de passe reste inchangé.`,
      html: layout('Réinitialisez votre mot de passe', `<p>Bonjour ${esc(name)},</p>
      <p>Cliquez sur le bouton pour choisir un nouveau mot de passe. Le lien est valable ${minutes} minutes et ne fonctionne qu'une fois.</p>
      <p style="margin:24px 0"><a href="${esc(url)}" style="background:#1d4ed8;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Choisir un nouveau mot de passe</a></p>
      <p style="font-size:13px;color:#6b7280">Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail — votre mot de passe reste inchangé.</p>`),
    };
  }
  return {
    subject: 'Reset your Yobou password',
    text: `Hi ${name},\n\nUse this link to choose a new password (valid ${minutes} minutes):\n${url}\n\nIf you didn't ask for this, ignore this email — your password stays the same.`,
    html: layout('Reset your password', `<p>Hi ${esc(name)},</p>
      <p>Click the button to choose a new password. The link is valid for ${minutes} minutes and works once.</p>
      <p style="margin:24px 0"><a href="${esc(url)}" style="background:#1d4ed8;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
      <p style="font-size:13px;color:#6b7280">If you didn't ask for this, ignore this email — your password stays the same.</p>`),
  };
}

function orderConfirmationEmail({ name, order, url, language }) {
  const en = isEn(language);
  const t = en
    ? { item: 'Item', subtotal: 'Subtotal', delivery: 'Delivery', toConfirm: 'To be confirmed', total: 'Total',
        subject: (short) => `Order ${short} confirmed`,
        thanks: (short) => `Thanks for your order ${short}`,
        received: "we've received your order.",
        cod: 'You will pay the courier on delivery.', paid: 'Payment received.',
        track: 'Track your order',
        text: (short, total, cod) => `Hi ${name},\n\nThanks for your order ${short} — total ${total} (${cod ? 'pay on delivery' : 'paid'}). Delivery fee to be confirmed.\nTrack it here: ${url}` }
    : { item: 'Article', subtotal: 'Sous-total', delivery: 'Livraison', toConfirm: 'À confirmer', total: 'Total',
        subject: (short) => `Commande ${short} confirmée`,
        thanks: (short) => `Merci pour votre commande ${short}`,
        received: 'nous avons bien reçu votre commande.',
        cod: 'Vous paierez le livreur à la livraison.', paid: 'Paiement reçu.',
        track: 'Suivre votre commande',
        text: (short, total, cod) => `Bonjour ${name},\n\nMerci pour votre commande ${short} — total ${total} (${cod ? 'paiement à la livraison' : 'payée'}). Frais de livraison à confirmer.\nSuivez-la ici : ${url}` };
  const short = `#${order.id.slice(-6).toUpperCase()}`;
  const rows = order.items.map((i) => `<tr><td style="padding:6px 0">${esc(i.product?.name || t.item)} × ${i.quantity}</td>
    <td align="right">${money(i.priceCents * i.quantity)}</td></tr>`).join('');
  const lines = [
    [t.subtotal, money(order.subtotalCents)],
    ...(order.discountCents ? [[`Promo ${order.couponCode}`, `−${money(order.discountCents)}`]] : []),
    // shippingCents 0 = fee still to be confirmed, never "free".
    [t.delivery, order.shippingCents ? money(order.shippingCents) : t.toConfirm],
  ];
  return {
    subject: t.subject(short),
    text: t.text(short, money(order.totalCents), order.paymentMethod === 'COD'),
    html: layout(t.thanks(short), `<p>${en ? 'Hi' : 'Bonjour'} ${esc(name)}, ${t.received}</p>
      <table width="100%" style="font-size:14px;border-collapse:collapse">${rows}
      ${lines.map(([k, v]) => `<tr><td style="padding:4px 0;color:#6b7280">${esc(k)}</td><td align="right" style="color:#6b7280">${v}</td></tr>`).join('')}
      <tr><td style="padding:8px 0;font-weight:bold;border-top:1px solid #eef0f4">${t.total}</td>
      <td align="right" style="font-weight:bold;border-top:1px solid #eef0f4">${money(order.totalCents)}</td></tr></table>
      <p>${order.paymentMethod === 'COD' ? t.cod : t.paid}</p>
      <p style="margin:24px 0"><a href="${esc(url)}" style="background:#1d4ed8;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${t.track}</a></p>`),
  };
}

function verifyEmailEmail({ name, url, hours, language }) {
  if (!isEn(language)) {
    return {
      subject: 'Confirmez votre adresse e-mail Yobou',
      text: `Bonjour ${name},\n\nConfirmez votre adresse e-mail (lien valable ${hours} h, une seule utilisation) :\n${url}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`,
      html: layout('Confirmez votre adresse e-mail', `<p>Bonjour ${esc(name)},</p><p>Cliquez pour confirmer votre adresse e-mail. Lien valable ${hours} h, une seule utilisation.</p><p style="margin:24px 0"><a href="${esc(url)}" style="background:#1d4ed8;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Confirmer mon e-mail</a></p>`),
    };
  }
  return {
    subject: 'Confirm your Yobou email address',
    text: `Hi ${name},\n\nConfirm your email address (link valid ${hours}h, single use):\n${url}\n\nIf you didn't ask for this, ignore this email.`,
    html: layout('Confirm your email address', `<p>Hi ${esc(name)},</p><p>Click to confirm your email address. Link valid ${hours}h, single use.</p><p style="margin:24px 0"><a href="${esc(url)}" style="background:#1d4ed8;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Confirm my email</a></p>`),
  };
}

module.exports = { sendMail, outbox, resetPasswordEmail, orderConfirmationEmail, verifyEmailEmail };
