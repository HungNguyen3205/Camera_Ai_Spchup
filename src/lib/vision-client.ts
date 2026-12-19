import type { SightResult } from './vision';

/** One worker, one frame in flight, reused after photo review. No frame queue. */
export class VisionClient {
  private worker: Worker;
  private sequence = 0;
  private pending: {
    id: number;
    resolve: (value: SightResult | null) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  private readyPromise: Promise<void>;
  private broken = false;
  constructor() {
    this.worker = new Worker(new URL('../workers/vision.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.readyPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.broken = true;
        this.worker.terminate();
        reject(new Error('Model timeout'));
      }, 60000);
      this.worker.onmessage = (e: MessageEvent) => {
        if (e.data.type === 'ready') {
          clearTimeout(timer);
          resolve();
        } else if (e.data.type === 'error') {
          clearTimeout(timer);
          this.broken = true;
          this.worker.terminate();
          reject(new Error('Model unavailable'));
        } else if (this.pending && this.pending.id === e.data.id) {
          const pending = this.pending;
          this.pending = null;
          clearTimeout(pending.timer);
          pending.resolve(e.data.type === 'result' ? e.data : null);
        }
      };
      this.worker.onerror = (event) => {
        event.preventDefault();
        clearTimeout(timer);
        this.broken = true;
        this.finish();
        reject(new Error('Worker unavailable'));
      };
      const start = async () => {
        // Cache models on the first camera visit as well as later visits.
        if (
          import.meta.env.PROD &&
          'serviceWorker' in navigator &&
          !navigator.serviceWorker.controller
        ) {
          await Promise.race([
            navigator.serviceWorker.ready.catch(() => null),
            new Promise((resolve) => setTimeout(resolve, 3000)),
          ]);
        }
        if (!this.broken) this.worker.postMessage({ type: 'init' });
      };
      void start();
    });
    // The hook also awaits this promise; guard against early abandoned consumers.
    void this.readyPromise.catch(() => {});
  }
  ready() {
    return this.readyPromise;
  }
  busy() {
    return !!this.pending;
  }
  infer(bitmap: ImageBitmap, capturedAt: number): Promise<SightResult | null> {
    if (this.pending || this.broken) {
      bitmap.close();
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      const id = ++this.sequence;
      const timer = setTimeout(() => {
        this.broken = true;
        this.worker.terminate();
        this.finish();
      }, 10000);
      this.pending = { id, resolve, timer };
      this.worker.postMessage(
        { type: 'frame', id, bitmap, timestamp: performance.now(), capturedAt },
        [bitmap],
      );
    });
  }
  private finish() {
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.resolve(null);
      this.pending = null;
    }
  }
  dispose() {
    this.broken = true;
    this.finish();
    this.worker.terminate();
  }
}
let client: VisionClient | null = null;
let users = 0;
let retirement: ReturnType<typeof setTimeout> | undefined;
export function acquireVision() {
  clearTimeout(retirement);
  users++;
  client ??= new VisionClient();
  const current = client;
  let released = false;
  return {
    client: current,
    release() {
      if (released) return;
      released = true;
      users--;
      if (!users)
        retirement = setTimeout(() => {
          if (!users && client === current) {
            current.dispose();
            client = null;
          }
        }, 60000);
    },
  };
}
export function resetVision() {
  client?.dispose();
  client = null;
}
