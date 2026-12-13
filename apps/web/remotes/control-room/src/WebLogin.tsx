import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, FlaskConical, Radar, ShieldCheck, Truck, Warehouse } from 'lucide-react';
import type { DemoRoleKey, LoginScreenProps } from '@sc/ui';

const ROLES: { id: DemoRoleKey; label: string; desc: string; Icon: typeof ShieldCheck }[] = [
  { id: 'supervisor', label: 'Supervisor', desc: 'Network risk, approvals & assurance', Icon: ShieldCheck },
  { id: 'dispatcher', label: 'Dispatcher', desc: 'Fleet map, dispatches & recovery', Icon: Radar },
  { id: 'buyer', label: 'Warehouse Manager', desc: 'Inventory, restock & dock receipts', Icon: Warehouse },
  { id: 'driver', label: 'Driver', desc: 'Assigned route, stops & issue reports', Icon: Truck },
];

function AuroraMonolith({ reduced }: { reduced: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (t: number) => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const s = reduced ? 0 : t * 0.00035;

      ctx.fillStyle = '#141210';
      ctx.fillRect(0, 0, w, h);

      const orbs = [
        { x: w * (0.55 + Math.sin(s * 1.1) * 0.16), y: h * (0.38 + Math.cos(s * 0.9) * 0.14), r: Math.max(w, h) * 0.56, c: 'rgba(234, 88, 12, 0.42)' },
        { x: w * (0.32 + Math.cos(s * 0.8) * 0.15), y: h * (0.68 + Math.sin(s * 1.2) * 0.12), r: Math.max(w, h) * 0.48, c: 'rgba(249, 115, 22, 0.24)' },
        { x: w * (0.76 + Math.sin(s * 0.7) * 0.1), y: h * (0.72 + Math.cos(s * 1.0) * 0.12), r: Math.max(w, h) * 0.42, c: 'rgba(154, 52, 18, 0.34)' },
      ];

      for (const orb of orbs) {
        const g = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
        g.addColorStop(0, orb.c);
        g.addColorStop(1, 'rgba(20, 18, 16, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }

      if (!reduced) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [reduced]);

  return <canvas ref={canvasRef} className="wlogin-hero-canvas" aria-hidden="true" />;
}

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
      <div className="wlogin-frame">
        <motion.section
          className="wlogin-panel"
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="wlogin-brand">
            <div className="wlogin-brand-left">
              <img src="/aethron.svg" alt="Aethron Network" />
              <span className="wlogin-brand-name">Aethron</span>
            </div>
            {onSwitchEnv && (
              <button type="button" className="wlogin-mode-pill" onClick={onSwitchEnv}>
                {demo ? <ShieldCheck size={13} /> : <FlaskConical size={13} />}
                <span>{demo ? 'Live Operations' : 'Try Simulation (1-click roles)'}</span>
                <ArrowRight size={12} />
              </button>
            )}
          </div>

          <div className="wlogin-head">
            <span className="mono wlogin-eyebrow">{modeLabel}</span>
            <h1 className="wlogin-title">Aethron Network</h1>
            <p className="wlogin-sub">
              {demo
                ? 'Choose a workspace to enter the isolated simulation.'
                : 'Sign in with your team credentials. Server-enforced RBAC opens your assigned role.'}
            </p>
          </div>

          {demo ? (
            <div className="wlogin-roles">
              {ROLES.map(({ id, label, desc, Icon }) => {
                const active = role === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`wlogin-role${active ? ' is-active' : ''}`}
                    disabled={busy}
                    onClick={() => {
                      setRole(id);
                      onDemoLogin?.(id);
                    }}
                  >
                    <span className="wlogin-role-ico">
                      <Icon size={17} strokeWidth={1.9} />
                    </span>
                    <span className="wlogin-role-copy">
                      <span className="wlogin-role-title">{label}</span>
                      <span className="wlogin-role-desc">{desc}</span>
                    </span>
                    <ArrowRight size={15} className="wlogin-role-arrow" />
                  </button>
                );
              })}
            </div>
          ) : (
            <form className="wlogin-fields" onSubmit={submit}>
              <div className="wlogin-role-chips" role="group" aria-label="Operational roles">
                {ROLES.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className={`wlogin-role-chip${role === id ? ' is-active' : ''}`}
                    onClick={() => setRole(id)}
                    title="Role is enforced by your Live account credentials; use Try Simulation for 1-click role switching"
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                  </button>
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
                {busy ? 'Authenticating…' : 'Sign In'}
              </button>
            </form>
          )}

          {demo && error && (
            <div className="wlogin-err" role="alert">
              {error}
            </div>
          )}
        </motion.section>

        <motion.aside
          className="wlogin-hero"
          aria-hidden="true"
          initial={reduced ? false : { opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <AuroraMonolith reduced={reduced} />
          <div className="wlogin-hero-center">
            <div className="wlogin-hero-ring">
              <img src="/aethron.svg" alt="" />
            </div>
            <div className="wlogin-hero-heading">Intelligence in motion.</div>
            <div className="wlogin-hero-sub">Requirement-centric cold-chain recovery</div>
          </div>
          <div className="wlogin-hero-caption">
            <span className="wlogin-hud-dot" />
            <span>Closed-loop SLA</span>
            <span className="mono">2–8 °C</span>
          </div>
        </motion.aside>
      </div>
    </div>
  );
}
