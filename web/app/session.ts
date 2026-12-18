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
export function api(path: string, options: RequestInit = {}) {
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
