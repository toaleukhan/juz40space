// Жауап нұсқаларының белгілері: сәуле саны 4, 5, 6, 8 жұлдыздар
// (мағыналары answerMeta.js-те).
const starPath = (n, outer, inner, rot = -90) => {
  const pts = [];
  for (let i = 0; i < n * 2; i += 1) {
    const r = i % 2 ? inner : outer;
    const a = ((rot + (180 / n) * i) * Math.PI) / 180;
    pts.push(`${(12 + r * Math.cos(a)).toFixed(2)},${(12 + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
};
const STARS = [starPath(4, 11.5, 3.6), starPath(5, 11.5, 5), starPath(6, 11.2, 5.8), starPath(8, 11.5, 5.4, -90)];

export function ShapeIcon({ index, size = 26 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <polygon points={STARS[index] || STARS[0]} strokeLinejoin="round" />
    </svg>
  );
}

// Lucide «flame» — серияның белгісі (эмодзи емес, түсі мәтінге ілеседі).
export function FlameIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  );
}

export function CheckIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 12.500l5 5L20 6.500" />
    </svg>
  );
}

export function CrossIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function ClockIcon({ size = 46 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 6.500V12l3.500 2" />
    </svg>
  );
}

// Тәж: 1-орынның үстінде. Қарапайым геометрия (3 төбе + табан).
export function CrownIcon({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M3 18 2 7l6 5 4-8 4 8 6-5-1 11z" />
      <rect x="3" y="19.5" width="18" height="2.5" rx="1" />
    </svg>
  );
}
