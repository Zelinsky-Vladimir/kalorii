import { useCallback, useEffect, useState } from 'react';
import { desktop } from '../lib/desktop';
import { Toast, type ToastData } from './ui';

/**
 * Приложение для Windows: обновление скачалось в фоне — кнопка «Обновить до …»
 * (на широком окне — в верхней полосе, на узком — над строкой синхронизации в дневнике).
 * На сайте и в старых версиях приложения (без этих методов в мосте) ничего не показывает.
 */
export function UpdateButton({ className = 'd-update' }: { className?: string }) {
  const [version, setVersion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const install = useCallback(() => {
    setBusy(true);
    desktop?.installUpdate?.().catch(() => setBusy(false));
  }, []);

  useEffect(() => {
    if (!desktop?.getUpdateState || !desktop.onUpdateReady) return;
    let alive = true;
    // обновление могло скачаться ещё до загрузки окна
    desktop.getUpdateState().then((v) => alive && v && setVersion(v));
    const off = desktop.onUpdateReady(({ version: v }) => {
      setVersion(v);
      setToast({ text: `Скачано обновление ${v}`, action: { label: 'Обновить', run: install } });
    });
    return () => {
      alive = false;
      off();
    };
  }, [install]);

  if (!version || !desktop?.installUpdate) return null;
  return (
    <>
      <button className={className} disabled={busy} onClick={install} title="Перезапустить Kcalm с новой версией">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" />
        </svg>
        {busy ? 'Перезапускаем…' : `Обновить до ${version}`}
      </button>
      {toast && <Toast data={toast} onDone={clearToast} />}
    </>
  );
}
