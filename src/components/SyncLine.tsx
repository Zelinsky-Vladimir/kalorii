import { useSyncStatus, type SyncStatus } from '../lib/sync';
import { UpdateButton } from './UpdateButton';

const time = (ms: number) => new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function syncText(s: SyncStatus): { text: string; color: string } {
  switch (s.state) {
    case 'off':
      return { text: 'Данные хранятся на этом устройстве', color: 'var(--muted2)' };
    case 'loading':
      return { text: 'Проверяем вход…', color: 'var(--muted2)' };
    case 'signed-out':
      return { text: 'Только на этом устройстве', color: 'var(--muted2)' };
    case 'syncing':
      return { text: 'Синхронизация…', color: 'var(--p)' };
    case 'offline':
      return {
        text: s.pending ? `Нет интернета · ${s.pending} изм. сохранены на устройстве` : 'Нет интернета · всё сохранено',
        color: 'var(--f)',
      };
    case 'error':
      return { text: 'Не удалось синхронизировать · повторим позже', color: 'var(--f)' };
    default:
      if (s.pending) return { text: `Ждёт отправки: ${s.pending}`, color: 'var(--p)' };
      return { text: s.lastSyncAt ? `Синхронизировано · ${time(s.lastSyncAt)}` : 'Синхронизировано', color: 'var(--acc-text)' };
  }
}

/** Компьютер: состояние синхронизации в верхней полосе; если не вошли — кнопка «Войти»; скачано обновление — «Обновить» */
export function SyncBadge({ onLogin }: { onLogin: () => void }) {
  const s = useSyncStatus();
  const { text, color } = syncText(s);
  return (
    <div className="d-sync">
      <UpdateButton />
      <span className="d-sync-text" role="status">
        <span className="dot" style={{ background: color }} />
        {text}
      </span>
      {s.state === 'signed-out' && (
        <button className="d-login" onClick={onLogin}>
          Войти
        </button>
      )}
    </div>
  );
}

/** Строка состояния синхронизации; если не вошли — ссылка «Войти» */
export function SyncLine({ onLogin, style }: { onLogin: () => void; style?: React.CSSProperties }) {
  const s = useSyncStatus();
  const { text, color } = syncText(s);
  return (
    <>
      <UpdateButton className="m-update" />
      <div className="sync-line" style={style} role="status">
        <span className="dot" style={{ width: 7, height: 7, background: color }} />
        {text}
        {s.state === 'signed-out' && (
          <button
            onClick={onLogin}
            style={{ border: 0, background: 'transparent', color: 'var(--acc-text)', fontWeight: 600, padding: '4px 2px', fontSize: 12 }}
          >
            · Войти
          </button>
        )}
      </div>
    </>
  );
}
