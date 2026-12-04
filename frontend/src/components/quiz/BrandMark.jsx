// «Шоқжұлдыз» белгісі: төрт жұлдыз бір сызықпен, жанында атауы.
export default function BrandMark({ sub = 'JUZ40' }) {
  return (
    <span className="qg-mark">
      <svg viewBox="0 0 40 28" aria-hidden="true" focusable="false">
        <polyline points="4,22 14,8 24,16 36,4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity=".55" />
        <circle cx="4" cy="22" r="2.6" /><circle cx="14" cy="8" r="3.2" /><circle cx="24" cy="16" r="2.4" /><circle cx="36" cy="4" r="3.4" />
      </svg>
      <span className="qg-mark__txt"><b>Шоқжұлдыз</b>{sub && <small>{sub}</small>}</span>
    </span>
  );
}
