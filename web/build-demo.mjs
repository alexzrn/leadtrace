import { build } from "esbuild";
import { readFileSync, writeFileSync, cpSync, mkdirSync } from "node:fs";
const out = "../dist/pages";
mkdirSync(out, { recursive: true });
cpSync("../site", out, { recursive: true });
cpSync("app/icon.svg", out + "/icon.svg");
cpSync("../docs/preview.png", out + "/preview.png");
const csv = (name) =>
  readFileSync("../api/demo/" + name + ".csv", "utf8")
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(","));
const deals = new Map(csv("crm"));
const channels = new Map();
for (const [id, Channel] of csv("site")) {
  if (!channels.has(Channel))
    channels.set(Channel, {
      Channel,
      Total: 0,
      Lost: 0,
      Found: 0,
      Income: 0,
      Sales: 0,
      Issues: [],
    });
  const row = channels.get(Channel);
  row.Total++;
  if (!deals.has(id)) {
    row.Lost++;
    row.Issues.push([id, "missing", "", "", 1, 0]);
    continue;
  }
  row.Found++;
  row.Income += Number(deals.get(id));
  if (Number(deals.get(id)) > 0) row.Sales++;
}
const data = [...channels.values()].sort((a, b) => b.Total - a.Total);
if (data.reduce((n, r) => n + r.Lost, 0) !== 29) throw Error("unexpected demo");
writeFileSync(
  out + "/report.json",
  JSON.stringify({
    demo: true,
    history: [],
    current: {
      Demo: true,
      Created: "2026-12-18T09:00:00Z",
      Options: { Zone: "UTC", Source: "csv" },
    },
    report: { data },
  }),
);
await build({
  stdin: {
    contents:
      'import {createRoot} from "react-dom/client"; import Home from "./app/page"; import "./app/style.css"; createRoot(document.getElementById("root")).render(<Home/>);',
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  jsx: "automatic",
  minify: true,
  outfile: out + "/demo.js",
  define: {
    "process.env.NEXT_PUBLIC_STATIC_DEMO": '"1"',
    "process.env.NODE_ENV": '"production"',
  },
});
