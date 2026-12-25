import { useEffect, useRef } from 'react';

/**
 * Animated, interactive geometric background for the Yobou Partner premium
 * design. Navy / orange / gold shapes (triangles, hexagons, diamonds,
 * rings, squares, crosses) drift upward — "your shop, rising" — rotate
 * slowly, connect with faint constellation lines, and gently move away
 * from the pointer (mouse or touch) with a soft glow that follows it.
 *
 * Accessibility & performance:
 * - `prefers-reduced-motion: reduce` renders one static frame, no loop,
 *   and reacts live if the setting changes.
 * - Pauses when off-screen (IntersectionObserver) or tab hidden.
 * - Canvas is decorative: aria-hidden, pointer-events none, never blocks
 *   clicks, taps, scrolling or form input.
 * - Device-pixel-ratio capped, shape count capped by area.
 *
 * variant="light" for the ivory app background (subtle),
 * variant="dark" for navy surfaces — hero, sidebar, login panel (richer).
 */
const PALETTES = {
  light: [
    [18, 58, 109], // navy
    [245, 130, 32], // orange
    [201, 162, 75], // gold
    [10, 31, 68], // deep navy
  ],
  dark: [
    [255, 183, 77], // warm gold-orange
    [245, 130, 32], // orange
    [216, 201, 163], // pale gold
    [96, 165, 250], // soft blue lift on navy
  ],
};
const TYPES = ['triangle', 'hexagon', 'diamond', 'ring', 'square', 'cross'];

