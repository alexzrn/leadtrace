fetch("./report.json")
  .then((r) => r.json())
  .then(({ report }) => {
    for (const r of report.data.sort((a, b) => b.Lost - a.Lost)) {
      const link = document.createElement("a");
      link.href =
        "demo.html?channel=" + encodeURIComponent(r.Channel) + "#issues";
      const bar = document.createElement("i");
      bar.style.width = r.Lost * 10 + "%";
      const track = document.createElement("div");
      track.append(bar);
      const count = document.createElement("b");
      count.textContent = r.Lost;
      link.append(r.Channel, track, count, "›");
      document.getElementById("channels").append(link);
    }
  });
