import { useRef, useEffect } from 'react';
import { POLL } from '../utils/constants.js';

const GREEN      = '#00e676';
const GRID       = 'rgba(255,255,255,0.032)';
const AXIS_CLR   = '#3d4454';
const CARD_BG    = '#141820';
const POINT_PX   = 8;   // pixels per data point
const REFRESH_MS = POLL.dashboard; // scroll speed tied to dashboard poll rate

export default function TrafficChart({ data }) {
  const canvasRef  = useRef(null);
  const rafRef     = useRef(null);
  const stateRef   = useRef({ points: [], lastDataLen: 0, lastDataTime: null });

  // Sync incoming data; record arrival time when a new point appears
  useEffect(() => {
    if (!data?.length) return;
    const s = stateRef.current;
    if (data.length !== s.lastDataLen) {
      s.lastDataLen  = data.length;
      s.lastDataTime = performance.now();
    }
    s.points = data.slice(-90);
  }, [data]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const { width, height } = parent.getBoundingClientRect();
      canvas.width  = Math.round(width  * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width  = width  + 'px';
      canvas.style.height = height + 'px';
      // Re-apply scale after every resize (setting canvas.width resets the context)
      canvas.getContext('2d').scale(dpr, dpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas.parentElement);

    const draw = (now) => {
      const s        = stateRef.current;
      const { points, lastDataTime } = s;
      const ctx      = canvas.getContext('2d');
      const W        = canvas.width  / dpr;
      const H        = canvas.height / dpr;

      ctx.clearRect(0, 0, W, H);

      const PAD = { l: 48, r: 16, t: 16, b: 28 };
      const CW  = W - PAD.l - PAD.r;
      const CH  = H - PAD.t - PAD.b;

      if (points.length < 2) {
        rafRef.current = requestAnimationFrame(draw);
        return;
      }

      // Continuous scroll: age since last new data point → pixels to shift
      const age      = lastDataTime !== null ? now - lastDataTime : 0;
      const scrollPx = Math.min((age / REFRESH_MS) * POINT_PX, POINT_PX * 1.6);

      const rightX = PAD.l + CW;
      const getX   = (i) => rightX - (points.length - 1 - i) * POINT_PX - scrollPx;
      const vals   = points.map(p => p.packets || 0);
      const maxVal = Math.max(...vals, 10) * 1.2;
      const getY   = (v) => PAD.t + CH - Math.min(1, v / maxVal) * CH;

      // ── Grid + Y-axis labels ──────────────────────────────────────────────
      for (let i = 0; i <= 4; i++) {
        const y = PAD.t + CH * i / 4;
        const v = maxVal * (1 - i / 4);
        ctx.strokeStyle = GRID;
        ctx.lineWidth   = 1;
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        ctx.moveTo(PAD.l, y);
        ctx.lineTo(W - PAD.r, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle  = AXIS_CLR;
        ctx.font       = '9px "Fira Code", monospace';
        ctx.textAlign  = 'right';
        ctx.fillText(v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v), PAD.l - 5, y + 3);
      }

      // ── Clip to chart area ────────────────────────────────────────────────
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD.l, PAD.t - 1, CW + 1, CH + 2);
      ctx.clip();

      // Collect visible points
      const vis = [];
      for (let i = 0; i < points.length; i++) {
        const x = getX(i);
        if (x > PAD.l - POINT_PX * 2 && x <= rightX + POINT_PX) {
          vis.push({ x, y: getY(points[i].packets || 0) });
        }
      }

      if (vis.length >= 2) {
        // ── Filled area ───────────────────────────────────────────────────
        ctx.beginPath();
        ctx.moveTo(vis[0].x, PAD.t + CH);
        ctx.lineTo(vis[0].x, vis[0].y);
        for (let i = 1; i < vis.length; i++) {
          const mx = (vis[i - 1].x + vis[i].x) / 2;
          ctx.bezierCurveTo(mx, vis[i - 1].y, mx, vis[i].y, vis[i].x, vis[i].y);
        }
        ctx.lineTo(vis[vis.length - 1].x, PAD.t + CH);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, PAD.t, 0, PAD.t + CH);
        grad.addColorStop(0,   'rgba(0,230,118,0.26)');
        grad.addColorStop(0.65,'rgba(0,230,118,0.05)');
        grad.addColorStop(1,   'rgba(0,230,118,0.00)');
        ctx.fillStyle = grad;
        ctx.fill();

        // ── Stroke line ───────────────────────────────────────────────────
        ctx.beginPath();
        ctx.moveTo(vis[0].x, vis[0].y);
        for (let i = 1; i < vis.length; i++) {
          const mx = (vis[i - 1].x + vis[i].x) / 2;
          ctx.bezierCurveTo(mx, vis[i - 1].y, mx, vis[i].y, vis[i].x, vis[i].y);
        }
        ctx.strokeStyle = GREEN;
        ctx.lineWidth   = 1.5;
        ctx.stroke();
      }

      // ── Live dot (pulsing) at the newest point ────────────────────────
      if (vis.length > 0) {
        const { x, y } = vis[vis.length - 1];
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
        // outer glow ring
        ctx.beginPath();
        ctx.arc(x, y, 5 + pulse * 3, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(0,230,118,${(0.07 + pulse * 0.06).toFixed(3)})`;
        ctx.fill();
        // solid core
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fillStyle   = GREEN;
        ctx.fill();
        ctx.strokeStyle = CARD_BG;
        ctx.lineWidth   = 1.5;
        ctx.stroke();
      }

      ctx.restore();

      // ── X-axis timestamp labels ───────────────────────────────────────
      ctx.fillStyle = AXIS_CLR;
      ctx.font      = '9px "Fira Code", monospace';
      ctx.textAlign = 'center';
      const step = Math.max(1, Math.ceil(56 / POINT_PX));
      for (let i = 0; i < points.length; i += step) {
        const x = getX(i);
        if (x > PAD.l + 10 && x < W - PAD.r - 10) {
          ctx.fillText(String(points[i].timestamp || '').slice(-8), x, H - 6);
        }
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafRef.current);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="card">
      <div className="card-head">
        <span className="card-title">Traffic Monitor</span>
        <span style={{ fontSize: 10, color: 'var(--green)', fontFamily: 'var(--mono)', letterSpacing: '0.12em' }}>
          ● LIVE FEED
        </span>
      </div>
      <div className="card-body" style={{ height: 270, padding: 0, position: 'relative' }}>
        <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, display: 'block' }} />
      </div>
    </div>
  );
}
