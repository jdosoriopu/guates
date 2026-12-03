// localStorage and sessionStorage can be blocked (the getter throws), unreadable or full. This wrapper never throws:
// what the browser will not keep lives in memory for the life of the page, and persistent() says which it is.
export function safeStorage(getStore) {
  let store = null;
  let unreadable = false;
  try {
    store = getStore() ?? null;
  } catch {
    store = null;
  }
  // Keys whose latest value the store refused; null marks one that was removed.
  const memory = new Map();

  return {
    getItem(key) {
      if (memory.has(key)) return memory.get(key);
      try {
        return store ? store.getItem(key) : null;
      } catch {
        unreadable = true;
        return null;
      }
    },
    setItem(key, value) {
      try {
        store.setItem(key, value);
        memory.delete(key);
      } catch {
        memory.set(key, String(value));
      }
    },
    removeItem(key) {
      try {
        store.removeItem(key);
        memory.delete(key);
      } catch {
        memory.set(key, null);
      }
    },
    persistent: () => store !== null && !unreadable && memory.size === 0,
  };
}
