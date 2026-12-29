import StatusBadge, { statusLabel } from '../../components/StatusBadge';
import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../../api';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import LiveTracking from '../../components/LiveTracking';
import { useApi, RetryError } from '../../useApi.jsx';
import { formatPrice } from '../../lib/format';
import { trackingUrl } from '../../lib/carrierTracking';
import { productImage } from '../../lib/productImage';
import { toast } from '../../lib/toast';
import { limitMessage } from '../../lib/limitMessage';
import { t as translate, getLocale } from '../../i18n/core';

const STATUS_STYLES = {
  PLACED: 'bg-outline-variant/20 text-on-surface-variant',
  PAID: 'bg-primary/10 text-primary',
  PROCESSING: 'bg-secondary/20 text-secondary',
  SHIPPED: 'bg-tertiary-container/20 text-tertiary',
  DELIVERED: 'bg-tertiary/20 text-tertiary',
  CANCELLED: 'bg-error/10 text-error',
  REFUNDED: 'bg-error/10 text-error',
};

export default function OrderDetail() {
  const { id } = useParams();
  const currency = 'XOF'; // whole FCFA; ignore stale profile currency
  const { data, error, loading, refetch } = useApi(`/api/orders/${id}`);

  const [shipModal, setShipModal] = useState(false);
  const [carrier, setCarrier] = useState('DHL');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [eta, setEta] = useState('');
  const [note, setNote] = useState('');
  const [shipBusy, setShipBusy] = useState(false);

  const [cancelModal, setCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [restoreStock, setRestoreStock] = useState(true);
  const [cancelBusy, setCancelBusy] = useState(false);

  const [err, setErr] = useState('');
  const [deliverBusy, setDeliverBusy] = useState(false);

  const order = data?.order;

  if (error && !data) {
    return <RetryError message="Couldn't load order." onRetry={refetch} />;
  }
  if (loading && !data) {
    return <div className="p-8 text-center text-on-surface-variant">{translate("Loading order…")}</div>;
  }
  if (!order) return <RetryError message="Couldn't load order." onRetry={refetch} />;

  // Orders dispatched to a Yobou courier are shipped/delivered by the
  // courier app; the vendor just prepares the items for pickup.
  const courier = Boolean(order.delivery && order.delivery.status !== 'FAILED');
  const codPlaced = order.status === 'PLACED' && order.paymentMethod === 'COD';
  const canShip = !courier && (codPlaced || order.status === 'PAID' || order.status === 'PROCESSING');
  const canCancel = !courier && (codPlaced || order.status === 'PAID' || order.status === 'PROCESSING');
  const canDeliver = !courier && order.status === 'SHIPPED';

  async function submitShip() {
    if (shipBusy) return;
    if (!carrier || !trackingNumber) {
      setErr(translate("Carrier and tracking number are required."));
      return;
    }
    setShipBusy(true);
    setErr('');
    try {
      await api(`/api/orders/vendor/${id}/ship`, {
        method: 'POST',
        body: { carrier, trackingNumber, ...(eta ? { estimatedDelivery: eta } : {}), ...(note.trim() ? { note: note.trim() } : {}) },
      });
      toast.success(translate("Order marked as shipped"));
      setShipModal(false);
      refetch();
    } catch (e) {
      setErr(limitMessage(e.data) || (e.data?.message ? translate(e.data.message) : e.data?.error ? translate(e.data.error) : translate('Could not ship order.')));
    } finally {
      setShipBusy(false);
    }
  }

  async function submitDeliver() {
    if (deliverBusy) return;
    setDeliverBusy(true);
    try {
      await api(`/api/orders/vendor/${id}/deliver`, { method: 'POST' });
      toast.success(translate("Order marked as delivered"));
      refetch();
    } catch (e) {
      setErr(limitMessage(e.data) || (e.data?.message ? translate(e.data.message) : e.data?.error ? translate(e.data.error) : translate('Could not mark delivered.')));
    } finally {
      setDeliverBusy(false);
    }
  }

  async function submitCancel() {
    if (cancelBusy) return;
    if (cancelReason.trim().length < 3) {
      setErr(translate("A reason is required to cancel."));
      return;
    }
    setCancelBusy(true);
    setErr('');
    try {
      await api(`/api/orders/vendor/${id}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason, restoreStock },
      });
      toast.success(translate("Order cancelled"));
      setCancelModal(false);
      refetch();
    } catch (e) {
      setErr(limitMessage(e.data) || (e.data?.message ? translate(e.data.message) : e.data?.error ? translate(e.data.error) : translate('Could not cancel order.')));
    } finally {
      setCancelBusy(false);
    }
  }

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <div className="flex items-center gap-2 text-label-md text-on-surface-variant mb-1">
          <Link to="/orders" className="hover:text-primary">{translate("Orders")}</Link>
          <Icon name="chevron_right" className="text-[16px]" />
          <span>#{String(order.id || '').slice(-8).toUpperCase()}</span>
        </div>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-headline-lg font-bold">{translate("Order #")}{String(order.id || '').slice(-8).toUpperCase()}</h1>
            <p className="text-on-surface-variant text-sm"> {translate("Placed")} {new Date(order.createdAt).toLocaleString(getLocale())}
            </p>
          </div>
          <StatusBadge status={order.status} className="text-label-md px-3 py-1" />
        </div>
      </div>

      <div className="partner-hero card p-4 flex items-center gap-3"><Icon name="task_alt" className="text-[26px] text-gold-light" /><div><div className="eyebrow">{translate("Next step")}</div><div className="font-semibold">{translate(courier ? "Prepare the items for courier pickup." : canShip ? "Mark shipped when the parcel leaves." : canDeliver ? "Waiting for delivery confirmation." : "Nothing to do.")}</div></div></div>
      {order.delivery && <LiveTracking orderId={order.id} title={translate("Courier pickup")} />}

      {err && (
        <div className="card p-4 bg-error/10 text-error text-sm flex items-start gap-2">
          <Icon name="error" className="text-[20px] shrink-0" />
          <span>{err}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          {/* Items */}
          <div className="card p-5">
            <h2 className="font-bold mb-3">{translate("Items")}</h2>
            <ul className="divide-y divide-outline-variant/20">
              {(Array.isArray(order.items) ? order.items : []).map((it) => (
                <li key={it.id} className="flex items-center gap-3 py-3">
                  <img
                    src={productImage(it.product || {})}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="w-14 h-14 rounded-md object-cover bg-surface-low"
                    onError={(e) => { e.currentTarget.src = `${import.meta.env.BASE_URL}seed-images/placeholder.svg`; }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold line-clamp-1">{it.product?.name || translate("Item")}</div>
                    <div className="text-label-md text-on-surface-variant">{translate("Qty")} {it.quantity}</div>
                  </div>
                  <div className="font-semibold">{formatPrice((it.priceCents || 0) * (it.quantity || 1), currency)}</div>
                </li>
              ))}
            </ul>
          </div>

          {/* Timeline */}
          <div className="card p-5">
            <h2 className="font-bold mb-3">{translate("Timeline")}</h2>
            <ol className="space-y-3">
              {(Array.isArray(order.timeline) ? order.timeline : []).map((e, i) => (
                <li key={i} className="flex gap-3">
                  <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Icon name="circle" className="text-[10px]" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm">{e.status ? statusLabel(e.status) : translate(String(e.event || '').replace(/_/g, ' '))}</span>
                      {e.actorRole && (
                        <span className="chip text-[10px]">{translate({ VENDOR: 'Vendor', DRIVER: 'Courier', ADMIN: 'Admin', CUSTOMER: 'Customer' }[e.actorRole] || e.actorRole)}</span>
                      )}
                    </div>
                    {e.note && <div className="text-sm text-on-surface-variant">{e.note}</div>}
                    <div className="text-label-sm text-on-surface-variant">
                      {new Date(e.at || e.createdAt).toLocaleString(getLocale())}
                      {e.actorName ? ` · ${e.actorName}` : ''}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="space-y-4">
          {/* Actions */}
          <div className="card p-5 space-y-3">
            <h2 className="font-bold">{translate("Actions")}</h2>
            {canShip && (
              <button onClick={() => setShipModal(true)} className="btn-primary w-full">
                <Icon name="local_shipping" /> {translate("Mark as shipped")} </button>
            )}
            {canDeliver && (
              <button onClick={submitDeliver} disabled={deliverBusy} className="btn-primary w-full disabled:opacity-60">
                <Icon name="task_alt" /> {translate("Mark as delivered")} </button>
            )}
            {canCancel && (
              <button onClick={() => setCancelModal(true)} className="btn-secondary w-full">
                <Icon name="cancel" /> {translate("Cancel order")} </button>
            )}
            {!canShip && !canDeliver && !canCancel && (
              <div className="text-label-md text-on-surface-variant">{translate("No actions available for this status.")}</div>
            )}
          </div>

          {/* Customer */}
          <div className="card p-5 space-y-2">
            <h2 className="font-bold">{translate("Customer")}</h2>
            <div className="text-sm">{order.user?.name || '—'}</div>
            <div className="text-label-md text-on-surface-variant">{order.user?.email || ''}</div>
          </div>

          {/* Shipping */}
          <div className="card p-5 space-y-2">
            <h2 className="font-bold">{translate("Shipping")}</h2>
            {(order.address || order.snapshotAddress || order.shippingAddress) ? (
              <div className="text-sm whitespace-pre-line">
                {(() => { const a = order.address || order.shippingAddress || {}; return [
                  order.snapshotName, order.snapshotPhone,
                  a.line1 || order.snapshotLine1, a.line2,
                  order.snapshotQuartier, order.snapshotLandmark,
                  [a.city || order.snapshotCity, a.postal || order.snapshotPostal].filter(Boolean).join(', '),
                  a.country,
                ].filter(Boolean).join('\n') || '—'; })()}
              </div>
            ) : (
              <div className="text-label-md text-on-surface-variant">—</div>
            )}
          </div>

          {/* Tracking */}
          {order.trackingNumber && (
            <div className="card p-5 space-y-2">
              <h2 className="font-bold">{translate("Tracking")}</h2>
              <div className="text-sm">{order.carrier} · {order.trackingNumber}</div>
              {(order.estimatedDelivery || order.eta) && <div className="text-label-md text-on-surface-variant">{translate("ETA:")} {new Date(order.estimatedDelivery || order.eta).toLocaleDateString(getLocale())}</div>}
              {trackingUrl(order.carrier, order.trackingNumber) && (
                <a
                  href={trackingUrl(order.carrier, order.trackingNumber)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary w-full mt-2"
                >
                  <Icon name="open_in_new" /> {translate("Track with")} {order.carrier}
                </a>
              )}
            </div>
          )}

          {/* Totals */}
          <div className="card p-5 space-y-2">
            <h2 className="font-bold">{translate("Your share")}</h2>
            <p className="text-label-md text-on-surface-variant"> {translate("Only your store's items are shown. Items from other stores in the same order stay private.")} </p>
            <div className="flex justify-between font-bold pt-2 border-t border-outline-variant/30">
              <span>{translate("Your items total")}</span>
              <span>{formatPrice(order.totalCents, currency)}</span>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={shipModal}
        onClose={() => setShipModal(false)}
        title={translate("Mark order as shipped")}
        footer={
          <>
            <button onClick={() => setShipModal(false)} className="btn-secondary">{translate("Cancel")}</button>
            <button onClick={submitShip} disabled={shipBusy} className="btn-primary">
              {shipBusy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Ship")} </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="text-label-md text-on-surface-variant">{translate("Carrier")}</label>
            <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="input mt-1 w-full">
              <option value="DHL">{translate("DHL")}</option>
              <option value="FedEx">{translate("FedEx")}</option>
              <option value="UPS">{translate("UPS")}</option>
              <option value="USPS">{translate("USPS")}</option>
            </select>
          </div>
          <div>
            <label className="text-label-md text-on-surface-variant">{translate("Tracking number")}</label>
            <input value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} className="input mt-1 w-full" />
          </div>
          <div>
            <label className="text-label-md text-on-surface-variant">{translate("ETA (optional)")}</label>
            <input type="date" value={eta} onChange={(e) => setEta(e.target.value)} className="input mt-1 w-full" />
          </div>
          <div>
            <label className="text-label-md text-on-surface-variant">{translate("Note (optional)")}</label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} className="input mt-1 w-full" rows={2} />
          </div>
        </div>
      </Modal>

      <Modal
        open={cancelModal}
        onClose={() => setCancelModal(false)}
        title={translate("Cancel order")}
        footer={
          <>
            <button onClick={() => setCancelModal(false)} className="btn-secondary">{translate("Keep order")}</button>
            <button onClick={submitCancel} disabled={cancelBusy} className="btn-danger">
              {cancelBusy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Cancel order")} </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-on-surface-variant"> {translate("Cancelling will notify the customer. Stock will be restored only for products in this order.")} </p>
          <div>
            <label className="text-label-md text-on-surface-variant">{translate("Reason")}</label>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="input mt-1 w-full"
              rows={2}
              placeholder={translate("e.g. Out of stock, can't fulfill, customer requested…")}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={restoreStock} onChange={(e) => setRestoreStock(e.target.checked)} /> {translate("Restore stock for my products in this order")} </label>
        </div>
      </Modal>
    </div>
  );
}