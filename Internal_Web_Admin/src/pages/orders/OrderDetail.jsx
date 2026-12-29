// Admin order detail — single source of truth for managing an order.
//
// Sections:
//   - Summary card (order id, placed at, total, payment method, status pill)
//   - Items list (image, name, vendor, qty, line total)
//   - Customer + shipping address (snapshot)
//   - Tracking editor (carrier select + tracking number + ETA)
//   - Timeline (TimelineEvent rows with actor + note)
//   - Cancel modal (admin only, reason required, restores stock by default)
//   - Ship modal (tracking + carrier + ETA)
//   - Refund button → existing /api/refunds flow
//
// URL: /orders/:id/track  (was referenced in Orders.jsx but never registered).
import StatusBadge, { statusLabel } from '../../components/StatusBadge';
import { paymentMethodLabel, roleLabel } from '../../lib/labels';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import { productImage } from '../../lib/productImage';
import LiveTracking from '../../components/LiveTracking';
import { t as translate, getLocale } from '../../i18n/core';
import { formatPrice } from '../../lib/format';

const CARRIERS = ['DHL', 'FedEx', 'UPS', 'USPS', 'YobouDirect', 'Other'];

const TIMELINE_ICON = {
  PLACED: 'receipt_long',
  PAID: 'payments',
  PROCESSING: 'inventory_2',
  SHIPPED: 'local_shipping',
  DELIVERED: 'task_alt',
  CANCELLED: 'block',
  REFUNDED: 'currency_exchange',
};

function fmtMoney(cents) { return formatPrice(Number(cents) || 0, 'XOF'); }
function fmtDate(iso) { if (!iso) return '—'; return new Date(iso).toLocaleString(getLocale()); }

