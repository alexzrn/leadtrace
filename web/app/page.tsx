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
  Search,
  Copy,
  ChevronLeft,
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
  const [query, Q] = useState(""),
    [page, P] = useState(0),
    [picked, Pick] = useState<number>(),
    [copied, CopyState] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    P(0);
  }, [query, kind, filter, rows]);
  useEffect(() => {
    Q("");
  }, [detail, rows]);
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
      const channel =
        location.hash === "#issues"
          ? new URLSearchParams(location.search).get("channel")
          : "";
      T(location.hash === "#issues");
      K(channel ? "missing" : "");
      F(channel || "");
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
  const needle = query.trim().toLowerCase();
  const matches =
    detail && needle
      ? all.filter((v) =>
          [v.id, v.channel].some((x) => x.toLowerCase().includes(needle)),
        )
      : all;
  const issues = matches.filter((v) => !detail || !kind || v.status === kind);
  const selected = picked === undefined ? undefined : issues[picked];
  const start = page * 20;
  function inspect(i: number) {
    Pick(i);
    CopyState(false);
    drawer.current?.showModal();
  }
  function drill(channel: string, status = "") {
    F(channel);
    K(status);
    T(true);
    window.history.replaceState(null, "", "#issues");
  }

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
                      location.search
                        .replace(/([?&])channel=[^&]*&?/, "$1")
                        .replace(/[?&]$/, "") +
                      (title === tr("Интеграции", "Integrations")
                        ? "#integrations"
                        : title === tr("Аналитика", "Analytics")
                          ? "#analytics"
                          : title === tr("Расхождения", "Discrepancies")
                            ? "#issues"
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
          LeadTrace <span>v0.7</span>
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
              <Charts rows={channels} open={(ch) => drill(ch, "missing")} />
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
                  <label className="lookup">
                    <Search />
                    <input
                      type="search"
                      aria-label={tr(
                        "Поиск по ID или каналу",
                        "Find ID or channel",
                      )}
                      placeholder={tr("ID или канал", "ID or channel")}
                      value={query}
                      onChange={(e) => Q(e.target.value)}
                    />
                  </label>
                )}
                <button disabled={!issues.length} onClick={download}>
                  <Download />
                  {tr("Экспорт CSV", "Export CSV")}{" "}
                </button>
              </section>
              {detail && (
                <div className="facets">
                  {[["", tr("Все", "All")], ...Object.entries(labels)].map(
                    ([k, title]) => (
                      <button
                        key={k}
                        aria-pressed={kind === k}
                        onClick={() => K(k)}
                      >
                        {title}
                        <b>
                          {k
                            ? matches.filter((v) => v.status === k).length
                            : matches.length}
                        </b>
                      </button>
                    ),
                  )}
                </div>
              )}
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
                      {issues.slice(start, start + 20).map((v, i) => (
                        <tr
                          className="issueRow"
                          key={v.id}
                          onClick={() => inspect(start + i)}
                        >
                          <td>
                            <button className="link">
                              {v.id}
                              <ArrowUpRight />
                            </button>
                          </td>
                          <td>{v.channel || "—"}</td>
                          <td>
                            <em data-kind={v.status}>{labels[v.status]}</em>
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
                                onClick={() => drill(r.Channel)}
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
                              <button
                                className="link"
                                aria-label={r.Channel}
                                onClick={() => drill(r.Channel)}
                              >
                                <ChevronRight />
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
              </div>
              {detail && issues.length > 20 && (
                <div className="pager">
                  {start + 1}–{Math.min(start + 20, issues.length)} /{" "}
                  {issues.length}
                  <button
                    aria-label={tr("Назад", "Previous")}
                    disabled={!page}
                    onClick={() => P(page - 1)}
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    aria-label={tr("Далее", "Next")}
                    disabled={start + 20 >= issues.length}
                    onClick={() => P(page + 1)}
                  >
                    <ChevronRight />
                  </button>
                </div>
              )}
              <dialog
                className="evidence"
                ref={drawer}
                aria-labelledby="lead-title"
                onClose={() => Pick(undefined)}
              >
                <section>
                  <h2 id="lead-title">
                    {tr("Карточка заявки", "Lead details")}
                  </h2>
                  <button
                    autoFocus
                    aria-label={tr("Закрыть", "Close")}
                    onClick={() => drawer.current?.close()}
                  >
                    <X />
                  </button>
                </section>
                {selected && (
                  <>
                    <h3>{selected.id}</h3>
                    <button
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(selected.id);
                          CopyState(true);
                        } catch {
                          window.prompt("ID", selected.id);
                        }
                      }}
                    >
                      <Copy />
                      {copied
                        ? tr("Скопировано", "Copied")
                        : tr("Копировать ID", "Copy ID")}
                    </button>
                    <hr />
                    <em data-kind={selected.status}>
                      {labels[selected.status]}
                    </em>
                    <p>
                      {
                        {
                          missing: tr(
                            "В выгрузке CRM нет строки с этим ID. Проверьте период выгрузки и передачу ID с сайта.",
                            "No CRM row has this ID. Check the export dates and website ID mapping.",
                          ),
                          extra: tr(
                            "В данных сайта нет этого ID. Проверьте источник сделки.",
                            "No website record has this ID. Check the deal source.",
                          ),
                          duplicate: tr(
                            "ID повторяется. Проверьте строки перед объединением.",
                            "Repeated ID. Review the rows before merging.",
                          ),
                          late: tr(
                            "Превышено время передачи в CRM. Проверьте журнал интеграции.",
                            "Delivery exceeded the time limit. Check the integration log.",
                          ),
                        }[selected.status]
                      }
                    </p>
                    <strong>
                      {tr("Канал", "Channel")} · {selected.channel || "—"}
                    </strong>
                    {[
                      [
                        tr("Сайт", "Website"),
                        selected.n,
                        formatTime(selected.a),
                      ],
                      ["CRM", selected.m, formatTime(selected.b)],
                    ].map(([title, count, time]) => (
                      <article
                        key={title}
                        className={count === 0 ? "empty" : ""}
                      >
                        <b>{title}</b>
                        <span>
                          {tr("Строк", "Rows")} · {count}
                        </span>
                        <small>
                          {count === 0
                            ? tr("ID не найден", "ID not found")
                            : time === "—"
                              ? tr("Нет времени события", "No timestamp")
                              : time + " · " + zone}
                        </small>
                      </article>
                    ))}
                  </>
                )}
              </dialog>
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
