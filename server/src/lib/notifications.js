/**
 * Notification + SSE broadcast helper.
 *
 * This is the single chokepoint for "tell someone something happened."
 * Every server-side mutation that the user might care about — order
 * status changes, vendor decisions, broadcasts — funnels through
 * `notify()` which:
 *   1. Persists a Notification row for inbox display.
 *   2. Pushes it to every live SSE connection for that user.
 *
 * The in-memory `sseClients` map is authoritative for live delivery
 * because broadcast must not wait on a DB write. The SseConnection
 * table mirrors it for observability only.
 */
const { prisma } = require('../prisma');

// userId → Set<res>
const sseClients = new Map();

function registerClient(userId, res) {
  if (!sseClients.has(userId)) sseClients.set(userId, new Set());
  sseClients.get(userId).add(res);
  // Best-effort mirror to DB. Don't block the SSE handshake on it.
  prisma.sseConnection
    .create({ data: { userId, role: 'UNKNOWN' } })
    .catch(() => {});
}

function unregisterClient(userId, res) {
  const set = sseClients.get(userId);
  if (!set) return;
  set.delete(res);
  if (set.size === 0) sseClients.delete(userId);
}

function liveClientsFor(userId) {
  return sseClients.get(userId) || new Set();
}

function liveAdminClients() {
  const out = [];
  // We don't carry role on the in-memory map; filter by joining at write
  // time. Admin fan-out uses a separate registry (see below) — this helper
  // is here only for symmetry and future use.
  return out;
}

/**
 * Persistent admin connection registry — separate from sseClients so we
 * can fan out to every admin user without knowing their IDs up front.
 * Keyed by userId for the same fast lookup pattern.
 */
const adminClients = new Map();

// Catalog-broadcast registry — every authenticated client subscribes to
// this so we can fan out "the catalogue just changed" events (new
// product, category created, etc.) without writing an inbox row per user.
// SSE endpoint registers each connection into both sseClients (for
// per-user notifications) and catalogClients (for catalogue events).
const catalogClients = new Map();

function registerCatalog(userId, res) {
  if (!catalogClients.has(userId)) catalogClients.set(userId, new Set());
  catalogClients.get(userId).add(res);
}

function unregisterCatalog(userId, res) {
  const set = catalogClients.get(userId);
  if (!set) return;
  set.delete(res);
  if (set.size === 0) catalogClients.delete(userId);
}

function liveCatalogClients() {
  const out = [];
  for (const set of catalogClients.values()) for (const r of set) out.push(r);
  return out;
}

function registerAdmin(userId, res) {
  if (!adminClients.has(userId)) adminClients.set(userId, new Set());
  adminClients.get(userId).add(res);
}

function unregisterAdmin(userId, res) {
  const set = adminClients.get(userId);
  if (!set) return;
  set.delete(res);
  if (set.size === 0) adminClients.delete(userId);
}

function liveAdmins() {
  const out = [];
  for (const set of adminClients.values()) for (const r of set) out.push(r);
  return out;
}

/**
 * Push a "catalog changed" frame to every connected client. The event
 * is sent with `event: catalog` so client-side listeners can branch
 * cleanly without parsing the inbox payload. No DB writes — the client
 * decides whether to refetch based on the frame.
 */
function pushCatalog(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of liveCatalogClients()) {
    try { res.write(payload); } catch { /* drop */ }
  }
}

/**
 * Public alias for code that doesn't need to know the channel name.
 * Currently a thin wrapper around pushCatalog so existing call sites
 * keep their meaning ("a public broadcast, not a personal inbox push").
 */
function pushPublic(event, data) {
  pushCatalog(event, data);
}


/**
 * --- Language-aware notification text -------------------------------------
 * Call sites author the English title/body (the historical default).
 * At delivery time we render French for every recipient whose
 * user.language is not English — French is the default/fallback
 * language of the product (device fr/en, French fallback), so a
 * missing/unknown language also renders French. English users keep
 * the authored English text unchanged.
 *
 * Translation is a template catalogue keyed on the exact authored
 * strings plus patterns for the interpolated ones (order numbers,
 * amounts, names). Free-form authored content (admin broadcasts,
 * customer comments, admin notes) has no template and passes through
 * unchanged — we never machine-translate user content. Callers may
 * also pass explicit `i18n: { fr: {title, body}, en: {title, body} }`
 * which always wins over the catalogue.
 */
