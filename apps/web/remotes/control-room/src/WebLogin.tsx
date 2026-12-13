import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, FlaskConical, Radar, ShieldCheck, Thermometer, Truck, Warehouse } from 'lucide-react';
import type { DemoRoleKey, LoginScreenProps } from '@sc/ui';

const ROLES: { id: DemoRoleKey; label: string; desc: string; Icon: typeof ShieldCheck }[] = [
  { id: 'supervisor', label: 'Supervisor', desc: 'Network risk, approvals & assurance', Icon: ShieldCheck },
  { id: 'dispatcher', label: 'Dispatcher', desc: 'Fleet map, dispatches & recovery', Icon: Radar },
  { id: 'buyer', label: 'Warehouse Manager', desc: 'Inventory, restock & dock receipts', Icon: Warehouse },
  { id: 'driver', label: 'Driver', desc: 'Assigned route, stops & issue reports', Icon: Truck },
];

function IsometricLogisticsHero({ reduced }: { reduced: boolean }) {
  return (
    <div className="wlogin-iso-wrap">
      <svg viewBox="0 0 640 520" className="wlogin-iso-svg" aria-hidden="true">
        <defs>
          <linearGradient id="isoFloor" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FAF7F2" />
            <stop offset="100%" stopColor="#EFE9E0" />
          </linearGradient>
          <linearGradient id="isoOrange" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FB923C" />
            <stop offset="100%" stopColor="#EA580C" />
          </linearGradient>
          <linearGradient id="isoBlue" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>
          <filter id="isoShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#1C1917" floodOpacity="0.12" />
          </filter>
        </defs>

        {/* Isometric Base Platform */}
        <polygon points="320,56 590,210 320,364 50,210" fill="url(#isoFloor)" stroke="#E5DFD5" strokeWidth="1.5" />
        <polygon points="50,210 320,364 320,384 50,230" fill="#E6DFD4" />
        <polygon points="590,210 320,364 320,384 590,230" fill="#D8CFC2" />

        {/* Subtle Isometric Road Grid Lines */}
        <g stroke="#DFD7CB" strokeWidth="1" opacity="0.75">
          <line x1="140" y1="158" x2="410" y2="312" />
          <line x1="230" y1="107" x2="500" y2="261" />
          <line x1="140" y1="261" x2="410" y2="107" />
          <line x1="230" y1="312" x2="500" y2="158" />
        </g>

        {/* Highway Route Ribbon */}
        <path
          d="M 165 245 L 265 188 L 365 246 L 475 184"
          fill="none"
          stroke="#CBD5E1"
          strokeWidth="20"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 165 245 L 265 188 L 365 246 L 475 184"
          fill="none"
          stroke="#2563EB"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="10 10"
        >
          {!reduced && <animate attributeName="stroke-dashoffset" from="40" to="0" dur="1.4s" repeatCount="indefinite" />}
        </path>

        {/* Cold-Storage Hub Building (Top-Left Isometric Block) */}
        <g filter="url(#isoShadow)">
          {/* Left wall */}
          <polygon points="110,165 175,202 175,256 110,219" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1" />
          {/* Right wall */}
          <polygon points="175,202 238,166 238,220 175,256" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1" />
          {/* Roof */}
          <polygon points="174,129 238,166 175,202 110,165" fill="#FFF7ED" stroke="#FDBA74" strokeWidth="1.2" />
          {/* Roof Cooling Unit */}
          <polygon points="174,142 198,156 174,170 150,156" fill="url(#isoOrange)" />
          <polygon points="150,156 174,170 174,180 150,166" fill="#C2410C" />
          <polygon points="198,156 174,170 174,180 198,166" fill="#9A3412" />
          {/* Loading Bay */}
          <polygon points="190,216 220,199 220,230 190,247" fill="#1E293B" />
        </g>

        {/* Destination Clinic / Depot (Right Isometric Block) */}
        <g filter="url(#isoShadow)">
          <polygon points="425,135 480,166 480,212 425,181" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1" />
          <polygon points="480,166 534,135 534,181 480,212" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1" />
          <polygon points="480,104 534,135 480,166 425,135" fill="#EFF6FF" stroke="#93C5FD" strokeWidth="1.2" />
          {/* Medical Cross Accent on Roof */}
          <polygon points="480,124 494,132 480,140 466,132" fill="url(#isoBlue)" />
        </g>

        {/* Isometric Cargo Crates on Dock */}
        <g>
          <polygon points="355,256 373,266 373,284 355,274" fill="#FDBA74" />
          <polygon points="373,266 391,256 391,274 373,284" fill="#EA580C" />
          <polygon points="373,246 391,256 373,266 355,256" fill="#FED7AA" />
        </g>

        {/* Animated Isometric Reefer Truck */}
        <g filter="url(#isoShadow)">
          {!reduced && (
            <animateTransform
              attributeName="transform"
              type="translate"
              values="0,0; 64,-36; 145,10; 218,-32; 0,0"
              keyTimes="0; 0.25; 0.55; 0.85; 1"
              dur="7.5s"
              repeatCount="indefinite"
            />
          )}
          {/* Trailer Box */}
          <polygon points="184,210 228,185 256,201 212,226" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1" />
          <polygon points="184,210 212,226 212,248 184,232" fill="#E2E8F0" />
          <polygon points="212,226 256,201 256,223 212,248" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="0.8" />
          {/* Orange Cab */}
          <polygon points="256,206 272,197 286,205 270,214" fill="#FB923C" />
          <polygon points="256,206 270,214 270,231 256,223" fill="#EA580C" />
          <polygon points="270,214 286,205 286,222 270,231" fill="#C2410C" />
          {/* Windshield */}
          <polygon points="272,213 284,206 284,214 272,221" fill="#1E293B" />
        </g>

        {/* Active Node Pulse Rings */}
        <circle cx="175" cy="240" r="7" fill="#EA580C" />
        <circle cx="480" cy="184" r="7" fill="#2563EB" />
      </svg>

      {/* Floating Glass Telemetry Pills */}
      <motion.div
        className="wlogin-iso-pill wlogin-iso-pill-top"
        animate={reduced ? undefined : { y: [0, -6, 0] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <Thermometer size={14} style={{ color: '#EA580C' }} />
        <span>Cold Chain</span>
        <strong className="mono">4.2 °C</strong>
      </motion.div>

      <motion.div
        className="wlogin-iso-pill wlogin-iso-pill-bottom"
        animate={reduced ? undefined : { y: [0, 5, 0] }}
        transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="wlogin-hud-dot" />
        <span>OSRM Route · 8-Skill Recovery</span>
      </motion.div>
    </div>
  );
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
          className="wlogin-hero wlogin-hero-iso"
          aria-hidden="true"
          initial={reduced ? false : { opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <IsometricLogisticsHero reduced={reduced} />
        </motion.aside>
      </div>
    </div>
  );
}
