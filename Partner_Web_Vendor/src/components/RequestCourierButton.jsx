import { useState } from 'react';
import { api } from '../api';
import { t as translate } from '../i18n/core';

/**
 * RequestCourierButton (stage-3b) — vendor "order is ready" action.
 *
 * Wiring (one line in Partner order detail / orders list):
 *   <RequestCourierButton orderId={order.id} orderStatus={order.status} />
 * Shows only for requestable statuses; server enforces ownership,
 * duplicate-active-request and already-dispatched guards.
 */
const REQUESTABLE = ['PLACED', 'PAID', 'PROCESSING'];

export default function RequestCourierButton({ orderId, orderStatus, onRequested }) {
  const [state, setState] = useState('idle'); // idle | busy | done | error
  const [message, setMessage] = useState('');

  if (!REQUESTABLE.includes(orderStatus)) return null;

  async function request() {
    setState('busy');
    setMessage('');
    try {
      const { request } = await api(`/api/dispatch/orders/${orderId}/request-courier`, {
        method: 'POST',
        body: {},
      });
      setState('done');
      setMessage(translate('Courier requested — waiting for assignment.'));
      onRequested?.(request);
    } catch (e) {
      setState('error');
      setMessage(
        e?.data?.error === 'REQUEST_ALREADY_ACTIVE'
          ? translate('A courier has already been requested for this order.')
          : e?.data?.error === 'ALREADY_DISPATCHED'
            ? translate('A courier is already assigned to this order.')
            : translate('Could not request a courier. Please try again.'),
      );
    }
  }

  if (state === 'done') {
    return (
      <div className="rounded-lg bg-secondary-container px-3 py-2 text-sm font-semibold text-on-secondary-container min-h-touch flex items-center">
        {message}
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={request}
        disabled={state === 'busy'}
        className="btn-action w-full disabled:opacity-60"
      >
        {state === 'busy' ? translate('Sending…') : translate('Order ready — request a courier')}
      </button>
      {message && <p className="text-error text-sm mt-1">{message}</p>}
    </div>
  );
}
