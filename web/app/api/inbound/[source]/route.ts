export async function POST(
  req: Request,
  { params }: { params: Promise<{ source: string }> },
) {
  const { source } = await params;
  if (!["telegram", "rest", "tilda"].includes(source))
    return new Response(null, { status: 404 });
  if (Number(req.headers.get("content-length") || Infinity) > 65536)
    return new Response(null, { status: 413 });
  const headers = new Headers();
  for (const k of [
    "content-type",
    "authorization",
    "x-telegram-bot-api-secret-token",
    "x-tilda-key",
  ]) {
    const v = req.headers.get(k);
    if (v) headers.set(k, v);
  }
  return fetch(
    (process.env.API_URL || "http://127.0.0.1:8180") +
      "/api/inbound/" +
      source +
      new URL(req.url).search,
    {
      headers,
      method: "POST",
      body: await req.arrayBuffer(),
      redirect: "error",
    },
  );
}
