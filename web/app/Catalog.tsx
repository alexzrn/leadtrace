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
    "Сверка заявок со сделками по полю ID.",
    "AMO_SUBDOMAIN, AMO_TOKEN, AMO_FIELD_ID",
    "amo",
    "#1678d6",
  ],
  [
    "bitrix",
    "Битрикс24",
    "CRM",
    "Сделки и время создания из облачной CRM.",
    "BITRIX_WEBHOOK, BITRIX_FIELD",
    "24",
    "#009ebd",
  ],
  [
    "tilda",
    "Tilda",
    "Заявки",
    "Заявки из форм по идентификатору tranid.",
    "TILDA_KEY · заголовок X-Tilda-Key",
    "T",
    "#20202a",
  ],
  [
    "telegram",
    "Telegram",
    "Заявки",
    "Личные сообщения боту с командой /start.",
    "TELEGRAM_KEY · secret_token вебхука",
    "➤",
    "#239bdf",
  ],
  [
    "rest",
    "REST API",
    "Заявки",
    "Входящие JSON-заявки с выбором полей.",
    "REST_KEY · Authorization: Bearer",
    "{ }",
    "#5548cb",
  ],
  [
    "direct",
    "Яндекс Директ",
    "Реклама",
    "Расходы по дням и кампаниям без НДС.",
    "DIRECT_TOKEN, при необходимости DIRECT_LOGIN",
    "Я",
    "#ec4432",
  ],
  [
    "vk",
    "VK Реклама",
    "Реклама",
    "Расходы выбранных кампаний в рублях.",
    "VK_ADS_TOKEN, VK_CAMPAIGN_IDS · до 50 ID через запятую",
    "VK",
    "#0878fa",
  ],
  [
    "metrika",
    "Яндекс Метрика",
    "Аналитика",
    "Сравнение визитов сайта с сессиями SDK.",
    "METRIKA_TOKEN, METRIKA_COUNTER",
    "М",
    "#d27619",
  ],
];
const when = (s: string) =>
  new Date(s).toLocaleString("ru-RU", {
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
    [category, F] = useState("Все"),
    [query, Q] = useState(""),
    [draft, D] = useState<Config>(),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [copied, P] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  async function fetchData(c?: Config) {
    if (c) B(true);
    try {
      const res = await fetch(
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
      (category === "Все" || category === type) &&
      title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const path = draft ? "/api/inbound/" + draft.Name : "";
  const count = configs.filter((c) => c.Ready && c.Enabled).length;
  return (
    <>
      <section className="catalogbar">
        <div role="group" aria-label="Тип источника">
          {["Все", "CRM", "Заявки", "Реклама", "Аналитика"].map((v) => (
            <button key={v} aria-pressed={v === category} onClick={() => F(v)}>
              {v}
            </button>
          ))}
        </div>
        <label>
          <Search />
          <input
            type="search"
            aria-label="Поиск интеграций"
            placeholder="Найти интеграцию"
            value={query}
            onChange={(e) => Q(e.target.value)}
          />
        </label>
      </section>
      <section className="catalogstat">
        <span>
          Активно · {count} из {definitions.length}
        </span>
        <span>Заявок сайта · {total}</span>
        <span>События SDK · {hook ? "ключ задан" : "нет ключа"}</span>
        <a href="/leadtrace.js" download>
          <Download />
          Скачать SDK
        </a>
      </section>
      {error && !draft && <p role="alert">{error}</p>}
      {!visible.length && <p>Совпадений нет</p>}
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
                      ? "Нет ключа"
                      : c.Enabled
                        ? "Включено"
                        : "Пауза"}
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
                  Настроить
                  <ArrowRight />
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
                  Сверить сейчас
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
                aria-label="Закрыть"
                onClick={() => modal.current?.close()}
              >
                <X />
              </button>
            </section>
            <p>{def[3]}</p>
            <div className="requiredKeys">
              <b>
                {draft.Ready ? "Переменные заданы" : "Требуется настройка .env"}
              </b>
              <code>{def[4]}</code>
              {!draft.Ready && (
                <p>
                  {def[2] === "Заявки" && "Ключ от 32 символов. "}После
                  изменения .env пересоздайте контейнер API.
                </p>
              )}
            </div>
            {def[2] === "Заявки" ? (
              <>
                <label>
                  Адрес приёма
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          location.origin + path,
                        );
                        P(true);
                      } catch {
                        E("Не удалось скопировать адрес");
                      }
                    }}
                  >
                    <Copy />
                    {copied ? "Скопировано" : path}
                  </button>
                </label>
                <p>
                  Внешнему сервису нужен публичный HTTPS-адрес этого пути.
                  Панель остаётся локальной.
                </p>
                {draft.Name !== "telegram" && (
                  <div className="mapping">
                    <label>
                      Поле ID
                      <input
                        required
                        value={draft.IDField}
                        onChange={(e) =>
                          D({ ...draft, IDField: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Поле канала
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
                  Интервал обновления
                  <select
                    value={draft.Minutes}
                    onChange={(e) =>
                      D({ ...draft, Minutes: Number(e.target.value) })
                    }
                  >
                    {[15, 30, 60, 180, 360, 720, 1440].map((v) => (
                      <option key={v} value={v}>
                        {v < 60 ? v + " мин" : v / 60 + " ч"}
                      </option>
                    ))}
                  </select>
                </label>
                {def[2] !== "CRM" && (
                  <p>
                    Автоматическая загрузка за три последних дня, включая
                    сегодня. Другой период доступен в аналитике.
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
              {def[2] === "Заявки"
                ? "Принимать заявки"
                : def[2] === "CRM"
                  ? "Включить сверку"
                  : "Включить автозагрузку"}
            </label>
            {error && <p role="alert">{error}</p>}
            <button
              className="primary"
              disabled={busy || (!draft.Ready && draft.Enabled)}
            >
              Сохранить настройки
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}
