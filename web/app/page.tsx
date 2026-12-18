"use client";
import { api, project, type Account, tr, locale } from "./session";
import { Gate, Workspace } from "./Access";
import { useEffect, useState, useRef } from "react";
import {
  ChartNoAxesCombined,
  LayoutDashboard,
  ChartSpline,
  History,
  Plug,
  ListFilter,
  Trash2,
  Upload,
  Download,
  ArrowUpRight,
  CheckCheck,
  Inbox,
  Unplug,
  Wallet,
  Clock3,
  X,
  ChevronRight,
} from "lucide-react";
import Connections from "./Connections";
import Analytics from "./Analytics";
import Charts from "./Charts";
import Source from "./Source";
const labels = {
  missing: tr("Нет в CRM", "Missing in CRM"),
  duplicate: tr("Дубликат", "Duplicate"),
  extra: tr("Только в CRM", "CRM only"),
  late: tr("Задержка", "Delayed"),
};
type Kind = keyof typeof labels;
type Audit = {
  Batch: string;
  Created: string;
  Demo: boolean;
  Options: {
    Source?: string;
    Project?: string;
    Zone?: string;
    From?: string;
    To?: string;
    Minutes?: number;
  };
};
type Channel = {
  Found: number;
  Issues: [string, Kind, string, string, number, number][];
  Channel: string;
  Total: number;
  Lost: number;
  Income: number;
  Sales: number;
  IDs: string[];
};
const fmt = (n: number) => n.toLocaleString(locale);
const pct = (v: number, n: number) =>
  fmt(Math.round((v / n) * 1000) / 10) + "%";
