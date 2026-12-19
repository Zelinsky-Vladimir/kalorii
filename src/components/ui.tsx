import { useEffect, useRef, useState, type ReactNode } from 'react';

const PATHS = {
  left: <path d="M15 6l-6 6 6 6" />,
  right: <path d="M9 6l6 6-6 6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  diary: (
    <>
      <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
      <path d="M5 17a3 3 0 0 1 3-3h11" />
    </>
  ),
  chart: <path d="M6 20V12M12 20V5M18 20v-9M3 20h18" />,
  box: (
    <>
      <path d="M4 7l8-4 8 4v10l-8 4-8-4z" />
      <path d="M4 7l8 4 8-4M12 11v10" />
    </>
  ),
  settings: (
    <>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  pencil: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  barcode: <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10.5 8v8M14 8v8M17 8v8" />,
  check: <path d="M5 12l5 5 9-10" />,
  camera: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22, stroke = 2 }: { name: IconName; size?: number; stroke?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

const STAR = 'M12 3.6l2.55 5.2 5.7.83-4.13 4.02.98 5.68L12 16.65l-5.1 2.68.98-5.68-4.13-4.02 5.7-.83z';

/** Звёздочка «в избранное». Залитая — продукт в избранном. */
export function StarButton({
  on,
  name,
  onToggle,
  className = '',
  size = 20,
}: {
  on: boolean;
  name: string;
  onToggle: () => void;
  className?: string;
  size?: number;
}) {
  const label = on ? `Убрать из избранного: ${name}` : `В избранное: ${name}`;
  return (
    <button
      type="button"
      className={`icon-btn ghost star-btn${on ? ' on' : ''}${className ? ` ${className}` : ''}`}
      aria-pressed={on}
      aria-label={label}
      title={on ? 'Убрать из избранного' : 'В избранное'}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d={STAR} fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
      </svg>
    </button>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="26" fill="none" style={{ stroke: 'var(--s3)' }} strokeWidth="9" />
      <circle
        cx="32"
        cy="32"
        r="26"
        fill="none"
        stroke="#9BE36A"
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray="106 164"
        transform="rotate(-90 32 32)"
      />
    </svg>
  );
}

export function Bar({ value, max, color, thick }: { value: number; max: number; color: string; thick?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={thick ? 'bar thick' : 'bar'}>
      <div style={{ width: `${pct}%`, background: value > max ? 'var(--f)' : color }} />
    </div>
  );
}

/** Нижняя шторка на телефоне, окно по центру на компьютере. Esc закрывает. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // что было в фокусе до открытия (запоминаем при первом рисовании — до того, как поле в шторке возьмёт фокус)
  const [prev] = useState(() => document.activeElement as HTMLElement | null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    // Фокус — внутрь шторки (если её поле ввода не взяло его само). Иначе он остаётся на строке списка,
    // и после Esc у строки появляется зелёная рамка, будто она выбрана.
    if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      // Фокус возвращаем только в поле ввода (поиск). Строку списка не фокусируем — по той же причине.
      if (prev?.isConnected && prev.matches('input, textarea')) prev.focus({ preventScroll: true });
    };
  }, [prev]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} ref={ref} tabIndex={-1}>
        <div className="handle" />
        {children}
      </div>
    </div>
  );
}

export interface ToastData {
  text: string;
  action?: { label: string; run: () => void };
}

export function Toast({ data, onDone }: { data: ToastData; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 6000);
    return () => clearTimeout(t);
  }, [data, onDone]);
  return (
    <div className="toast" role="status">
      <span>{data.text}</span>
      {data.action && (
        <button
          onClick={() => {
            data.action!.run();
            onDone();
          }}
        >
          {data.action.label}
        </button>
      )}
    </div>
  );
}

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

/** Подсветка совпадения в названии (по началу слов) */
export function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim().toLowerCase().replace(/ё/g, 'е');
  if (q.length < 2) return <>{text}</>;
  const norm = text.toLowerCase().replace(/ё/g, 'е');
  const first = q.split(/\s+/)[0];
  // подсвечиваем общий префикс первого слова запроса с подходящим словом названия
  const re = /[a-zа-яіїєґ0-9]+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(norm))) {
    let k = 0;
    while (k < first.length && k < m[0].length && first[k] === m[0][k]) k++;
    if (k >= 2) {
      const s = m.index;
      return (
        <>
          {text.slice(0, s)}
          <mark>{text.slice(s, s + k)}</mark>
          {text.slice(s + k)}
        </>
      );
    }
  }
  return <>{text}</>;
}
