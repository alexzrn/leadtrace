type Row = { Channel: string; Found: number; Total: number; Lost: number };
export default function Charts({
  rows,
  open,
}: {
  rows: Row[];
  open: (channel: string) => void;
}) {
  const total = rows.reduce((n, r) => n + r.Total, 0),
    found = rows.reduce((n, r) => n + r.Found, 0),
    lost = rows.reduce((n, r) => n + r.Lost, 0);
  const list = rows
    .filter((r) => r.Total)
    .sort((a, b) => b.Lost - a.Lost)
    .slice(0, 5);
  const max = Math.max(...list.map((r) => r.Lost), 1);
  const percent = ((found / total) * 100).toLocaleString("ru-RU", {
    maximumFractionDigits: 1,
  });
  return (
    <div className="charts">
      <div className="panel">
        <h2>Доставка в CRM</h2>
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
              <b>{percent}%</b>совпадений
            </div>
          </div>
          <div className="legend">
            {["В CRM", "Нет в CRM", "Дубли ID"].map((x, i) => (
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
          <h2>Нет в CRM по каналам</h2>
          <small>
            {rows.filter((r) => r.Total).length > 5 ? "Топ-5" : "Заявки"}
          </small>
        </section>
        <div className="ranks">
          {list.map((r) => (
            <button key={r.Channel} onClick={() => open(r.Channel)}>
              <span>{r.Channel}</span>
              <div>
                <i style={{ width: (r.Lost / max) * 100 + "%" }} />
              </div>
              <b>{r.Lost}</b>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
