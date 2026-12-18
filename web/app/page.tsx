"use client";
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
  missing: "Нет в CRM",
  duplicate: "Дубликат",
  extra: "Только в CRM",
  late: "Задержка",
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
const fmt = (n: number) => n.toLocaleString("ru-RU");
const pct = (v: number, n: number) =>
  fmt(Math.round((v / n) * 1000) / 10) + "%";
export default function Home() {
  const [rows, set] = useState<Channel[]>([]),
    [demo, D] = useState(false),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [filter, F] = useState(""),
    [detail, T] = useState(false);
  const [history, H] = useState<Audit[]>([]),
    [current, C] = useState<Audit>(),
    [kind, K] = useState("");
  const [view, V] = useState("Обзор");
  const isCRM =
    current?.Options.Source === "amo" || current?.Options.Source === "bitrix";
  const dialog = useRef<HTMLDialogElement>(null);
  async function load(form?: FormData, query = "") {
    B(true);
    E("");
    try {
      const res = await fetch(
        "/api/report" + query,
        form
          ? { method: "POST", headers: { "x-leadtrace": "1" }, body: form }
          : {},
      );
      if (!res.ok)
        throw Error(res.status >= 500 ? "Нет связи с API" : await res.text());
      const data = await res.json();
      set(data.report.data);
      V("Обзор");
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
        location.hash === "#integrations"
          ? "Интеграции"
          : location.hash === "#analytics"
            ? "Аналитика"
            : "Обзор",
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
    v ? new Date(v).toLocaleString("ru-RU", { timeZone: zone }) : "—";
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
        <nav>
          {[
            ["Обзор", LayoutDashboard],
            ["Аналитика", ChartSpline],
            ["Расхождения", ListFilter],
            ["История", History],
            ["Интеграции", Plug],
          ].map(([label, I]) => {
            const Icon = I as typeof Plug;
            const title = String(label);
            return (
              <button
                key={title}
                aria-pressed={
                  (view === "Обзор" && detail ? "Расхождения" : view) === title
                }
                onClick={() => {
                  window.history.replaceState(
                    null,
                    "",
                    location.pathname +
                      location.search +
                      (title === "Интеграции"
                        ? "#integrations"
                        : title === "Аналитика"
                          ? "#analytics"
                          : ""),
                  );
                  V(title === "Расхождения" ? "Обзор" : title);
                  T(title === "Расхождения");
                  K("");
                  F("");
                  E("");
                  if (title === "История")
                    fetch("/api/report")
                      .then((r) => r.json())
                      .then((d) => H(d.history))
                      .catch(() => E("Ошибка загрузки истории"));
                }}
              >
                <Icon />
                {title}
                {title === "Расхождения" && (
                  <em>{rows.reduce((n, r) => n + r.Issues.length, 0)}</em>
                )}
              </button>
            );
          })}
        </nav>
        <div className="sidefoot">
          LeadTrace <span>v0.4</span>
        </div>
      </aside>
      <main>
        <section className="heading">
          <div>
            <h1>
              {view === "Обзор"
                ? detail
                  ? "Расхождения"
                  : "Сверка заявок"
                : view}
            </h1>
            {view === "Обзор" && current && (
              <div className="context">
                <small>
                  {demo
                    ? "Демоданные"
                    : isCRM
                      ? current?.Options.Project
                      : "CSV"}
                </small>
                {!demo && !isCRM && (
                  <span>{opt?.Project || "Основной"} · </span>
                )}
                {new Date(current.Created).toLocaleString("ru-RU", {
                  dateStyle: "long",
                  timeStyle: "short",
                })}
              </div>
            )}
          </div>
          {view === "Интеграции" ? (
            <small>Каталог подключений</small>
          ) : view === "Аналитика" ? (
            <small>Атрибуция · 30 дней</small>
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
              Импорт CSV
            </button>
          )}
        </section>
        {error && <p role="alert">{error}</p>}
        {view === "Аналитика" ? (
          <Analytics />
        ) : view === "Интеграции" ? (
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
        ) : view === "История" ? (
          <div className="panel imports">
            <section>
              <h2>Все отчёты · {history.length}</h2>
              <button
                disabled={busy}
                onClick={() => load(new FormData(), "?demo=1")}
              >
                Загрузить демо
              </button>
            </section>
            {history.map((v) => (
              <section key={v.Batch}>
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => load(undefined, "?batch=" + v.Batch)}
                >
                  {v.Demo ? "Демоданные" : v.Options.Project || "Основной"}
                  <ArrowUpRight />
                </button>
                <p>
                  {new Date(v.Created).toLocaleString("ru-RU")} ·{" "}
                  {v.Options.Zone || "UTC"}
                </p>
                <button
                  disabled={busy}
                  aria-label="Удалить импорт"
                  onClick={() => {
                    if (confirm("Удалить этот отчёт и его строки?"))
                      load(new FormData(), "?delete=1&batch=" + v.Batch);
                  }}
                >
                  <Trash2 />
                </button>
              </section>
            ))}
          </div>
        ) : !rows.length ? (
          busy ? (
            "Загрузка…"
          ) : (
            <button onClick={() => load()}>Повторить</button>
          )
        ) : (
          <>
            {(opt?.From || opt?.To) && (
              <p>
                {opt.From || "Начало"} — {opt.To || "конец выгрузки"} · {zone}
              </p>
            )}
            <div className="grid">
              {[
                [Inbox, "Заявки сайта", fmt(total), filter || "Все каналы"],
                [
                  CheckCheck,
                  "Найдено в CRM",
                  fmt(sum("Found")),
                  pct(sum("Found"), total) + " заявок",
                ],
                [Unplug, "Нет в CRM", fmt(lost), pct(lost, total) + " заявок"],
                [
                  isCRM ? Clock3 : Wallet,
                  isCRM ? "С задержкой" : "Выручка",
                  isCRM
                    ? fmt(all.filter((v) => v.status === "late").length)
                    : fmt(sum("Income")) + " ₽",
                  isCRM ? "Свыше 60 минут" : "С оплатой · " + fmt(sum("Sales")),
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
                    ? "Список заявок · " + issues.length
                    : "Каналы привлечения"}
                </h2>
                <select
                  aria-label="Канал"
                  value={filter}
                  onChange={(e) => F(e.target.value)}
                >
                  <option value="">Все каналы</option>
                  {rows
                    .filter((r) => r.Total)
                    .map((r) => (
                      <option key={r.Channel}>{r.Channel}</option>
                    ))}
                </select>
                {detail && (
                  <select
                    aria-label="Статус"
                    value={kind}
                    onChange={(e) => K(e.target.value)}
                  >
                    <option value="">Все статусы</option>
                    {Object.entries(labels).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v} · {all.filter((i) => i.status === k).length}
                      </option>
                    ))}
                  </select>
                )}
                <button disabled={!issues.length} onClick={download}>
                  <Download />
                  Экспорт CSV
                </button>
              </section>
              <div className="scroll">
                {detail ? (
                  <table>
                    <thead>
                      <tr>
                        <th>ID заявки</th>
                        <th>Канал</th>
                        <th>Статус</th>
                        <th>Строк сайт / CRM</th>
                        <th>Сайт · {zone}</th>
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
                          "Канал",
                          "Заявки",
                          "В CRM",
                          "Нет в CRM",
                          "Доля без CRM",
                          isCRM ? "Задержки" : "Выручка",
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
                <p>Нет расхождений по выбранным фильтрам</p>
              )}
            </div>
            <footer>
              {isCRM
                ? "Сопоставление по ID заявки. Задержка — свыше 60 минут между заявкой и созданием сделки."
                : "Дубли исключены из совпадений и выручки. Заявки с задержкой входят в совпадения. Записи только из CRM видны в расхождениях по всем каналам."}
            </footer>
          </>
        )}
        <dialog ref={dialog}>
          <section>
            <h2>Импорт CSV</h2>
            <button
              aria-label="Закрыть"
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
              UTF-8 · до 10 000 строк в каждом файле · до 4 МБ вместе.
              Используйте обезличенные ID и целые рубли.
            </p>
            <Source name="site" />
            <Source name="crm" />
            <div className="mapping">
              <label>
                Проект
                <input
                  name="project"
                  defaultValue="Основной"
                  required
                  maxLength={48}
                />
              </label>
              <label>
                Часовой пояс
                <select name="zone" defaultValue="UTC">
                  {["UTC", ...Intl.supportedValuesOf("timeZone")].map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
              </label>
              <label>
                Порог задержки, мин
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
                С даты
                <input name="from" type="date" />
              </label>
              <label>
                По дату включительно
                <input name="to" type="date" />
              </label>
            </div>
            <p>
              Период применяется к дате заявки сайта. Для задержек нужны обе
              даты. Формат ГГГГ-ММ-ДД ЧЧ:ММ или ISO 8601 с часовым поясом.
            </p>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              Сверить заявки
            </button>
          </form>
        </dialog>
      </main>
    </>
  );
}
