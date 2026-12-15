/*
 * Распознавание штрих-кода на кадре с камеры.
 * Встроенный BarcodeDetector есть в Chrome на Android; на iPhone (Safari) и в Windows его нет —
 * там работает пакет barcode-detector (ZXing, WebAssembly). Файл .wasm лежит в нашей сборке,
 * а не на чужом CDN, поэтому сканер работает и без интернета (PWA кэширует его).
 * Модуль грузится только при открытии камеры, основной код приложения от него не растёт.
 */
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

export interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

interface NativeDetectorClass {
  new (opts: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
}

export async function createDetector(): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
  if (Native) {
    try {
      const supported = await Native.getSupportedFormats();
      const formats = FORMATS.filter((f) => supported.includes(f));
      if (formats.length) return new Native({ formats });
    } catch {
      /* перейдём на запасной вариант */
    }
  }
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
  // сразу загружаем .wasm, чтобы ошибка (если будет) показалась до начала сканирования
  await prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
    },
    fireImmediately: true,
  });
  return new BarcodeDetector({ formats: FORMATS as never });
}
