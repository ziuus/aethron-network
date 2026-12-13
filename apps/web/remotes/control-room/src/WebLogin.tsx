import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, FlaskConical, Radar, ShieldCheck, Truck, Warehouse } from 'lucide-react';
import type { DemoRoleKey, LoginScreenProps } from '@sc/ui';

const ROLES: { id: DemoRoleKey; label: string; desc: string; Icon: typeof ShieldCheck }[] = [
  { id: 'supervisor', label: 'Supervisor', desc: 'Network risk, approvals & assurance', Icon: ShieldCheck },
  { id: 'dispatcher', label: 'Dispatcher', desc: 'Fleet map, dispatches & recovery', Icon: Radar },
  { id: 'buyer', label: 'Warehouse Manager', desc: 'Inventory, restock & dock receipts', Icon: Warehouse },
  { id: 'driver', label: 'Driver', desc: 'Assigned route, stops & issue reports', Icon: Truck },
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

          <AnimatePresence mode="wait" initial={false}>
            {demo ? (
              <motion.div
                key="demo-roles"
                className="wlogin-roles"
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                {ROLES.map(({ id, label, desc, Icon }, idx) => {
                  const active = role === id;
                  return (
                    <motion.button
                      key={id}
                      type="button"
                      className={`wlogin-role${active ? ' is-active' : ''}`}
                      disabled={busy}
                      initial={reduced ? false : { opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.035, type: 'spring', stiffness: 420, damping: 32 }}
                      whileHover={reduced ? undefined : { y: -2, scale: 1.006 }}
                      whileTap={reduced ? undefined : { scale: 0.99 }}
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
                    </motion.button>
                  );
                })}
              </motion.div>
            ) : (
              <motion.form
                key="live-form"
                className="wlogin-fields"
                onSubmit={submit}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="wlogin-role-chips" role="group" aria-label="Operational roles">
                  {ROLES.map(({ id, label, Icon }) => (
                    <motion.button
                      key={id}
                      type="button"
                      whileTap={reduced ? undefined : { scale: 0.96 }}
                      className={`wlogin-role-chip${role === id ? ' is-active' : ''}`}
                      onClick={() => setRole(id)}
                      title="Role is enforced by your Live account credentials; use Try Simulation for 1-click role switching"
                    >
                      <Icon size={13} />
                      <span>{label}</span>
                    </motion.button>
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
                <motion.button
                  type="submit"
                  className="wlogin-submit"
                  disabled={busy}
                  whileHover={reduced ? undefined : { y: -1 }}
                  whileTap={reduced ? undefined : { scale: 0.99 }}
                >
                  {busy ? 'Authenticating…' : 'Sign In'}
                </motion.button>
              </motion.form>
            )}
          </AnimatePresence>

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
          <img src="/transit.webp" alt="" className="wlogin-hero-img" />
          <div className="wlogin-hero-scrim" />
          <div className="wlogin-hero-caption">
            <span className="wlogin-hud-dot" />
            <span>Closed-loop cold chain</span>
            <span className="mono">2–8 °C</span>
          </div>
        </motion.aside>
      </div>
    </div>
  );
}