function resolveLanguage(language) {
  return typeof language === 'string' && language.toLowerCase().startsWith('en') ? 'en' : 'fr';
}

const FR_EXACT = {
  'New order received': 'Nouvelle commande reçue',
  'Order cancelled': 'Commande annulée',
  'Your order is on its way': 'Votre commande est en route',
  'Order delivered': 'Commande livrée',
  'Payment confirmed': 'Paiement confirmé',
  'Order being prepared': 'Commande en préparation',
  'Order shipped': 'Commande expédiée',
  'Cash handed in': 'Espèces remises',
  'New delivery assigned': 'Nouvelle livraison assignée',
  'Out for delivery': 'En cours de livraison',
  'Delivery attempt failed': 'Échec de la tentative de livraison',
  'Payout requested': 'Retrait demandé',
  'Commission rate updated': 'Taux de commission mis à jour',
  'Payout sent': 'Retrait envoyé',
  'Payout rejected': 'Retrait rejeté',
  'Refund requested': 'Remboursement demandé',
  'New partner application': 'Nouvelle demande partenaire',
  'Refund approved': 'Remboursement approuvé',
  'Refund request rejected': 'Demande de remboursement rejetée',
  'Your vendor account is approved': 'Votre compte vendeur est approuvé',
  'Your vendor application was rejected': 'Votre demande de compte vendeur a été rejetée',
  'Your vendor account is suspended': 'Votre compte vendeur est suspendu',
  'Your vendor account status changed': 'Le statut de votre compte vendeur a changé',
  'Open the change queue to approve or reject.': 'Ouvrez la file des modifications pour approuver ou rejeter.',
  'Open Promotions to see the details.': 'Ouvrez Promotions pour voir les détails.',
};

const FR_STATUS = {
  PLACED: 'passée', PAID: 'payée', PROCESSING: 'en préparation',
  SHIPPED: 'expédiée', DELIVERED: 'livrée', CANCELLED: 'annulée',
  REFUNDED: 'remboursée', APPROVED: 'approuvé', REJECTED: 'rejeté',
  SUSPENDED: 'suspendu', PENDING: 'en attente',
};
const frStatus = (v) => FR_STATUS[v] || v;
const frProductName = (v) => ({ 'your product': 'votre produit', 'a product': 'un produit', 'a new product': 'un nouveau produit' }[v] || v);
const frVendorName = (v) => (v === 'A vendor' ? 'Un vendeur' : v);

