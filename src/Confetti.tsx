import { useEffect, useRef } from "react";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rot: number;
  vr: number;
  tilt: number;
  vt: number;
  circle: boolean;
};

const PALETTES: Record<number, string[]> = {
  1: ["#ffcc3c", "#ffaa00", "#ffe57f", "#008f73", "#ff846a", "#4880d3"],
  2: ["#6ea8fe", "#c8dcff", "#ffcc3c", "#65d6b4", "#ff846a", "#182f43"],
  3: ["#ff9b71", "#ffcaa6", "#ffcc3c", "#65d6b4", "#4880d3", "#b8a6ff"],
};

function spawnBurst(
  list: Particle[],
  width: number,
  height: number,
  colors: string[],
  count: number,
) {
  for (let i = 0; i < count; i++) {
    const mode = i % 3;
    const fromLeft = mode === 0;
    const fromRight = mode === 1;
    const x = fromLeft
      ? width * (0.04 + Math.random() * 0.14)
      : fromRight
        ? width * (0.82 + Math.random() * 0.14)
        : width * (0.15 + Math.random() * 0.7);
    const y =
      mode === 2
        ? -12 - Math.random() * 60
        : height * (0.62 + Math.random() * 0.25);
    const vx = fromLeft
      ? 2.2 + Math.random() * 5.8
      : fromRight
        ? -(2.2 + Math.random() * 5.8)
        : (Math.random() - 0.5) * 4;
    const vy =
      mode === 2 ? 1.5 + Math.random() * 3.5 : -(7.5 + Math.random() * 7.5);
    list.push({
      x,
      y,
      vx,
      vy,
      w: 7 + Math.random() * 6,
      h: 4 + Math.random() * 6,
      color: colors[i % colors.length],
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.18,
      tilt: Math.random() * Math.PI,
      vt: 0.08 + Math.random() * 0.1,
      circle: i % 5 === 0,
    });
  }
}

/** Full-viewport celebratory confetti canvas for podium winners. */
export function Confetti({ rank }: { rank: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const colors = PALETTES[rank] ?? PALETTES[1];
    const baseCount = rank === 1 ? 80 : rank === 2 ? 64 : 52;
    const particles: Particle[] = [];
    spawnBurst(particles, width, height, colors, baseCount);

    const secondWave = window.setTimeout(() => {
      spawnBurst(
        particles,
        width,
        height,
        colors,
        Math.round(baseCount * 0.65),
      );
    }, 450);

    const start = performance.now();
    let last = start;
    let raf = 0;

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 16.667, 2.5);
      last = now;
      const elapsed = now - start;
      const fade =
        elapsed > 3600 ? Math.max(0, 1 - (elapsed - 3600) / 1200) : 1;

      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = fade;

      let alive = 0;
      for (const p of particles) {
        p.vx *= Math.pow(0.988, dt);
        p.vy = p.vy * Math.pow(0.992, dt) + 0.22 * dt;
        p.x += (p.vx + Math.sin(p.tilt) * 0.45) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.tilt += p.vt * dt;

        if (p.y > height + 30) continue;
        alive++;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(p.tilt))));
        ctx.fillStyle = p.color;
        if (p.circle) {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }

      if (alive > 0 && fade > 0) raf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, width, height);
    };

    raf = requestAnimationFrame(frame);
    return () => {
      clearTimeout(secondWave);
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [rank]);

  return <canvas ref={ref} className="confettiCanvas" aria-hidden="true" />;
}
