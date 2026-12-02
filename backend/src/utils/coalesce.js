// Бір мезгілде келген бірдей сұраныстарға жұмысты бір-ақ рет істейді:
// 100 адам бір бетті қатар ашса, базаға бір сұраныс кетеді. Нәтиже
// сақталмайды, сондықтан ескірген дерек берілмейді.
function coalesce() {
  const running = new Map();
  return (key, work) => {
    if (running.has(key)) return running.get(key);
    const p = Promise.resolve().then(work).finally(() => running.delete(key));
    running.set(key, p);
    return p;
  };
}

// Өлшемі шектеулі (байт) жадтағы кэш: ең көп уақыт қолданылмағаны шығады.
function bytesCache(maxBytes) {
  const items = new Map();
  let total = 0;
  return {
    get(key) {
      const v = items.get(key);
      if (v) { items.delete(key); items.set(key, v); }
      return v?.value;
    },
    set(key, value, size) {
      if (size > maxBytes || items.has(key)) return;
      items.set(key, { value, size });
      total += size;
      while (total > maxBytes) {
        const [oldKey, old] = items.entries().next().value;
        items.delete(oldKey);
        total -= old.size;
      }
    },
  };
}

module.exports = { coalesce, bytesCache };
