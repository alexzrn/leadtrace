import { useEffect, useState } from "react";
import { RefreshCw, Webhook, Database, Copy } from "lucide-react";
type Status = {
  enabled: boolean;
  hook: boolean;
  count: number;
  last: string;
  jobs: {
    id: number;
    state: string;
    page: number;
    attempts: number;
    created: string;
    due: string;
    batch: string;
    message: string;
  }[];
  errors: { job: number; message: string; created: string }[];
};
const states: Record<string, string> = {
  queued: "В очереди",
  running: "Загрузка",
  done: "Готово",
  failed: "Ошибка",
  retry: "Повтор",
};
const date = (s: string) => new Date(s).toLocaleString("ru-RU");
export default function Connections({ open }: { open: (s: string) => void }) {
  const [info, set] = useState<Status>(),
    [error, fail] = useState(""),
    [busy, B] = useState(false),
    [copied, copy] = useState(false);
  async function refresh(run = false) {
    if (run) B(true);
    try {
      const res = await fetch(
        "/api/sync",
        run ? { method: "POST", headers: { "x-leadtrace": "1" } } : {},
      );
      if (!res.ok) throw Error("Ошибка подключения к API");
      set(await res.json());
      fail("");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      if (run) B(false);
    }
  }
  useEffect(() => {
    refresh();
    const t = setInterval(() => refresh(), 5000);
    return () => clearInterval(t);
  }, []);
  if (!info) return <p>{error || "Загрузка…"}</p>;
  const active = info.jobs.some((j) =>
    ["queued", "running", "retry"].includes(j.state),
  );
  return (
    <div className="connections">
      {error && <p role="alert">{error}</p>}
      <div className="panel">
        <h2>Сквозная аналитика</h2>
        <p>
          <a href="/leadtrace.js" download>
            Скачать JS SDK
          </a>{" "}
          · Передавайте визиты, оплаты и возвраты с сервера в{" "}
          <code>/api/events</code>. Свяжите заявку с визитом через поле visitor.
        </p>
        <p>
          Директ — DIRECT_TOKEN и при необходимости DIRECT_LOGIN. Метрика —
          METRIKA_TOKEN и METRIKA_COUNTER. После изменения .env пересоздайте API
          и загрузите период в разделе «Аналитика» → «Мои данные».
        </p>
      </div>
      <div className="sources">
        <div className="panel">
          <section>
            <h2>
              <Webhook /> Заявки сайта
            </h2>
            <small>{info.hook ? "Включён" : "Отключён"}</small>
          </section>
          <p>
            Получено заявок · {info.count}
            {info.last && " · " + date(info.last)}
          </p>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  location.origin + "/api/webhook",
                );
                copy(true);
                setTimeout(() => copy(false), 1800);
              } catch {
                fail("Адрес доступен по пути /api/webhook");
              }
            }}
          >
            <Copy />
            {copied ? "Скопировано" : "Скопировать URL"}
          </button>
          {!info.hook && (
            <p>
              Задайте WEBHOOK_KEY от 32 символов в .env и пересоздайте контейнер
              API.
            </p>
          )}
        </div>
        <div className="panel">
          <section>
            <h2>
              <Database /> amoCRM
            </h2>
            <small>{info.enabled ? "Настроено" : "Не настроено"}</small>
          </section>
          <p>Сверка каждые 15 минут · до 10 000 сделок</p>
          <button
            className="primary"
            disabled={busy || active || !info.enabled || !info.count}
            onClick={() => refresh(true)}
          >
            <RefreshCw />
            {active ? "В очереди" : "Сверить сейчас"}
          </button>
          {!info.enabled && (
            <p>
              Укажите AMO_SUBDOMAIN, AMO_TOKEN и AMO_FIELD_ID в .env.
              Пересоздайте контейнер API.
            </p>
          )}
        </div>
      </div>
      <div className="panel">
        <h2>История синхронизаций</h2>
        {!info.jobs.length ? (
          <p>Запусков ещё нет</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Запуск</th>
                  <th>Статус</th>
                  <th>Страница</th>
                  <th>Ошибки страницы</th>
                  <th>Отчёт</th>
                </tr>
              </thead>
              <tbody>
                {info.jobs.map((j) => (
                  <tr key={j.id}>
                    <td>
                      #{j.id} · {date(j.created)}
                    </td>
                    <td>
                      {states[j.state]} {j.state === "retry" && date(j.due)}
                    </td>
                    <td>{j.page}</td>
                    <td>{j.attempts}</td>
                    <td>
                      {j.batch ? (
                        <button onClick={() => open(j.batch)}>Открыть</button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="panel">
        <h2>Журнал ошибок</h2>
        {info.errors.length ? (
          info.errors.map((e, i) => (
            <p key={i}>
              #{e.job} · {date(e.created)} · {e.message}
            </p>
          ))
        ) : (
          <p>Ошибок пока нет</p>
        )}
      </div>
    </div>
  );
}
