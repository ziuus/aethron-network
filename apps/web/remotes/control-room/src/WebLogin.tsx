import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, FlaskConical, Radar, ShieldCheck, Truck, Warehouse } from 'lucide-react';
import type { DemoRoleKey, LoginScreenProps } from '@sc/ui';

interface SpatialNode {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  temp: string;
  hub?: boolean;
}

const NODES: SpatialNode[] = [
  { id: 'HUB-C', label: 'HUB-C · Ernakulam', x: -0.35, y: -0.1, z: 0.32, temp: '4.8°C', hub: true },
  { id: 'HUB-N', label: 'HUB-N · Thrissur', x: -0.1, y: -0.62, z: 0.24, temp: '3.9°C', hub: true },
  { id: 'HUB-S', label: 'HUB-S · Kollam', x: 0.22, y: 0.62, z: 0.2, temp: '5.1°C', hub: true },
  { id: 'CLI-K', label: 'Kozhikode Clinic', x: -0.68, y: -0.78, z: 0.14, temp: '4.2°C' },
  { id: 'KTM-M', label: 'Kottayam Medical', x: 0.34, y: 0.14, z: 0.18, temp: '2.6°C' },
  { id: 'TVM-D', label: 'Trivandrum Depot', x: 0.62, y: 0.78, z: 0.12, temp: '5.4°C' },
  { id: 'PLK-E', label: 'Palakkad East', x: 0.56, y: -0.48, z: 0.15, temp: '3.4°C' },
];

const EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [0, 4],
  [2, 5],
  [1, 6],
  [4, 6],
];

