// Кабинеттің ашық бетінің артындағы кино пленкалар (тек әсемдік).
const RIBBONS = [
  'M-140 520 C 180 380 260 700 520 660 S 900 420 1180 560 S 1500 760 1740 600',
  'M-140 1010 C 240 900 420 1080 760 960 S 1300 820 1740 960',
];
const LAYERS = ['edge', 'body', 'holes', 'mid', 'cells'];

export default function CineBackdrop() {
  return (
    <div className="cb" aria-hidden="true">
      <svg viewBox="0 0 1600 1100" preserveAspectRatio="xMidYMid slice">
        {RIBBONS.map((d) => LAYERS.map((k) => <path key={d + k} d={d} className={`cb__${k}`} />))}
      </svg>
    </div>
  );
}
