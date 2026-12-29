import { forwardRef, useImperativeHandle, useRef } from 'react';
import Icon from '../Icon';
import KanFace from './KanFace';
import '../../styles/kan.css';

/**
 * KAN — the voice of Yobou, as one design-system component.
 * ("kan" is Bambara for voice / language.)
 *
 * A drum seen from above. You can tell what it is doing without reading:
 *   idle       still, breathing            → touch it
 *   listening  green, waves travel INWARD  → your voice goes in
 *   thinking   the woven ring turns
 *   speaking   gold, waves travel OUTWARD  → its voice comes out
 *   acting     a gold thread runs round    → it is doing it for you
 *   success    green check, burst
 *   trouble    terracotta, a small shake
 * The skin follows the real sound level: ref.setLevel(0…1), no re-render.
 * `progress` (0…PARTS) lights the outer ring, one part per step to the order.
 *
 * `face` puts a person on the skin (KanFace.jsx): drawn, or filmed with
 * `presenter`. Without it the skin shows five sound bars.
 * Sizes: "hero" (alone), "stage" (above content), "mini" (floating button).
 * Styles and tokens: src/styles/kan.css. Rules: docs/DESIGN-KAN.md.
 */
export const KAN_STATES = ['idle', 'listening', 'thinking', 'speaking', 'acting', 'success', 'trouble'];
export const PARTS = 5;
const BADGE = { idle: 'touch_app', listening: 'hearing', thinking: 'more_horiz', speaking: 'volume_up', acting: 'shopping_basket', success: 'check', trouble: 'refresh' };

const polar = (r, deg) => [100 + r * Math.cos((deg * Math.PI) / 180), 100 + r * Math.sin((deg * Math.PI) / 180)].map((n) => n.toFixed(2)).join(' ');
const arc = (r, a, b) => `M${polar(r, a)}A${r} ${r} 0 0 1 ${polar(r, b)}`;
// Bogolan-inspired marks: chevron, cross, two dots, bar — woven in a ring.
const MARKS = ['M-4 3L0 -3L4 3', 'M-3 -3L3 3M3 -3L-3 3', 'M-3 0h.01M3 0h.01', 'M0 -4V4'];
const step = 360 / PARTS;

const KanVoice = forwardRef(function KanVoice({ state = 'idle', size = 'hero', progress = 0, onClick, label, className = '', face = false, presenter = null }, ref) {
  const root = useRef(null);
  const person = useRef(null);
  useImperativeHandle(ref, () => ({
    setLevel(v, shape) {
      root.current?.style.setProperty('--kan-level', v.toFixed(3));
      // The mouth moves for the assistant's voice, never for the customer's.
      person.current?.setLevel(root.current?.dataset.state === 'speaking' ? v : 0, shape);
    },
    playClip: (name, rate) => person.current?.playClip(name, rate) || null,
  }), []);
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag ref={root} type={onClick ? 'button' : undefined} onClick={onClick} aria-label={label} aria-hidden={label ? undefined : true}
      data-state={state} className={`kan kan-${size} ${face ? 'kan-with-face' : ''} ${className}`}>
      <svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">
        <g className="kan-waves"><circle cx="100" cy="100" r="62" /><circle cx="100" cy="100" r="62" /><circle cx="100" cy="100" r="62" /></g>
        {size !== 'mini' && (
          <g className="kan-progress">
            {Array.from({ length: PARTS }, (_, i) => (
              <path key={i} d={arc(94, i * step - 90 + 5, (i + 1) * step - 90 - 5)} className={i < progress ? 'is-lit' : ''} />
            ))}
          </g>
        )}
        <circle className="kan-rim" cx="100" cy="100" r="84" />
        <g className="kan-weave">
          {Array.from({ length: 24 }, (_, i) => (
            <path key={i} d={MARKS[i % 4]} transform={`rotate(${i * 15} 100 100) translate(100 25)`} />
          ))}
        </g>
        <circle className="kan-thread" cx="100" cy="100" r="66" pathLength="100" />
        <g className="kan-skin">
          <circle className="kan-face" cx="100" cy="100" r="61" />
          {!face && <circle className="kan-ring" cx="100" cy="100" r="50" />}
          {!face && <g className="kan-bars">
            {[24, 40, 56, 40, 24].map((h, i) => <rect key={i} x={68 + i * 14} y={100 - h / 2} width="8" height={h} rx="4" />)}
          </g>}
 {!face && <path className="kan-check" d="M74 102l18 18 36-40" pathLength="100" />}
        </g>
      </svg>
      {face && <span className="kan-facehole"><KanFace ref={person} state={state} presenter={presenter} /></span>}
      {size !== 'mini' && <span className="kan-badge"><Icon name={BADGE[state]} fill /></span>}
    </Tag>
  );
});
export default KanVoice;
