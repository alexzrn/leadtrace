import { tr, locale } from "./session";
import Keys from "./Keys";
import { api, project } from "./session";
import { useEffect, useState, useRef } from "react";
import {
  Copy,
  X,
  Search,
  RefreshCw,
  ArrowRight,
  Settings2,
  Download,
} from "lucide-react";
type Config = {
  Name: string;
  Enabled: boolean;
  Ready: boolean;
  Minutes: number;
  IDField: string;
  ChannelField: string;
  Result: string;
  Last: string | null;
  Next: string | null;
};
const definitions = [
  [
    "amo",
    "amoCRM",
    "CRM",
    tr(
      "Сверка заявок со сделками по полю ID.",
      "Match leads to deals by submission ID.",
    ),
    "AMO_SUBDOMAIN, AMO_TOKEN, AMO_FIELD_ID",
    "amo",
    "#1678d6",
  ],
  [
    "bitrix",
    tr("Битрикс24", "Bitrix24"),
    "CRM",
    tr(
      "Сделки и время создания из облачной CRM.",
      "Import cloud CRM deals and creation times.",
    ),
    "BITRIX_WEBHOOK, BITRIX_FIELD",
    "24",
    "#009ebd",
  ],
  [
    "tilda",
    "Tilda",
    tr("Заявки", "Leads"),
    tr(
      "Заявки из форм по идентификатору tranid.",
      "Capture form submissions by tranid.",
    ),
    "TILDA_KEY · заголовок X-Tilda-Key",
    "T",
    "#20202a",
  ],
  [
    "telegram",
    "Telegram",
    tr("Заявки", "Leads"),
    tr(
      "Личные сообщения боту с командой /start.",
      "Capture private /start messages to your bot.",
    ),
    "TELEGRAM_KEY · secret_token вебхука",
    "➤",
    "#239bdf",
  ],
  [
    "rest",
    "REST API",
    tr("Заявки", "Leads"),
    tr(
      "Входящие JSON-заявки с выбором полей.",
      "Map fields for incoming JSON leads.",
    ),
    "REST_KEY · Authorization: Bearer",
    "{ }",
    "#5548cb",
  ],
  [
    "direct",
    tr("Яндекс Директ", "Yandex Direct"),
    tr("Реклама", "Advertising"),
    tr(
      "Расходы по дням и кампаниям без НДС.",
      "Daily campaign spend excluding VAT.",
    ),
    "DIRECT_TOKEN, при необходимости DIRECT_LOGIN",
    "Я",
    "#ec4432",
  ],
  [
    "vk",
    tr("VK Реклама", "VK Ads"),
    tr("Реклама", "Advertising"),
    tr(
      "Расходы выбранных кампаний в рублях.",
      "Spend for selected campaigns in RUB.",
    ),
    "VK_ADS_TOKEN, VK_CAMPAIGN_IDS · до 50 ID через запятую",
    "VK",
    "#0878fa",
  ],
  [
    "metrika",
    tr("Яндекс Метрика", "Yandex Metrika"),
    tr("Аналитика", "Analytics"),
    tr(
      "Сравнение визитов сайта с сессиями SDK.",
      "Compare website visits with SDK sessions.",
    ),
    "METRIKA_TOKEN, METRIKA_COUNTER",
    "М",
    "#d27619",
  ],
];
const when = (s: string) =>
  new Date(s).toLocaleString(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
export default function Catalog({
  total,
  hook,
  active,
  run,
}: {
  total: number;
  hook: boolean;
  active: string[];
  run: (k: string) => Promise<void>;
}) {
  const [configs, set] = useState<Config[]>([]),
    [category, F] = useState(tr("Все", "All")),
    [query, Q] = useState(""),
    [draft, D] = useState<Config>(),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [copied, P] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  async function fetchData(c?: Config) {
    if (c) B(true);
    try {
      const res = await api(
        "/api/connectors",
        c
          ? {
              method: "POST",
              headers: {
                "x-leadtrace": "1",
                "content-type": "application/json",
              },
              body: JSON.stringify(c),
            }
          : {},
      );
      if (!res.ok) throw Error(await res.text());
      set(await res.json());
      if (c) {
        modal.current?.close();
        D(undefined);
        E("");
      }
    } catch (e) {
      E((e as Error).message);
    } finally {
      if (c) B(false);
    }
  }
  useEffect(() => {
    fetchData();
    const timer = setInterval(() => fetchData(), 15000);
    return () => clearInterval(timer);
  }, []);
  const def = definitions.find((v) => v[0] === draft?.Name);
  const visible = definitions.filter(
    ([, title, type]) =>
      (category === tr("Все", "All") || category === type) &&
      title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const path = draft
    ? "/api/inbound/" + draft.Name + "?project=" + project
    : "";
  const count = configs.filter((c) => c.Ready && c.Enabled).length;
  return (
    <>
      <Keys name="sdk" ready={hook} refresh={() => location.reload()} />
      <section className="catalogbar">
        <div role="group" aria-label={tr("Тип источника", "Source type")}>
          {[
            tr("Все", "All"),
            "CRM",
            tr("Заявки", "Leads"),
            tr("Реклама", "Advertising"),
            tr("Аналитика", "Analytics"),
          ].map((v) => (
            <button key={v} aria-pressed={v === category} onClick={() => F(v)}>
              {v}
            </button>
          ))}
        </div>
        <label>
          <Search />
          <input
            type="search"
            aria-label={tr("Поиск интеграций", "Search integrations")}
            placeholder={tr("Найти интеграцию", "Search integrations")}
            value={query}
            onChange={(e) => Q(e.target.value)}
          />
        </label>
      </section>
      <section className="catalogstat">
        <span>
          {tr("Активно ·", "Active \u00b7")} {count} из {definitions.length}
        </span>
        <span>
          {tr("Заявок сайта ·", "Website leads \u00b7")} {total}
        </span>
        <span>
          {tr("События SDK ·", "SDK events \u00b7")}{" "}
          {hook
            ? tr("ключ задан", "key configured")
            : tr("нет ключа", "no key")}
        </span>
        <a href="/leadtrace.js" download>
          <Download />
          {tr("Скачать SDK", "Download SDK")}{" "}
        </a>
      </section>
      {error && !draft && <p role="alert">{error}</p>}
      {!visible.length && <p>{tr("Совпадений нет", "No matches")}</p>}
      <div className="catalog">
        {visible.map(([id, title, type, description, , mark, color]) => {
          const c = configs.find((v) => v.Name === id);
          const on = c?.Ready && c.Enabled;
          return (
            <div className="panel connector" key={id}>
              <div className="connectorTitle">
                <i style={{ background: color }}>{mark}</i>
                <div>
                  <h2>{title}</h2>
                  <span>{type}</span>
                </div>
              </div>
              <p>{description}</p>
              <div className="connectorBottom">
                <span data-on={!!on}>
                  {!c
                    ? "…"
                    : !c.Ready
                      ? tr("Нет ключа", "No key")
                      : c.Enabled
                        ? tr("Включено", "Enabled")
                        : tr("Пауза", "Paused")}
                </span>
                <button
                  disabled={!c}
                  onClick={() => {
                    D(c);
                    E("");
                    P(false);
                    modal.current?.showModal();
                  }}
                >
                  {tr("Настроить", "Configure")} <ArrowRight />
                </button>
              </div>
              {on && type === "CRM" && (
                <button
                  disabled={!total || busy || active.includes(id)}
                  onClick={async () => {
                    B(true);
                    try {
                      await run(id);
                    } finally {
                      B(false);
                    }
                  }}
                >
                  <RefreshCw />
                  {tr("Сверить сейчас", "Run now")}{" "}
                </button>
              )}
              {c?.Last && (
                <p>
                  {when(c.Last)} · {c.Result}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <dialog
        ref={modal}
        className="configuration"
        onClose={() => D(undefined)}
      >
        {draft && def && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchData(draft);
            }}
          >
            <section>
              <h2>
                <Settings2 />
                {def[1]}
              </h2>
              <button
                type="button"
                aria-label={tr("Закрыть", "Close")}
                onClick={() => modal.current?.close()}
              >
                <X />
              </button>
            </section>
            <p>{def[3]}</p>
            <Keys
              name={draft.Name}
              ready={draft.Ready}
              refresh={() => {
                modal.current?.close();
                fetchData();
              }}
            />
            {def[2] === tr("Заявки", "Leads") ? (
              <>
                <label>
                  {tr("Адрес приёма", "Webhook URL")}{" "}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          location.origin + path,
                        );
                        P(true);
                      } catch {
                        E(
                          tr(
                            "Не удалось скопировать адрес",
                            "Could not copy URL",
                          ),
                        );
                      }
                    }}
                  >
                    <Copy />
                    {copied ? tr("Скопировано", "Copied") : path}
                  </button>
                </label>
                <p>
                  {tr(
                    "Внешнему сервису нужен публичный HTTPS-адрес этого пути. Панель остаётся локальной.",
                    "Expose only this endpoint over HTTPS. Keep the dashboard local.",
                  )}{" "}
                </p>
                {draft.Name !== "telegram" && (
                  <div className="mapping">
                    <label>
                      {tr("Поле ID", "ID field")}{" "}
                      <input
                        required
                        value={draft.IDField}
                        onChange={(e) =>
                          D({ ...draft, IDField: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      {tr("Поле канала", "Channel field")}{" "}
                      <input
                        required
                        value={draft.ChannelField}
                        onChange={(e) =>
                          D({ ...draft, ChannelField: e.target.value })
                        }
                      />
                    </label>
                  </div>
                )}
              </>
            ) : (
              <>
                <label>
                  {tr("Интервал обновления", "Refresh interval")}{" "}
                  <select
                    value={draft.Minutes}
                    onChange={(e) =>
                      D({ ...draft, Minutes: Number(e.target.value) })
                    }
                  >
                    {[15, 30, 60, 180, 360, 720, 1440].map((v) => (
                      <option key={v} value={v}>
                        {v < 60
                          ? v + tr(" мин", " min")
                          : v / 60 + tr(" ч", " h")}
                      </option>
                    ))}
                  </select>
                </label>
                {def[2] !== "CRM" && (
                  <p>
                    {tr(
                      "Автоматическая загрузка за три последних дня, включая сегодня. Другой период доступен в аналитике.",
                      "Import the last three days including today. Select other dates in Analytics.",
                    )}{" "}
                  </p>
                )}
              </>
            )}
            <label className="toggle">
              <input
                type="checkbox"
                checked={draft.Ready && draft.Enabled}
                disabled={!draft.Ready}
                onChange={(e) => D({ ...draft, Enabled: e.target.checked })}
              />
              {def[2] === tr("Заявки", "Leads")
                ? tr("Принимать заявки", "Accept leads")
                : def[2] === "CRM"
                  ? tr("Включить сверку", "Enable reconciliation")
                  : tr("Включить автозагрузку", "Enable scheduled imports")}
            </label>
            {error && <p role="alert">{error}</p>}
            <button
              className="primary"
              disabled={busy || (!draft.Ready && draft.Enabled)}
            >
              {tr("Сохранить настройки", "Save settings")}{" "}
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}
