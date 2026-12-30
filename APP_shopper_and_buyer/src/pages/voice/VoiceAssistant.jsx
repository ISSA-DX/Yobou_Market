import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useStore } from '../../store';
import { api, apiForm, getAccessToken } from '../../api';
import { createSpeech } from './speech';
import { createApiShop, createDemoShop } from './shop';
import { setVoiceFirst, sellerVoice } from './voiceFirst';
import VoiceScreen from './VoiceScreen';
import { remember, recall } from './memory';
import { createDiary } from './diary';
import { TestStart, TestBar, TestEnd } from './KanTest';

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
  const testing = new URLSearchParams(useLocation().search).has('test');
  const [test, setTest] = useState(null); // { diary, shop, over }
  const user = useStore((s) => s.user);
  const bootDone = useStore((s) => s.bootDone);
  const drum = useRef(null);
  const heardRef = useRef(() => {});
  const [soundOff, setSoundOff] = useState(false);
  const [ready, setReady] = useState(null); // { shop, contact }

  const speech = useMemo(() => createSpeech({
    api, apiForm, getToken: getAccessToken, voice: sellerVoice(),
    onLevel: (v, shape) => drum.current?.setLevel(v, shape), onHeard: (t) => heardRef.current(t), onSound: (ok) => setSoundOff(!ok),
  }), []);
  const catalogue = useMemo(createCatalogue, []);

  useEffect(() => {
    if (!bootDone) return undefined;
    let gone = false;
    (async () => {
      const ensureSession = useStore.getState().ensureGuestSession;
      const [items] = await Promise.all([catalogue.list().catch(() => []), speech.connect(), ensureSession()]);
      const demo = items.length > 0 && items.every((p) => p.demo);
      const shop = demo ? createDemoShop() : createApiShop({
        api, ensureSession, onBasketChange: () => useStore.getState().refreshCartCount(),
      });
      const [contact, basket] = await Promise.all([shop.knownContact(), shop.basket().catch(() => [])]);
      if (!gone) setReady({ shop, start: { ...contact, basket, ...recall(items) } });
    })();
    return () => { gone = true; };
  }, [bootDone, catalogue, speech]);

  const connected = Boolean(user) && !user.isGuest && !/@guest\.local$/i.test(user.email || '');
  if (!ready) return <div className="kan-world" aria-busy="true" />;
  const screen = { soundOff, speech, catalogue, drum, heardRef };
  if (testing) {
    if (!test) return <TestStart speech={speech} onLeave={() => navigate('/home')} onStart={(x) => setTest({ diary: createDiary(x), shop: createDemoShop() })} />;
    if (test.over) return <TestEnd diary={test.diary} onNext={() => setTest(null)} />;
    return (
      <VoiceScreen {...screen} shop={test.shop} diary={test.diary} navigate={() => {}} session={{ connected: true }} onLeave={() => setTest({ ...test, over: true })}
        bar={<TestBar diary={test.diary} onEnd={() => { speech.stop(); setTest({ ...test, over: true }); }} />} />
    );
  }
  return (
    <VoiceScreen {...screen} shop={ready.shop} onSession={remember}
      navigate={(to) => navigate(to, { state: { from: '/assistant-vocal' } })}
      session={{ connected, ...ready.start }} onLeave={() => { setVoiceFirst(false); navigate('/home'); }} />
  );
}