// Deterministic pseudo-random so the composition is stable across renders.
function seeded(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function makeShapes(width, height, density) {
  const rand = seeded(20261226 + Math.round(width));
  const count = Math.max(14, Math.min(64, Math.round(((width * height) / 26000) * density)));
  return Array.from({ length: count }, (_, i) => ({
    type: TYPES[i % TYPES.length],
    x: rand() * width,
    y: rand() * height,
    r: 7 + rand() * 26,
    depth: 0.35 + rand() * 0.65, // parallax / pointer influence
    angle: rand() * Math.PI * 2,
    spin: (rand() - 0.5) * 0.0035,
    rise: 0.08 + rand() * 0.22, // slow upward drift
    sway: rand() * Math.PI * 2,
    swaySpeed: 0.0004 + rand() * 0.0008,
    color: i % 4,
    filled: rand() > 0.62,
    alpha: 0.35 + rand() * 0.65,
    ox: 0, // pointer-repel offset (eased)
    oy: 0,
  }));
}

function traceShape(ctx, type, r) {
  ctx.beginPath();
  if (type === 'ring') {
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    return;
  }
  if (type === 'cross') {
    const a = r * 0.32;
    ctx.moveTo(-a, -r); ctx.lineTo(a, -r); ctx.lineTo(a, -a); ctx.lineTo(r, -a);
    ctx.lineTo(r, a); ctx.lineTo(a, a); ctx.lineTo(a, r); ctx.lineTo(-a, r);
    ctx.lineTo(-a, a); ctx.lineTo(-r, a); ctx.lineTo(-r, -a); ctx.lineTo(-a, -a);
    ctx.closePath();
    return;
  }
  const sides = type === 'triangle' ? 3 : type === 'hexagon' ? 6 : 4;
  const start = type === 'diamond' ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / sides;
  for (let i = 0; i < sides; i += 1) {
    const a = start + (i / sides) * Math.PI * 2;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r * (type === 'diamond' ? 1.35 : 1);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export default function GeometricBackground({ variant = 'light', density = 1, className = '' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const palette = PALETTES[variant] || PALETTES.light;
    const baseAlpha = variant === 'dark' ? 0.58 : 0.38;
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    let width = 0;
    let height = 0;
    let shapes = [];
    let raf = 0;
    let running = false;
    let visible = true;
    const pointer = { x: -9999, y: -9999, active: false };

    function resize() {
      const parent = canvas.parentElement;
      const rect = parent.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      shapes = makeShapes(width, height, density);
      if (motionQuery.matches) draw(0);
    }

    function draw(now) {
      ctx.clearRect(0, 0, width, height);

      // Soft glow that follows the pointer.
      if (pointer.active && !motionQuery.matches) {
        const glow = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 190);
        const [gr, gg, gb] = palette[1];
        glow.addColorStop(0, `rgba(${gr},${gg},${gb},${variant === 'dark' ? 0.16 : 0.1})`);
        glow.addColorStop(1, `rgba(${gr},${gg},${gb},0)`);
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, width, height);
      }

      // Faint constellation lines between nearby shapes.
      ctx.lineWidth = 1;
      for (let i = 0; i < shapes.length; i += 1) {
        for (let j = i + 1; j < shapes.length; j += 1) {
          const a = shapes[i];
          const b = shapes[j];
          const dx = a.x + a.ox - (b.x + b.ox);
          const dy = a.y + a.oy - (b.y + b.oy);
          const dist = Math.hypot(dx, dy);
          if (dist < 150) {
            const [r, g, bl] = palette[0];
            ctx.strokeStyle = `rgba(${r},${g},${bl},${(1 - dist / 150) * baseAlpha * 0.35})`;
            ctx.beginPath();
            ctx.moveTo(a.x + a.ox, a.y + a.oy);
            ctx.lineTo(b.x + b.ox, b.y + b.oy);
            ctx.stroke();
          }
        }
      }

      for (const shape of shapes) {
        const [r, g, b] = palette[shape.color];
        const pulse = motionQuery.matches ? 1 : 1 + Math.sin(now * 0.0011 + shape.sway) * 0.08;
        ctx.save();
        ctx.translate(shape.x + shape.ox, shape.y + shape.oy);
        ctx.rotate(shape.angle);
        ctx.scale(pulse, pulse);
        traceShape(ctx, shape.type, shape.r);
        if (shape.filled) {
          ctx.fillStyle = `rgba(${r},${g},${b},${baseAlpha * shape.alpha * 0.55})`;
          ctx.fill();
        } else {
          ctx.strokeStyle = `rgba(${r},${g},${b},${baseAlpha * shape.alpha})`;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    function step(now) {
      if (!running) return;
      for (const shape of shapes) {
        shape.y -= shape.rise * shape.depth;
        shape.x += Math.sin(now * shape.swaySpeed + shape.sway) * 0.18;
        shape.angle += shape.spin;
        if (shape.y < -shape.r * 2) {
          shape.y = height + shape.r * 2;
          shape.x = Math.random() * width;
        }
        if (shape.x < -shape.r * 2) shape.x = width + shape.r;
        if (shape.x > width + shape.r * 2) shape.x = -shape.r;

        // Ease away from the pointer, stronger for nearer (deeper) shapes.
        let tx = 0;
        let ty = 0;
        if (pointer.active) {
          const dx = shape.x - pointer.x;
          const dy = shape.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          const radius = 150;
          if (dist > 0.01 && dist < radius) {
            const force = (1 - dist / radius) * 34 * shape.depth;
            tx = (dx / dist) * force;
            ty = (dy / dist) * force;
          }
        }
        shape.ox += (tx - shape.ox) * 0.06;
        shape.oy += (ty - shape.oy) * 0.06;
      }
      draw(now);
      raf = window.requestAnimationFrame(step);
    }

    function start() {
      if (running || motionQuery.matches || !visible || document.hidden) return;
      running = true;
      raf = window.requestAnimationFrame(step);
    }
    function stop() {
      running = false;
      window.cancelAnimationFrame(raf);
    }

    function onPointerMove(event) {
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
      pointer.active = pointer.x >= -80 && pointer.y >= -80
        && pointer.x <= rect.width + 80 && pointer.y <= rect.height + 80;
    }
    function onPointerLeave() { pointer.active = false; }
    function onMotionChange() {
      if (motionQuery.matches) { stop(); draw(0); } else { start(); }
    }
    function onVisibility() { if (document.hidden) stop(); else start(); }

    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas.parentElement);
    const intersection = new IntersectionObserver(
      (entries) => { visible = entries[0]?.isIntersecting !== false; if (visible) start(); else stop(); },
      { threshold: 0 },
    );
    intersection.observe(canvas);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);
    motionQuery.addEventListener?.('change', onMotionChange);
    if (motionQuery.matches) draw(0); else start();

    return () => {
      stop();
      resizeObserver.disconnect();
      intersection.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerMove);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      motionQuery.removeEventListener?.('change', onMotionChange);
    };
  }, [variant, density]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`geo-bg ${className}`}
    />
  );
}
