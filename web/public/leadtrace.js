// Call LeadTrace.track after consent. The same-origin backend forwards visits with its own secret.
(() => {
  const key = "lt_v1",
    ttl = 1800000;
  function track() {
    const now = Date.now();
    const params = new URLSearchParams(location.search);
    const tags = {};
    for (const k of [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
      "yclid",
      "gclid",
      "fbclid",
    ]) {
      const v = params.get(k);
      if (v) tags[k] = v.slice(0, 120);
    }
    let previous;
    try {
      previous = JSON.parse(localStorage.getItem(key));
    } catch {}
    const fresh =
      !previous?.visit ||
      now - previous.seen >= ttl ||
      (Object.keys(tags).length &&
        JSON.stringify(tags) !== JSON.stringify(previous.visit.tags));
    const visit = fresh
      ? {
          type: "visit",
          id: crypto.randomUUID(),
          visitor: previous?.visit?.visitor || crypto.randomUUID(),
          created_at: new Date(now).toISOString(),
          tags,
        }
      : previous.visit;
    localStorage.setItem(key, JSON.stringify({ visit, seen: now }));
    return visit;
  }
  window.LeadTrace = {
    track,
    clear() {
      localStorage.removeItem(key);
    },
  };
})();
