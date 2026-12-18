export type Account = {
  setup: boolean;
  demoOnly?: boolean;
  user: { ID: string; Project: string; Owner: boolean; Email: string };
  projects: { ID: string; Name: string; Org: string; Owner: boolean }[];
  members: { ID: string; Email: string }[];
};
export let project = "";
export function setProject(id: string) {
  project = id;
}
export const staticDemo = process.env.NEXT_PUBLIC_STATIC_DEMO === "1";
async function sample(path: string, options: RequestInit) {
  if (options.method && options.method !== "GET")
    return new Response(null, { status: 405 });
  if (path === "/api/account")
    return Response.json({
      demoOnly: true,
      user: { Owner: false },
      members: [],
      projects: [],
    });
  if (path === "/api/report") return fetch("./report.json");
  if (path.startsWith("/api/analytics?")) {
    const q = new URL(path, location.href).searchParams;
    const from = q.get("from"),
      to = q.get("to");
    if (!from || !to || from > to || from < "2026-12-05" || to > "2026-12-18")
      return new Response(
        tr(
          "Выберите период с 5 по 18 декабря 2026",
          "Select December 5–18, 2026",
        ),
        { status: 400 },
      );
    const response = await fetch(
      q.get("model") === "first" ? "./first.json" : "./last.json",
    );
    const rows = await response.json();
    return Response.json({
      demo: true,
      metrika: null,
      rows: rows.filter((r) => r.Day >= from && r.Day <= to),
    });
  }
  return new Response(null, { status: 404 });
}
export function api(path: string, options: RequestInit = {}) {
  if (staticDemo) return sample(path, options);
  const headers = new Headers(options.headers);
  if (project === "demo") headers.set("x-demo", "1");
  else if (project) headers.set("x-project", project);
  return fetch(path, { ...options, headers, cache: "no-store" }).then((r) => {
    if (
      (r.status === 401 || r.status === 409) &&
      path !== "/api/account" &&
      project &&
      project !== "demo"
    )
      location.reload();
    return r;
  });
}
export async function account(data: object) {
  const res = await api("/api/account", {
    method: "POST",
    headers: { "x-leadtrace": "1", "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw Error(String(res.status));
  return res.json();
}
export const en =
  typeof document !== "undefined" &&
  document.cookie.split("; ").includes("lang=en");
export function tr(ru: string, english: string) {
  return en ? english : ru;
}
export const locale = en ? "en-US" : "ru-RU";
