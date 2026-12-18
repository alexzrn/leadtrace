import { tr, locale } from "./session";
import { api } from "./session";
import { useEffect, useState } from "react";
import Keys from "./Keys";
import Catalog from "./Catalog";
type Status = {
  enabled: boolean;
  hook: boolean;
  alerts: boolean;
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
  queued: tr("В очереди", "Queued"),
  running: tr("Загрузка", "Loading"),
  done: tr("Готово", "Done"),
  failed: tr("Ошибка", "Failed"),
  retry: tr("Повтор", "Retry"),
};
const date = (s: string) => new Date(s).toLocaleString(locale);
export default function Connections({ open }: { open: (s: string) => void }) {
  const [info, set] = useState<Status>(),
    [error, fail] = useState("");
  async function refresh(run = "") {
    try {
      const res = await api(
        run === "bitrix" ? "/api/bitrix" : "/api/sync",
        run ? { method: "POST", headers: { "x-leadtrace": "1" } } : {},
      );
      if (!res.ok)
        throw Error(tr("Ошибка подключения к API", "API unavailable"));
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
  if (!info) return <p>{error || tr("Загрузка…", "Loading\u2026")}</p>;
  const active = info.jobs
    .filter((j) => ["queued", "running", "retry"].includes(j.state))
    .map((j) => j.provider);
  return (
    <div className="connections">
      {error && <p role="alert">{error}</p>}
      <Keys name="alerts" ready={info.alerts} refresh={refresh} />
      <Catalog
        total={info.count}
        hook={info.hook}
        active={active}
        run={refresh}
      />
      <div className="panel">
        <h2>{tr("История синхронизаций", "Sync history")}</h2>
        {!info.jobs.length ? (
          <p>{tr("Запусков ещё нет", "No sync jobs yet")}</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>{tr("Запуск", "Run")}</th>
                  <th>{tr("Статус", "Status")}</th>
                  <th>{tr("Страница", "Page")}</th>
                  <th>{tr("Ошибки страницы", "Page errors")}</th>
                  <th>{tr("Отчёт", "Report")}</th>
                </tr>
              </thead>
              <tbody>
                {info.jobs.map((j) => (
                  <tr key={j.id}>
                    <td>
                      {j.provider === "bitrix"
                        ? tr("Битрикс24", "Bitrix24")
                        : "amoCRM"}{" "}
                      #{j.id} · {date(j.created)}
                    </td>
                    <td>
                      {states[j.state]} {j.state === "retry" && date(j.due)}
                    </td>
                    <td>{j.page}</td>
                    <td>{j.attempts}</td>
                    <td>
                      {j.batch ? (
                        <button onClick={() => open(j.batch)}>
                          {tr("Открыть", "Open")}
                        </button>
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
        <h2>{tr("Журнал ошибок", "Error log")}</h2>
        {info.errors.length ? (
          info.errors.map((e, i) => (
            <p key={i}>
              #{e.job} · {date(e.created)} · {e.message}
            </p>
          ))
        ) : (
          <p>{tr("Ошибок пока нет", "No errors")}</p>
        )}
      </div>
    </div>
  );
}
