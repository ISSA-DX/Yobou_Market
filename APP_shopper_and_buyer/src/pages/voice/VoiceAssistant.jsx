import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../store';
import { api, apiForm, getAccessToken } from '../../api';
import { createSpeech } from './speech';
import { createApiShop, createDemoShop } from './shop';
import { setVoiceFirst } from './voiceFirst';
import VoiceScreen from './VoiceScreen';
import { loadPresenter } from '../../components/kan/KanFace';

// The Bambara shopping assistant of the customer app.
//   dialogue.js     what to say and do next (pure, scenario-tested)
//   speech.js       ears and voice        shop.js   real basket and orders
//   useVoiceShop.js runs the conversation VoiceScreen.jsx  what you see
// Everything can be done by voice alone; every picture can also be touched.
// Cash on delivery only, delivery cost « à confirmer », and an order is sent
// only on a spoken « ɔwɔ » or a touch on the green button.

// Shown only while the real catalogue is empty; never a real order.
export const DEMO = [
  { id: 'demo-riz', demo: true, name: 'Riz 25 kg (démo)', priceCents: 18000 },
  { id: 'demo-bazin', demo: true, name: 'Bazin riche (démo)', priceCents: 6500 },
  { id: 'demo-tel', demo: true, name: 'Téléphone (démo)', priceCents: 45000 },
];

function createCatalogue() {
  let all = null;
  const get = async (qs) => (await api(`/api/products?${qs}`)).products?.filter((p) => p?.id) || [];
  const list = async () => { all ||= get('limit=24').then((l) => (l.length ? l : DEMO), (e) => { all = null; throw e; }); return all; };
  return {
    list,
    async find(queries) {
      for (const q of queries) {
        const hits = await get(`q=${encodeURIComponent(q)}&limit=6`);
        if (hits.length) return hits;
      }
      return [];
    },
  };
}

export default function VoiceAssistant() {
  const navigate = useNavigate();
  const user = useStore((s) => s.user);
  const bootDone = useStore((s) => s.bootDone);
  const drum = useRef(null);
  const heardRef = useRef(() => {});
  const [ready, setReady] = useState(null); // { shop, contact }

  const speech = useMemo(() => createSpeech({
    api, apiForm, getToken: getAccessToken,
    onLevel: (v, shape) => drum.current?.setLevel(v, shape), filmed: (name, rate) => drum.current?.playClip(name, rate), onHeard: (t) => heardRef.current(t),
  }), []);
  const catalogue = useMemo(createCatalogue, []);

  useEffect(() => {
    if (!bootDone) return undefined;
    let gone = false;
    (async () => {
      const ensureSession = useStore.getState().ensureGuestSession;
      const [items] = await Promise.all([catalogue.list().catch(() => []), speech.connect(), ensureSession()]);
      // Film costs data: people who save data keep the drawn seller.
      const presenter = useStore.getState().dataSaver ? null : await loadPresenter();
      const demo = items.length > 0 && items.every((p) => p.demo);
      const shop = demo ? createDemoShop() : createApiShop({
        api, ensureSession, onBasketChange: () => useStore.getState().refreshCartCount(),
      });
      const [contact, basket] = await Promise.all([shop.knownContact(), shop.basket().catch(() => [])]);
      if (!gone) setReady({ shop, presenter, start: { ...contact, basket } });
    })();
    return () => { gone = true; };
  }, [bootDone, catalogue, speech]);

  const connected = Boolean(user) && !user.isGuest && !/@guest\.local$/i.test(user.email || '');
  if (!ready) return <div className="kan-world" aria-busy="true" />;
  return (
    <VoiceScreen speech={speech} shop={ready.shop} catalogue={catalogue} drum={drum} presenter={ready.presenter} heardRef={heardRef}
      navigate={(to) => navigate(to, { state: { from: '/assistant-vocal' } })}
      session={{ connected, ...ready.start }} onLeave={() => { setVoiceFirst(false); navigate('/home'); }} />
  );
}
