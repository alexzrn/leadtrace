import { staticDemo } from "./session";
import { useState, useEffect, useRef } from "react";
import {
  ChartNoAxesCombined,
  ArrowRight,
  Globe2,
  LogOut,
  Settings2,
  Users,
  Plus,
  Building2,
  Copy,
  X,
  ChevronDown,
} from "lucide-react";
import {
  type Account,
  api,
  account,
  project,
  setProject,
  tr,
  en,
} from "./session";
function Language() {
  return (
    <button
      className="language"
      onClick={() => {
        document.cookie =
          "lang=" +
          (en ? "ru" : "en") +
          (staticDemo
            ? ";Path=" +
              location.pathname.replace(/[^/]+$/, "") +
              ";Max-Age=31536000;SameSite=Lax"
            : ";Path=/;Max-Age=31536000;SameSite=Lax");
        location.reload();
      }}
    >
      <Globe2 />
      {en ? "RU" : "EN"}
    </button>
  );
}
function message(e: unknown) {
  const code = (e as Error).message;
  if (code === "429")
    return tr("Повторите через минуту", "Try again in a minute");
  if (code === "403")
    return tr(
      "Проверьте почту, пароль или код приглашения",
      "Check email, password or invitation",
    );
  return tr(
    "Не удалось выполнить операцию. Проверьте введённые данные.",
    "Unable to complete request. Check the fields.",
  );
}
export function Gate({
  children,
}: {
  children: (data: Account) => React.ReactNode;
}) {
  const [data, set] = useState<Account>(),
    [mode, M] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState("");
  useEffect(() => {
    document.documentElement.lang = en ? "en" : "ru";
    document.title = "LeadTrace";
    api("/api/account")
      .then(async (res) => {
        if (!res.ok) throw Error();
        const info: Account = await res.json();
        const demo =
          info.demoOnly || new URLSearchParams(location.search).has("demo");
        if (demo) info.user.Owner = false;
        setProject(demo ? "demo" : info.user.Project);
        set(info);
        M(info.setup ? "setup" : "login");
      })
      .catch(() => E(tr("Сервер недоступен", "Server unavailable")));
  }, []);
  if (!data) return <div className="loading">{error || "LeadTrace"}</div>;
  if (project) return children(data);
  const first = mode === "setup",
    join = mode === "join";
  return (
    <div className="access">
      <div className="intro">
        <strong>
          <ChartNoAxesCombined />
          LeadTrace
        </strong>
        <div className="sample">
          <div className="sampletop">
            {tr("Сверка заявок", "Lead reconciliation")}
            <small>{tr("Пример", "Sample")}</small>
          </div>
          <div className="samplevalue">
            90{en ? "." : ","}9%{" "}
            <span>{tr("найдено в CRM", "matched in CRM")}</span>
          </div>
          <svg viewBox="0 0 480 155" aria-hidden="true">
            <defs>
              <linearGradient id="fog" x2="0" y2="1">
                <stop stopColor="#a59bff" stopOpacity=".5" />
                <stop offset="1" stopColor="#9888fc" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[25, 65, 105, 145].map((y) => (
              <path
                key={y}
                d={"M0 " + y + "h480"}
                stroke="#ffffff22"
                strokeDasharray="4 5"
              />
            ))}
            <path
              fill="url(#fog)"
              d="M0 115L40 94L80 109L120 55L160 87L200 60L240 72L280 32L320 59L360 41L400 66L440 21L480 30V155H0Z"
            />
            <path
              fill="none"
              stroke="#bfb6ff"
              strokeWidth="3"
              d="M0 115L40 94L80 109L120 55L160 87L200 60L240 72L280 32L320 59L360 41L400 66L440 21L480 30"
            />
            <path
              fill="none"
              stroke="#ffa580"
              strokeWidth="2.5"
              d="M0 135L40 125L80 131L120 119L160 135L200 112L240 133L280 114L320 121L360 112L400 120L440 105L480 128"
            />
          </svg>
          <div className="samplefoot">
            <div>
              320<span>{tr("Заявки", "Leads")}</span>
            </div>
            <div>
              291<span>{tr("В CRM", "Matched")}</span>
            </div>
            <div>
              29<span>{tr("Нет в CRM", "Missing")}</span>
            </div>
          </div>
        </div>
        <a href="/?demo=1">
          {tr(
            "Открыть демо без регистрации",
            "Explore demo without signing up",
          )}{" "}
          <ArrowRight />
        </a>
      </div>
      <div className="accessform">
        <Language />
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            B(true);
            E("");
            try {
              await account({
                action: mode,
                ...Object.fromEntries(new FormData(e.currentTarget)),
              });
              location.assign("/");
            } catch (e) {
              E(message(e));
              B(false);
            }
          }}
        >
          <h1>
            {first
              ? tr("Создание рабочего пространства", "Create your workspace")
              : join
                ? tr("Вход по приглашению", "Join a project")
                : tr("Вход в LeadTrace", "Sign in to LeadTrace")}
          </h1>
          <p>
            {first
              ? tr(
                  "Первый аккаунт станет владельцем организации и получит доступ к существующим отчётам.",
                  "The first account owns this organization and its existing reports.",
                )
              : join
                ? tr(
                    "Используйте новый пароль или пароль существующего аккаунта.",
                    "Choose a password or enter your existing account password.",
                  )
                : tr(
                    "Введите почту и пароль аккаунта.",
                    "Enter your account email and password.",
                  )}
          </p>
          {first && (
            <div className="pair">
              <label>
                {tr("Организация", "Organization")}
                <input required name="org" maxLength={50} />
              </label>
              <label>
                {tr("Первый проект", "First project")}
                <input name="name" maxLength={50} required />
              </label>
            </div>
          )}
          {join && (
            <label>
              {tr("Код приглашения", "Invite code")}
              <input name="invite" required />
            </label>
          )}
          <label>
            {tr("Электронная почта", "Email")}
            <input name="email" type="email" required autoComplete="username" />
          </label>
          <label>
            {tr("Пароль", "Password")}
            <input
              name="password"
              type="password"
              autoComplete={first ? "new-password" : "current-password"}
              required
              minLength={12}
              placeholder={tr("Минимум 12 символов", "At least 12 characters")}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {first
              ? tr("Создать пространство", "Create workspace")
              : join
                ? tr("Присоединиться", "Join project")
                : tr("Войти", "Sign in")}
            <ArrowRight />
          </button>
          {!first && (
            <button
              type="button"
              className="link"
              onClick={() => {
                M(join ? "login" : "join");
                E("");
              }}
            >
              {join
                ? tr("Вернуться ко входу", "Back to sign in")
                : tr("Войти по приглашению", "Join with an invite")}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
export function Workspace({ data }: { data: Account }) {
  const [error, E] = useState(""),
    [code, C] = useState(""),
    [create, F] = useState(""),
    [busy, B] = useState(false),
    [copied, P] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = data.projects.find((p) => p.ID === project);
  async function run(action: string, body: object = {}) {
    B(true);
    E("");
    try {
      const r = await account({ action, ...body });
      if (r.invite) {
        C(r.invite);
        P(false);
      } else location.assign("/");
    } catch (e) {
      E(message(e));
    } finally {
      B(false);
    }
  }
  return (
    <div className="workspace">
      {selected ? (
        <button className="who" onClick={() => dialog.current?.showModal()}>
          <i>{selected.Name.slice(0, 1).toUpperCase()}</i>
          <div>
            {selected.Name}
            <span>{selected.Org}</span>
          </div>
          <ChevronDown />
        </button>
      ) : data.demoOnly ? (
        staticDemo ? (
          <a className="who" href="./">
            ← LeadTrace
          </a>
        ) : (
          <div className="who">{tr("Демоданные", "Demo data")}</div>
        )
      ) : (
        <a href="/" className="who">
          {data.user.ID
            ? tr("Мой проект", "My project")
            : tr("Войти", "Sign in")}{" "}
          <ArrowRight />
        </a>
      )}
      <Language />
      {selected && (
        <dialog ref={dialog} className="workspaceModal">
          <section>
            <h2>
              <Building2 />
              {tr("Рабочее пространство", "Workspace")}
            </h2>
            <button
              aria-label={tr("Закрыть", "Close")}
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </section>
          <p>
            {data.user.Email} ·{" "}
            {data.user.Owner
              ? tr("Владелец", "Owner")
              : tr("Только чтение", "Read only")}
          </p>
          <label>
            {tr("Активный проект", "Active project")}
            <select
              disabled={busy}
              value={project}
              onChange={(e) => run("switch", { project: e.target.value })}
            >
              {data.projects.map((p) => (
                <option key={p.ID} value={p.ID}>
                  {p.Org} / {p.Name}
                </option>
              ))}
            </select>
          </label>
          {data.user.Owner && (
            <>
              <section>
                <button onClick={() => F("project")}>
                  <Plus />
                  {tr("Проект", "Project")}
                </button>
                <button onClick={() => F("organization")}>
                  <Plus />
                  {tr("Организация", "Organization")}
                </button>
              </section>
              {create && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(
                      create,
                      Object.fromEntries(new FormData(e.currentTarget)),
                    );
                  }}
                >
                  {create === "organization" && (
                    <label>
                      {tr("Название организации", "Organization name")}
                      <input name="org" required maxLength={50} />
                    </label>
                  )}
                  <label>
                    {tr("Название проекта", "Project name")}
                    <input name="name" required maxLength={50} />
                  </label>
                  <button className="primary" disabled={busy}>
                    {tr("Создать", "Create")}
                  </button>
                </form>
              )}
              <hr />
              <h2>
                <Users />
                {tr("Доступ к проекту", "Project access")}
              </h2>
              {data.members.map((m) => (
                <section key={m.ID}>
                  <p>{m.Email}</p>
                  <button
                    onClick={() => {
                      if (confirm(tr("Отозвать доступ?", "Revoke access?")))
                        run("remove", { member: m.ID });
                    }}
                  >
                    {tr("Отозвать", "Revoke")}
                  </button>
                </section>
              ))}
              <p>
                {tr(
                  "Приглашение на просмотр действует 24 часа и используется один раз.",
                  "One-time read-only invitations expire after 24 hours.",
                )}
              </p>
              <button disabled={busy} onClick={() => run("invite")}>
                {tr("Создать приглашение", "Create invite")}
              </button>
              {code && (
                <div className="invite">
                  <code>{code}</code>
                  <button
                    onClick={async () => {
                      await navigator.clipboard.writeText(code);
                      P(true);
                    }}
                  >
                    <Copy />
                    {copied ? "✓" : tr("Копировать", "Copy")}
                  </button>
                </div>
              )}
            </>
          )}
          <hr />
          {error && <p role="alert">{error}</p>}
          <details className="change">
            <summary>{tr("Сменить пароль", "Change password")}</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                if (f.get("password") !== f.get("repeat"))
                  return E(tr("Пароли не совпадают", "Passwords do not match"));
                run("password", {
                  current: f.get("current"),
                  password: f.get("password"),
                });
              }}
            >
              <label>
                {tr("Текущий пароль", "Current password")}
                <input
                  name="current"
                  required
                  type="password"
                  autoComplete="current-password"
                />
              </label>
              <label>
                {tr(
                  "Новый пароль · от 12 символов",
                  "New password · 12+ characters",
                )}
                <input
                  name="password"
                  required
                  minLength={12}
                  type="password"
                  autoComplete="new-password"
                />
              </label>
              <label>
                {tr("Повторите пароль", "Confirm password")}
                <input
                  name="repeat"
                  required
                  type="password"
                  autoComplete="new-password"
                />
              </label>
              <button disabled={busy}>
                {tr(
                  "Сохранить и выйти на всех устройствах",
                  "Save and sign out everywhere",
                )}
              </button>
            </form>
          </details>
          <button onClick={() => run("logout")}>
            <LogOut />
            {tr("Выйти", "Sign out")}
          </button>
        </dialog>
      )}
    </div>
  );
}
