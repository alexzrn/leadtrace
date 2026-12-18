export async function GET(req: Request) {
  if (req.method === "POST" && req.headers.get("x-leadtrace") !== "1")
    return new Response("Forbidden", { status: 403 });
  return fetch(
    (process.env.API_URL || "http://127.0.0.1:8180") + "/api/bitrix",
    {
      method: req.method,
      cache: "no-store",
    },
  );
}
export const POST = GET;
