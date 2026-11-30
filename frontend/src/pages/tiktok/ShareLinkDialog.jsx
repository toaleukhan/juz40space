import { useEffect, useState } from 'react';
import Modal from '../../components/common/Modal';
import { tiktok, errorText } from '../../services/tiktokApi';

// Жюри мен бөлімдерге жіберетін ашық есептің сілтемесі (логинсіз ашылады).
export default function ShareLinkDialog({ onClose }) {
  const [token, setToken] = useState(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    tiktok.shareLink()
      .then((r) => alive && setToken(r.token))
      .catch((err) => alive && setError(errorText(err, 'Сілтемені алу мүмкін болмады')));
    return () => { alive = false; };
  }, []);

  const url = token ? `${window.location.origin}/r/${token}` : '';

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* қолмен көшіреді */ }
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
    <Modal title="Бөлісу сілтемесі" onClose={onClose}>
      <div className="tt-apify-form tt-apify-form--solo">
        <input readOnly value={url} placeholder="…" onFocus={(e) => e.target.select()} aria-label="Ашық есептің сілтемесі" />
        <button type="button" className="qz-btn qz-btn--primary" onClick={copy} disabled={!url}>{copied ? 'Көшірілді ✓' : 'Көшіру'}</button>
      </div>
      <button type="button" className="qz-btn qz-btn--ghost tt-share-rotate" onClick={rotate} disabled={busy || !token}>
        {busy ? 'Жасалуда…' : 'Ескісін өшіріп, жаңа сілтеме жасау'}
      </button>
      {error && <p className="qz-alert" role="alert" style={{ marginTop: 12, marginBottom: 0 }}>{error}</p>}
    </Modal>
  );
}
