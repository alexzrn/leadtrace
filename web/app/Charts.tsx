import { useState } from "react";
import { tr, locale } from "./session";
type Row = { Channel: string; Found: number; Total: number; Lost: number };
export default function Charts({
  rows,
  open,
}: {
  rows: Row[];
  open: (channel: string) => void;
}) {
  const [rate, setRate] = useState(false);
  const score = (r: Row) => (rate ? (100 * r.Lost) / r.Total : r.Lost);
  const total = rows.reduce((n, r) => n + r.Total, 0),
    found = rows.reduce((n, r) => n + r.Found, 0),
    lost = rows.reduce((n, r) => n + r.Lost, 0);
  const list = rows
    .filter((r) => r.Total)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 5);
  const max = Math.max(...list.map(score), 0.000001);
  const percent = ((found / total) * 100).toLocaleString(locale, {
    maximumFractionDigits: 1,
  });
  return (
    <div className="charts">
      <div className="panel">
        <h2>{tr("Доставка в CRM", "CRM delivery")}</h2>
        <div className="split">
          <div
            className="ring"
            style={{
              background:
                "conic-gradient(#6356de 0 " +
                (found / total) * 100 +
                "%, #ff9571 0 " +
                ((found + lost) / total) * 100 +
                "%, #edc451 0)",
            }}
          >
            <div>
              <b>{percent}%</b>
              {tr("совпадений", "matched")}{" "}
            </div>
          </div>
          <div className="legend">
            {[
              tr("В CRM", "Matched"),
              tr("Нет в CRM", "Missing in CRM"),
              tr("Дубли ID", "Duplicate IDs"),
            ].map((x, i) => (
              <div key={x}>
                <i />
                {x}
                <strong>{[found, lost, total - found - lost][i]}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="panel">
        <section>
          <h2>{tr("Нет в CRM по каналам", "Missing leads by channel")}</h2>
          <div className="units">
            <button aria-pressed={!rate} onClick={() => setRate(false)}>
              {tr("Число", "Count")}
            </button>
            <button
              aria-pressed={rate}
              aria-label={tr("Доля", "Rate")}
              onClick={() => setRate(true)}
            >
              %
            </button>
          </div>
        </section>
        <div className="ranks">
          {list.map((r) => (
            <button key={r.Channel} onClick={() => open(r.Channel)}>
              <span>{r.Channel}</span>
              <div>
                <i style={{ width: (score(r) / max) * 100 + "%" }} />
              </div>
              <b>
                {rate
                  ? score(r).toLocaleString(locale, {
                      maximumFractionDigits: 1,
                    }) + "%"
                  : r.Lost}
              </b>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
