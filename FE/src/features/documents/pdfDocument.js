import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import { createPdfResourceCache } from './pdfResourceCache.js';
import { sessionKey } from '../auth/useAuth.js';

GlobalWorkerOptions.workerSrc = workerUrl;
const assets = `${import.meta.env.BASE_URL}pdfjs/`;
const caches = new WeakMap();
const loaders = new WeakMap();
let nextLoader = 0;
const sessionIdentity = (session) => JSON.stringify([session?.user?.ma_nguoi_dung, session?.csrfToken]);

function cacheFor(client) {
  if (!caches.has(client)) {
    const cache = createPdfResourceCache();
    let identity = sessionIdentity(client.getQueryData(sessionKey));
    client.getQueryCache().subscribe((event) => {
      if (event.query.queryKey[0] !== sessionKey[0] || event.query.queryKey[1] !== sessionKey[1]) return;
      const next = sessionIdentity(client.getQueryData(sessionKey));
      if (next !== identity) {
        identity = next;
        cache.clear();
      }
    });
    caches.set(client, cache);
  }
  return caches.get(client);
}

export function acquirePdfDocument(client, owner, document, loadContent) {
  if (!loaders.has(loadContent)) loaders.set(loadContent, ++nextLoader);
  // Separate accounts and admin/student endpoints even for the same document ID.
  const key = JSON.stringify([owner, document.ma_tai_lieu, loaders.get(loadContent)]);
  return cacheFor(client).acquire(key, () => {
    const abort = new AbortController();
    let task;
    const resource = {
      sizeBytes: Number(document.sizeBytes) || 0,
      destroy() {
        abort.abort();
        void task?.destroy().catch(() => {});
      },
    };
    resource.promise = (async () => {
      const response = await loadContent(document.ma_tai_lieu, abort.signal);
      const bytes = new Uint8Array(await response.arrayBuffer());
      abort.signal.throwIfAborted();
      resource.sizeBytes = bytes.byteLength;
      task = getDocument({
        data: bytes, isEvalSupported: false, useSystemFonts: true,
        standardFontDataUrl: assets + 'standard_fonts/',
        cMapUrl: assets + 'cmaps/', cMapPacked: true, wasmUrl: assets + 'wasm/',
      });
      return task.promise;
    })();
    return resource;
  });
}
