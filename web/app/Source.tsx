import { tr, locale } from "./session";
import { api } from "./session";
import { useState, useRef } from "react";
type Preview = { Headers: string[]; Rows: string[][]; Separator: string };
export default function Source({ name }: { name: "site" | "crm" }) {
  const site = name === "site";
  const [data, set] = useState<Preview>(),
    [error, fail] = useState(""),
    [sep, select] = useState("");
  const file = useRef<HTMLInputElement>(null),
    version = useRef(0);
  async function preview(separator: string) {
    const n = ++version.current;
    set(undefined);
    fail("");
    const f = file.current?.files?.[0];
    if (!f) return;
    const body = new FormData();
    body.set("file", f);
    body.set("sep", separator);
    try {
      const res = await api("/api/report?preview=1", {
        method: "POST",
        headers: { "x-leadtrace": "1" },
        body,
      });
      if (!res.ok) throw Error(await res.text());
      const result = await res.json();
      if (n === version.current) set(result);
    } catch (e) {
      if (n === version.current) fail((e as Error).message);
    }
  }
  return (
    <fieldset>
      <legend>{site ? tr("Сайт", "Website") : "CRM"}</legend>
      <section>
        <input
          aria-label={
            site ? tr("Файл сайта", "Website file") : tr("Файл CRM", "CRM file")
          }
          required
          ref={file}
          type="file"
          name={name}
          accept=".csv,.tsv"
          onChange={() => preview(sep)}
        />
        <select
          aria-label={tr("Разделитель", "Delimiter")}
          value={sep}
          onChange={(e) => {
            select(e.target.value);
            preview(e.target.value);
          }}
        >
          <option value="">{tr("Авто", "Auto")}</option>
          <option value=",">{tr("Запятая", "Comma")}</option>
          <option value=";">{tr("Точка с запятой", "Semicolon")}</option>
          <option value={"\t"}>{tr("Табуляция", "Tab")}</option>
        </select>
      </section>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <input type="hidden" name={name + "Sep"} value={data.Separator} />
          <div className="mapping">
            {[
              ["ID", tr("ID заявки", "Lead ID"), "id"],
              [
                "Value",
                site
                  ? tr("Канал", "Channel")
                  : tr("Выручка, ₽", "Revenue, \u20bd"),
                site ? "channel" : "revenue",
              ],
              ["Time", tr("Время создания", "Created at"), ""],
            ].map(([k, label, key], i) => (
              <label key={k}>
                {label}
                <select
                  name={name + k}
                  required={i < 2}
                  defaultValue={
                    i === 2
                      ? ""
                      : (data.Headers.find((h) => h.toLowerCase() === key) ??
                        data.Headers[i])
                  }
                >
                  {i === 2 && (
                    <option value="">{tr("Не учитывать", "Ignore")}</option>
                  )}
                  {data.Headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {data.Headers.map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.Rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((v, j) => (
                      <td key={j}>{v.slice(0, 100)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </fieldset>
  );
}
