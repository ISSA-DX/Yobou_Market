import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { t as translate } from '../../i18n/core';
import { PHRASES } from './phrases';
import { TESTERS, score, shareFile } from './diary';

// /assistant-vocal?test — for the owner and the ten testers, never linked from
// the shop. 1. does this phone hear and speak?  2. who is testing?  3. results.
const Btn = ({ icon, children, tone = '', ...rest }) => (
  <button type="button" className={`kan-key w-full ${tone}`} {...rest}><Icon name={icon} fill className="text-[26px]" /><span>{children}</span></button>
);
const Row = ({ label, value, good }) => (
  <li className="flex items-center justify-between gap-3 py-2 border-b border-white/10"><span>{label}</span>
    <b className="flex items-center gap-1 text-right">{value}{good !== undefined && <Icon name={good === null ? 'help' : good ? 'check_circle' : 'cancel'} fill className={good ? 'text-[#6ee7b7]' : good === null ? 'text-white/60' : 'text-[#ffc9c4]'} />}</b></li>
);

async function phoneName() {
  try { const d = await navigator.userAgentData?.getHighEntropyValues?.(['model', 'platformVersion']); if (d?.model) return `${d.model}, ${navigator.userAgentData.platform} ${d.platformVersion}`; } catch { /* other browsers */ }
  return (navigator.userAgent.match(/\(([^)]+)\)/)?.[1] || navigator.userAgent).slice(0, 80);
}
const browserName = () => navigator.userAgent.match(/(SamsungBrowser|OPR|Edg|Firefox|FxiOS|CriOS|Chrome|Version)\/[\d]+/)?.[0]?.replace('Version', 'Safari') || '?';
const build = () => document.querySelector('script[src*="assets/"]')?.src.match(/assets\/(.+?)\.js/)?.[1] || 'dev';

export function PhoneCheck({ speech, onReport }) {
  const [r, setR] = useState({ sound: null, mic: null, level: 0 });
  const [busy, setBusy] = useState('');
  const [mine, setMine] = useState('');
  const set = (x) => setR((o) => ({ ...o, ...x }));
  useEffect(() => { phoneName().then((phone) => set({ phone, browser: browserName(), build: build(), when: new Date().toISOString(), ...speech.services() })); }, [speech]);
  useEffect(() => onReport(r), [r, onReport]);

  async function hear() {
    speech.unlock(); setBusy('sound');
    const played = await speech.say({ bm: PHRASES.wellbeingAsk.bm, audio: PHRASES.wellbeingAsk.audio });
    set({ played: String(played) }); setBusy('sound?');
  }
  async function microphone() {
    setBusy('mic'); set({ level: 0 });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const ac = new (window.AudioContext || window.webkitAudioContext)(); const an = ac.createAnalyser(); ac.createMediaStreamSource(stream).connect(an);
      const rec = new MediaRecorder(stream); const parts = []; rec.ondataavailable = (e) => parts.push(e.data);
      const b = new Uint8Array(an.fftSize); let top = 0;
      const id = setInterval(() => { an.getByteTimeDomainData(b); const v = Math.max(...b.map((x) => Math.abs(x - 128))) / 128; top = Math.max(top, v); set({ level: Math.round(top * 100) }); }, 80);
      rec.start(); await new Promise((d) => setTimeout(d, 4000));
      await new Promise((d) => { rec.onstop = d; rec.stop(); }); clearInterval(id); stream.getTracks().forEach((t) => t.stop()); ac.close();
      setMine(URL.createObjectURL(new Blob(parts, { type: rec.mimeType }))); set({ mic: top > 0.04 }); setBusy('');
    } catch (e) { set({ mic: false, micError: e.name }); setBusy(''); }
  }
  return (
    <section className="kan-panel p-5">
      <h2 className="text-xl font-extrabold mb-3">1. {translate('Check this phone')}</h2>
      <div className="grid gap-3">
        <Btn icon="volume_up" tone="is-gold" onClick={hear} disabled={busy === 'sound'}>{translate('Play the seller’s voice')}</Btn>
        {busy === 'sound?' && (
          <div className="grid grid-cols-2 gap-3">
            <Btn icon="close" tone="is-no" onClick={() => { set({ sound: false }); setBusy(''); }}>{translate('I hear nothing')}</Btn>
            <Btn icon="check" tone="is-yes" onClick={() => { set({ sound: true }); setBusy(''); }}>{translate('I hear her')}</Btn>
          </div>
        )}
        <Btn icon="mic" onClick={microphone} disabled={busy === 'mic'}>{busy === 'mic' ? translate('Speak now…') : translate('Test the microphone')}</Btn>
        {mine && <audio controls src={mine} className="w-full" />}
      </div>
      <ul className="mt-4 text-sm">
        <Row label={translate('Seller’s voice heard')} value={r.sound === null ? '' : r.sound ? translate('Yes') : translate('No')} good={r.sound} />
        <Row label={translate('Microphone')} value={r.mic === null ? '' : `${r.level} %`} good={r.mic} />
        <Row label={translate('Bambara listening')} value={r.listen ? translate('On') : translate('Off')} good={Boolean(r.listen)} />
        <Row label={translate('Phone')} value={r.phone} /><Row label={translate('Browser')} value={r.browser} />
        <Row label="Version" value={r.build} /><Row label="Date" value={r.when?.slice(0, 16).replace('T', ' ')} />
      </ul>
      {!r.listen && <p className="kan-caption mt-3">{translate('Bambara listening is off: this phone will only understand French words. Add the Djelia key on the server before testing with people.')}</p>}
      <div className="mt-4"><Btn icon="share" onClick={() => shareFile('kan-phone-check.txt', { kind: 'phone', ...r })}>{translate('Send the phone report')}</Btn></div>
    </section>
  );
}

