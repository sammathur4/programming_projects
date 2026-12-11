export function parseHash() {
  const raw = decodeURIComponent(window.location.hash.replace(/^#\/?/, ""));
  const qi = raw.indexOf("?");
  const path = qi >= 0 ? raw.slice(0, qi) : raw;
  const params = new URLSearchParams(qi >= 0 ? raw.slice(qi + 1) : "");
  return { path, params };
}

export function getHashParam(key) {
  return parseHash().params.get(key);
}

export function setHashParams(updates, replace = true) {
  const { path, params } = parseHash();
  for (const [k, v] of Object.entries(updates)) {
    if (v == null || v === "") params.delete(k); else params.set(k, String(v));
  }
  const qs = params.toString();
  const hash = `/${path}${qs ? `?${qs}` : ""}`;
  if (replace) window.history.replaceState(null, "", `#${hash}`);
  else window.location.hash = hash;
}
