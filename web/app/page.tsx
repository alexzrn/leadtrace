"use client";
import { useEffect, useState, useRef } from "react";
import {
  Layers,
  Upload,
  Download,
  ArrowUpRight,
  CheckCheck,
  Inbox,
  Unplug,
  Wallet,
  X,
  ChevronRight,
} from "lucide-react";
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
    load();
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
      <header>
        <nav>
          <strong>
            <Layers /> LeadTrace
          </strong>
          <small>{demo ? "Демоданные" : rows.length ? "CSV" : "…"}</small>
          {!demo && rows.length > 0 && (
            <button
              disabled={busy}
              onClick={() => load(new FormData(), "?demo=1")}
            >
              Вернуть демо
            </button>
          )}
        </nav>
      </header>
      <main>
        <section>
          <h1>Сверка заявок</h1>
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
        </section>
        {error && <p role="alert">{error}</p>}
        {!rows.length ? (
          busy ? (
            "Загрузка…"
          ) : (
            <button onClick={() => load()}>Повторить</button>
          )
        ) : (
          <>
            <section className="history">
              <select
                aria-label="История импортов"
                disabled={busy}
                value={current?.Batch || ""}
                onChange={(e) => load(undefined, "?batch=" + e.target.value)}
              >
                {history.map((v, i) => (
                  <option key={v.Batch} value={v.Batch}>
                    {v.Demo ? "Демо" : v.Options.Project || "Основной"} ·{" "}
                    {new Date(v.Created).toLocaleString("ru-RU")} · #
                    {history.length - i}
                  </option>
                ))}
              </select>
              <p>
                {opt?.From || "Начало"} — {opt?.To || "конец выгрузки"} · {zone}{" "}
                · задержка свыше {opt?.Minutes || 60} мин
              </p>
              <button
                disabled={busy}
                onClick={() => {
                  if (confirm("Удалить этот импорт и все его строки?"))
                    load(new FormData(), "?delete=1&batch=" + current?.Batch);
                }}
              >
                Удалить импорт
              </button>
            </section>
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
                  Wallet,
                  "Выручка",
                  fmt(sum("Income")) + " ₽",
                  "С оплатой · " + fmt(sum("Sales")),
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
            <section className="tabs">
              <button aria-pressed={!detail} onClick={() => T(false)}>
                По каналам
              </button>
              <button aria-pressed={detail} onClick={() => T(true)}>
                Расхождения <em>{all.length}</em>
              </button>
            </section>
            <div className="panel">
              <section>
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
                  Скачать расхождения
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
                          "Выручка",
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
                            <td>{fmt(r.Income)} ₽</td>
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
              Каждый ID сайта учтён один раз. Дубли исключены из совпадений и
              выручки. Заявки с задержкой входят в совпадения. Записи только из
              CRM доступны в расхождениях по всем каналам.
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
