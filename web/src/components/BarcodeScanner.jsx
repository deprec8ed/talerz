import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Camera, Flashlight, Keyboard } from 'lucide-react';
import { haptic } from '../util.js';

// ZXing is ~400 kB, so it is only downloaded the first time someone scans.
let readerPromise;
function getReader() {
  readerPromise ??= Promise.all([import('@zxing/browser'), import('@zxing/library')]).then(([b, l]) => {
    const hints = new Map([
      [
        l.DecodeHintType.POSSIBLE_FORMATS,
        [l.BarcodeFormat.EAN_13, l.BarcodeFormat.EAN_8, l.BarcodeFormat.UPC_A, l.BarcodeFormat.UPC_E],
      ],
      [l.DecodeHintType.TRY_HARDER, true],
    ]);
    return new b.BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 80 });
  });
  return readerPromise;
}

/** Live camera needs HTTPS (or localhost). On plain http the phone can still take a photo. */
export const liveCameraAvailable = () => Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia);

/**
 * Full-screen barcode scanner. Calls onDetected("5900512320359") once, then the parent closes it.
 * Falls back to a photo (works without HTTPS) and to typing the number.
 */
export function BarcodeScanner({ onDetected, onClose }) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const doneRef = useRef(false);
  const [live] = useState(liveCameraAvailable);
  const [status, setStatus] = useState(live ? 'starting' : 'photo'); // starting | scanning | photo | error
  const [error, setError] = useState('');
  const [torch, setTorch] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  const finish = (code) => {
    if (doneRef.current) return;
    doneRef.current = true;
    controlsRef.current?.stop();
    haptic();
    navigator.vibrate?.([10, 40, 10]);
    onDetected(code);
  };

  useEffect(() => {
    if (!live) return undefined;
    let cancelled = false;
    getReader()
      .then((reader) =>
        reader.decodeFromConstraints(
          {
            audio: false,
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          },
          videoRef.current,
          (result) => {
            if (result && !cancelled) finish(result.getText());
          },
        ),
      )
      .then((controls) => {
        if (cancelled) return controls.stop();
        controlsRef.current = controls;
        setStatus('scanning');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        setError(
          err?.name === 'NotAllowedError'
            ? 'Camera access was blocked. Allow it in Settings → Safari → Camera, or take a photo instead.'
            : 'Couldn’t start the camera. Take a photo of the barcode instead.',
        );
      });
    return () => {
      cancelled = true;
      controlsRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  async function fromPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    const url = URL.createObjectURL(file);
    try {
      const reader = await getReader();
      const result = await reader.decodeFromImageUrl(url);
      finish(result.getText());
    } catch {
      setError('No barcode found in that photo. Get closer, keep it sharp and fill the frame with the stripes.');
    } finally {
      URL.revokeObjectURL(url);
      setBusy(false);
    }
  }

  async function toggleTorch() {
    try {
      await controlsRef.current?.switchTorch?.(!torch);
      setTorch(!torch);
    } catch {
      /* not supported on this phone */
    }
  }

  const submitTyped = (e) => {
    e.preventDefault();
    const code = typed.replace(/\D/g, '');
    if (code.length >= 8) finish(code);
  };

  return createPortal(
    <div className="scanner" role="dialog" aria-label="Scan a barcode">
      {live && <video ref={videoRef} className="scanner-video" playsInline muted autoPlay />}
      <div className="scanner-shade">
        <header className="scanner-top">
          <button className="scanner-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
          <span>Scan a barcode</span>
          {controlsRef.current?.switchTorch ? (
            <button className={`scanner-btn ${torch ? 'on' : ''}`} onClick={toggleTorch} aria-label="Torch">
              <Flashlight size={20} />
            </button>
          ) : (
            <span className="scanner-btn-spacer" />
          )}
        </header>

        <div className="scanner-middle">
          {status === 'scanning' || status === 'starting' ? (
            <div className="scanner-frame">
              <i className="c tl" />
              <i className="c tr" />
              <i className="c bl" />
              <i className="c br" />
              {status === 'scanning' && <span className="scanner-laser" />}
            </div>
          ) : (
            <div className="scanner-msg">
              <Camera size={40} />
              <p>
                {status === 'photo'
                  ? 'Take a photo of the barcode. (The live camera needs the app on HTTPS.)'
                  : error}
              </p>
            </div>
          )}
          {status === 'scanning' && <p className="scanner-hint">Point at the barcode. It scans by itself.</p>}
          {status === 'starting' && <p className="scanner-hint">Starting camera…</p>}
          {error && status !== 'error' && <p className="scanner-error">{error}</p>}
        </div>

        <footer className="scanner-bottom">
          {typing ? (
            <form className="scanner-type" onSubmit={submitTyped}>
              <input
                autoFocus
                inputMode="numeric"
                placeholder="5900…"
                value={typed}
                onChange={(e) => setTyped(e.target.value.replace(/[^\d]/g, ''))}
              />
              <button className="btn btn-primary" disabled={typed.length < 8}>
                Look up
              </button>
            </form>
          ) : (
            <>
              <label className={`scanner-pill ${status === 'photo' || status === 'error' ? 'primary' : ''}`}>
                <Camera size={18} /> {busy ? 'Reading…' : 'Take a photo'}
                <input type="file" accept="image/*" capture="environment" onChange={fromPhoto} hidden />
              </label>
              <button className="scanner-pill" onClick={() => setTyping(true)}>
                <Keyboard size={18} /> Type the number
              </button>
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