export default function OrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const res = await api(`/api/admin/orders/${id}`);
      setOrder(res.order);
    } catch (e) {
      setError(translate(e?.data?.error === 'NOT_FOUND' ? 'Order not found.' : 'Could not load order.'));
    } finally {
      setBusy(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (busy && !order) {
    return (
      <div className="text-center py-12 text-on-surface-variant">
        <Icon name="progress_activity" className="text-[32px] animate-spin" />
      </div>
    );
  }

  if (error && !order) {
    return (
      <div className="card p-6 bg-error/10 text-error">
        {error}
        <button onClick={() => navigate('/orders')} className="ml-3 text-primary font-semibold inline-flex items-center min-h-[44px] px-2">{translate("Back to orders")}</button>
      </div>
    );
  }

  if (!order) return null;

  const canCancel = !['DELIVERED', 'CANCELLED', 'REFUNDED'].includes(order.status);
  const canShip = ['PAID', 'PROCESSING'].includes(order.status);
  const canRefund = order.status === 'DELIVERED';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <div className="text-label-md text-on-surface-variant">
            <Link to="/orders" className="hover:underline">{translate("← All orders")}</Link>
          </div>
          <h1 className="text-headline-lg font-bold"> {translate("Order #")}{String(order.id || '').slice(-6).toUpperCase()}
          </h1>
          <div className="text-sm text-on-surface-variant">{translate("Placed")} {fmtDate(order.createdAt)}</div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={order.status} className="text-label-md px-3 py-1" />
          {canCancel && (
            <button onClick={() => setCancelOpen(true)} className="btn-secondary text-error">
              <Icon name="block" className="text-[18px]" /> {translate("Cancel order")} </button>
          )}
          {canShip && (
            <button onClick={() => setShipOpen(true)} className="btn-primary">
              <Icon name="local_shipping" className="text-[18px]" /> {translate("Mark shipped")} </button>
          )}
          {canRefund && (
            <Link to="/refunds" className="btn-secondary">
              <Icon name="undo" className="text-[18px]" /> {translate("View refunds")} </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="card p-3 bg-error/10 text-error text-sm">{error}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main column */}
        <div className="lg:col-span-2 space-y-5">
          {/* Items */}
          <section className="card p-5">
            <h2 className="font-bold text-lg mb-3">{translate("Items")}</h2>
            <div className="divide-y divide-outline-variant/20">
              {(order.items || []).map((it) => (
                <div key={it.id} className="flex items-center gap-4 py-3">
                  <div className="w-16 h-16 rounded-md bg-surface-low overflow-hidden flex-shrink-0">
                    {it.product ? (
                      <img
                        src={productImage(it.product)}
                        alt=""
                        className="w-full h-full object-cover"
                        onError={(e) => { e.currentTarget.src = `${import.meta.env.BASE_URL}seed-images/placeholder.svg`; }}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-on-surface-variant">
                        <Icon name="image" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate">{it.product?.name || translate("Removed product")}</div>
                    <div className="text-sm text-on-surface-variant">
                      {it.product?.vendor?.businessName ? `${it.product.vendor.businessName} · ` : translate("Yobou Direct ·")}{translate("qty")} {it.quantity}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold">{fmtMoney(it.priceCents * it.quantity)}</div>
                    <div className="text-label-md text-on-surface-variant">{fmtMoney(it.priceCents)} {translate("ea")}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-outline-variant/30 mt-3 pt-3 flex justify-end gap-6 text-sm">
              <div className="text-on-surface-variant">{translate("Subtotal")}</div>
              {/* Older orders stored 0 — fall back to the line items. */}
              <div className="font-semibold">
                {fmtMoney(order.subtotalCents || (order.items || []).reduce((s, it) => s + (it.priceCents || 0) * (it.quantity || 0), 0))}
              </div>
            </div>
            {order.discountCents > 0 && (
              <div className="flex justify-end gap-6 text-sm">
                <div className="text-on-surface-variant">{translate("Promo")} {order.couponCode}</div>
                <div className="font-semibold text-tertiary">−{fmtMoney(order.discountCents)}</div>
              </div>
            )}
            <div className="flex justify-end gap-6 text-sm">
              <div className="text-on-surface-variant">{translate("Shipping")}</div>
              <div className="font-semibold">{fmtMoney(order.shippingCents)}</div>
            </div>
            <div className="flex justify-end gap-6 mt-2 text-base">
              <div className="font-bold">{translate("Total")}</div>
              <div className="font-bold">{fmtMoney(order.totalCents)}</div>
            </div>
          </section>

          {/* Last-mile courier */}
          <CourierSection order={order} onUpdated={load} />
          {order.delivery && <LiveTracking orderId={order.id} title={translate("Live courier tracking")} />}

          {/* Tracking */}
          <TrackingSection order={order} onUpdated={load} />

          {/* Timeline */}
          <section className="card p-5">
            <h2 className="font-bold text-lg mb-3">{translate("Timeline")}</h2>
            <ol className="relative">
              {order.timeline?.length ? order.timeline.map((ev, i) => (
                <li key={ev.id} className="relative flex gap-3 pb-4 last:pb-0">
                  {/* Connector line between events */}
                  {i < order.timeline.length - 1 && <span className="absolute left-[11px] top-6 bottom-0 w-0.5 bg-outline-variant/70" />}
                  <div className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                    i === order.timeline.length - 1 ? 'bg-primary text-white shadow-pop' : 'bg-primary/10 text-primary'
                  }`}
                  >
                    <Icon name={TIMELINE_ICON[ev.status] || 'radio_button_checked'} className="text-[14px]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap text-sm">
                      <StatusBadge status={ev.status} />
                      <span className="text-on-surface-variant">{fmtDate(ev.at)}</span>
                      {ev.actorRole && (
                        <span className="text-label-sm font-semibold text-on-surface-variant"> {translate("by")} {roleLabel(ev.actorRole)}
                        </span>
                      )}
                    </div>
                    {ev.note && <div className="text-sm text-on-surface mt-1">{ev.note}</div>}
                  </div>
                </li>
              )) : (
                <li className="text-on-surface-variant text-sm">{translate("No timeline events yet.")}</li>
              )}
            </ol>
          </section>
        </div>

        {/* Side column */}
        <div className="space-y-5">
          {/* Customer */}
          <section className="card p-5">
            <h2 className="font-bold text-lg mb-2">{translate("Customer")}</h2>
            <div className="font-medium">{order.user?.name || '—'}</div>
            <div className="text-sm text-on-surface-variant">{order.user?.email}</div>
          </section>

          {/* Shipping */}
          <section className="card p-5">
            <h2 className="font-bold text-lg mb-2">{translate("Shipping address")}</h2>
            {(order.snapshotLine1 || order.address) ? (
              <address className="not-italic text-sm space-y-0.5">
                {(order.snapshotName || order.address?.recipientName) && (
                  <div className="font-medium">{order.snapshotName || order.address.recipientName}</div>
                )}
                <div>{order.snapshotLine1 || order.address?.line1}</div>
                <div>
                  {order.snapshotCity || order.address?.city}, {order.snapshotState || order.address?.state} {order.snapshotPostal || order.address?.postal}
                </div>
              </address>
            ) : (
              <div className="text-sm text-on-surface-variant">{translate("No shipping address.")}</div>
            )}
          </section>

          {/* Payment */}
          <section className="card p-5">
            <h2 className="font-bold text-lg mb-2">{translate("Payment")}</h2>
            <div className="text-sm">{translate("Method:")} <span className="font-medium">{paymentMethodLabel(order.paymentMethod)}</span></div>
            <div className="text-sm"> {translate("Status:")}{' '}
              <span className="font-medium">
                {order.paymentTxnId ? translate("Paid") : order.paymentMethod === 'COD' ? translate("Due on delivery") : translate("Unpaid")}
              </span>
            </div>
            {order.paymentTxnId && (
              <div className="text-label-md text-on-surface-variant break-all">{translate("Txn")} {order.paymentTxnId}</div>
            )}
          </section>
        </div>
      </div>

      {/* Modals */}
      <CancelModal
        open={cancelOpen}
        order={order}
        onClose={() => setCancelOpen(false)}
        onDone={() => { setCancelOpen(false); load(); }}
      />
      <ShipModal
        open={shipOpen}
        order={order}
        onClose={() => setShipOpen(false)}
        onDone={() => { setShipOpen(false); load(); }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Courier section — assign / re-assign a Yobou courier for last-mile
// delivery and show the job's progress (see /deliveries for the board).
// ---------------------------------------------------------------------------
const DELIVERY_LABEL = {
  ASSIGNED: 'Assigned — waiting for pickup',
  PICKED_UP: 'Out for delivery',
  DELIVERED: 'Delivered',
  FAILED: 'Delivery attempt failed',
};

function CourierSection({ order, onUpdated }) {
  const d = order.delivery;
  const [drivers, setDrivers] = useState([]);
  const [driverId, setDriverId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const finished = ['DELIVERED', 'CANCELLED', 'REFUNDED'].includes(order.status);
  const dispatchable = ['PAID', 'PROCESSING'].includes(order.status)
    || (order.status === 'PLACED' && order.paymentMethod === 'COD');
  const canAssign = !finished && (d ? ['ASSIGNED', 'FAILED'].includes(d.status) : dispatchable);

  useEffect(() => {
    if (!canAssign) return;
    api('/api/admin/drivers')
      .then((r) => setDrivers((r.drivers || []).filter((x) => !x.disabledAt)))
      .catch(() => setDrivers([]));
  }, [canAssign]);

  async function assign() {
    if (!driverId) return;
    setBusy(true); setErr('');
    try {
      await api(`/api/admin/orders/${order.id}/assign-driver`, { method: 'POST', body: { driverId } });
      setDriverId('');
      onUpdated();
    } catch (e) {
      setErr(e?.data?.error === 'COURIER_CASH_LIMIT' ? translate('This courier would be carrying too much cash ({amount} now). Settle their cash first or pick another courier.', { amount: formatPrice(e.data.carryingCents, 'XOF') }) : translate('Could not assign courier.'));
    } finally {
      setBusy(false);
    }
  }

  if (!d && !canAssign) return null;

  return (
    <section className="card p-5">
      <h2 className="font-bold text-lg mb-3 flex items-center gap-2">
        <Icon name="two_wheeler" className="text-[22px] text-primary" /> {translate("Yobou courier")} </h2>
      {d && (
        <div className="text-sm space-y-1 mb-3">
          <div>{translate("Courier:")} <span className="font-medium">{d.driver?.name || translate("Unassigned")}</span>{d.driver?.phone ? ` · ${d.driver.phone}` : ''}</div>
          <div>{translate("Status:")} <span className="font-medium">{translate(DELIVERY_LABEL[d.status] || statusLabel(d.status))}</span>{d.attempts ? ` · ${translate('{count} failed attempt(s)', { count: d.attempts })}` : ''}</div>
          {d.failReason && <div className="text-error">{translate("Last failure:")} {d.failReason}</div>}
          {d.codAmountCents > 0 && (
            <div> {translate("Cash on delivery:")} <span className="font-medium">{fmtMoney(d.codAmountCents)}</span>
              {d.codCollectedCents != null && ` · ${translate('collected {amount}', { amount: fmtMoney(d.codCollectedCents) })}`}
            </div>
          )}
          {d.recipientName && <div>{translate("Received by:")} <span className="font-medium">{d.recipientName}</span></div>}
          {d.deliveredAt && <div>{translate("Delivered at:")} <span className="font-medium">{fmtDate(d.deliveredAt)}</span></div>}
        </div>
      )}
      {canAssign && (
        <div className="flex flex-wrap items-center gap-2">
          <select className="input max-w-xs" value={driverId} onChange={(e) => setDriverId(e.target.value)}>
            <option value="">{drivers.length ? translate("Choose a courier…") : translate("No active couriers — add one in Deliveries")}</option>
            {drivers.map((x) => (
              <option key={x.id} value={x.id}>{x.name} · {x.activeDeliveries} {translate("active")}</option>
            ))}
          </select>
          <button onClick={assign} disabled={!driverId || busy} className="btn-primary disabled:opacity-60">
            {d ? translate("Re-assign courier") : translate("Assign courier")}
          </button>
        </div>
      )}
      {err && <div className="text-error text-sm mt-2">{err}</div>}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Tracking section — inline editor for carrier/tracking/ETA, plus outbound link
// to the carrier's tracking page when a number is present.
// ---------------------------------------------------------------------------
function TrackingSection({ order, onUpdated }) {
  const [editing, setEditing] = useState(false);
  const [carrier, setCarrier] = useState(order.carrier || '');
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber || '');
  const [estimatedDelivery, setEstimatedDelivery] = useState(
    order.estimatedDelivery ? order.estimatedDelivery.slice(0, 10) : ''
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Re-sync when the order prop changes (e.g. after refetch).
  useEffect(() => {
    setCarrier(order.carrier || '');
    setTrackingNumber(order.trackingNumber || '');
    setEstimatedDelivery(order.estimatedDelivery ? order.estimatedDelivery.slice(0, 10) : '');
  }, [order.carrier, order.trackingNumber, order.estimatedDelivery]);

  async function save() {
    setBusy(true); setError('');
    try {
      await api(`/api/admin/orders/${order.id}`, {
        method: 'PATCH',
        body: {
          carrier: carrier || null,
          trackingNumber: trackingNumber || null,
          estimatedDelivery: estimatedDelivery || null,
        },
      });
      setEditing(false);
      onUpdated();
    } catch (e) {
      setError(translate(e?.data?.error === 'NO_CHANGES' ? 'Change something to save.' : 'Could not save tracking.'));
    } finally {
      setBusy(false);
    }
  }

  const carrierUrl = trackingUrl(carrier, trackingNumber);

  return (
    <section className="card p-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-bold text-lg">{translate("Tracking")}</h2>
        {!editing && (
          <button onClick={() => setEditing(true)} className="text-primary font-semibold text-sm inline-flex items-center min-h-[44px] px-2">{translate("Edit")}</button>
        )}
      </div>

      {editing ? (
        <div className="space-y-3">
          <div>
            <label className="block text-label-md text-on-surface-variant mb-1">{translate("Carrier")}</label>
            <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="input">
              <option value="">—</option>
              {CARRIERS.map((c) => <option key={c} value={c}>{c === 'Other' ? translate('Other') : c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-label-md text-on-surface-variant mb-1">{translate("Tracking number")}</label>
            <input value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} className="input" />
          </div>
          <div>
            <label className="block text-label-md text-on-surface-variant mb-1">{translate("Estimated delivery")}</label>
            <input
              type="date"
              value={estimatedDelivery}
              onChange={(e) => setEstimatedDelivery(e.target.value)}
              className="input"
            />
          </div>
          {error && <div className="text-sm text-error">{error}</div>}
          <div className="flex justify-end gap-2">
            <button onClick={() => setEditing(false)} className="btn-secondary">{translate("Cancel")}</button>
            <button onClick={save} disabled={busy} className="btn-primary disabled:opacity-50">
              {busy ? translate("Saving…") : translate("Save tracking")}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-1 text-sm">
          <div>{translate("Carrier:")} <span className="font-medium">{order.carrier === 'Other' ? translate('Other') : order.carrier || '—'}</span></div>
          <div> {translate("Tracking #:")}{' '}
            {order.trackingNumber ? (
              carrierUrl ? (
                <a href={carrierUrl} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
                  {order.trackingNumber} ↗
                </a>
              ) : (
                <span className="font-medium">{order.trackingNumber}</span>
              )
            ) : '—'}
          </div>
          <div>{translate("Shipped at:")} <span className="font-medium">{fmtDate(order.shippedAt)}</span></div>
          <div>{translate("ETA:")} <span className="font-medium">{fmtDate(order.estimatedDelivery)}</span></div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Cancel modal — admin-only, reason required, restores stock by default.
// ---------------------------------------------------------------------------
function CancelModal({ open, order, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [restoreStock, setRestoreStock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Reset state when reopened.
  useEffect(() => {
    if (open) { setReason(''); setRestoreStock(true); setError(''); }
  }, [open]);

  async function submit() {
    if (reason.trim().length < 3) {
      setError(translate("Reason must be at least 3 characters."));
      return;
    }
    setBusy(true); setError('');
    try {
      await api(`/api/orders/${order.id}/cancel`, {
        method: 'POST',
        body: { reason: reason.trim(), restoreStock },
      });
      onDone();
    } catch (e) {
      setError(translate(e?.data?.error === 'INVALID_INPUT' ? 'Reason must be 3-500 characters.' : 'Could not cancel order.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={translate("Cancel order")}
      footer={
        <>
          <button onClick={onClose} className="btn-secondary">{translate("Keep order")}</button>
          <button onClick={submit} disabled={busy} className="btn-primary bg-error hover:bg-error/90 disabled:opacity-50">
            {busy ? translate("Cancelling…") : translate("Cancel order")}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-on-surface-variant"> {translate("The customer and the vendor will both receive an in-app notification. This cannot be undone.")} </p>
        <div>
          <label className="block text-label-md text-on-surface-variant mb-1">{translate("Reason (visible to customer)")}</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            className="input"
            placeholder={translate("e.g. Out of stock; vendor unable to fulfill")}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={restoreStock}
            onChange={(e) => setRestoreStock(e.target.checked)}
            className="rounded"
          /> {translate("Restore product stock")} </label>
        {error && <div className="text-sm text-error">{error}</div>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Ship modal — sets tracking + carrier + ETA and flips status to SHIPPED.
// ---------------------------------------------------------------------------
function ShipModal({ open, order, onClose, onDone }) {
  const [carrier, setCarrier] = useState(order.carrier || 'YobouDirect');
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber || '');
  const [estimatedDelivery, setEstimatedDelivery] = useState(
    order.estimatedDelivery ? order.estimatedDelivery.slice(0, 10) : ''
  );
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setCarrier(order.carrier || 'YobouDirect');
      setTrackingNumber(order.trackingNumber || '');
      setEstimatedDelivery(order.estimatedDelivery ? order.estimatedDelivery.slice(0, 10) : '');
      setNote('');
      setError('');
    }
  }, [open, order]);

  async function submit() {
    if (trackingNumber.trim().length < 1) {
      setError(translate("Tracking number is required."));
      return;
    }
    setBusy(true); setError('');
    try {
      await api(`/api/orders/${order.id}/ship`, {
        method: 'POST',
        body: {
          carrier,
          trackingNumber: trackingNumber.trim(),
          estimatedDelivery: estimatedDelivery ? new Date(`${estimatedDelivery}T12:00:00`).toISOString() : undefined,
          note: note.trim() || undefined,
        },
      });
      onDone();
    } catch (e) {
      const code = e?.data?.error;
      setError(translate(
        code === 'INVALID_INPUT' ? 'Check the tracking fields.' :
        code === 'BAD_STATE' ? 'Order is not in a state that can be shipped.' :
        'Could not ship order.'
      ));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={translate("Mark order shipped")}
      footer={
        <>
          <button onClick={onClose} className="btn-secondary">{translate("Cancel")}</button>
          <button onClick={submit} disabled={busy} className="btn-primary disabled:opacity-50">
            {busy ? translate("Shipping…") : translate("Mark shipped")}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="block text-label-md text-on-surface-variant mb-1">{translate("Carrier")}</label>
          <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="input">
            {CARRIERS.map((c) => <option key={c} value={c}>{c === 'Other' ? translate('Other') : c}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-label-md text-on-surface-variant mb-1">{translate("Tracking number")}</label>
          <input value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} className="input" />
        </div>
        <div>
          <label className="block text-label-md text-on-surface-variant mb-1">{translate("Estimated delivery")}</label>
          <input type="date" value={estimatedDelivery} onChange={(e) => setEstimatedDelivery(e.target.value)} className="input" />
        </div>
        <div>
          <label className="block text-label-md text-on-surface-variant mb-1">{translate("Note (optional)")}</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} className="input" placeholder={translate("e.g. Left at front desk")} />
        </div>
        {error && <div className="text-sm text-error">{error}</div>}
      </div>
    </Modal>
  );
}

// Carrier → outbound tracking URL. Returns null if unknown / no number.
function trackingUrl(carrier, num) {
  if (!carrier || !num) return null;
  const n = encodeURIComponent(num);
  switch (carrier) {
    case 'DHL': return `https://www.dhl.com/en/express/tracking.html?AWB=${n}`;
    case 'FedEx': return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
    case 'UPS': return `https://www.ups.com/track?tracknum=${n}`;
    case 'USPS': return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`;
    default: return null;
  }
}