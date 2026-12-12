import type { ReactNode } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';

export function PageHead({
  lede,
  aside,
}: {
  title: string;
  lede?: string;
  aside?: ReactNode;
}) {
  return (
    <div className="screen-head">
      <div>{lede ? <p className="lede">{lede}</p> : null}</div>
      {aside ? <div className="screen-tools">{aside}</div> : null}
    </div>
  );
}

export function Card({
  title,
  meta,
  action,
  className = '',
  children,
}: {
  title?: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section className={`card ${className}`}>
      {title || meta || action ? (
        <header className="card-head">
          <div>
            {title ? <h3>{title}</h3> : null}
            {meta ? <p className="card-meta">{meta}</p> : null}
          </div>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
  tone = 'neutral',
  icon,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: string;
  tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'brand';
  icon?: ReactNode;
}) {
  return (
    <div className={`stat tone-${tone}`}>
      <div className="stat-label">
        {icon}
        {label}
      </div>
      <div className="stat-value">
        {value}
        {unit ? <small>{unit}</small> : null}
      </div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (value: T) => void;
  label?: string;
}) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={option.value === value}
          className={option.value === value ? 'on' : ''}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
          {option.count != null ? <span>{option.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Chip({
  children,
  tone = 'neutral',
  dot,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'brand' | 'info';
  dot?: boolean;
}) {
  return (
    <span className={`chip chip-${tone}`}>
      {dot ? <i /> : null}
      {children}
    </span>
  );
}

export function Meter({
  value,
  segments,
  height = 8,
  label,
}: {
  value?: number;
  segments?: { value: number; tone: string; label?: string }[];
  height?: number;
  label?: string;
}) {
  return (
    <div
      className="meter"
      style={{ height }}
      role="img"
      aria-label={label ?? `${Math.round((value ?? 0) * 100)} percent`}
    >
      {segments
        ? segments
            .filter((segment) => segment.value > 0)
            .map((segment, index) => (
              <span
                key={index}
                className={`meter-seg ${segment.tone}`}
                style={{ width: `${Math.max(0, Math.min(100, segment.value * 100))}%` }}
                title={segment.label}
              />
            ))
        : <span className="meter-seg brand" style={{ width: `${Math.max(0, Math.min(1, value ?? 0)) * 100}%` }} />}
    </div>
  );
}

export function Donut({
  value,
  size = 132,
  stroke = 12,
  tone = 'brand',
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: string;
  children?: ReactNode;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden>
        <circle className="donut-track" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
        <circle
          className={`donut-value ${tone}`}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="donut-mid">{children}</div>
    </div>
  );
}

export function Spark({
  points,
  width = 220,
  height = 52,
  tone = 'brand',
  fill = true,
}: {
  points: number[];
  width?: number;
  height?: number;
  tone?: string;
  fill?: boolean;
}) {
  if (points.length < 2) {
    return <div className="spark-empty" style={{ height }}>No readings</div>;
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const step = width / (points.length - 1);
  const coords = points.map((value, index) => [index * step, height - 6 - ((value - min) / span) * (height - 12)] as const);
  const path = coords.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${path} L${width},${height} L0,${height} Z`;
  return (
    <svg className={`spark ${tone}`} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }}>
      {fill ? <path className="spark-area" d={area} /> : null}
      <path className="spark-line" d={path} fill="none" />
      <circle className="spark-dot" cx={coords[coords.length - 1][0]} cy={coords[coords.length - 1][1]} r={3} />
    </svg>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search-field">
      <Search size={15} />
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="screen-empty">{children}</div>;
}

export function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button className="link-button" type="button" onClick={onClick}>
      {children}
      <ArrowUpRight size={14} />
    </button>
  );
}

export const priorityTone: Record<string, 'bad' | 'warn' | 'brand' | 'neutral'> = {
  life_safety: 'bad',
  critical: 'warn',
  essential: 'brand',
  standard: 'neutral',
};

export const severityTone: Record<string, 'bad' | 'warn' | 'brand' | 'neutral'> = {
  critical: 'bad',
  urgent: 'warn',
  warning: 'brand',
  info: 'neutral',
};

export function productTone(productId: string, index = 0) {
  const tones = ['teal', 'amber', 'violet', 'sky'];
  const numeric = Number(productId.replace(/\D/g, ''));
  return tones[(Number.isFinite(numeric) ? numeric : index) % tones.length];
}
