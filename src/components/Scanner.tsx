import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeBarcode } from '../lib/barcode';
import type { Detector } from '../lib/detector';
import { Icon } from './ui';

type Cam = 'off' | 'starting' | 'on' | 'error';

interface Props {
  /** компьютер: главный путь — ввести цифры, камера по кнопке */
  desktop: boolean;
  /** найден код (с камеры или введён): ищем продукт; сканер закроется снаружи */
  onCode: (code: string) => Promise<void>;
  onClose: () => void;
}

function cameraError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Нет доступа к камере. Разрешите его (на iPhone: Настройки → Safari → Камера → «Разрешить») или введите цифры ниже.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError')
    return 'Камера не найдена. Введите цифры штрих-кода ниже.';
  if (name === 'NotReadableError') return 'Камера занята другим приложением. Закройте его или введите цифры ниже.';
  return 'Не получилось включить камеру. Введите цифры штрих-кода ниже.';
}

/** Сканер штрих-кода: камера (если есть) и ввод цифр вручную */
export default function Scanner({ desktop, onCode, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runRef = useRef(0);
  // свежий обработчик без перезапуска камеры при каждой перерисовке
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const canCamera = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  const [cam, setCam] = useState<Cam>('off');
  const [camMsg, setCamMsg] = useState('');
  const [hasCamera, setHasCamera] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const stopCamera = useCallback(() => {
    runRef.current++;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const submit = useCallback(
    async (code: string) => {
      setBusy(true);
      setError('');
      try {
        await onCodeRef.current(code);
      } catch {
        setError('Не удалось найти продукт. Попробуйте ещё раз.');
        setBusy(false);
      }
    },
    [],
  );

  const startCamera = useCallback(async () => {
    if (!canCamera) {
      setCam('error');
      setCamMsg('Камера здесь недоступна. Введите цифры штрих-кода ниже.');
      return;
    }
    stopCamera();
    const run = runRef.current;
    setCam('starting');
    setCamMsg('');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch (e) {
      if (run === runRef.current) {
        setCam('error');
        setCamMsg(cameraError(e));
      }
      return;
    }
    if (run !== runRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    streamRef.current = stream;
    const video = videoRef.current!;
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      /* autoplay muted playsinline обычно проходит; кадры всё равно идут */
    }
    setCam('on');

    let detector: Detector;
    try {
      const { createDetector } = await import('../lib/detector');
      detector = await createDetector();
    } catch {
      if (run === runRef.current) {
        stopCamera();
        setCam('error');
        setCamMsg('Не удалось запустить распознавание. Введите цифры штрих-кода ниже.');
      }
      return;
    }

    const tick = async () => {
      if (run !== runRef.current) return;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        try {
          const found = await detector.detect(video);
          for (const r of found) {
            const code = normalizeBarcode(r.rawValue);
            if (code && run === runRef.current) {
              navigator.vibrate?.(60);
              stopCamera();
              setCam('off');
              setText(code);
              void submit(code);
              return;
            }
          }
        } catch {
          /* кадр не прочитался — пробуем следующий */
        }
      }
      if (run === runRef.current) setTimeout(tick, 150);
    };
    void tick();
  }, [canCamera, stopCamera, submit]);

  // телефон: камера включается сразу; компьютер: только узнаём, есть ли она
  useEffect(() => {
    if (!desktop) void startCamera();
    else if (canCamera && navigator.mediaDevices.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((d) => setHasCamera(d.some((x) => x.kind === 'videoinput')))
        .catch(() => setHasCamera(false));
    }
    return stopCamera;
  }, [desktop, startCamera, stopCamera, canCamera]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const code = normalizeBarcode(text);
    if (!code) {
      setError(text.trim() ? 'В штрих-коде 8 или 13 цифр. Проверьте, все ли введены.' : 'Введите цифры под полосками штрих-кода.');
      return;
    }
    stopCamera();
    if (cam === 'on' || cam === 'starting') setCam('off');
    void submit(code);
  };

  const manual = (
    <form className="scan-manual" onSubmit={onManual} noValidate>
      <label htmlFor="scan-code" className="scan-label">
        {desktop ? 'Введите цифры штрих-кода' : 'Или введите цифры штрих-кода'}
      </label>
      <div className="scan-row">
        <input
          id="scan-code"
          className="input"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="8 или 13 цифр"
          value={text}
          autoFocus={desktop}
          onChange={(e) => {
            setText(e.target.value);
            setError('');
          }}
        />
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? 'Ищем…' : 'Найти'}
        </button>
      </div>
      {error ? (
        <p role="alert" className="scan-error">
          {error}
        </p>
      ) : (
        <p className="small muted">Цифры напечатаны под полосками на упаковке</p>
      )}
    </form>
  );

  const frame = (
    <div className="scan-frame" aria-hidden="true">
      <svg viewBox="0 0 300 180" preserveAspectRatio="none" fill="none" strokeWidth="5" strokeLinecap="round">
        <path d="M3 40V23a20 20 0 0 1 20-20h17" />
        <path d="M260 3h17a20 20 0 0 1 20 20v17" />
        <path d="M297 140v17a20 20 0 0 1-20 20h-17" />
        <path d="M40 177H23a20 20 0 0 1-20-20v-17" />
      </svg>
      <span className="scan-line" />
    </div>
  );

  const live = cam === 'on' || cam === 'starting';

  /* ---------- компьютер: окно по центру, камера по желанию ---------- */
  if (desktop) {
    return (
      <div className="overlay scanner-d" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Сканер штрих-кода">
          <div className="sheet-head">
            <h2 className="display">Штрих-код</h2>
            <button className="icon-btn ghost" aria-label="Закрыть" onClick={onClose}>
              <Icon name="close" size={20} />
            </button>
          </div>
          {manual}
          <div className="scan-cam-box" hidden={!live}>
            <video ref={videoRef} playsInline muted autoPlay />
            {cam === 'on' && frame}
          </div>
          {cam === 'error' && <p className="small muted">{camMsg}</p>}
          {hasCamera && !live && (
            <button className="btn btn-outline btn-block" onClick={() => void startCamera()}>
              <Icon name="camera" size={20} /> Сканировать камерой
            </button>
          )}
          {live && (
            <button className="btn btn-outline btn-block" onClick={() => (stopCamera(), setCam('off'))}>
              Выключить камеру
            </button>
          )}
        </div>
      </div>
    );
  }

  /* ---------- телефон: камера на весь экран ---------- */
  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label="Сканер штрих-кода">
      <div className="scan-view">
        <video ref={videoRef} playsInline muted autoPlay hidden={!live} />
        {cam === 'on' && frame}
        <header className="scan-top">
          <button className="scan-close" aria-label="Закрыть сканер" onClick={onClose}>
            <Icon name="close" />
          </button>
          <h1 className="display">Сканер штрих-кода</h1>
          <span style={{ width: 44 }} />
        </header>
        {cam === 'on' && (
          <div className="scan-hint">
            <b>Наведите камеру на штрих-код</b>
            <span>Узнаем продукт сами, нажимать ничего не нужно</span>
          </div>
        )}
        {cam === 'starting' && (
          <div className="scan-msg">
            <span>Включаем камеру…</span>
          </div>
        )}
        {(cam === 'error' || cam === 'off') && (
          <div className="scan-msg">
            <Icon name="barcode" size={40} stroke={1.6} />
            <span>{cam === 'error' ? camMsg : busy ? 'Ищем продукт…' : 'Камера выключена'}</span>
            {!busy && canCamera && (
              <button className="btn scan-retry" onClick={() => void startCamera()}>
                <Icon name="camera" size={20} /> {cam === 'error' ? 'Попробовать ещё раз' : 'Включить камеру'}
              </button>
            )}
          </div>
        )}
      </div>
      {manual}
    </div>
  );
}
