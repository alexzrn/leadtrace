export async function GET(req: Request) {
  const post = req.method === "POST";
  if (
    post &&
    (req.headers.get("x-leadtrace") !== "1" ||
      Number(req.headers.get("content-length") || Infinity) > 4096)
  )
    return new Response("Forbidden", { status: 403 });
  return fetch(
    (process.env.API_URL || "http://127.0.0.1:8180") + "/api/connectors",
    {
      method: req.method,
      cache: "no-store",
      body: post ? await req.text() : undefined,
    },
  );
}
export const POST = GET;
