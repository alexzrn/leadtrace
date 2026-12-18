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
      const res = await fetch("/api/report?preview=1", {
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
      <legend>{site ? "Сайт" : "CRM"}</legend>
      <section>
        <input
          aria-label={site ? "Файл сайта" : "Файл CRM"}
          required
          ref={file}
          type="file"
          name={name}
          accept=".csv,.tsv"
          onChange={() => preview(sep)}
        />
        <select
          aria-label="Разделитель"
          value={sep}
          onChange={(e) => {
            select(e.target.value);
            preview(e.target.value);
          }}
        >
          <option value="">Авто</option>
          <option value=",">Запятая</option>
          <option value=";">Точка с запятой</option>
          <option value={"\t"}>Табуляция</option>
        </select>
      </section>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <input type="hidden" name={name + "Sep"} value={data.Separator} />
          <div className="mapping">
            {[
              ["ID", "ID заявки", "id"],
              [
                "Value",
                site ? "Канал" : "Выручка, ₽",
                site ? "channel" : "revenue",
              ],
              ["Time", "Время создания", ""],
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
                  {i === 2 && <option value="">Не учитывать</option>}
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