function SpatialNetwork3D({ reduced }: { reduced: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointer = useRef({ x: 0.15, y: -0.08 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let angle = 0.42;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const onMove = (e: MouseEvent) => {
      pointer.current = {
        x: (e.clientX / window.innerWidth - 0.5) * 0.45,
        y: (e.clientY / window.innerHeight - 0.5) * 0.25,
      };
    };
    window.addEventListener('mousemove', onMove, { passive: true });

    const project = (x: number, y: number, z: number, yaw: number, pitch: number, w: number, h: number) => {
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const x1 = x * cosY - y * sinY;
      const y1 = x * sinY + y * cosY;

      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const y2 = y1 * cosP - z * sinP;
      const z2 = y1 * sinP + z * cosP;

      const scale = Math.min(w, h) * 0.42;
      const depth = 2.6 + z2;
      const persp = 2.4 / depth;
      const cx = w * 0.66;
      const cy = h * 0.48;
      return {
        sx: cx + x1 * scale * persp,
        sy: cy + y2 * scale * persp * 0.72 - z * 42 * persp,
        persp,
      };
    };

    const draw = (t: number) => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);

      if (!reduced) angle += 0.0022;
      const yaw = angle + pointer.current.x;
      const pitch = 0.78 + pointer.current.y;

      // Subtle 3D architectural floor plane grid
      ctx.strokeStyle = 'rgba(120, 113, 108, 0.14)';
      ctx.lineWidth = 1;
      for (let g = -1; g <= 1; g += 0.25) {
        const a = project(-1, g, 0, yaw, pitch, w, h);
        const b = project(1, g, 0, yaw, pitch, w, h);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();

        const c = project(g, -1, 0, yaw, pitch, w, h);
        const d = project(g, 1, 0, yaw, pitch, w, h);
        ctx.beginPath();
        ctx.moveTo(c.sx, c.sy);
        ctx.lineTo(d.sx, d.sy);
        ctx.stroke();
      }

      const projected = NODES.map((n) => ({
        ...n,
        ground: project(n.x, n.y, 0, yaw, pitch, w, h),
        top: project(n.x, n.y, n.z, yaw, pitch, w, h),
      }));

      // Corridor arcs + animated cold-chain packets
      const phase = reduced ? 0.35 : (t * 0.00045) % 1;
      EDGES.forEach(([ia, ib], idx) => {
        const a = projected[ia].top;
        const b = projected[ib].top;
        const mx = (a.sx + b.sx) / 2;
        const my = (a.sy + b.sy) / 2 - 36;

        ctx.strokeStyle = 'rgba(234, 88, 12, 0.34)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.quadraticCurveTo(mx, my, b.sx, b.sy);
        ctx.stroke();

        const p = (phase + idx * 0.17) % 1;
        const inv = 1 - p;
        const px = inv * inv * a.sx + 2 * inv * p * mx + p * p * b.sx;
        const py = inv * inv * a.sy + 2 * inv * p * my + p * p * b.sy;

        ctx.fillStyle = '#EA580C';
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(234, 88, 12, 0.22)';
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fill();
      });

      // Vertical node stems & elevated 3D nodes
      for (const n of projected) {
        ctx.strokeStyle = 'rgba(234, 88, 12, 0.28)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(n.ground.sx, n.ground.sy);
        ctx.lineTo(n.top.sx, n.top.sy);
        ctx.stroke();

        ctx.fillStyle = 'rgba(28, 25, 23, 0.16)';
        ctx.beginPath();
        ctx.arc(n.ground.sx, n.ground.sy, 3.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = n.hub ? '#EA580C' : '#1C1917';
        ctx.beginPath();
        ctx.arc(n.top.sx, n.top.sy, n.hub ? 5.5 : 4.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.beginPath();
        ctx.arc(n.top.sx, n.top.sy, 2, 0, Math.PI * 2);
        ctx.fill();

        if (w > 940) {
          ctx.font = '600 11px "JetBrains Mono", monospace';
          ctx.fillStyle = 'rgba(28, 25, 23, 0.72)';
          ctx.fillText(`${n.id} · ${n.temp}`, n.top.sx + 9, n.top.sy + 4);
        }
      }

      if (!reduced) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
    };
  }, [reduced]);

  return <canvas ref={canvasRef} className="wlogin-canvas" aria-hidden="true" />;
}

const ROLE_CARDS: { id: DemoRoleKey; label: string; desc: string; Icon: typeof ShieldCheck }[] = [
  { id: 'supervisor', label: 'Supervisor', desc: 'Command Center: network risk, approvals & assurance', Icon: ShieldCheck },
  { id: 'dispatcher', label: 'Dispatcher', desc: 'Fleet Control: map tracking, dispatches & recovery', Icon: Radar },
  { id: 'buyer', label: 'Warehouse Manager', desc: 'Inventory Ops: stock risk, replenishment & dock receipts', Icon: Warehouse },
  { id: 'driver', label: 'Driver', desc: 'My Delivery: interactive route map, stops & issue reports', Icon: Truck },
];

export function WebLogin({ onLogin, onDemoLogin, onSwitchEnv, busy, error, modeLabel, demo = false }: LoginScreenProps) {
  const reduced = useReducedMotion() ?? false;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<DemoRoleKey>('supervisor');

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!demo) return onLogin(email.trim(), password);
    if (onDemoLogin) return onDemoLogin(role);
    const prefix = role === 'supervisor' ? 'super' : role === 'dispatcher' ? 'dispatch' : role;
    return onLogin(`${prefix}@sc.local`, prefix);
  };

  return (
    <div className="wlogin-root" data-testid="signin">
      <SpatialNetwork3D reduced={reduced} />
      <div className="wlogin-grid-overlay" aria-hidden="true" />

      <motion.section
        className="wlogin-card"
        initial={reduced ? false : { opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      >
        <div className="wlogin-brand">
          <div className="wlogin-brand-left">
            <img src="/aethron.svg" alt="Aethron Network" />
            <div>
              <div className="wlogin-brand-tag">Intelligence in motion.</div>
              <div className="mono" style={{ fontSize: 11, color: '#78716C' }}>
                {modeLabel}
              </div>
            </div>
          </div>
          {onSwitchEnv && (
            <button type="button" className="wlogin-mode-pill" onClick={onSwitchEnv}>
              {demo ? <ShieldCheck size={14} /> : <FlaskConical size={14} />}
              <span>{demo ? 'Live Operations' : 'Try Simulation'}</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>

        <div style={{ display: 'grid', gap: 6 }}>
          <h1 className="wlogin-title">Aethron Network</h1>
          <p className="wlogin-sub">
            {demo
              ? 'Select an operational workspace for instant isolated sandbox access.'
              : 'Sign in with your team credentials. Server-enforced RBAC opens your workspace.'}
          </p>
        </div>

        {demo ? (
          <div className="wlogin-roles">
            {ROLE_CARDS.map(({ id, label, desc, Icon }, idx) => (
              <motion.button
                key={id}
                type="button"
                className={`wlogin-role${role === id ? ' is-active' : ''}`}
                disabled={busy}
                onClick={() => {
                  setRole(id);
                  onDemoLogin?.(id);
                }}
                initial={reduced ? false : { opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.045, type: 'spring', stiffness: 420, damping: 32 }}
                whileHover={reduced ? undefined : { y: -2 }}
                whileTap={reduced ? undefined : { scale: 0.99 }}
              >
                <span className="wlogin-role-ico">
                  <Icon size={18} />
                </span>
                <span style={{ flex: 1 }}>
                  <div className="wlogin-role-title">{label}</div>
                  <div className="wlogin-role-desc">{desc}</div>
                </span>
                <ArrowRight size={15} style={{ color: '#EA580C', opacity: 0.7 }} />
              </motion.button>
            ))}
          </div>
        ) : (
          <form className="wlogin-fields" onSubmit={submit}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {ROLE_CARDS.map(({ id, label, Icon }) => (
                <span
                  key={id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 11.5,
                    fontWeight: 600,
                    padding: '4px 9px',
                    borderRadius: 8,
                    background: '#F5F5F4',
                    color: '#57534E',
                  }}
                >
                  <Icon size={12} style={{ color: '#EA580C' }} />
                  {label}
                </span>
              ))}
            </div>
            <label className="wlogin-field">
              <span>Email Address</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@organization.com"
                autoComplete="email"
                required
              />
            </label>
            <label className="wlogin-field">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                required
              />
            </label>
            {error && (
              <div className="wlogin-err" role="alert">
                {error}
              </div>
            )}
            <button type="submit" className="wlogin-submit" disabled={busy}>
              {busy ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>
        )}

        {demo && error && (
          <div className="wlogin-err" role="alert">
            {error}
          </div>
        )}
      </motion.section>

      <aside className="wlogin-stage" aria-hidden="true">
        <motion.div
          className="wlogin-hud"
          initial={reduced ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16, type: 'spring', stiffness: 300, damping: 28 }}
        >
          <div className="wlogin-hud-live">
            <span className="wlogin-hud-dot" />
            CLOSED-LOOP COLD-CHAIN CORRIDOR
          </div>
          <div className="wlogin-hud-row">
            <span>Thermal Envelope</span>
            <strong>2.0 – 8.0 °C</strong>
          </div>
          <div className="wlogin-hud-row">
            <span>Recovery Engine</span>
            <strong>8-Skill Deterministic</strong>
          </div>
          <div className="wlogin-hud-row">
            <span>Event Pipeline</span>
            <strong>PG → Debezium → WS</strong>
          </div>
        </motion.div>
      </aside>
    </div>
  );
}
