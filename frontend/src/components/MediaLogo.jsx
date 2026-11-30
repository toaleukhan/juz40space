import white from '../assets/brand/juz40-media-white.svg';
import black from '../assets/brand/juz40-media-black.svg';
import iconWhite from '../assets/brand/juz40-media-icon-white.svg';
import iconBlack from '../assets/brand/juz40-media-icon-black.svg';

// JUZ40 Media логотипі (брендбук). tone="light" — қою фонға (ақ),
// tone="dark" — ашық фонға (қара). Биіктігі бойынша масштабталады.
// icon — тек белгі (тар экранға).
export default function MediaLogo({ height = 28, tone = 'light', icon = false, className = '' }) {
  const src = icon ? (tone === 'light' ? iconWhite : iconBlack) : (tone === 'light' ? white : black);
  return (
    <img src={src} alt="JUZ40 Media" height={height}
      style={{ height, width: 'auto', display: 'block' }} className={className} draggable="false" />
  );
}
