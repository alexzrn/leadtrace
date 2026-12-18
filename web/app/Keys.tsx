import { useState } from "react";
import { LockKeyhole } from "lucide-react";
import { account, project, tr } from "./session";
const fields: Record<string, string[]> = {
  alerts: ["ALERT_BOT_TOKEN", "ALERT_CHAT_ID"],
  amo: ["AMO_SUBDOMAIN", "AMO_FIELD_ID", "AMO_TOKEN"],
  bitrix: ["BITRIX_FIELD", "BITRIX_WEBHOOK"],
  rest: ["REST_KEY"],
  telegram: ["TELEGRAM_KEY"],
  tilda: ["TILDA_KEY"],
  sdk: ["WEBHOOK_KEY"],
  vk: ["VK_CAMPAIGN_IDS", "VK_ADS_TOKEN"],
  direct: ["DIRECT_LOGIN", "DIRECT_TOKEN"],
  metrika: ["METRIKA_COUNTER", "METRIKA_TOKEN"],
};
export default function Keys({
  name,
  ready,
  refresh,
}: {
  name: string;
  ready: boolean;
  refresh: () => void;
}) {
  const [busy, B] = useState(false),
    [error, E] = useState("");
  async function save(button: HTMLButtonElement, clear = false) {
    const root = button.closest("details")!;
    const keys = Object.fromEntries(
      [...root.querySelectorAll("input")].map((i) => [i.name, i.value]),
    );
    if (
      clear &&
      !confirm(tr("Удалить ключи подключения?", "Remove credentials?"))
    )
      return;
    B(true);
    E("");
    try {
      await account({ action: clear ? "clear" : "keys", name, keys });
      refresh();
    } catch {
      E(tr("Проверьте значения всех полей", "Check all credentials"));
    } finally {
      B(false);
    }
  }
  return (
    <details
      className="credentials"
      data-name={name}
      open={!ready && name !== "alerts"}
    >
      <summary>
        <LockKeyhole />
        {name === "alerts"
          ? ready
            ? tr("Уведомления Telegram · включены", "Telegram alerts · on")
            : tr("Уведомления Telegram · выключены", "Telegram alerts · off")
          : ready
            ? tr("Заменить ключи", "Replace credentials")
            : tr("Подключение", "Credentials")}
      </summary>
      {name === "alerts" && (
        <p>
          {tr(
            "Бот отправляет число заявок без сделки и сообщает о сбоях синхронизации. Укажите токен бота и числовой ID чата. Сохранение включает отправку.",
            "Send missing counts and sync failures. Enter the bot token and numeric chat ID. Saving enables delivery.",
          )}
        </p>
      )}
      {name === "sdk" && (
        <code>
          /api/events?project={project}
          <br />
          /api/webhook?project={project}
        </code>
      )}
      {fields[name].map((k) => (
        <label key={k}>
          {k}
          {k === "DIRECT_LOGIN" ? tr(" · необязательно", " · optional") : ""}
          <input
            type={/TOKEN|KEY|WEBHOOK/.test(k) ? "password" : "text"}
            autoComplete="off"
            name={k}
            placeholder={
              k.endsWith("_KEY")
                ? tr("От 32 символов", "At least 32 characters")
                : ""
            }
          />
        </label>
      ))}
      <section>
        <button
          disabled={busy}
          type="button"
          onClick={(e) => save(e.currentTarget)}
        >
          {tr("Сохранить ключи", "Save credentials")}
        </button>
        {ready && (
          <button
            disabled={busy}
            type="button"
            onClick={(e) => save(e.currentTarget, true)}
          >
            {tr("Удалить ключи", "Remove credentials")}
          </button>
        )}
      </section>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
