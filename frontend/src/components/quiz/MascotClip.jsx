import { useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import '../../styles/mascotClip.css';

// Шоқжұлдыздың «тірі» жұлдыздары (Higgsfield, Seedance 2.5 видеолары).
// Ойынның күту сәттерінде шығады: күту залы, рейтинг, финал, ойыншының
// «жауап қабылданды» экраны, викторина құру беті.
//
// Видеолар әзірге Higgsfield CDN-нен ойнайды. Файлды
// assets/mascots/<аты>.mp4 етіп қосса, жергіліктісі бірінші алынады.
const LOCAL = import.meta.glob('../../assets/mascots/*.mp4', { eager: true, query: '?url', import: 'default' });
const HF = 'https://d8j0ntlcm91z4.cloudfront.net/user_3ImXM5VQDjUxtf69UH9Pb84ISAS/';
const REMOTE = {
  hello: `${HF}hf_20261204_155510_dc86a23f-804a-4a41-bb69-704052fc70a0.mp4`, // қол бұлғайтын қазақ тілі жұлдызы
  stats: `${HF}hf_20261204_161557_c98b28f0-8019-4e5f-a0e1-5725a76df471.mp4`, // графиктер, геометрия
  batyr: `${HF}hf_20261204_164305_e32dc49b-8543-4424-b86a-1e77a009bfa4.mp4`, // қалқанды батыр
  think: `${HF}hf_20261204_162932_41e48ea7-253a-4078-96e5-3a7eba3cf77a.mp4`, // пазл, логика
  laptop: `${HF}hf_20261204_160341_1917dfbf-31d8-4f97-9679-be2437bd4512.mp4`, // ноутбук, информатика
  calendar: `${HF}hf_20261204_154400_900bb234-c368-4e69-8b55-9386dc3836a7.mp4`, // күнтізбе, математика
};
const clipSrc = (name) => LOCAL[`../../assets/mascots/${name}.mp4`] || REMOTE[name] || null;

// Мобильді интернетті үнемдеу режимінде видео жүктемейміз
const saveData = () => typeof navigator !== 'undefined' && navigator.connection?.saveData === true;

export default function MascotClip({ name, className = '', loop = true, onEnded }) {
  const reduced = useReducedMotion();
  const [ready, setReady] = useState(false);
  const src = clipSrc(name);
  if (!src || reduced || saveData()) return null;
  // Видеоның қою фонын «screen» араластыруымен жоғалтамыз: қара жерлер
  // мөлдір болып кетеді, тек жарық жұлдыз қалады. Ол үшін видеоның астында
  // беттің түсіндегі оқшау қабат керек (.qg-clip::before).
  return (
    <span className={`qg-clip ${ready ? 'is-ready' : ''} ${className}`} aria-hidden="true">
      <video
        src={src}
        autoPlay
        muted
        loop={loop}
        playsInline
        preload="auto"
        onCanPlay={() => setReady(true)}
        onEnded={onEnded}
      />
    </span>
  );
}