export default function Home() {
  return <Gate>{(data) => <Dashboard data={data} />}</Gate>;
}
function Dashboard({ data }: { data: Account }) {
  const owner = data.user.Owner;

  const [rows, set] = useState<Channel[]>([]),
    [demo, D] = useState(false),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [filter, F] = useState(""),
    [detail, T] = useState(false);
  const [history, H] = useState<Audit[]>([]),
    [current, C] = useState<Audit>(),
    [kind, K] = useState("");
  const [view, V] = useState(tr("Обзор", "Overview"));
  const isCRM =
    current?.Options.Source === "amo" || current?.Options.Source === "bitrix";
  const dialog = useRef<HTMLDialogElement>(null);
  async function load(form?: FormData, query = "") {
    B(true);
    E("");
    try {
      const res = await api(
        "/api/report" + query,
        form
          ? { method: "POST", headers: { "x-leadtrace": "1" }, body: form }
          : {},
      );
      if (!res.ok)
        throw Error(
          res.status >= 500
            ? tr("Нет связи с API", "API unavailable")
            : await res.text(),
        );
      const data = await res.json();
      set(data.report.data);
      V(tr("Обзор", "Overview"));
      H(data.history);
      C(data.current);
      K("");
      D(data.demo);
      F("");
      T(false);
      dialog.current?.close();
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    const navigate = () => {
      V(
        owner && location.hash === "#integrations"
          ? tr("Интеграции", "Integrations")
          : location.hash === "#analytics"
            ? tr("Аналитика", "Analytics")
            : tr("Обзор", "Overview"),
      );
      T(false);
      K("");
      F("");
    };
    load().then(navigate);
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const channels = rows.filter((r) => !filter || filter === r.Channel);
  const sum = (k: "Total" | "Found" | "Lost" | "Income" | "Sales") =>
    channels.reduce((n, r) => n + r[k], 0);
  const total = sum("Total"),
    lost = sum("Lost");
  const opt = current?.Options;
  const zone = opt?.Zone || "UTC";
  const formatTime = (v: string) =>
    v ? new Date(v).toLocaleString(locale, { timeZone: zone }) : "—";
  const all = channels.flatMap((r) =>
    r.Issues.map(([id, status, a, b, n, m]) => ({
      id,
      status,
      channel: r.Channel,
      a,
      b,
      n,
      m,
    })),
  );
  const issues = all.filter((v) => !detail || !kind || v.status === kind);
  const missing = issues.map((v) => [
    v.id,
    v.channel,
    labels[v.status],
    String(v.n),
    String(v.m),
    v.a,
    v.b,
  ]);
  function download() {
    const escape = (s: string) =>
      '"' + (/^[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
    const url = URL.createObjectURL(
      new Blob(
        [
          "\uFEFFid,channel,status,site_count,crm_count,site_utc,crm_utc\r\n" +
            missing.map((r) => r.map(escape).join(",")).join("\r\n"),
        ],
        { type: "text/csv" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "missing.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }
  return (
    <>
      <aside>
        <strong>
          <ChartNoAxesCombined /> LeadTrace
        </strong>
        <Workspace data={data} />
        <nav>
          {[
            [tr("Обзор", "Overview"), LayoutDashboard],
            [tr("Аналитика", "Analytics"), ChartSpline],
            [tr("Расхождения", "Discrepancies"), ListFilter],
            [tr("История", "History"), History],
            [tr("Интеграции", "Integrations"), Plug],
          ].map(([label, I]) => {
            const Icon = I as typeof Plug;
            const title = String(label);
            if (
              (!owner && title === tr("Интеграции", "Integrations")) ||
              (project === "demo" && title === tr("История", "History"))
            )
              return null;
            return (
              <button
                key={title}
                aria-pressed={
                  (view === tr("Обзор", "Overview") && detail
                    ? tr("Расхождения", "Discrepancies")
                    : view) === title
                }
                onClick={() => {
                  window.history.replaceState(
                    null,
                    "",
                    location.pathname +
                      location.search +
                      (title === tr("Интеграции", "Integrations")
                        ? "#integrations"
                        : title === tr("Аналитика", "Analytics")
                          ? "#analytics"
                          : ""),
                  );
                  V(
                    title === tr("Расхождения", "Discrepancies")
                      ? tr("Обзор", "Overview")
                      : title,
                  );
                  T(title === tr("Расхождения", "Discrepancies"));
                  K("");
                  F("");
                  E("");
                  if (title === tr("История", "History"))
                    api("/api/report")
                      .then((r) => r.json())
                      .then((d) => H(d.history))
                      .catch(() =>
                        E(
                          tr(
                            "Ошибка загрузки истории",
                            "Could not load history",
                          ),
                        ),
                      );
                }}
              >
                <Icon />
                {title}
                {title === tr("Расхождения", "Discrepancies") && (
                  <em>{rows.reduce((n, r) => n + r.Issues.length, 0)}</em>
                )}
              </button>
            );
          })}
        </nav>
        <div className="sidefoot">
          LeadTrace <span>v0.5</span>
        </div>
      </aside>
      <main>
        <section className="heading">
          <div>
            <h1>
              {view === tr("Обзор", "Overview")
                ? detail
                  ? tr("Расхождения", "Discrepancies")
                  : tr("Сверка заявок", "Lead reconciliation")
                : view}
            </h1>
            {view === tr("Обзор", "Overview") && current && (
              <div className="context">
                <small>
                  {demo
                    ? tr("Демоданные", "Demo data")
                    : isCRM
                      ? current?.Options.Project
                      : "CSV"}
                </small>
                {!demo && !isCRM && (
                  <span>{opt?.Project || tr("Основной", "Default")} · </span>
                )}
                {new Date(current.Created).toLocaleString(locale, {
                  dateStyle: "long",
                  timeStyle: "short",
                })}
              </div>
            )}
          </div>
          {!owner ? (
            <small>{tr("Только чтение", "Read only")}</small>
          ) : view === tr("Интеграции", "Integrations") ? (
            <small>{tr("Каталог подключений", "Connector catalog")}</small>
          ) : view === tr("Аналитика", "Analytics") ? (
            <small>
              {tr("Атрибуция · 30 дней", "Attribution \u00b7 30 days")}
            </small>
          ) : (
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                E("");
                dialog.current?.showModal();
              }}
            >
              <Upload />
              {tr("Импорт CSV", "Import CSV")}{" "}
            </button>
          )}
        </section>
        {error && <p role="alert">{error}</p>}
        {view === tr("Аналитика", "Analytics") ? (
          <Analytics owner={owner} />
        ) : view === tr("Интеграции", "Integrations") ? (
          <Connections
            open={(b) => {
              window.history.replaceState(
                null,
                "",
                location.pathname + location.search,
              );
              load(undefined, "?batch=" + b);
            }}
          />
        ) : view === tr("История", "History") ? (
          <div className="panel imports">
            <section>
              <h2>
                {tr("Все отчёты ·", "All reports \u00b7")} {history.length}
              </h2>
              {owner && (
                <button
                  disabled={busy}
                  onClick={() => load(new FormData(), "?demo=1")}
                >
                  {tr("Загрузить демо", "Load demo")}{" "}
                </button>
              )}
            </section>
            {history.map((v) => (
              <section key={v.Batch}>
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => load(undefined, "?batch=" + v.Batch)}
                >
                  {v.Demo
                    ? tr("Демоданные", "Demo data")
                    : v.Options.Project || tr("Основной", "Default")}
                  <ArrowUpRight />
                </button>
                <p>
                  {new Date(v.Created).toLocaleString(locale)} ·{" "}
                  {v.Options.Zone || "UTC"}
                </p>
                {owner && (
                  <button
                    disabled={busy}
                    aria-label={tr("Удалить импорт", "Delete import")}
                    onClick={() => {
                      if (
                        confirm(
                          tr(
                            "Удалить этот отчёт и его строки?",
                            "Delete this report and its rows?",
                          ),
                        )
                      )
                        load(new FormData(), "?delete=1&batch=" + v.Batch);
                    }}
                  >
                    <Trash2 />
                  </button>
                )}
              </section>
            ))}
          </div>
        ) : !rows.length ? (
          busy ? (
            tr("Загрузка…", "Loading\u2026")
          ) : (
            <button onClick={() => load()}>{tr("Повторить", "Retry")}</button>
          )
        ) : (
          <>
            {(opt?.From || opt?.To) && (
              <p>
                {opt.From || tr("Начало", "Start")} —{" "}
                {opt.To || tr("конец выгрузки", "end of export")} · {zone}
              </p>
            )}
            <div className="grid">
              {[
                [
                  Inbox,
                  tr("Заявки сайта", "Website leads"),
                  fmt(total),
                  filter || tr("Все каналы", "All channels"),
                ],
                [
                  CheckCheck,
                  tr("Найдено в CRM", "Matched in CRM"),
                  fmt(sum("Found")),
                  pct(sum("Found"), total) + tr(" заявок", " of leads"),
                ],
                [
                  Unplug,
                  tr("Нет в CRM", "Missing in CRM"),
                  fmt(lost),
                  pct(lost, total) + tr(" заявок", " of leads"),
                ],
                [
                  isCRM ? Clock3 : Wallet,
                  isCRM
                    ? tr("С задержкой", "Delayed")
                    : tr("Выручка", "Revenue"),
                  isCRM
                    ? fmt(all.filter((v) => v.status === "late").length)
                    : fmt(sum("Income")) + " ₽",
                  isCRM
                    ? tr("Свыше 60 минут", "Over 60 minutes")
                    : tr("С оплатой · ", "Paid \u00b7 ") + fmt(sum("Sales")),
                ],
              ].map(([Icon, label, value, hint], i) => {
                const I = Icon as typeof Inbox;
                return (
                  <article key={i}>
                    <div>
                      <I />
                      {String(label)}
                    </div>
                    <b>{String(value)}</b>
                    {String(hint)}
                  </article>
                );
              })}
            </div>
            {!detail && (
              <Charts
                rows={channels}
                open={(ch) => {
                  F(ch);
                  K("missing");
                  T(true);
                }}
              />
            )}
            <div className="panel results">
              <section>
                <h2>
                  {detail
                    ? tr("Список заявок · ", "Lead list \u00b7 ") +
                      issues.length
                    : tr("Каналы привлечения", "Acquisition channels")}
                </h2>
                <select
                  aria-label={tr("Канал", "Channel")}
                  value={filter}
                  onChange={(e) => F(e.target.value)}
                >
                  <option value="">{tr("Все каналы", "All channels")}</option>
                  {rows
                    .filter((r) => r.Total)
                    .map((r) => (
                      <option key={r.Channel}>{r.Channel}</option>
                    ))}
                </select>
                {detail && (
                  <select
                    aria-label={tr("Статус", "Status")}
                    value={kind}
                    onChange={(e) => K(e.target.value)}
                  >
                    <option value="">
                      {tr("Все статусы", "All statuses")}
                    </option>
                    {Object.entries(labels).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v} · {all.filter((i) => i.status === k).length}
                      </option>
                    ))}
                  </select>
                )}
                <button disabled={!issues.length} onClick={download}>
                  <Download />
                  {tr("Экспорт CSV", "Export CSV")}{" "}
                </button>
              </section>
              <div className="scroll">
                {detail ? (
                  <table>
                    <thead>
                      <tr>
                        <th>{tr("ID заявки", "Lead ID")}</th>
                        <th>{tr("Канал", "Channel")}</th>
                        <th>{tr("Статус", "Status")}</th>
                        <th>{tr("Строк сайт / CRM", "Rows site / CRM")}</th>
                        <th>
                          {tr("Сайт ·", "Website \u00b7")} {zone}
                        </th>
                        <th>CRM · {zone}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {issues.map((v) => (
                        <tr key={v.id}>
                          <td>{v.id}</td>
                          <td>{v.channel || "—"}</td>
                          <td>
                            <em>{labels[v.status]}</em>
                          </td>
                          <td>
                            {v.n} / {v.m}
                          </td>
                          <td>{formatTime(v.a)}</td>
                          <td>{formatTime(v.b)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        {[
                          tr("Канал", "Channel"),
                          tr("Заявки", "Leads"),
                          tr("В CRM", "Matched"),
                          tr("Нет в CRM", "Missing in CRM"),
                          tr("Доля без CRM", "Missing rate"),
                          isCRM
                            ? tr("Задержки", "Delayed")
                            : tr("Выручка", "Revenue"),
                          "",
                        ].map((s) => (
                          <th key={s}>{s}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {channels
                        .filter((r) => r.Total)
                        .map((r) => (
                          <tr key={r.Channel}>
                            <td>
                              <button
                                className="link"
                                onClick={() => {
                                  K("");
                                  F(r.Channel);
                                  T(true);
                                }}
                              >
                                {r.Channel}
                                <ArrowUpRight />
                              </button>
                            </td>
                            <td>{fmt(r.Total)}</td>
                            <td>{fmt(r.Found)}</td>
                            <td>
                              <em>{r.Lost}</em>
                            </td>
                            <td>
                              <div className="bar">
                                <span
                                  style={{
                                    width: pct(r.Lost, r.Total).replace(
                                      ",",
                                      ".",
                                    ),
                                  }}
                                />
                              </div>
                              {pct(r.Lost, r.Total)}
                            </td>
                            <td>
                              {isCRM
                                ? r.Issues.filter((v) => v[1] === "late").length
                                : fmt(r.Income) + " ₽"}
                            </td>
                            <td>
                              <ChevronRight />
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
              </div>
              {detail && !issues.length && (
                <p>
                  {tr(
                    "Нет расхождений по выбранным фильтрам",
                    "No discrepancies match these filters",
                  )}
                </p>
              )}
            </div>
            <footer>
              {isCRM
                ? tr(
                    "Сопоставление по ID заявки. Задержка — свыше 60 минут между заявкой и созданием сделки.",
                    "Matched by submission ID. A delay is more than 60 minutes between submission and deal creation.",
                  )
                : tr(
                    "Дубли исключены из совпадений и выручки. Заявки с задержкой входят в совпадения. Записи только из CRM видны в расхождениях по всем каналам.",
                    "Duplicates are excluded from matches and revenue. Delayed leads count as matches. Select all channels to see CRM-only records.",
                  )}
            </footer>
          </>
        )}
        <dialog ref={dialog}>
          <section>
            <h2>{tr("Импорт CSV", "Import CSV")}</h2>
            <button
              aria-label={tr("Закрыть", "Close")}
              onClick={() => {
                E("");
                dialog.current?.close();
              }}
            >
              <X />
            </button>
          </section>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load(new FormData(e.currentTarget));
            }}
          >
            <p>
              {tr(
                "UTF-8 · до 10 000 строк в каждом файле · до 4 МБ вместе. Используйте обезличенные ID и целые рубли.",
                "UTF-8 \u00b7 up to 10,000 rows per file \u00b7 4 MB combined. Use anonymous IDs and whole RUB amounts.",
              )}{" "}
            </p>
            <Source name="site" />
            <Source name="crm" />
            <div className="mapping">
              <label>
                {tr("Проект", "Project")}{" "}
                <input
                  name="project"
                  defaultValue={tr("Основной", "Default")}
                  required
                  maxLength={48}
                />
              </label>
              <label>
                {tr("Часовой пояс", "Time zone")}{" "}
                <select name="zone" defaultValue="UTC">
                  {["UTC", ...Intl.supportedValuesOf("timeZone")].map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
              </label>
              <label>
                {tr("Порог задержки, мин", "Delay threshold, min")}{" "}
                <input
                  type="number"
                  name="minutes"
                  defaultValue="60"
                  min="1"
                  max="43200"
                  required
                />
              </label>
              <label>
                {tr("С даты", "From")} <input name="from" type="date" />
              </label>
              <label>
                {tr("По дату включительно", "Through")}{" "}
                <input name="to" type="date" />
              </label>
            </div>
            <p>
              {tr(
                "Период применяется к дате заявки сайта. Для задержек нужны обе даты. Формат ГГГГ-ММ-ДД ЧЧ:ММ или ISO 8601 с часовым поясом.",
                "Dates apply to website submissions. Both timestamps are required to detect delays. Use YYYY-MM-DD HH:MM or ISO 8601 with an offset.",
              )}{" "}
            </p>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {tr("Сверить заявки", "Reconcile leads")}{" "}
            </button>
          </form>
        </dialog>
      </main>
    </>
  );
}
