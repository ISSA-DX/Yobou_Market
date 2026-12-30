// Runs the conversation: dialogue.js decides, speech.js hears and speaks,
// shop.js acts. The screen only renders what this returns.
import { useCallback, useEffect, useRef, useState } from 'react';
import { PHRASES, bmPrice } from './phrases.js';
import { createSession, handleUtterance, applySearchResults, applyActionResult, promptFor, expandQuery, norm, companionFor, propose, stockState } from './dialogue.js';

import { createImproviser } from './improvise.js';
import { opening, silenceHelp, comingLines } from './foresee.js';

const TERMINAL = ['done', 'cancelled', 'human', 'bye'];
const SPECIAL = ['search', 'present', 'navigate', 'act'];

/**
 * @param speech   createSpeech()
 * @param shop     createApiShop() or createDemoShop()
 * @param catalogue { find(words[]) → products, list() → products }
 */
export function useVoiceShop({ speech, shop, catalogue, navigate, session: initial, diary = null, onSession = () => {} }) {
  const [session, setSession] = useState(() => createSession(initial));
  const sess = useRef(session);
  const [phase, setPhase] = useState('idle');
  const [line, setLine] = useState(null); // what is being said right now
  const [heard, setHeard] = useState('');
  const [spoken, setSpoken] = useState(null); // product being talked about
  const [shelf, setShelf] = useState([]); // products of the opening tour
  const [micOff, setMicOff] = useState(false);
  const [mute, setMute] = useState(false);
  const muted = useRef(false);
  const gen = useRef(0);
  const toured = useRef(false);
  const talk = useRef([]); // last exchanges, so follow-up questions make sense
  const known = useRef(null); // habits of this customer
  const own = useRef(null); own.current ||= createImproviser(); // her own way of saying things
  const cut = useRef(false); // the customer talked over her: stop and listen
  const noisyTold = useRef(false);
  const alive = (g) => gen.current === g;

  const sync = useCallback((s) => { sess.current = s; setSession(s); onSession(s); }, [onSession]);
  const halt = useCallback(() => { gen.current += 1; speech.stop(); return gen.current; }, [speech]);
  useEffect(() => () => { gen.current += 1; speech.stop(); speech.rest?.(); }, [speech]);

  async function speak(g, effects) {
    const lines = (effects || []).map((e) => [e, e.type === 'speak' ? (!e.same && own.current.say(e.key)) || PHRASES[e.key] : e.type === 'say' ? e : null]).filter(([, p]) => p);
    for (const [i, [e, p]] of lines.entries()) {
      if (!alive(g) || cut.current) return;
      // The next lines are fetched while this one is heard, so she never
      // stops to think in the middle of an answer; then she takes a breath.
      if (!muted.current) speech.prepare?.(lines.slice(i, i + 3).map(([, x]) => x));
      if (i && !muted.current) { await new Promise((r) => setTimeout(r, 160)); if (!alive(g)) return; }
      const s = sess.current;
      const about = [...s.results, ...s.basket.map((i) => i.product).filter(Boolean), ...(s.suggestion ? [s.suggestion.product] : []), ...(e.product ? [e.product] : [])]
        .find((x) => p.bm.includes(x.name));
      setSpoken(about?.id || null); setLine({ bm: p.bm, fr: p.fr }); setPhase('speaking');
      if (muted.current) { await new Promise((r) => setTimeout(r, 350)); continue; }
      const ok = await speech.say({ bm: p.bm, audio: p.audio, rate: e.rate || (s.slow > 1 ? 0.76 : undefined) });
      if (ok === 'stopped' && alive(g)) { cut.current = true; setSpoken(null); return; }
      if (ok === 'blocked') { gen.current += 1; setPhase('idle'); return; } // needs a first tap
    }
    if (alive(g)) setSpoken(null);
  }

  // Opening: say what is on sale today, one product at a time.
  async function tour(g) {
    const items = (await catalogue.list()).slice(0, 5);
    if (!alive(g)) return;
    setShelf(items);
    await speak(g, [{ type: 'speak', key: 'presentIntro' }, ...(items.length && items.every((p) => p.demo) ? [{ type: 'speak', key: 'presentDemo' }] : []),
      ...items.map((p) => ({ type: 'say', bm: `${p.name}. ${bmPrice(p.priceCents)}`, fr: p.name, product: p })),
      { type: 'speak', key: 'cod' }, { type: 'speak', key: 'whatSeek' }]);
    toured.current = true;
  }

  /** Cut before the end of the read-back: « ɔwɔ » must not order yet. */
  const unheard = () => { if (cut.current && sess.current.step === 'summary') sync({ ...sess.current, readDone: false }); };

  async function prompt(g) {
    if (sess.current.step === 'seek' && !toured.current) {
      sess.current.lastPrompt = [{ type: 'speak', key: 'whatSeek' }];
      // Think before talking: an unfinished basket, a delivery on its way,
      // or what they usually take, is more useful than the tour.
      known.current ||= await shop.foresee?.() || {};
      if (!alive(g)) return undefined;
      const { usual, onTheWay } = known.current;
      const open = opening({ basket: sess.current.basket, onTheWay, usual, declined: sess.current.declined });
      await speak(g, open.news.map((key) => ({ type: 'speak', key })));
      if (!alive(g)) return undefined;
      if (open.next === 'resume') { toured.current = true; sync({ ...sess.current, step: 'basketReview' }); await speak(g, [{ type: 'speak', key: 'resume' }]); return alive(g) ? speak(g, promptFor(sess.current)) : undefined; }
      if (open.next === 'usual') { toured.current = 'usual'; sync(propose(sess.current, usual.product, 'usual', usual.qty)); return speak(g, promptFor(sess.current)); }
      return tour(g);
    }
    if (sess.current.step === 'seek' && toured.current === 'usual') return tour(g);
    await speak(g, promptFor(sess.current));
    unheard();
    return undefined;
  }

  async function search(raw, hint) {
    const { text, words } = expandQuery(raw);
    const tries = [hint?.fr, text, hint?.en, ...words].filter(Boolean);
    let list = []; let trouble = false;
    try { list = await catalogue.find([...new Set(tries.map((x) => x.trim()))]); } catch { trouble = true; }
    if (trouble) { sync({ ...sess.current, step: 'seek' }); return false; }
    if (list.length) { sync(applySearchResults(sess.current, list, false, raw)); return true; }
    const all = await catalogue.list().catch(() => []);
    const near = all.filter((x) => words.some((w) => norm(x.name).includes(norm(w))));
    sync(applySearchResults(sess.current, (near.length ? near : all).slice(0, 3), true, raw));
    return true;
  }

  /** « Something cheap »: what is on sale now, the smallest prices first. */
  async function cheapest() {
    const all = (await catalogue.list().catch(() => [])).filter((p) => stockState(p) !== 'out');
    const s = applySearchResults(sess.current, all, false, '');
    sync({ ...s, results: s.results.slice(0, 3) });
    return true;
  }

  const watchActs = useRef([]);
  async function act(g, action) {
    watchActs.current.push(action.act === 'addToCart' ? `add ${action.qty} ${action.product.name}` : action.act === 'setQty' ? `set ${action.qty} ${action.item.name}` : action.act === 'removeItem' ? `remove ${action.item.name}` : action.act);
    setPhase('acting');
    const result = await shop.perform(action);
    if (result.ok && action.act === 'addToCart') result.companion = companionFor(action.product, result.basket, await catalogue.list().catch(() => []), known.current?.with?.(action.product.id));
    const next = applyActionResult(sess.current, action, result);
    sync(next.session); // even if the customer moved on: this really happened
    if (!alive(g)) return false;
    const good = result.ok && ['addToCart', 'placeOrder'].includes(action.act);
    speech.chime(!result.ok ? 'trouble' : action.act === 'placeOrder' ? 'done' : good ? 'drop' : '');
    if (!result.ok || good) { setPhase(result.ok ? 'success' : 'trouble'); await new Promise((r) => setTimeout(r, action.act === 'placeOrder' ? 1200 : 450)); }
    await speak(g, next.effects);
    // The wrong product is out: now look for the one they meant.
    if (next.then && alive(g)) return process(g, next.then);
    return next.reprompt;
  }

  /** One customer sentence (spoken or tapped) → true when the step must be asked. */
  async function process(g, text, hint) {
    const r = handleUtterance(sess.current, text);
    sync(r.session);
    const special = (type) => r.effects.find((e) => e.type === type);
    const action = special('act');
    await speak(g, r.effects.filter((e) => !SPECIAL.includes(e.type)));
    // Once decided, an action runs even if the screen was touched meanwhile.
    if (action) return act(g, action);
    if (!alive(g)) return false;
    if (special('present')) { await (toured.current ? tour(g) : prompt(g)); return false; }
    if (special('navigate')) { navigate(special('navigate').to); gen.current += 1; return false; }
    if (special('search')) {
      setPhase('thinking');
      if (special('search').cheapest) return cheapest();
      if (!(await search(special('search').query, hint)) && alive(g)) { speech.chime('trouble'); await speak(g, [{ type: 'speak', key: 'problem' }]); }
      return true;
    }
    return r.reprompt;
  }

  async function run(g, needPrompt) {
    let ask = needPrompt; let silent = 0;
    while (alive(g) && !TERMINAL.includes(sess.current.step)) {
      if (ask) await prompt(g);
      if (!alive(g)) return;
      ask = false;
      if (muted.current) { setPhase('idle'); return; }
      // While they think, load what she will probably say next.
      speech.prepare?.(comingLines(sess.current).map((k) => PHRASES[k]).filter(Boolean));
      setHeard(''); setPhase('listening'); if (!cut.current) speech.chime('turn');
      cut.current = false; const before = sess.current;
      const said = await speech.listen(sess.current, { talk: talk.current, products: await catalogue.list().catch(() => []), onThinking: () => alive(g) && setPhase('thinking') });
      if (!alive(g)) return;
      if (said === null) { setMicOff(true); setPhase('idle'); return; }
      if (!said) return;
      const note = (after, extra) => {
        // Did they follow her? « Say it again » or no sense = no. Noise and a
        // broken network say nothing about her sentence.
        const lost = after.misses > before.misses || after.step === 'stuck' || (after.slow || 0) > (before.slow || 0);
        const ways = extra.trouble || extra.silent ? undefined : own.current.learn(!lost);
        diary?.turn({ ways: ways?.length ? ways : undefined, before, after, heard: said.raw || '', understood: said.text, blob: said.blob, cut: said.cut || undefined, noise: said.noise ? Number(said.noise.toFixed(3)) : undefined, thinkMs: said.thinkMs, ...extra });
      };
      if (said.trouble) { note(sess.current, { trouble: true }); speech.chime('trouble'); await speak(g, [{ type: 'speak', key: 'notUnderstood' }]); silent += 1; if (silent >= 3) { setPhase('idle'); return; } continue; }
      if (!said.text.trim()) {
        if (said.raw || diary) note(sess.current, said.raw ? {} : { silent: true });
        // Too loud around them: say so once, instead of guessing.
        if (said.noise > 0.03 && !noisyTold.current) { noisyTold.current = true; await speak(g, [{ type: 'speak', key: 'noisy' }]); continue; }
        // Silence is not a mistake: ask once more, then wait for a touch.
        // On the first one, help them along with an idea.
        silent += 1;
        if (silent >= 3) { setPhase('idle'); return; }
        const s = sess.current;
        if (s.step === 'seek' && !s.declined && s.proposals < 3) {
          const idea = (await catalogue.list().catch(() => [])).filter((p) => stockState(p) !== 'out' && !s.basket.some((i) => i.productId === p.id))[s.proposals];
          if (idea) sync(propose(s, idea, 'idea'));
        }
        const help = silenceHelp(sess.current);
        if (help) { sync(help.session); await speak(g, help.effects); continue; }
        ask = true; continue;
      }
      silent = 0; setHeard(said.text);
      if (said.reply) {
        note(sess.current, { act: 'reply' });
        // A real question: answer it, then come back to where we were.
        talk.current = [...talk.current, { customer: said.text, assistant: said.reply.bm }].slice(-4);
        await speak(g, [{ type: 'say', bm: said.reply.bm, fr: said.reply.fr }]);
        if (!said.reply.asks) ask = true;
        continue;
      }
      talk.current = [...talk.current, { customer: said.text }].slice(-4);
      const acted = []; watchActs.current = acted;
      ask = await process(g, said.text, said.hint);
      note(sess.current, { act: acted.join(' ') || undefined });
    }
    if (!alive(g)) return;
    await speak(g, promptFor(sess.current));
    if (!alive(g)) return;
    diary?.finish({ step: sess.current.step }); speech.rest?.();
    if (alive(g)) setPhase(['done', 'bye'].includes(sess.current.step) ? 'success' : 'idle');
  }

  const busy = () => sess.current.step === 'acting';
  /** A tap answers exactly like the voice would. */
  const answer = async (text) => {
    if (busy()) return;
    speech.unlock(); const g = halt(); setHeard(''); cut.current = false;
    const before = sess.current; const next = await process(g, text);
    diary?.turn({ before, after: sess.current, heard: text, understood: text, touched: true });
    run(g, next);
  };
  /** Choose a product straight from its photo. */
  const pick = async (product) => {
    if (busy()) return;
    const at = sess.current.step === 'results' ? sess.current.results.findIndex((p) => p.id === product.id) : -1;
    if (at < 0) sync(applySearchResults({ ...sess.current, greeted: true }, [product], false));
    toured.current = true;
    await answer(String(Math.max(0, at) + 1));
  };
  /** Buttons on basket lines. */
  const change = async (action) => {
    if (busy()) return;
    speech.unlock(); const g = halt();
    sync({ ...sess.current, from: sess.current.step, step: 'acting' });
    run(g, await act(g, action));
  };
  /** Touching the drum: start · my turn (interrupt) · I have finished. */
  const touch = () => {
    speech.unlock();
    if (busy() || phase === 'thinking') return;
    if (phase === 'listening') { speech.finishTurn(); return; }
    const g = halt(); cut.current = phase === 'speaking'; unheard(); cut.current = false;
    if (TERMINAL.includes(sess.current.step)) { sync({ ...sess.current, step: 'seek', product: null, results: [], misses: 0 }); run(g, true); return; }
    run(g, phase !== 'speaking');
  };
  const start = () => run(halt(), true);
  const pause = () => { halt(); setPhase('idle'); };
  const toggleMute = () => { muted.current = !muted.current; setMute(muted.current); const g = halt(); setPhase('idle'); if (!muted.current) run(g, true); };
  const seed = (patch) => sync({ ...sess.current, ...patch });
  return { session, phase, line, heard, setHeard, spoken, shelf, micOff, mute, answer, pick, change, touch, start, pause, toggleMute, seed };
}
