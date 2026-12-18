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
type Channel = {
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
  const dialog = useRef<HTMLDialogElement>(null);
  async function load(form?: FormData, reset = false) {
    B(true);
    E("");
    try {
      const res = await fetch(
        "/api/report" + (reset ? "?demo=1" : ""),
        form
          ? { method: "POST", headers: { "x-leadtrace": "1" }, body: form }
          : {},
      );
      if (!res.ok)
        throw Error(res.status >= 500 ? "Нет связи с API" : await res.text());
      const data = await res.json();
      set(data.report.data);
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
  const sum = (k: "Total" | "Lost" | "Income" | "Sales") =>
    channels.reduce((n, r) => n + r[k], 0);
  const total = sum("Total"),
    lost = sum("Lost");
  const missing = channels.flatMap((r) => r.IDs.map((id) => [id, r.Channel]));
  function download() {
    const escape = (s: string) =>
      '"' + (/^[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
    const url = URL.createObjectURL(
      new Blob(
        [
          "\uFEFFid,channel\r\n" +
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
            <button disabled={busy} onClick={() => load(new FormData(), true)}>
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
            <div className="grid">
              {[
                [Inbox, "Заявки сайта", fmt(total), filter || "Все каналы"],
                [
                  CheckCheck,
                  "Найдено в CRM",
                  fmt(total - lost),
                  pct(total - lost, total) + " заявок",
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
                Нет в CRM <em>{lost}</em>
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
                  {rows.map((r) => (
                    <option key={r.Channel}>{r.Channel}</option>
                  ))}
                </select>
                <button disabled={!lost} onClick={download}>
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
                      </tr>
                    </thead>
                    <tbody>
                      {missing.map(([id, ch]) => (
                        <tr key={id}>
                          <td>{id}</td>
                          <td>{ch}</td>
                          <td>Нет в CRM</td>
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
                      {channels.map((r) => (
                        <tr key={r.Channel}>
                          <td>
                            <button
                              className="link"
                              onClick={() => {
                                F(r.Channel);
                                T(true);
                              }}
                            >
                              {r.Channel}
                              <ArrowUpRight />
                            </button>
                          </td>
                          <td>{fmt(r.Total)}</td>
                          <td>{fmt(r.Total - r.Lost)}</td>
                          <td>
                            <em>{r.Lost}</em>
                          </td>
                          <td>
                            <div className="bar">
                              <span
                                style={{
                                  width: pct(r.Lost, r.Total).replace(",", "."),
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
              {detail && !lost && <p>Все заявки найдены в CRM</p>}
            </div>
            <footer>
              Сверка по точному ID заявки. В расчёт входят только строки
              загруженных файлов.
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
            <label>
              Сайт · id,channel
              <input required type="file" name="site" accept=".csv" />
            </label>
            <label>
              CRM · id,revenue
              <input required type="file" name="crm" accept=".csv" />
            </label>
            <p>
              UTF-8, разделитель — запятая. Выручка в целых рублях. Один ID на
              строку без повторов. До 10 000 строк в файле и 4 МБ суммарно.
            </p>
            <p>
              Используйте обезличенные данные. Все импорты сохраняются локально.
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
