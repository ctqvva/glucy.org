/* Fictional screens for the website's in-page Glucy demo. No device access. */
window.mountGlucyDemoTabs = ({ data, fmt, unitLabel, setUnit, leaveDashboard, step, demoNow }) => {
  const screen = document.querySelector(".demo-screen");
  const nav = screen.querySelector(".demo-nav");
  const tabs = [...nav.querySelectorAll("[role=tab]")];
  const panel = (id) => document.getElementById("demo-panel-" + id);
  const lang = document.documentElement.lang || "en";
  const nf = new Intl.NumberFormat(lang);
  const decimal = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short" });
  const icons = {
    add: "M12 5v14M5 12h14",
    close: "m6 6 12 12M18 6 6 18",
    file: "M6 3h7l5 5v13H6zM13 3v6h5M9 13h6m-6 4h6",
    day: "M4 6h16v14H4zM8 3v6m8-6v6M4 10h16",
    history: "M3 11a9 9 0 1 1 2.6 7.3M3 4v7h7m2-4v5l3 2",
    info: "M12 12v4m0-8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
    list: "M9 6h12M9 12h12M9 18h12M3 6h.01M3 12h.01M3 18h.01",
    bluetooth: "M7 7l10 10-5 4V3l5 4L7 17",
    search: "M21 21l-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
    moon: "M20.9 13.4A9 9 0 0 1 10.6 3.1a9 9 0 1 0 10.3 10.3Z",
    globe: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20m-10-10c5 5 5 15 0 20-5-5-5-15 0-20Z",
    ruler: "M3 7h18v10H3zM7 7v4m5-4v4m5-4v4",
    update: "M6 3h12v18H6zM12 7v8m-3-3 3 3 3-3",
    bell: "M6 9a6 6 0 0 1 12 0v5l2 3H4l2-3Zm4 11h4m-2-9V8m0 5h.01",
    drop: "M12 3c3 4 7 7.4 7 11a7 7 0 1 1-14 0c0-3.6 4-7 7-11Zm-4 12c.5 1.4 1.3 2 2.5 2",
    notes: "M4 5h14m-14 5h14M4 15h7m-7 5h4m5-2 6-6 3 3-6 6h-3z",
    palette: "M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 2 2 0 0 1 1-3.8h3a3 3 0 0 0 3-3A9 9 0 0 0 12 3Zm-5.5 9h.01M9 7.5h.01m5-.5h.01m3.5 3.5h.01",
  };
  const icon = (name) => `<svg class="material" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
  const header = (name, action = "") => `<header class="dp-head"><h2>${name}</h2>${action}</header>`;
  const dates = demoNow;
  const minute = 60000;
  const last = data.slice(1);
  // Extend the chart's latest three days with deterministic fictional history.
  const history = Array.from({ length: 90 * 1440 / step }, (_, i) => {
    const j = i - (90 * 1440 / step - last.length);
    return j >= 0 ? last[j] : last[i % last.length] + .58 * Math.sin(i / 113) + .36 * Math.sin(i / 37);
  });
  const ranges = [["1D",1],["7D",7],["14D",14],["30D",30],["90D",90],["ALL",90]];
  const bounds = [10, 8.4, 3.9, 3];
  const bands = ["Very high", "High", "In range", "Low", "Very low"];
  const colors = ["--panel-orange", "--panel-orange", "--panel-green", "--panel-red", "--panel-red"];
  const percent = (v) => decimal.format(v) + "%";
  let statsRange = 3;
  const fmtMinutes = (n) => n >= 60 ? nf.format(Math.floor(n / 60)) + " h " + nf.format(n % 60) + " min" : nf.format(n) + " min";
  const renderStats = () => {
    const p = panel("statistics");
    const focus = p.contains(document.activeElement) && document.activeElement.matches("[data-stat-range]");
    const days = ranges[statsRange][1];
    const sample = history.slice(-days * 1440 / step);
    const count = sample.length;
    const groups = [0,0,0,0,0], quarter = [[0,0],[0,0],[0,0],[0,0]];
    sample.forEach((v, i) => {
      const bucket = bounds.findIndex((b) => v >= b);
      const band = bucket < 0 ? 4 : bucket;
      groups[band]++;
      const at = new Date(dates - (count - 1 - i) * step * minute);
      const q = quarter[Math.floor(at.getHours() / 6)];
      q[0] += band === 2 ? 1 : 0;
      q[1]++;
    });
    const good = 100 * groups[2] / count;
    const mean = sample.reduce((eq,v)=>eq+v,0)/count;
    const sigma = Math.sqrt(sample.reduce((eq,v)=>eq+(v-mean)**2,0)/count);
    const ordered = [...sample].sort((a,b)=>a-b);
    const quantile = (q) => ordered[Math.round((count-1)*q)];
    const gmi = 3.31 + .02392 * mean * 18.016;
    const limits = ["≥ "+fmt(10),fmt(8.4)+"–"+fmt(10),fmt(3.9)+"–"+fmt(8.4),fmt(3)+"–"+fmt(3.9),"< "+fmt(3)];
    const metrics = [
      ["Average",fmt(mean),"Simulated mean",unitLabel()],
      ["A1C",percent(gmi),"Glucose-derived estimate","Not a lab result"],
      ["Median",fmt(quantile(.5)),"Time in range",percent(good)],
      ["IQR",fmt(quantile(.75)-quantile(.25)),"Middle 50%",fmt(quantile(.25))+"–"+fmt(quantile(.75))],
      ["Std dev",fmt(sigma),"Spread",unitLabel()],
      ["CV",percent(100*sigma/mean),"Variability","<36%"],
    ];
    p.innerHTML = header("Statistics",`<button class="dp-head-action" type="button" aria-label="Export simulated readings" title="Export simulated readings" data-export>${icon("file")}</button>`) +
      `<div class="dp-labeled"><span>${nf.format(count)} Points · Active 100%</span><span class="date-pill">${icon("day")}${date.format(dates - (count-1)*step*minute)} – ${date.format(dates)}</span></div>
      <div class="dp-duration" aria-label="Statistics range" role="group">${ranges.map(([k],i)=>`<button type="button" data-stat-range="${i}" aria-pressed="${i===statsRange}">${k}</button>`).join("")}</div>
      <div class="dp-range"><div class="dp-bands"><div class="dp-rail" aria-hidden="true">${groups.map((n,i)=>n?`<i style="flex:${n};background:var(${colors[i]})"></i>`:"").join("")}</div>
      ${bands.map((name,i)=>`<div data-band="${i}"><span>${name}<small><span style="color:var(${colors[i]})">${limits[i]}</span>${i===2?"":" · "+fmtMinutes(groups[i]*step)}</small></span><strong>${percent(100*groups[i]/count)}</strong></div>`).join("")}</div>
      <div class="dp-dayparts" aria-label="Time in range by part of day">${quarter.map(([n,d],i)=>`<span title="${["Overnight","Morning","Afternoon","Evening"][i]}"><i aria-hidden="true">${["☾","◒","☀","◓"][i]}</i>${Math.round(100*n/d)}%</span>`).join("")}</div></div>
      <div class="dp-metrics">${metrics.map(([k,v,sub,note])=>`<article><strong>${v}</strong><h3>${k}</h3><em>${sub}</em><small>${note}</small></article>`).join("")}</div>`;
    if (focus) p.querySelector(`[data-stat-range="${statsRange}"]`).focus({preventScroll:true});
  };
  const sensorStrings = {
    en: ["Add sensor", "Select sensor type", "Close"],
    de: ["Sensor hinzufügen", "Sensortyp auswählen", "Schließen"],
    fr: ["Ajouter un capteur", "Choisir un type de capteur", "Fermer"],
    ru: ["Добавить датчик", "Выберите тип датчика", "Закрыть"],
  };
  const [addSensor, selectSensor, closeSensors] = sensorStrings[lang] || sensorStrings.en;
  const sensorPicker = () => {
    const sheet = document.createElement("section");
    sheet.className = "dp-sensor-picker";
    sheet.hidden = true;
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-labelledby", "dp-sensor-picker-title");
    sheet.innerHTML = `<div class="dp-picker-sheet"><header><h2 id="dp-sensor-picker-title">${selectSensor}</h2><button class="dp-head-action" type="button" data-sensor="close-picker" aria-label="${closeSensors}">${icon("close")}</button></header><ul tabindex="0" aria-label="${selectSensor}"></ul></div>`;
    const list = sheet.querySelector("ul");
    for (const entry of document.querySelectorAll(".sensors [data-sensor-family]")) {
      const row = list.appendChild(document.createElement("li"));
      const art = entry.querySelector("img").cloneNode();
      art.loading = "eager";
      row.append(art);
      const text = row.appendChild(document.createElement("div"));
      text.appendChild(document.createElement("b")).textContent = entry.querySelector("dt").textContent;
      text.appendChild(document.createElement("small")).textContent = entry.querySelector("dd").textContent;
    }
    return sheet;
  };
  const toggleSensorPicker = (open, restoreFocus = true) => {
    const p = panel("sensors"), sheet = p.querySelector(".dp-sensor-picker");
    if (!sheet || sheet.hidden === !open) return;
    sheet.hidden = !open;
    p.querySelector(".dp-sensor-body").inert = open;
    const fab = p.querySelector(".dp-sensor-fab");
    fab.inert = open;
    fab.setAttribute("aria-expanded", String(open));
    nav.inert = open;
    if (open) sheet.querySelector("button").focus({preventScroll:true});
    else if (restoreFocus) fab.focus({preventScroll:true});
  };
  let sensorPaused = false, sensorConnected = true, sensorHistory = false;
  const renderSensors = () => {
    const p = panel("sensors");
    const expanded = [...p.querySelectorAll("details")].map(x=>x.open);
    const scroll = p.querySelector(".dp-sensor-body")?.scrollTop || 0;
    const pickerOpen = p.querySelector(".dp-sensor-picker")?.hidden === false;
    const status = !sensorConnected ? "Disconnected" : sensorPaused ? "Paused" : "Connected";
    p.innerHTML = `<div class="dp-sensor-body">` + header(sensorHistory?"Sensor history":"Sensors",`<button class="dp-head-action" type="button" data-sensor="history" aria-label="${sensorHistory?"Back to sensors":"Sensor history"}">${icon("history")}</button>`) +
      (sensorHistory ? `<article class="dp-card"><b>DEMO00B</b><p>Previous simulated sensor</p><p>8 Nov – 6 Dec · Ended</p></article>` :
      `<article class="dp-card">
        <div class="dp-sensor-top"><span class="dp-sensor-badge">DEMO<br>CGM</span><b class="dp-sensor-serial">DEMO01A</b><button type="button" data-sensor="pause" aria-label="${sensorPaused?"Resume":"Pause"} demo sensor" ${sensorConnected?"":"disabled"}>${sensorPaused?"▶":"Ⅱ"}</button></div>
        <div class="dp-sensor-status"><b>${fmt(data.at(-1))} <small>◷ 2m</small></b><span role="status">${status}</span></div>
        <div class="dp-age"><span>10 days 11 hours</span><span>▣ 28 days</span></div>
        <div class="dp-dates"><div><b>Sun, 6 Dec</b><small>Started</small></div><div><b>Sun, 3 Jan</b><small>Ends in 17 days</small></div></div>
        <div class="dp-details"><details ${expanded[0]?"open":""}><summary>${icon("info")} Demo sensor details <small>Battery 100%</small></summary><dl><dt>Source</dt><dd>Simulated CGM</dd><dt>Interval</dt><dd>5 min</dd><dt>Calibration</dt><dd>Not needed for demo</dd><dt>Battery</dt><dd>100%</dd></dl></details>
        <details ${expanded[1]?"open":""}><summary>${icon("list")} Connection log</summary><p>22:30 · Simulated reading received<br>22:25 · Simulated reading received</p></details></div>
        <div class="dp-sensor-actions"><button type="button" data-sensor="details" aria-label="Bluetooth details">${icon("bluetooth")}</button><button type="button" data-sensor="connect">${sensorConnected?"Disconnect":"Reconnect"}</button></div>
      </article>`) + "</div>" +
      (sensorHistory ? "" : `<button class="dp-sensor-fab" type="button" data-sensor="add" aria-label="${addSensor}" title="${addSensor}" aria-haspopup="dialog" aria-expanded="false">${icon("add")}</button>`);
    p.querySelector(".dp-sensor-body").scrollTop = scroll;
    if (!sensorHistory) p.append(sensorPicker());
    if (pickerOpen) toggleSensorPicker(true);
  };
  const enable = {alerts:true, calibration:true, journal:true};
  const group = (rows) => '<div class="dp-settings-group">'+rows.join("")+'</div>';
  const tile = (key) => '<span class="tile-icon">'+icon(key)+'</span>';
  const setting = (key, title, description, control = "") => `<div class="dp-setting" data-setting>${tile(key)}<div><b>${title}</b>${description}</div>${control}</div>`;
  const toggle = (id, label) => `<button type="button" role="switch" aria-label="${label} in demo" aria-checked="${enable[id]}" data-toggle="${id}"><span>${enable[id]?"✓":""}</span></button>`;
  const uiLanguage = new Intl.DisplayNames(["en"], { type:"language" }).of(lang) || "English";
  panel("settings").innerHTML = header("Settings") + `
    <label class="dp-search">${icon("search")}<input type="search" aria-label="Search demo settings" placeholder="Search settings"></label>` +
    group([
      setting("moon","Theme","<small>System default</small>"),
      setting("globe","Language",`<small>System default · ${uiLanguage}</small>`),
      setting("ruler","Glucose unit",'<select aria-label="Glucose unit"><option value="mmol/L">mmol/L</option><option value="mg/dL">mg/dL</option></select>'),
      setting("update","App updates","<small>Handled outside the app</small>"),
    ]) + group([
      setting("bell","Alerts and alarms","<small>Lows, highs, fast changes and signal loss</small>",toggle("alerts","Alerts and alarms")),
      setting("drop","Calibration","<small>Fingerstick corrections · Auto mode</small>",toggle("calibration","Calibration")),
      setting("notes","Journal","<small>Meals, insulin, activity and notes</small>",toggle("journal","Journal")),
    ]) + '<p class="dp-section-label">Display</p>' +
    group([
      `<button type="button" class="dp-setting dp-goto" data-setting data-dashboard>${tile("palette")}<div><b>Dashboard and charts</b><small>Target range, colors and readouts</small></div><span aria-hidden="true">›</span></button>`,
      setting("notes","Data smoothing","<small>Adjust how the chart displays readings</small>"),
      setting("palette","Predictive simulation","<small>Forecast glucose from trend, carbs and insulin</small>"),
      setting("bell","Notification settings","<small>Customize notification shade</small>"),
      setting("file","Floating glucose","<small>Current reading on top of other apps</small>"),
      setting("moon","Lock screen (AOD)","<small>Turned on in Accessibility settings</small>"),
    ]) +
    '<p class="dp-no-results" hidden>No matching settings</p>';

  const selectTab = (name, focus = false) => {
    if (name !== "dashboard") leaveDashboard();
    for (const tab of tabs) {
      const id = tab.id.slice("demo-tab-".length);
      const active = name === id;
      const p = panel(id);
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      if (id === "dashboard") {
        p.toggleAttribute("data-active", active);
        p.inert = !active;
        p.setAttribute("aria-hidden", String(!active));
      } else {
        p.hidden = !active;
        if (active && id === "statistics") renderStats();
        if (active && id === "sensors") renderSensors();
      }
      if (active && focus) tab.focus({ preventScroll:true });
    }
  };
  for (const [i, tab] of tabs.entries()) {
    tab.addEventListener("click", () => selectTab(tab.id.slice("demo-tab-".length)));
    tab.addEventListener("keydown", (e) => {
      const next = ({ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1})[e.key];
      if (next === undefined) return;
      e.preventDefault();
      selectTab(tabs[next].id.slice("demo-tab-".length), true);
    });
  }
  panel("statistics").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-stat-range], [data-export]");
    if (!btn) return;
    if (btn.matches("[data-export]")) {
      const sample = history.slice(-ranges[statsRange][1]*1440/step);
      const csv = ["timestamp,simulated_glucose_mmol_l", ...sample.map((v,i)=>new Date(dates-(sample.length-1-i)*step*minute).toISOString()+","+v.toFixed(2))].join("\n");
      const a = document.createElement("a");
      a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="glucy-simulated-readings.csv";a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    } else {
      statsRange = Number(btn.dataset.statRange); renderStats();
    }
  });
  panel("sensors").addEventListener("keydown", (e) => {
    const sheet = e.target.closest(".dp-sensor-picker");
    if (!sheet) return;
    if (e.key === "Escape") { e.preventDefault(); toggleSensorPicker(false); }
    if (e.key === "Tab") {
      e.preventDefault();
      (e.target.matches("button") ? sheet.querySelector("ul") : sheet.querySelector("button")).focus({preventScroll:true});
    }
  });
  panel("sensors").addEventListener("click", (e) => {
    if (e.target.matches(".dp-sensor-picker")) { toggleSensorPicker(false); return; }
    const btn = e.target.closest("[data-sensor]");
    if (!btn) return;
    const what = btn.dataset.sensor;
    if (what === "add" || what === "close-picker") { toggleSensorPicker(what === "add"); return; }
    if (what === "details") {
      const details=panel("sensors").querySelector("details");
      details.open=!details.open;
      return;
    }
    if (what === "pause") sensorPaused=!sensorPaused;
    if (what === "connect") { sensorConnected=!sensorConnected; sensorPaused=false; }
    if (what === "history") sensorHistory=!sensorHistory;
    renderSensors();
    panel("sensors").querySelector(`[data-sensor="${what}"]`)?.focus({preventScroll:true});
  });
  const settings = panel("settings"), unitSelect = settings.querySelector("select");
  unitSelect.addEventListener("change",()=>setUnit(unitSelect.value));
  settings.addEventListener("input", (e) => {
    if (e.target.type!=="search") return;
    const query=e.target.value.toLowerCase().trim();
    let found=false;
    for (const row of settings.querySelectorAll("[data-setting]")) {
      const matches=row.textContent.toLowerCase().includes(query);
      row.hidden=!matches; found ||= matches;
    }
    settings.querySelector(".dp-no-results").hidden=found;
    const section = settings.querySelector(".dp-section-label");
    section.hidden = !section.nextElementSibling.querySelector("[data-setting]:not([hidden])");
  });
  settings.addEventListener("click", (e) => {
    const toggleButton=e.target.closest("[data-toggle]");
    if (toggleButton) {
      const key=toggleButton.dataset.toggle;
      enable[key]=!enable[key];
      toggleButton.setAttribute("aria-checked",String(enable[key]));
      toggleButton.firstElementChild.textContent=enable[key]?"✓":"";
    }
    if (e.target.closest("[data-dashboard]")) selectTab("dashboard",true);
  });
  nav.hidden=false;
  return { refreshUnits() {
    unitSelect.value=unitLabel();
    if (!panel("statistics").hidden) renderStats();
    if (!panel("sensors").hidden) renderSensors();
  }};
};
