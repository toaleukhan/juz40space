import { useEffect, useRef, useState } from 'react';
import { tiktok, errorText } from '../../services/tiktokApi';

// «Бөлісу» — Google Таблицалардағыдай: сілтемесі бар кез келген адам
// логинсіз КӨРЕ алады (өзгерте алмайды). Ұпайлар ай біткен соң ашылады.
export default function ShareLinkDialog({ onClose }) {
  const [token, setToken] = useState(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    let alive = true;
    tiktok.shareLink()
      .then((r) => alive && setToken(r.token))
      .catch((err) => alive && setError(errorText(err, 'Сілтемені алу мүмкін болмады')));
    const esc = (e) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', esc);
    return () => { alive = false; window.removeEventListener('keydown', esc); };
  }, []);

  const url = token ? `${window.location.origin}/r/${token}` : '';

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* қолмен көшіреді */ }
  };

  const rotate = async () => {
    setBusy(true);
    setError('');
    try {
      setToken((await tiktok.rotateShareLink()).token);
      setCopied(false);
    } catch (err) {
      setError(errorText(err, 'Жаңа сілтеме жасау мүмкін болмады'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sh-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sh" role="dialog" aria-modal="true" aria-labelledby="sh-t">
        <h2 id="sh-t">«TikTok жарысы» бөлісу</h2>

        <div className="sh-sec">Жалпы рұқсат</div>
        <div className="sh-row">
          <span className="sh-ico" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" /></svg>
          </span>
          <span className="sh-who"><b>Сілтемесі бар кез келген адам</b><small>Логинсіз көреді · ұпайлар ай біткен соң</small></span>
          <span className="sh-role">Көру</span>
        </div>

        <div className="sh-link">
          <input readOnly value={url} placeholder="…" onFocus={(e) => e.target.select()} aria-label="Сілтеме" />
        </div>
        {error && <p className="sh-err" role="alert">{error}</p>}

        <div className="sh-foot">
          <button type="button" className="sh-btn sh-btn--ghost" onClick={copy} disabled={!url}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
            {copied ? 'Көшірілді ✓' : 'Сілтемені көшіру'}
          </button>
          <span className="sh-gap" />
          <button type="button" className="sh-link-btn" onClick={rotate} disabled={busy || !token} title="Бұрын жіберілген сілтеме жұмыс істемей қалады">
            {busy ? 'Жаңартылуда…' : 'Сілтемені жаңарту'}
          </button>
          <button type="button" className="sh-btn" onClick={onClose}>Дайын</button>
        </div>
      </div>
    </div>
  );
}
