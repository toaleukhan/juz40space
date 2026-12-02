import { useEffect, useMemo, useRef, useState } from 'react';
import { buildImageModel } from '../../utils/rankingImage';
import { DURATION, drawFrame, encodeWinnerVideo, loadVideoAssets } from '../../utils/winnerVideo';

// Жеңімпаз видеосы: тірі алдын ала көрініс және MP4 жүктеу.
export default function WinnerVideo({ data, onClose }) {
  const canvas = useRef(null);
  const clock = useRef(null);
  const abort = useRef(null);
  const model = useMemo(() => buildImageModel(data), [data]);
  const [assets, setAssets] = useState(null);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const busy = progress !== null;

  useEffect(() => {
    let alive = true;
    loadVideoAssets(data).then((a) => alive && setAssets(a)).catch(() => alive && setError('Видеоны дайындау мүмкін болмады'));
    return () => { alive = false; abort.current?.abort(); };
  }, [data]);

  useEffect(() => {
    if (!assets || busy) return undefined;
    const ctx = canvas.current.getContext('2d');
    let raf = 0;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = (now) => {
      clock.current ??= now;
      let t = (now - clock.current) / 1000;
      if (t > DURATION + 1) { clock.current = now; t = 0; }
      ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
      drawFrame(ctx, still ? DURATION : Math.min(t, DURATION), assets, model);
      if (!still) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [assets, model, busy]);

  const download = async () => {
    setError(''); setProgress(0);
    abort.current = new AbortController();
    try {
      const blob = await encodeWinnerVideo(assets, model, { onProgress: setProgress, signal: abort.current.signal });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = `juz40-tiktok-jenimpaz-${data.month}.mp4`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setError(err?.message || 'Видеоны жазу мүмкін болмады');
    }
    setProgress(null);
  };

  return (
    <>
      <div style={{ display: 'grid', placeItems: 'center', marginTop: 14, minHeight: 200 }}>
        {!assets && !error && <div className="tt-loading"><span className="tt-spin" />Сиқыр дайындалып жатыр…</div>}
        <canvas ref={canvas} width={540} height={960} role="img" aria-label="Жеңімпаз видеосы"
          style={{ display: assets ? 'block' : 'none', width: '100%', maxWidth: 270, borderRadius: 14, boxShadow: '0 8px 30px rgba(0,0,0,.25)' }} />
        {error && <p className="qz-alert" role="alert">{error}</p>}
      </div>
      <div className="qz-modal__actions" style={{ marginTop: 16 }}>
        <button type="button" className="qz-btn" onClick={onClose}>Жабу</button>
        <button type="button" className="qz-btn" disabled={!assets || busy} onClick={() => { clock.current = null; }}>Қайта ойнату</button>
        <button type="button" className="qz-btn qz-btn--primary" disabled={!assets || busy} onClick={download}>
          {busy ? `Жазылып жатыр… ${Math.round(progress * 100)}%` : 'Жүктеп алу (MP4)'}
        </button>
      </div>
    </>
  );
}
