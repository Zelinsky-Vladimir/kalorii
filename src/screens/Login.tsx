import { useEffect, useState } from 'react';
import { signInWithGoogle } from '../lib/supabase';
import { Logo } from '../components/ui';
import { desktop } from '../lib/desktop';

function GoogleIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A11.9 11.9 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}

const ruError = (m: string) => {
  if (/[а-яё]/i.test(m)) return m; // уже по-русски
  if (/access_denied|denied/i.test(m)) return 'Вход отменён.';
  if (/verifier|flow state|expired|invalid.*(code|grant)/i.test(m))
    return 'Не удалось завершить вход: ссылка из браузера устарела. Нажмите «Войти через Google» ещё раз.';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
  return 'Не удалось войти: ' + m;
};

export function Login({ onSkip, error: initialError }: { onSkip: () => void; error?: string }) {
  const [busy, setBusy] = useState(false);
  const [inBrowser, setInBrowser] = useState(false);
  const [error, setError] = useState(initialError ? ruError(initialError) : '');

  // в приложении для Windows вход завершается позже, когда браузер вернёт ссылку kalorii://auth —
  // ошибку оттуда тоже показываем, а не оставляем подсказку «Вход открыт в браузере»
  useEffect(() => {
    if (!initialError) return;
    setError(ruError(initialError));
    setInBrowser(false);
    setBusy(false);
  }, [initialError]);

  const google = async () => {
    setBusy(true);
    setError('');
    try {
      // на сайте браузер уходит на страницу Google; в приложении для Windows она открывается в браузере
      if ((await signInWithGoogle()) === 'external') {
        setInBrowser(true);
        setBusy(false);
      }
    } catch (e) {
      setError(ruError((e as Error).message));
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 24, maxWidth: 440, margin: '0 auto' }}>
      <Logo size={64} />
      <h1 className="display" style={{ fontSize: 28, lineHeight: '34px', marginTop: 8 }}>
        Вход для синхронизации
      </h1>
      <p className="muted" style={{ fontSize: 15, lineHeight: '22px' }}>
        Без входа всё работает и хранится на этом устройстве. Войдите одним аккаунтом Google на телефоне и на компьютере,
        и данные будут общими.
      </p>

      <button
        className="btn btn-lg btn-block"
        style={{ background: '#fff', color: '#1f1f1f', marginTop: 12, border: '1px solid var(--google-btn-border)' }}
        disabled={busy}
        onClick={google}
      >
        <GoogleIcon /> Войти через Google
      </button>
      <p
        className="small"
        style={{ textAlign: 'center', lineHeight: '19px', color: inBrowser ? 'var(--acc-text)' : 'var(--muted)' }}
      >
        {inBrowser
          ? 'Вход открыт в браузере. Выберите аккаунт Google — браузер спросит, открыть ли Kcalm, нажмите «Открыть».'
          : desktop
            ? 'Откроется браузер со страницей Google. После выбора аккаунта вы вернётесь в приложение.'
            : 'Откроется страница Google. После выбора аккаунта вы вернётесь в приложение.'}
      </p>

      {error && (
        <p role="alert" style={{ color: 'var(--danger)', fontSize: 14, lineHeight: '20px' }}>
          {error}
        </p>
      )}

      <button className="btn btn-block" style={{ background: 'transparent', color: 'var(--muted)' }} onClick={onSkip}>
        Продолжить без входа
      </button>
    </div>
  );
}
