export async function GET(req: Request) {
  const post = req.method === "POST";
  if (post && req.headers.get("x-leadtrace") !== "1")
    return new Response("Forbidden", { status: 403 });
  if (post && Number(req.headers.get("content-length") || Infinity) > 4194304)
    return new Response("Лимит 4 МБ", { status: 413 });
  const url =
    (process.env.API_URL || "http://127.0.0.1:8180") +
    "/api/report" +
    new URL(req.url).search;
  return fetch(url, {
    cache: "no-store",
    method: req.method,
    ...(post
      ? {
          headers: { "content-type": req.headers.get("content-type") || "" },
          body: await req.arrayBuffer(),
        }
      : {}),
  });
}
export const POST = GET;
