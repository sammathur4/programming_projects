const store = Object.create(null);
const TTL = 60 * 60 * 1000;

export const getPageCache = (key) => {
  const entry = store[key];
  if (!entry) return undefined;
  if (Date.now() - entry.t > TTL) { delete store[key]; return undefined; }
  return entry.v;
};
export const setPageCache = (key, value) => { store[key] = { v: value, t: Date.now() }; };
export const hasPageCache = (key) => getPageCache(key) !== undefined;