const FR_PATTERNS = [
  [/^Order (#\S+) placed \((.+) total\)\.$/, (m) => `Commande ${m[1]} passée (total : ${m[2]}).`],
  [/^Order (#\S+) was cancelled\. Reason: ([\s\S]*)$/, (m) => `Commande ${m[1]} annulée. Motif : ${m[2]}`],
  [/^Order (#\S+) has been delivered\.$/, (m) => `La commande ${m[1]} a été livrée.`],
  [/^Order (#\S+) payment confirmed\.$/, (m) => `Paiement de la commande ${m[1]} confirmé.`],
  [/^Order (#\S+) is being prepared\.$/, (m) => `La commande ${m[1]} est en préparation.`],
  [/^Order (#\S+) has shipped\.$/, (m) => `La commande ${m[1]} a été expédiée.`],
  [/^Order (#\S+) was cancelled\.$/, (m) => `La commande ${m[1]} a été annulée.`],
  [/^Order (#\S+) status: (\S+)$/, (m) => `Commande ${m[1]} : statut ${frStatus(m[2])}`],
  [/^Order (#\S+): ([\d\s\u00a0\u202f.,]+\s?(?:FCFA|F CFA))\.$/, (m) => `Commande ${m[1]} : ${m[2]}.`],
  [/^([\s\S]+) applied to sell on Yobou\.$/, (m) => `${m[1]} souhaite vendre sur Yobou.`],
  [/^Order status: (\S+)$/, (m) => `Statut de la commande : ${frStatus(m[1])}`],
  [/^Order (#\S+) was rated\.$/, (m) => `La commande ${m[1]} a été notée.`],
  [/^Order (#\S+) → ([\s\S]*)$/, (m) => `Commande ${m[1]} → ${m[2]}`],
  [/^Order (#\S+) is on its way with courier ([\s\S]+)\.$/, (m) => `La commande ${m[1]} est en route avec le livreur ${m[2]}.`],
  [/^Order (#\S+): ([\s\S]+)\. We'll try again soon\.$/, (m) => `Commande ${m[1]} : ${m[2]}. Nous réessaierons bientôt.`],
  [/^Tracking via ([^:]+): ([\s\S]+)$/, (m) => `Suivi via ${m[1]} : ${m[2]}`],
  [/^You got (\d+)★$/, (m) => `Vous avez reçu ${m[1]}★`],
  [/^Your delivery code: (\S+)$/, (m) => `Votre code de livraison : ${m[1]}`],
  [/^Give this code to the courier when your order (#\S+) arrives\.$/, (m) => `Donnez ce code au livreur à l'arrivée de votre commande ${m[1]}.`],
  [/^Yobou received (.+) from you for (\d+) delivery\(ies\)\.$/, (m) => `Yobou a reçu ${m[1]} de votre part pour ${m[2]} livraison(s).`],
  [/^(.+) requested (.+) via ([\s\S]+)\.$/, (m) => `${m[1]} a demandé ${m[2]} via ${m[3]}.`],
  [/^Your Yobou commission is now ([\d.]+)% on new deliveries\.$/, (m) => `Votre commission Yobou est maintenant de ${m[1]} % sur les nouvelles livraisons.`],
  [/^(.+) was sent \(ref ([\s\S]+)\)\.$/, (m) => `${m[1]} a été envoyé (réf. ${m[2]}).`],
  [/^(.+) returned to your balance: ([\s\S]*)$/, (m) => `${m[1]} a été reversé sur votre solde : ${m[2]}`],
  [/^Your refund of (.+) has been processed\.$/, (m) => `Votre remboursement de ${m[1]} a été traité.`],
  [/^Your refund request was rejected\. Reason: ([\s\S]*)$/, (m) => `Votre demande de remboursement a été rejetée. Motif : ${m[1]}`],
  [/^Your account status is now (\S+)\.$/, (m) => `Le statut de votre compte est maintenant : ${frStatus(m[1])}.`],
  [/^Product change approved: ([\s\S]+)$/, (m) => `Modification de produit approuvée : ${frProductName(m[1])}`],
  [/^Product change rejected: ([\s\S]+)$/, (m) => `Modification de produit rejetée : ${frProductName(m[1])}`],
  [/^Your (create|update|delete) request was approved(?:\. Note: ([\s\S]+)|\.)$/,
    (m) => `Votre demande de ${{ create: 'création', update: 'modification', delete: 'suppression' }[m[1]]} a été approuvée${m[2] ? `. Note : ${m[2]}` : '.'}`],
  [/^Reason: ([\s\S]*)$/, (m) => `Motif : ${m[1]}`],
  [/^Your banner “([\s\S]+)” was approved$/, (m) => `Votre bannière « ${m[1]} » a été approuvée`],
  [/^Your banner “([\s\S]+)” was not approved$/, (m) => `Votre bannière « ${m[1]} » n'a pas été approuvée`],
  [/^It will show on the ([\s\S]+) page during its dates\.$/, (m) => `Elle s'affichera sur la page ${m[1]} pendant ses dates.`],
  [/^([\s\S]+) requested a banner: ([\s\S]+)$/, (m) => `${m[1]} a demandé une bannière : ${m[2]}`],
  [/^For the ([\s\S]+) page\. Review it in Campaigns\.$/, (m) => `Pour la page ${m[1]}. À examiner dans Campagnes.`],
  [/^Heads up: ([\s\S]+) is live$/, (m) => `Bonne nouvelle : ${m[1]} est en ligne`],
  [/^([\s\S]+) submitted a new product: ([\s\S]+)$/, (m) => `${frVendorName(m[1])} a soumis un nouveau produit : ${frProductName(m[2])}`],
  [/^([\s\S]+) proposed an edit: ([\s\S]+)$/, (m) => `${frVendorName(m[1])} a proposé une modification : ${frProductName(m[2])}`],
  [/^([\s\S]+) requested a removal: ([\s\S]+)$/, (m) => `${frVendorName(m[1])} a demandé une suppression : ${frProductName(m[2])}`],
  [/^New product: ([\s\S]+)$/, (m) => `Nouveau produit : ${m[1]}`],
  [/^Product updated: ([\s\S]+)$/, (m) => `Produit mis à jour : ${m[1]}`],
  [/^Product removed: ([\s\S]+)$/, (m) => `Produit supprimé : ${m[1]}`],
  [/^Catalog changed: (create|update|delete) on "([\s\S]+)"\.$/,
    (m) => `Catalogue modifié : ${{ create: 'création', update: 'modification', delete: 'suppression' }[m[1]]} de « ${m[2]} ».`],
];

function translateToFrench(text) {
  if (typeof text !== 'string' || !text) return text;
  if (FR_EXACT[text]) return FR_EXACT[text];
  for (const [re, render] of FR_PATTERNS) {
    const m = text.match(re);
    if (m) return render(m);
  }
  return text;
}

/** Render a notification payload in the recipient's language. */
function localizeNotification(payload, language) {
  const lang = resolveLanguage(language);
  const explicit = payload && payload.i18n && payload.i18n[lang];
  if (explicit) {
    return { title: explicit.title ?? payload.title, body: explicit.body ?? payload.body ?? '' };
  }
  if (lang === 'en') return { title: payload.title, body: payload.body || '' };
  return { title: translateToFrench(payload.title), body: translateToFrench(payload.body || '') };
}

/**
 * Notify a single user.
 *
 * Returns the created Notification row (without the SSE push side-effect).
 *
 * @param {string} userId
 * @param {object} payload
 * @param {string} payload.kind       — see Notification.kind enum comment
 * @param {string} payload.title
 * @param {string} payload.body
 * @param {string} [payload.link]
 * @param {object} [payload.meta]     — JSON-serialized into Notification.meta
 */
async function notify(userId, payload, client) {
  const { kind, link, meta } = payload || {};
  if (!userId || !kind || !(payload.title || payload.i18n)) return null;
  const db = client || prisma;
  // Language + push preferences in one read, before persisting, so the
  // stored inbox row itself is in the recipient's language.
  const prefs = await db.user
    .findUnique({
      where: { id: userId },
      select: { language: true, notifyOrderUpdates: true, notifyShipping: true, notifyPromotions: true },
    })
    .catch(() => null);
  const { title, body } = localizeNotification(payload, prefs && prefs.language);
  const row = await db.notification.create({
    data: {
      userId,
      kind,
      title,
      body: body || '',
      link: link || null,
      meta: meta ? JSON.stringify(meta) : null,
    },
  });
  // Skip push if user opted out of this kind (best-effort).
  if (prefs && shouldSuppress(prefs, kind)) return row;

  pushToUser(userId, row);
  return row;
}

function shouldSuppress(prefs, kind) {
  if (kind === 'order_placed' || kind === 'order_status' || kind === 'order_cancelled' || kind === 'tracking_updated') {
    return prefs.notifyOrderUpdates === false;
  }
  if (kind === 'admin_broadcast') {
    return prefs.notifyPromotions === false;
  }
  // Approval/rejection kinds are critical — never suppress.
  return false;
}

/**
 * Push a persisted notification row to all live SSE connections for a
 * user. We send the full row payload so the client doesn't need to refetch.
 */
function pushToUser(userId, row) {
  const payload = `event: notification\ndata: ${JSON.stringify(row)}\n\n`;
  for (const res of liveClientsFor(userId)) {
    try { res.write(payload); } catch { /* drop */ }
  }
}

/**
 * Fan-out to every connected admin.
 */
function pushToAdmins(row) {
  const payload = `event: notification\ndata: ${JSON.stringify(row)}\n\n`;
  for (const res of liveAdmins()) {
    try { res.write(payload); } catch { /* drop */ }
  }
}

/**
 * Live-only SSE frame under a custom event name (no inbox row). Used for
 * high-frequency signals like courier GPS positions (`event: courier`).
 * Pass userId = null to target every connected admin instead.
 */
function pushEvent(userId, event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const targets = userId ? liveClientsFor(userId) : liveAdmins();
  for (const res of targets) {
    try { res.write(payload); } catch { /* drop */ }
  }
}

/**
 * Notify every relevant party for an order change.
 *
 * Audience:
 *   - The customer (order.userId)
 *   - Every distinct vendor whose product appears in the order
 *   - Every connected admin
 *
 * `tx` is optional — when provided, all reads and inserts run on that
 * transaction's client so we share a single connection with the caller's
 * $transaction. Without it, the prisma client may pick a fresh connection
 * from the pool whose snapshot is stale relative to the caller's recent
 * commits, causing "Foreign key constraint violated" even when the parent
 * row exists.
 */
async function notifyOrderAudience(order, payload, tx) {
  const db = tx || prisma;
  const { kind, title, body, link, meta } = payload;
  // Customer
  await notify(order.userId, { kind, title, body, link, meta }, db);

  // Vendors — prefer in-hand vendor data.
  const itemProductIds = (order.items || []).map((i) => i.productId).filter(Boolean);
  if (itemProductIds.length > 0) {
    let products;
    const withVendor = (order.items || []).filter((i) => i.product && i.product.vendor);
    if (withVendor.length > 0) {
      products = withVendor.map((i) => ({ vendor: i.product.vendor }));
    } else {
      products = await db.product.findMany({
        where: { id: { in: itemProductIds } },
        select: { vendorId: true, vendor: { select: { userId: true } } },
      });
    }
    const seenVendors = new Set();
    for (const p of products) {
      if (!p.vendor || seenVendors.has(p.vendor.userId)) continue;
      seenVendors.add(p.vendor.userId);
      await notify(p.vendor.userId, {
        kind, title, body, link: link || '/vendor/orders', meta,
      }, db);
    }
  }

  // Admins — broadcast to live admin connections AND write a Notification
  // row for each admin (so offline admins see it in their inbox when
  // they come back).
  const admins = await db.user.findMany({
    where: { role: 'ADMIN' },
    select: { id: true },
  });
  for (const a of admins) {
    await notify(a.id, { kind: 'admin_broadcast', title, body, link, meta, i18n: payload.i18n }, db);
  }
}

/**
 * Append an entry to the admin audit log. Used by every admin-gated route.
 */
async function audit(actorId, { action, entityType, entityId, meta }) {
  await prisma.adminAuditLog.create({
    data: {
      actorId,
      action,
      entityType,
      entityId: entityId || null,
      meta: meta ? JSON.stringify(meta) : null,
    },
  });
}

/**
 * Notify every admin that a vendor has submitted a new ProductChange for
 * approval. The vendor's submission would otherwise sit in the queue with
 * no inbox signal — admins only saw the static badge in the sidebar. This
 * fan-out is what makes the bell ring and gives the admin a one-click
 * deep link to the pre-filtered pending list.
 *
 * Each admin gets a Notification row (so offline admins see it on next
 * login) AND a live SSE push (so online admins see the badge increment
 * without a refresh). The link targets `/changes?status=PENDING` so
 * clicking the bell lands the admin on the approval page directly.
 *
 * Should not be called when the change was created by an admin directly
 * (admin-initiated changes don't need an admin-side inbox ping).
 *
 * @param {object} opts
 * @param {string} opts.changeId       the ProductChange.id
 * @param {string} opts.vendorId       the vendor that submitted
 * @param {'CREATE'|'UPDATE'|'DELETE'} opts.action
 * @param {string|null} opts.productId  null for CREATE since the product
 *                                       doesn't exist yet
 * @param {string|null} opts.productName display name for the title
 * @param {object} [opts.tx]            optional Prisma transaction client
 */
async function notifyAdminsProductChangeSubmitted({
  changeId, vendorId, action, productId, productName, tx,
}) {
  const db = tx || prisma;
  const vendorRow = await db.vendor.findUnique({
    where: { id: vendorId },
    select: { businessName: true },
  });
  const name = productName || (action === 'DELETE' ? 'a product' : 'a new product');
  const actionLabel = action === 'CREATE' ? 'submitted a new product'
                    : action === 'UPDATE' ? 'proposed an edit'
                    : 'requested a removal';
  const admins = await db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
  for (const a of admins) {
    await notify(a.id, {
      kind: 'product_change_submitted',
      title: `${vendorRow?.businessName || 'A vendor'} ${actionLabel}: ${name}`,
      body: 'Open the change queue to approve or reject.',
      link: '/changes?status=PENDING',
      meta: { changeId, vendorId, action, productId: productId || null },
    }, db);
  }
}

/**
 * Fan-out a product change to admins (inbox row) + every connected client
 * (catalog event). No customer inbox row is written — that would clutter
 * every shopper's inbox with every CRUD. Customers see the event by
 * reacting to the SSE `event: catalog` channel and re-fetching their
 * product list pages.
 *
 * @param {object}   opts
 * @param {'create'|'update'|'delete'} opts.action
 * @param {object}   opts.product   the product row (or what remains of it after a delete)
 * @param {string}   [opts.title]   override default title
 * @param {string}   [opts.body]    override default body
 * @param {string}   [opts.link]    override default link
 * @param {object}   [opts.tx]      optional Prisma transaction client
 */
async function notifyProductChange({ action, product, title, body, link, tx }) {
  const db = tx || prisma;
  const kind = action === 'create' ? 'product_created'
             : action === 'update' ? 'product_updated'
             : action === 'delete' ? 'product_deleted' : null;
  if (!kind || !product) return;

  const meta = { productId: product.id, productName: product.name, category: product.category };
  const defaultTitle = action === 'create' ? `New product: ${product.name}`
                     : action === 'update' ? `Product updated: ${product.name}`
                     : `Product removed: ${product.name}`;
  const defaultLink = action === 'delete' ? '/products' : `/products/${product.id}`;
  const t = title || defaultTitle;
  const b = body || `Catalog changed: ${action} on "${product.name}".`;
  const l = link || defaultLink;

  pushProductFrame(kind, product);

  // 2. Inbox rows for admins (so the bell increments and they can audit).
  const admins = await db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
  for (const a of admins) {
    await notify(a.id, { kind, title: t, body: b, link: l, meta }, db);
  }

  // 3. Vendor owner — only when the product belongs to a vendor (i.e.
  //    the change was approved from a vendor's submission). Admins
  //    writing a Yobou-Direct product have no vendor to ping.
  if (product.vendor?.userId) {
    await notify(product.vendor.userId, { kind, title: t, body: b, link: l, meta }, db);
  }
}

/**
 * Tell every open app that a product changed, without writing inbox rows.
 * Used directly for frequent, low-interest changes (stock).
 */
function pushProductFrame(kind, product) {
  // 1. Catalog event to every connected client (customer + admin + partner).
  //    No DB row, just an SSE frame. The placement flags are included
  //    so client pages can filter the event without refetching the
  //    full list — a product_created with showOnHome=false shouldn't
  //    trigger a Home-page refetch.
  const catalogPayload = {
    action: { product_created: 'create', product_updated: 'update', product_deleted: 'delete' }[kind],
    productId: product.id,
    productName: product.name,
    category: product.category,
    vendorId: product.vendorId || null,
    status: product.status || null,
    priceCents: product.priceCents != null ? product.priceCents : null,
    productKind: product.productKind || 'STANDARD',
    audience: product.audience || '',
    gender: product.gender || '',
    imageUrls: typeof product.imageUrls === 'string'
      ? safeParseJson(product.imageUrls) || []
      : (product.imageUrls || []),
    stock: product.stock != null ? product.stock : null,
    // Placement flags. Defaults match the Product schema defaults so
    // an older product row that somehow lacks the column (shouldn't
    // happen post-migration, but defensive) still produces a coherent
    // event frame.
    showOnHome:       product.showOnHome       != null ? product.showOnHome       : true,
    showOnDeals:      product.showOnDeals      != null ? product.showOnDeals      : true,
    showOnFlashDeals: product.showOnFlashDeals != null ? product.showOnFlashDeals : false,
    showOnSearch:     product.showOnSearch     != null ? product.showOnSearch     : true,
    showOnRecentDeals: product.showOnRecentDeals != null ? product.showOnRecentDeals : false,
    showOnNewArrivals: product.showOnNewArrivals != null ? product.showOnNewArrivals : true,
  };
  // Every visitor receives this channel. A draft or hidden product is only
  // a reason to refresh — its name and price are not public yet.
  if (product.status && product.status !== 'LIVE') {
    pushCatalog('catalog', { event: kind, action: catalogPayload.action, productId: product.id, category: product.category, status: product.status });
    return;
  }
  pushCatalog('catalog', { event: kind, ...catalogPayload });

  // 1b. When the product carries a variant list, also fire a dedicated
  //     catalog frame so list pages subscribed via the variants-specific
  //     SSE channel can refetch without parsing the catalogue payload.
  //     No inbox row — same as the main catalog event.
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    pushCatalog('catalog', {
      event: 'product_variants_changed',
      productId: product.id,
      variants: product.variants.map((v) => ({
        id: v.id, color: v.color, size: v.size,
        material: v.material || '', quality: v.quality || '',
        priceCents: v.priceCents ?? null, active: v.active !== false,
        sku: v.sku || null, stock: v.stock,
      })),
    });
  }
}

/**
 * After an order or a cancellation: products that just sold out, or came
 * back, refresh on every open app. Other stock movements are not pushed —
 * one frame per sale would make every connected phone refetch its pages.
 */
async function pushAvailability(items, direction) {
  const qty = new Map();
  for (const i of items || []) qty.set(i.productId, (qty.get(i.productId) || 0) + i.quantity);
  if (qty.size === 0) return;
  const rows = await prisma.product.findMany({ where: { id: { in: [...qty.keys()] } } });
  for (const p of rows) {
    const flipped = direction === 'sold' ? p.stock === 0 : p.stock > 0 && p.stock - qty.get(p.id) <= 0;
    if (flipped) pushProductFrame('product_updated', p);
  }
}

function safeParseJson(s) {
  try { return JSON.parse(s); } catch { return null; }
}

/**
 * Notify every connected client that a product's reviews changed.
 * Reviews are not in the inbox — they're a derived, public count, and
 * the PDP refetches on its own. The SSE frame just nudges any other
 * open surface (a list page, a related-products rail, a cart-side
 * "X% of buyers liked this" badge, if we add one) to refetch.
 *
 * No DB writes.
 */
function notifyReviewChange({ productId, action }) {
  if (!productId) return;
  pushCatalog('catalog', { event: 'reviews_changed', productId, action });
}

/**
 * Notify many users in one call. Used by /api/admin/broadcast.
 *
 * Returns { created: number, suppressed: number } so the caller can
 * surface fan-out totals in the audit log and the response.
 */
async function notifyMany(userIds, payload) {
  if (!Array.isArray(userIds) || userIds.length === 0) {
    return { created: 0, suppressed: 0 };
  }
  // Persist all rows in a single createMany call, each rendered in
  // the recipient's language (French by default).
  const recipients = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, language: true },
  }).catch(() => []);
  const languageById = new Map(recipients.map((u) => [u.id, u.language]));
  const data = userIds.map((userId) => {
    const { title, body } = localizeNotification(payload, languageById.get(userId));
    return {
      userId,
      kind: payload.kind,
      title,
      body: body || '',
      link: payload.link || null,
      meta: payload.meta ? JSON.stringify(payload.meta) : null,
    };
  });
  const result = await prisma.notification.createMany({ data });
  // Best-effort live push to the last few recipients so a fresh SSE
  // connection immediately sees the notification. We re-read the most
  // recent rows for each user to send a real Notification payload
  // (with the auto-generated id and createdAt).
  // For broadcasts with very large audiences this would be expensive;
  // we cap the live push to the first 50 users.
  const recipientsForPush = userIds.slice(0, 50);
  const recent = await prisma.notification.findMany({
    where: { userId: { in: recipientsForPush } },
    orderBy: { createdAt: 'desc' },
    take: recipientsForPush.length,
  });
  for (const row of recent) {
    pushToUser(row.userId, row);
  }
  return { created: result.count };
}

module.exports = {
  registerClient,
  unregisterClient,
  registerAdmin,
  unregisterAdmin,
  registerCatalog,
  unregisterCatalog,
  liveClientsFor,
  liveAdmins,
  notify,
  notifyMany,
  pushToUser,
  pushToAdmins,
  pushEvent,
  pushCatalog,
  pushPublic,
  pushProductFrame,
  pushAvailability,
  notifyOrderAudience,
  notifyProductChange,
  notifyAdminsProductChangeSubmitted,
  notifyReviewChange,
  localizeNotification,
  resolveLanguage,
  audit,
};