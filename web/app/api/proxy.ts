export async function proxy(req: Request) {
  const url = new URL(req.url);
  if (
    !/^\/api\/(account|analytics|bitrix|connectors|sync|report)$/.test(
      url.pathname,
    )
  )
    return new Response(null, { status: 404 });
  const post = req.method === "POST";
  const origin = req.headers.get("origin");
  if (post && origin) {
    try {
      if (new URL(origin).host !== req.headers.get("host"))
        return new Response(null, { status: 403 });
    } catch {
      return new Response(null, { status: 403 });
    }
  }
  if (
    post &&
    (req.headers.get("x-leadtrace") !== "1" ||
      req.headers.get("sec-fetch-site") === "cross-site")
  )
    return new Response(null, { status: 403 });
  const max = url.pathname === "/api/report" ? 4194304 : 32768;
  if (post && Number(req.headers.get("content-length") || Infinity) > max)
    return new Response("Request too large", { status: 413 });
  const headers = new Headers();
  for (const k of [
    "cookie",
    "x-leadtrace",
    "x-project",
    "x-demo",
    "content-type",
  ]) {
    const v = req.headers.get(k);
    if (v) headers.set(k, v);
  }
  const res = await fetch(
    (process.env.API_URL || "http://127.0.0.1:8180") +
      url.pathname +
      url.search,
    {
      cache: "no-store",
      method: req.method,
      headers,
      body: post ? await req.arrayBuffer() : undefined,
      redirect: "error",
    },
  );
  return new Response(res.body, { status: res.status, headers: res.headers });
}
