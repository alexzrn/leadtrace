import { staticDemo } from "./session";
import { tr, locale } from "./session";
import { api, project } from "./session";
import { useEffect, useState } from "react";
import {
  MousePointerClick,
  Wallet,
  TrendingUp,
  Coins,
  RefreshCw,
} from "lucide-react";
type Item = {
  Day: string;
  Source: string;
  Campaign: string;
  Sessions: number;
  Leads: number;
  Sales: number;
  Income: number;
  Cost: number;
};
type Report = {
  rows: Item[];
  metrika: number | null;
  directReady: boolean;
  vkReady: boolean;
  metrikaReady: boolean;
  demo: boolean;
};
const fmt = (v: number, d = 0) =>
  v.toLocaleString(locale, { maximumFractionDigits: d });
const rub = (n: number) => fmt(n / 100, 2) + " ₽";
const ratio = (n: number, d: number) => (n && d ? rub(n / d) : "—");
const roas = (n: number, d: number) => (d ? fmt(n / d, 2) + "×" : "—");
const names = new Map(
  Object.entries({
    unknown: tr("Не определено", "Unattributed"),
    organic: tr("Органика", "Organic"),
    vk: tr("VK Реклама", "VK Ads"),
    yandex: tr("Яндекс Директ", "Yandex Direct"),
    telegram: "Telegram",
    google: "Google",
    direct: tr("Прямые заходы", "Direct visits"),
    meta: "Meta",
  }),
);
function date(str: string, days: number) {
  return new Date(Date.parse(str) + 86400000 * days).toISOString().slice(0, 10);
}
function sum(rows: Item[]) {
  const out = { Sessions: 0, Leads: 0, Sales: 0, Income: 0, Cost: 0 };
  for (const r of rows)
    for (const k of Object.keys(out) as (keyof typeof out)[]) out[k] += r[k];
  return out;
}
const short = (s: string) => s.slice(8) + "." + s.slice(5, 7);
function Trend({
  data: input,
}: {
  data: {
    date: string;
    Income: number;
    Cost: number;
    Leads: number;
    Sales: number;
  }[];
}) {
  const [volume, mode] = useState(false);
  const data = volume
    ? input.map((d) => ({ ...d, Income: d.Leads * 100, Cost: d.Sales * 100 }))
    : input;
  const series = volume
    ? [tr("Заявки", "Leads"), tr("Оплаты", "Payments")]
    : [tr("Выручка", "Revenue"), tr("Расходы", "Spend")];
  const show = volume ? (x: number) => fmt(x / 100) : rub;
  const [hover, set] = useState<number | null>(null);
  const top = Math.max(100, ...data.map((v) => Math.max(v.Income, v.Cost)));
  const bottom = Math.min(0, ...data.map((v) => v.Income));
  const x = (i: number) =>
    data.length === 1 ? 450 : 20 + (860 * i) / (data.length - 1);
  const y = (v: number) => 185 - ((v - bottom) / (top - bottom)) * 165;
  const active = hover != null ? data[hover] : null;
  return (
    <div className="panel trend">
      <section>
        <select
          aria-label={tr("Показатели графика", "Chart metrics")}
          value={volume ? "counts" : "cash"}
          onChange={(e) => mode(e.target.value === "counts")}
        >
          <option value="cash">
            {tr("Выручка и расходы", "Revenue and spend")}
          </option>
          <option value="counts">
            {tr("Заявки и оплаты", "Leads and payments")}
          </option>
        </select>
        <div className="key">
          <i />
          {series[0]}
          <i />
          {series[1]}
        </div>
      </section>
      <div
        className="plot"
        onPointerLeave={() => set(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          set(
            Math.max(
              0,
              Math.min(
                data.length - 1,
                Math.round(
                  ((((e.clientX - r.left) / r.width) * 900 - 20) / 860) *
                    (data.length - 1),
                ),
              ),
            ),
          );
        }}
      >
        <svg
          viewBox="0 0 900 205"
          preserveAspectRatio="none"
          role="img"
          aria-label={series.join(tr(" и ", " and "))}
        >
          <defs>
            <linearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#6559e0" stopOpacity=".22" />
              <stop offset="100%" stopColor="#6559e0" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((i) => (
            <line
              key={i}
              x1="0"
              x2="900"
              y1={20 + 41.25 * i}
              y2={20 + 41.25 * i}
              stroke="#e6e7ef"
              strokeDasharray="5 4"
            />
          ))}
          {(["Income", "Cost"] as const).map((k, j) => {
            const points = data.map((d, i) => x(i) + "," + y(d[k])).join(" ");
            const color = j ? "#f28b59" : "#6254da";
            return (
              <g key={k}>
                {!j && (
                  <polygon
                    points={
                      x(0) +
                      "," +
                      y(0) +
                      " " +
                      points +
                      " " +
                      x(data.length - 1) +
                      "," +
                      y(0)
                    }
                    fill="url(#fill)"
                  />
                )}
                <polyline
                  points={points}
                  stroke={color}
                  strokeWidth="3"
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                  fill="none"
                />
                {data.map((d, i) =>
                  data.length <= 14 || hover === i ? (
                    <circle
                      key={i}
                      cx={x(i)}
                      cy={y(d[k])}
                      r={i === hover ? 6 : 4}
                      fill={color}
                      stroke="white"
                      strokeWidth="2"
                    />
                  ) : null,
                )}
              </g>
            );
          })}
        </svg>
        {[0, 1, 2, 3, 4].map((i) => (
          <span
            className="axis"
            key={i}
            style={{ top: (20 + 41.25 * i) / 2.05 + "%" }}
          >
            {fmt((top - ((top - bottom) * i) / 4) / 100)}
          </span>
        ))}
        {data.map((d, i) =>
          i % Math.ceil(data.length / 6) === 0 ? (
            <span key={i} className="tick" style={{ left: x(i) / 9 + "%" }}>
              {short(d.date)}
            </span>
          ) : null,
        )}
        {active && (
          <div
            className="tip"
            style={{
              left: Math.min(65, ((hover || 0) / data.length) * 100) + "%",
            }}
          >
            {short(active.date)}
            <br />
            {series[0]} {show(active.Income)}
            <br />
            {series[1]} {show(active.Cost)}
          </div>
        )}
      </div>
    </div>
  );
}
export default function Analytics({ owner }: { owner: boolean }) {
  const today = staticDemo
    ? "2026-12-18"
    : new Date(Date.now() + 10800000).toISOString().slice(0, 10);
  const [from, A] = useState(date(today, -13)),
    [to, B] = useState(today),
    [model, M] = useState("last"),
    [demo, D] = useState(true),
    [report, R] = useState<Report>(),
    [error, E] = useState(""),
    [busy, S] = useState(""),
    [version, U] = useState(0),
    [channel, C] = useState("");
  const query = new URLSearchParams({
    from,
    to,
    model,
    demo: demo ? "1" : "0",
  }).toString();
  useEffect(() => {
    let alive = true;
    E("");
    R(undefined);
    api("/api/analytics?" + query)
      .then(async (r) => {
        if (!r.ok) throw Error(await r.text());
        return r.json();
      })
      .then((d) => {
        if (alive) R(d);
      })
      .catch((e) => {
        if (alive) E(e.message);
      });
    return () => {
      alive = false;
    };
  }, [query, version]);
  async function sync(source: string) {
    S(source);
    E("");
    try {
      const r = await api("/api/analytics?" + query + "&source=" + source, {
        method: "POST",
        headers: { "x-leadtrace": "1" },
      });
      if (!r.ok) throw Error(await r.text());
      U((v) => v + 1);
    } catch (e) {
      E((e as Error).message);
    } finally {
      S("");
    }
  }
  const items = report?.rows || [];
  const sources = Array.from(new Set(items.map((v) => v.Source)));
  const rows = items.filter((v) => !channel || v.Source === channel);
  const totals = sum(rows);
  const paid = new Set(
    rows
      .filter((r) => r.Cost > 0)
      .map((r) => JSON.stringify([r.Source, r.Campaign])),
  );
  const attributed = sum(
    rows.filter((r) => paid.has(JSON.stringify([r.Source, r.Campaign]))),
  );
  const days = report
    ? Array.from(
        {
          length: Math.min(
            92,
            1 + (Date.parse(to) - Date.parse(from)) / 86400000,
          ),
        },
        (_, i) => date(from, i),
      )
    : [];
  const groups = new Map<string, Item[]>();
  for (const r of rows) {
    const k = JSON.stringify([r.Source, r.Campaign]);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  const [sort, order] = useState({ col: 4, dir: -1 });
  const groupsums = Array.from(groups.values(), (g) => ({
    ...sum(g),
    source: g[0].Source,
    campaign: g[0].Campaign,
  }));
  function value(g: (typeof groupsums)[number]) {
    return [
      0,
      g.Sessions,
      g.Leads,
      g.Sales,
      g.Income,
      g.Cost,
      g.Cost && g.Leads ? g.Cost / g.Leads : null,
      g.Cost && g.Sales ? g.Cost / g.Sales : null,
      g.Cost ? g.Income / g.Cost : null,
    ][sort.col];
  }
  groupsums.sort((a, b) => {
    if (!sort.col)
      return (
        sort.dir *
        (names.get(a.source) || a.source).localeCompare(
          names.get(b.source) || b.source,
          "ru",
        )
      );
    const x = value(a),
      y = value(b);
    if (x == null) return y == null ? 0 : 1;
    if (y == null) return -1;
    return sort.dir * (x - y);
  });
  return (
    <div className="analytics">
      <section className="controls">
        <select
          disabled={project === "demo"}
          aria-label={tr("Набор данных", "Data source")}
          value={demo ? "demo" : "live"}
          onChange={(e) => {
            D(e.target.value === "demo");
            C("");
          }}
        >
          <option value="demo">{tr("Демоданные", "Demo data")}</option>
          <option value="live">{tr("Мои данные", "My data")}</option>
        </select>
        <div>
          <input
            type="date"
            min={staticDemo ? "2026-12-05" : undefined}
            max={staticDemo ? "2026-12-18" : undefined}
            aria-label={tr("Начало периода", "Start date")}
            value={from}
            onChange={(e) => {
              A(e.target.value);
              C("");
            }}
          />{" "}
          —{" "}
          <input
            type="date"
            min={staticDemo ? "2026-12-05" : undefined}
            max={staticDemo ? "2026-12-18" : undefined}
            aria-label={tr("Конец периода", "End date")}
            value={to}
            onChange={(e) => {
              B(e.target.value);
              C("");
            }}
          />
        </div>
        <select
          aria-label={tr("Модель атрибуции", "Attribution model")}
          value={model}
          onChange={(e) => {
            M(e.target.value);
            C("");
          }}
        >
          <option value="last">
            {tr("Последний непрямой", "Last non-direct")}
          </option>
          <option value="first">{tr("Первый визит", "First visit")}</option>
        </select>
        <select
          aria-label={tr("Источник", "Source")}
          value={channel}
          onChange={(e) => C(e.target.value)}
        >
          <option value="">{tr("Все источники", "All sources")}</option>
          {sources.map((s) => (
            <option key={s} value={s}>
              {names.get(s) || s}
            </option>
          ))}
        </select>
      </section>
      {error && <p role="alert">{error}</p>}
      {!report ? (
        !error && <p>{tr("Загрузка…", "Loading\u2026")}</p>
      ) : (
        <>
          {owner && !demo && (
            <section className="panel syncbox">
              {[
                ["direct", tr("Директ", "Direct"), report.directReady],
                ["vk", tr("VK Реклама", "VK Ads"), report.vkReady],
                ["metrika", tr("Метрика", "Metrika"), report.metrikaReady],
              ].map(([k, label, ready]) => (
                <button
                  key={String(k)}
                  disabled={!ready || !!busy}
                  onClick={() => sync(String(k))}
                >
                  <RefreshCw />
                  {label} ·{" "}
                  {!ready
                    ? tr("не настроено", "not configured")
                    : busy === k
                      ? tr("загрузка…", "loading\u2026")
                      : tr("загрузить", "import")}
                </button>
              ))}
            </section>
          )}
          {!items.length && (
            <p>
              {tr(
                "За этот период нет событий и расходов. Подключения описаны в разделе «Интеграции».",
                "No events or spend for these dates. Configure a source in Integrations.",
              )}{" "}
            </p>
          )}
          <div className="grid">
            {[
              [
                MousePointerClick,
                tr("Заявки", "Leads"),
                fmt(totals.Leads),
                fmt(totals.Sessions) + tr(" сессий SDK", " SDK sessions"),
              ],
              [
                Wallet,
                tr("Выручка", "Revenue"),
                rub(totals.Income),
                fmt(totals.Sales) + tr(" оплат", " payments"),
              ],
              [
                Coins,
                tr("Расходы", "Spend"),
                rub(totals.Cost),
                tr("Директ и VK", "Direct and VK"),
              ],
              [
                TrendingUp,
                "ROAS",
                roas(attributed.Income, attributed.Cost),
                tr("Кампании с расходами", "Campaigns with spend"),
              ],
            ].map(([Icon, label, v, h], i) => {
              const I = Icon as typeof Wallet;
              return (
                <article key={i}>
                  <div>
                    <I />
                    {String(label)}
                  </div>
                  <b>{String(v)}</b>
                  {String(h)}
                </article>
              );
            })}
          </div>
          <div className="charts">
            <Trend
              data={days.map((day) => ({
                date: day,
                ...sum(rows.filter((v) => v.Day === day)),
              }))}
            />
            <div className="panel rates">
              <h2>{tr("Стоимость привлечения", "Acquisition costs")}</h2>
              <div>
                <span>{tr("За заявку · CPL", "Per lead \u00b7 CPL")}</span>
                <strong>{ratio(attributed.Cost, attributed.Leads)}</strong>
              </div>
              <div>
                <span>{tr("За оплату · CPA", "Per payment \u00b7 CPA")}</span>
                <strong>{ratio(attributed.Cost, attributed.Sales)}</strong>
              </div>
              <div>
                <span>
                  {tr(
                    "Визиты Метрики · весь сайт",
                    "Metrika visits \u00b7 sitewide",
                  )}
                </span>
                <strong>
                  {report.metrika == null ? "—" : fmt(report.metrika)}
                </strong>
              </div>
              <div>
                <span>{tr("Окно атрибуции", "Lookback window")}</span>
                <strong>{tr("30 дней", "30 days")}</strong>
              </div>
            </div>
          </div>
          <div className="panel results">
            <section>
              <h2>{tr("Эффективность кампаний", "Campaign performance")}</h2>
              <small>{tr("₽ · Москва", "\u20bd \u00b7 Moscow time")}</small>
            </section>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      tr("Источник", "Source"),
                      tr("Сессии", "Sessions"),
                      tr("Заявки", "Leads"),
                      tr("Оплаты", "Payments"),
                      tr("Выручка", "Revenue"),
                      tr("Расходы", "Spend"),
                      "CPL",
                      "CPA",
                      "ROAS",
                    ].map((h, i) => (
                      <th
                        key={h}
                        aria-sort={
                          sort.col !== i
                            ? "none"
                            : sort.dir > 0
                              ? "ascending"
                              : "descending"
                        }
                      >
                        <button
                          onClick={() =>
                            order({
                              col: i,
                              dir: sort.col === i ? -sort.dir : -1,
                            })
                          }
                        >
                          {h} {sort.col === i ? (sort.dir > 0 ? "↑" : "↓") : ""}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {groupsums.map((g, i) => (
                    <tr key={i}>
                      <td>
                        {names.get(g.source) || g.source}
                        {g.campaign && (
                          <div className="campaign">{g.campaign}</div>
                        )}
                      </td>
                      <td>{fmt(g.Sessions)}</td>
                      <td>{fmt(g.Leads)}</td>
                      <td>{fmt(g.Sales)}</td>
                      <td>{rub(g.Income)}</td>
                      <td>{rub(g.Cost)}</td>
                      <td>{ratio(g.Cost, g.Leads)}</td>
                      <td>{ratio(g.Cost, g.Sales)}</td>
                      <td>{roas(g.Income, g.Cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <footer>
            {tr(
              "Выручка учитывает возвраты. ROAS, CPL и CPA рассчитаны по кампаниям Директа и VK с расходами за период.",
              "Revenue includes refunds. ROAS, CPL and CPA include only Direct and VK campaigns with spend during the selected period.",
            )}{" "}
          </footer>
        </>
      )}
    </div>
  );
}
