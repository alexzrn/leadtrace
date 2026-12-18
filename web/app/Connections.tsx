import { useEffect, useState } from "react";
import Catalog from "./Catalog";
type Status = {
  enabled: boolean;
  hook: boolean;
  count: number;
  last: string;
  jobs: {
    id: number;
    state: string;
    provider: string;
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
    [error, fail] = useState("");
  async function refresh(run = "") {
    try {
      const res = await fetch(
        run === "bitrix" ? "/api/bitrix" : "/api/sync",
        run ? { method: "POST", headers: { "x-leadtrace": "1" } } : {},
      );
      if (!res.ok) throw Error("Ошибка подключения к API");
      set(await res.json());
      fail("");
    } catch (e) {
      fail((e as Error).message);
    }
  }
  useEffect(() => {
    refresh();
    const t = setInterval(() => refresh(), 5000);
    return () => clearInterval(t);
  }, []);
  if (!info) return <p>{error || "Загрузка…"}</p>;
  const active = info.jobs
    .filter((j) => ["queued", "running", "retry"].includes(j.state))
    .map((j) => j.provider);
  return (
    <div className="connections">
      {error && <p role="alert">{error}</p>}
      <Catalog
        total={info.count}
        hook={info.hook}
        active={active}
        run={refresh}
      />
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
                      {j.provider === "bitrix" ? "Битрикс24" : "amoCRM"} #{j.id}{" "}
                      · {date(j.created)}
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
