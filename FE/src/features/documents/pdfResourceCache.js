// Keep recently used readers alive across citation changes and StrictMode remounts.
// Active readers are never evicted while another canvas still uses them.
export function createPdfResourceCache({ idleMs = 60000, maxIdle = 2, maxBytes = 32 * 1024 ** 2 } = {}) {
  const entries = new Map();

  function remove(key, entry) {
    if (entries.get(key) !== entry) return;
    entries.delete(key);
    clearTimeout(entry.timer);
    entry.resource.destroy();
  }

  function trim() {
    const idle = [...entries].filter(([, entry]) => entry.users === 0);
    let bytes = idle.reduce((total, [, entry]) => total + entry.resource.sizeBytes, 0);
    while (idle.length > maxIdle || bytes > maxBytes) {
      const [key, entry] = idle.shift();
      bytes -= entry.resource.sizeBytes;
      remove(key, entry);
    }
  }

  return {
    acquire(key, createResource) {
      let entry = entries.get(key);
      if (!entry) {
        entry = { resource: createResource(), users: 0, timer: undefined };
        entries.set(key, entry);
        const created = entry;
        // Failed loads must not poison subsequent attempts or leak workers.
        entry.resource.promise.then(() => trim(), () => remove(key, created));
      }
      clearTimeout(entry.timer);
      entry.users++;
      let released = false;
      return {
        promise: entry.resource.promise,
        release() {
          if (released) return;
          released = true;
          entry.users--;
          if (entry.users || entries.get(key) !== entry) return;
          // Move to the end so eviction follows the most recent use.
          entries.delete(key);
          entries.set(key, entry);
          entry.timer = setTimeout(() => remove(key, entry), idleMs);
          trim();
        },
      };
    },
    clear() {
      for (const [key, entry] of entries) remove(key, entry);
    },
  };
}
