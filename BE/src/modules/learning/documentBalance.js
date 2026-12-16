// Round-robin by document, then by source order within each document.
// A long first PDF must not consume the whole evidence budget.
export function interleaveDocuments(values) {
  const byDocument = new Map();
  for (const value of values) {
    const id = value.ma_tai_lieu || value.ma_doan_tai_lieu;
    if (!byDocument.has(id)) byDocument.set(id, []);
    byDocument.get(id).push(value);
  }
  const result = [];
  let queues = [...byDocument.values()];
  for (let index = 0; queues.length; index++) {
    const next = [];
    for (const queue of queues) {
      result.push(queue[index]);
      if (queue.length > index + 1) next.push(queue);
    }
    queues = next;
  }
  return result;
}

export function sampleDocumentSources(values, limit) {
  const byDocument = new Map(),
    quotas = new Map();
  for (const value of values) {
    if (!byDocument.has(value.ma_tai_lieu)) byDocument.set(value.ma_tai_lieu, []);
    byDocument.get(value.ma_tai_lieu).push(value);
  }
  for (const value of interleaveDocuments(values).slice(0, limit))
    quotas.set(value.ma_tai_lieu, (quotas.get(value.ma_tai_lieu) || 0) + 1);
  const selected = [];
  for (const [id, count] of quotas) {
    const sources = byDocument.get(id);
    for (let index = 0; index < count; index++) {
      const position =
        count === 1
          ? Math.floor((sources.length - 1) / 2)
          : Math.floor((index * (sources.length - 1)) / (count - 1));
      selected.push(sources[position]);
    }
  }
  return interleaveDocuments(selected);
}