export function TestStart({ speech, onStart, onLeave }) {
  const [id, setId] = useState(''); const [sound, setSound] = useState(false);
  const about = useRef({});
  const keep = useRef((r) => { about.current = r; }).current;
  const t = TESTERS.find((x) => x.id === id);
  return (
    <div className="kan-world min-h-screen"><div className="max-w-xl mx-auto px-4 py-6 grid gap-5">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-extrabold">{translate('Test the seller')}</h1>
        <button type="button" onClick={onLeave} className="w-12 h-12 grid place-items-center" aria-label={translate('Close')}><Icon name="close" /></button></div>
      <PhoneCheck speech={speech} onReport={keep} />
      <Btn icon="record_voice_over" onClick={() => { window.location.href = `${import.meta.env.BASE_URL}accent.html`; }}>{translate('Record my voice in Bambara')}</Btn>
      <section className="kan-panel p-5">
        <h2 className="text-xl font-extrabold mb-3">2. {translate('Who is testing?')}</h2>
        <div className="grid grid-cols-5 gap-2">{TESTERS.map((x) => (
          <button key={x.id} type="button" aria-pressed={x.id === id} className={`kan-key !px-0 ${x.id === id ? 'is-gold' : ''}`} onClick={() => setId(x.id)}>{Number(x.id.slice(1))}</button>))}</div>
        {t && (
          <div className="mt-4 grid gap-3">
            <p className="font-bold">{translate(t.who)} · {translate(t.place)}</p>
            <p className="text-lg">{translate(t.task)}</p>
            <p className="kan-caption">{translate('Practice only: nothing is ordered. Say an invented phone number and place. Do not help the person.')}</p>
            <label className="flex items-start gap-3 text-left"><input type="checkbox" className="w-6 h-6 mt-1" checked={sound} onChange={(e) => setSound(e.target.checked)} />
              <span>{translate('This person agrees that their voice is kept to teach the seller. (Phone numbers are never kept.)')}</span></label>
            <Btn icon="play_arrow" tone="is-yes" onClick={() => { speech.unlock(); onStart({ tester: t.id, sound, about: { ...about.current } }); }}>{translate('Start')}</Btn>
          </div>
        )}
      </section>
    </div></div>
  );
}

export function TestBar({ diary, onEnd }) {
  const [flash, setFlash] = useState(false);
  return (
    <div className="sticky top-0 z-40 flex items-center gap-2 px-3 py-2 bg-[#1d1206] text-white text-sm">
      <b>{diary.book.tester}</b><span className="flex-1 opacity-80">{translate('Practice')}</span>
      <button type="button" className="px-3 min-h-[44px] rounded-full bg-[#8d1f14] font-bold" onClick={() => { if (diary.wrong()) { setFlash(true); setTimeout(() => setFlash(false), 900); } }}>{flash ? translate('Noted') : translate('She was wrong')}</button>
      <button type="button" className="px-3 min-h-[44px] rounded-full bg-white/15 font-bold" onClick={onEnd}>{translate('Finish')}</button>
    </div>
  );
}

export function TestEnd({ diary, onNext }) {
  const x = score([diary.book]);
  const [sent, setSent] = useState('');
  const [note, setNote] = useState('');
  return (
    <div className="kan-world min-h-screen"><div className="max-w-xl mx-auto px-4 py-6 grid gap-4">
      <h1 className="text-2xl font-extrabold">{diary.book.tester} · {x.bought ? translate('Purchase finished') : translate('Purchase not finished')}</h1>
      <ul className="kan-panel p-5">
        <Row label={translate('Sentences')} value={x.turns} /><Row label={translate('Understood')} value={`${x.understood} / ${x.turns}`} />
        <Row label={translate('She was wrong')} value={x.wrong} /><Row label={translate('Talked over her')} value={x.cuts} />
      </ul>
      <label className="grid gap-1">{translate('What did the person find hard?')}<textarea className="kan-field" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <Btn icon="share" tone="is-gold" onClick={async () => setSent(await shareFile(`kan-test-${diary.book.tester}-${diary.book.startedAt.slice(0, 16).replace(/\D/g, '')}.txt`, { ...await diary.file(), note }))}>{translate('Send this test')}</Btn>
      {sent && sent !== 'cancelled' && <p className="kan-caption">{translate('Send the file to Yobou before the next person.')}</p>}
      <Btn icon="group" onClick={onNext}>{translate('Next person')}</Btn>
    </div></div>
  );
}
