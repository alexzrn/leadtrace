export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") || Infinity) > 8192)
    return new Response("Limit 8 KiB", { status: 413 });
  return fetch(
    (process.env.API_URL || "http://127.0.0.1:8180") +
      "/api/webhook" +
      new URL(req.url).search,
    {
      method: "POST",
      headers: {
        Authorization: req.headers.get("Authorization") || "",
        "Content-Type": "application/json",
      },
      body: await req.arrayBuffer(),
      redirect: "error",
    },
  );
}
