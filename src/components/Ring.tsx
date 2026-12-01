interface Segment {
  value: number;
  color: string;
}

interface Props {
  /** one value, or several stacked segments (e.g. resting + active) */
  value?: number;
  segments?: Segment[];
  max: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: React.ReactNode;
  label?: string;
  glow?: boolean;
}

/** A thin progress ring; a single value past 100 % wraps once more in the "over" tone. */
export default function Ring({ value = 0, segments, max, size = 120, stroke = 8, color = 'var(--ink)', track = 'var(--track)', children, label, glow }: Props) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const mid = size / 2;

  let arcs: { from: number; to: number; color: string }[];
  if (segments) {
    let at = 0;
    arcs = segments.map((s) => {
      const from = at;
      at = Math.min(1, at + (max > 0 ? s.value / max : 0));
      return { from, to: at, color: s.color };
    });
  } else {
    const p = max > 0 ? value / max : 0;
    arcs = [{ from: 0, to: Math.min(p, 1), color }];
    if (p > 1) arcs.push({ from: 0, to: Math.min(p - 1, 1), color: 'var(--over)' });
  }

  return (
    <div className={`ring ${glow ? 'ring--glow' : ''}`} style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={mid} cy={mid} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {arcs
          .filter((a) => a.to > a.from)
          .map((a, i) => (
            <circle
              key={i}
              cx={mid}
              cy={mid}
              r={r}
              fill="none"
              stroke={a.color}
              strokeWidth={stroke}
              strokeLinecap={segments ? 'butt' : 'round'}
              strokeDasharray={`${(a.to - a.from) * c} ${c}`}
              transform={`rotate(${-90 + a.from * 360} ${mid} ${mid})`}
              className="ring__arc"
            />
          ))}
      </svg>
      <div className="ring__center">{children}</div>
    </div>
  );
}
