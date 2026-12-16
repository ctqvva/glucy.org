(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  /* Translations come from the page (build.py writes them); English is the key. */
  const base = document.currentScript.src;
  const lang = document.documentElement.lang || "en";
  let strings = {};
  try { strings = JSON.parse($("strings").textContent); } catch { /* English */ }
  const t = (s) => strings[s] || s;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  /* ---- Interactive dashboard: a fixed fictional evening, never live sensor data ---- */
  const svg = $("chart");
  if (svg) {
    const MGDL = 18.016;
    const DAY_END = 22 * 60 + 30;
    const STEP = 5;
    const TOTAL = 72 * 60 / STEP;
    const DINNER = TOTAL - (DAY_END - (18 * 60 + 35)) / STEP;
    // The sample's dinner has a deliberately visible second rise. Control points are fictional.
    const anchors = [[0, 6.0], [130, 6.8], [164, 8.5], [212, 5.9], [335, 6.6], [410, 8.2], [492, 5.8], [576, 6.7], [621, 6.2], [671, 5.3], [694, 5.8], [712, 8.5],
      [736, 6.4], [762, 6.0], [781, 7.8], [798, 6.8], [819, 6.4], [825, 7.1],
      [830, 8.9], [838, 8.2], [843, 9.5], [849, 8.8], [858, 7.2], [864, 7.1]];
    const data = Array.from({ length: TOTAL + 1 }, (_, idx) => {
      const cursor = anchors.findIndex(([i]) => i >= idx);
      if (cursor === 0) return anchors[0][1];
      const [[a, v], [b, w]] = anchors.slice(cursor - 1, cursor + 1);
      const f = (idx - a) / (b - a);
      return v + (w - v) * f * f * (3 - 2 * f)
        + Math.sin(idx * 1.22) * Math.sin(Math.PI * f) * .075;
    });
    let unit = store.get("unit") === "mgdl" ? "mgdl" : "mmol";
    let hours = 6;
    let selected = TOTAL;
    let hover = null;
    let range = null;
    let playing = false;
    let dragging = false;
    let frame = 0;
    let timer = 0;
    const units = [...document.querySelectorAll(".dashboard .units button")];
    const hourButtons = [...document.querySelectorAll(".demo-ranges button")];
    const scrub = $("demo-scrub");
    const play = $("demo-play");
    const num = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const fmt = (v) => unit === "mgdl" ? String(Math.round(v * MGDL)) : num.format(v);
    const unitLabel = () => unit === "mgdl" ? "mg/dL" : "mmol/L";
    const timestamp = (i) => {
      const minutes = (DAY_END - (TOTAL - i) * STEP + 24 * 60) % (24 * 60);
      return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
    };
    const node = (name, attrs = {}, label, parent = svg) => {
      const n = document.createElementNS("http://www.w3.org/2000/svg", name);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      if (label != null) n.textContent = label;
      parent.appendChild(n);
      return n;
    };
    const display = () => {
      const shown = playing ? selected : TOTAL;
      const slope = data[shown] - data[Math.max(0, shown - 3)];
      const arrow = slope > .8 ? "↑" : slope > .3 ? "↗" : slope < -.8 ? "↓" : slope < -.3 ? "↘" : "→";
      $("val").textContent = fmt(data[shown]);
      $("arrow").style.transform = "rotate(" + ({ "↑": -90, "↗": -42, "↘": 42, "↓": 90 }[arrow] || 0) + "deg)";
      $("demo-row-time").textContent = timestamp(shown);
      $("demo-row-reading").textContent = fmt(data[shown]) + " " + arrow;
      scrub.value = selected;
      scrub.setAttribute("aria-valuetext", `${timestamp(selected)} · ${fmt(data[selected])} ${unitLabel()}`);
      if (range) range.setMarker(hover ?? selected);
    };
    const draw = () => {
      const W = svg.clientWidth;
      const H = svg.clientHeight;
      if (!W || !H) return;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.replaceChildren();
      const start = TOTAL - hours * 60 / STEP;
      const left = 0, right = W - 34, top = 9, bottom = H - 25;
      // The Today tiles stay on the sample day when the chart range changes.
      const sample = data.slice(TOTAL - DAY_END / STEP);
      $("demo-tir").textContent = Math.round(100 * sample.filter(v => v >= 3.9 && v <= 10).length / sample.length) + "%";
      const mean = sample.reduce((a, v) => a + v, 0) / sample.length;
      $("demo-mean").textContent = fmt(mean);
      $("demo-cv").textContent = num.format(Math.sqrt(sample.reduce((s, v) => s + (v - mean) ** 2, 0) / sample.length) / mean * 100) + "%";
      document.querySelector(".demo-tir-bar").style.setProperty("--tir", $("demo-tir").textContent);
      const x = (i) => left + (i - start) / (TOTAL - start) * (right - left);
      const y = (v) => bottom - v / 12 * (bottom - top);
      node("rect", { class: "target-band", x: left, y: y(10), width: W, height: y(3.9) - y(10) });
      for (const v of [0, 2, 4, 6, 8, 10, 12]) {
        node("line", { class: "axis-line", x1: left, x2: W, y1: y(v), y2: y(v) });
        node("text", { class: "axis-label", x: 9, y: y(v) + 3 }, fmt(v));
      }
      const cols = W < 450 ? 3 : 4;
      for (let i = 0; i <= cols; i++) {
        const index = Math.round(start + (TOTAL - start) * i / cols);
        node("line", { class: "axis-line", x1: x(index), x2: x(index), y1: top, y2: bottom });
        node("text", { class: "axis-label", x: i === 0 ? 8 : x(index), y: H - 5, "text-anchor": i === 0 ? "start" : "middle" }, timestamp(index));
      }
      const bounds = svg.getBoundingClientRect();
      const intro = document.querySelector(".hero-showcase .intro").getBoundingClientRect();
      const leadY = Math.max(y(data[start]) + 75, intro.bottom - bounds.top + 23);
      const leadX = -bounds.left;
      const entryY = y(data[start]);
      const lead = matchMedia("(min-width: 801px)").matches;
      // One SVG path crosses the render edge and uses the same samples inside.
      const outside = lead
        ? `M${leadX - 1},${leadY + 13} C${leadX * .86},${leadY - 5} ${leadX * .77},${leadY + 31} ${leadX * .62},${leadY + 11} S${leadX * .43},${leadY + 2} ${leadX * .31},${leadY + 4} C${leadX * .08},${leadY + 7} ${leadX * .16},${entryY} 0,${entryY}`
        : `M0,${entryY}`;
      const path = outside + data.slice(start + 1).map((v, i) => `L${x(start + i + 1).toFixed(2)},${y(v).toFixed(2)}`).join("");
      const defs = node("defs");
      const gradient = node("linearGradient", { id: "trace-ink", gradientUnits: "userSpaceOnUse",
        x1: lead ? leadX : 0, x2: W, y1: 0, y2: 0 }, null, defs);
      for (const [offset, paint, opacity] of [[0, "var(--trace)", .55], [lead ? -leadX / (W - leadX) : 0, "var(--link)", 1], [1, "var(--link)", 1]]) {
        node("stop", { offset, "stop-color": paint, "stop-opacity": opacity }, null, gradient);
      }
      node("path", { class: "forecast", d: `M${right},${y(data[TOTAL])} Q${right + 10},${y(data[TOTAL]) - 9} ${W},${y(data[TOTAL]) - 14} V${y(data[TOTAL]) + 10} Q${right + 10},${y(data[TOTAL]) + 6} ${right},${y(data[TOTAL])}Z` });
      node("path", { class: "trace", d: path, stroke: "url(#trace-ink)" });
      if (DINNER >= start) {
        const dx = x(DINNER), dy = y(data[DINNER]);
        const labelLeft = right - dx < 78;
        const event = node("g");
        node("title", {}, `${t("Journal")}: ${t("Pizza")} · ${timestamp(DINNER)}`, event);
        node("line", { class: "journal-guide", x1: dx, x2: dx, y1: dy + 6, y2: bottom - 4 }, null, event);
        node("circle", { class: "journal-marker", cx: dx, cy: dy, r: 4.5 }, null, event);
        node("text", { class: "journal-label", x: dx + (labelLeft ? -8 : 8), y: bottom - 4,
          "text-anchor": labelLeft ? "end" : "start" }, t("Pizza"), event);
      }
      const guide = node("line", { class: "cursor-guide", y1: top, y2: bottom });
      const cursor = node("g");
      // Same layer ratios as drawDashboardCursorMarkers in Android.
      for (const [cls, radius] of [["cursor-outer", 7], ["cursor-face", 5.74], ["cursor-ring", 4.62], ["cursor-center", 1.47]]) {
        node("circle", { class: cls, r: radius }, null, cursor);
      }
      const tooltip = node("g", { class: "cursor-tooltip", "pointer-events": "none" });
      node("rect", { width: 46, height: 24, x: -23, rx: 8 }, null, tooltip);
      const read = node("text", { "text-anchor": "middle", y: 16 }, "", tooltip);
      const timeChip = node("g", { class: "cursor-tooltip", "pointer-events": "none" });
      node("rect", { width: 49, height: 20, x: -24.5, rx: 6 }, null, timeChip);
      const timeText = node("text", { "text-anchor": "middle", y: 14 }, "", timeChip);
      range = {
        x: left, right, start,
        setMarker(i) {
          const cx = x(i), cy = y(data[i]);
          for (const attr of ["x1", "x2"]) guide.setAttribute(attr, cx);
          cursor.setAttribute("transform", `translate(${cx} ${cy})`);
          const chipX = Math.max(26, Math.min(W - 26, cx));
          tooltip.setAttribute("transform", `translate(${chipX} ${Math.max(top, cy - 54)})`);
          timeChip.setAttribute("transform", `translate(${chipX} ${bottom + 4})`);
          read.textContent = fmt(data[i]);
          timeText.textContent = timestamp(i);
          for (const chip of [tooltip, timeChip]) chip.setAttribute("visibility", i === TOTAL ? "hidden" : "visible");
        }
      };
      scrub.min = start;
      scrub.max = TOTAL;
      display();
    };
    const togglePlayback = (next) => {
      clearInterval(timer);
      playing = next;
      hover = null;
      play.dataset.playing = String(playing);
      $("demo-play-label").textContent = t(playing ? "Pause" : "Replay");
      if (!playing) display();
      if (playing) {
        if (selected === TOTAL) selected = Number(scrub.min);
        display();
        timer = setInterval(() => {
          selected = Math.min(TOTAL, selected + 1);
          display();
          if (selected === TOTAL) togglePlayback(false);
        }, 155);
      }
    };
    const select = (i) => {
      togglePlayback(false);
      selected = Math.max(Number(scrub.min), Math.min(TOTAL, i));
      display();
    };
    const indexAt = (e) => {
      if (!range) return;
      const x = e.clientX - svg.getBoundingClientRect().left;
      return Math.max(range.start, Math.min(TOTAL, Math.round(range.start + (x - range.x) / (range.right - range.x) * (TOTAL - range.start))));
    };
    svg.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      dragging = true;
      svg.setPointerCapture(e.pointerId);
      if (range) select(indexAt(e));
    });
    svg.addEventListener("pointermove", (e) => {
      if (!range || !e.isPrimary) return;
      if (dragging) select(indexAt(e));
      else if (!playing && (e.pointerType === "mouse" || e.pointerType === "pen")) {
        hover = indexAt(e); display();
      }
    });
    svg.addEventListener("pointerleave", () => { hover = null; display(); });
    svg.addEventListener("lostpointercapture", () => { dragging = false; });
    scrub.addEventListener("input", () => select(Number(scrub.value)));
    play.addEventListener("click", () => togglePlayback(!playing));
    for (const button of hourButtons) {
      button.addEventListener("click", () => {
        togglePlayback(false);
        hours = Number(button.dataset.hours);
        selected = Math.max(selected, TOTAL - hours * 60 / STEP);
        for (const b of hourButtons) b.setAttribute("aria-pressed", String(b === button));
        draw();
      });
    }
    const displayUnitButtons = () => {
      for (const b of units) b.setAttribute("aria-pressed", String(b.dataset.unit === unit));
    };
    for (const b of units) b.addEventListener("click", () => {
      unit = b.dataset.unit;
      store.set("unit", unit);
      displayUnitButtons();
      draw();
    });
    displayUnitButtons();
    svg.removeAttribute("hidden");
    document.querySelector(".dashboard .units").hidden = false;
    document.querySelector(".demo-controls").hidden = false;
    document.querySelector(".demo-stats").hidden = false;
    const queueDraw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
    if (typeof ResizeObserver === "function") new ResizeObserver(queueDraw).observe(svg);
    addEventListener("resize", queueDraw);
    document.fonts?.ready.then(queueDraw);
    draw();
  }

  /* ---- Language menu: close on Escape or a click elsewhere ---- */
  const menu = document.querySelector("details.lang");
  if (menu) {
    addEventListener("click", (e) => { if (!menu.contains(e.target)) menu.open = false; });
    addEventListener("keydown", (e) => { if (e.key === "Escape") menu.open = false; });
  }

  /* ---- Downloads: filled from releases.json, written by deploy/sync-releases.py ---- */
  const main = $("dl-phone");
  if (main) {
    const KINDS = [
      ["phone", "Phone", ""],
      ["wear", "Wear OS", "Install on the watch"],
      ["dub", "Second installation", "A separate phone app with its own data"],
      ["wear-dub", "Wear OS, second installation", "The matching separate app on a watch"],
    ];
    const mb = (n) => Math.round(n / 1e6) + " " + t("MB");
    const day = (iso) => new Date(iso).toLocaleDateString(lang, { year: "numeric", month: "short", day: "numeric" });
    const cell = (tag, text, cls) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      n.textContent = text;
      return n;
    };
    const rows = (table, rel, skipPhone) => {
      const body = table.tBodies[0];
      body.replaceChildren();
      for (const [kind, name, why] of KINDS) {
        const f = rel.files.find((x) => x.kind === kind);
        if (!f || (skipPhone && kind === "phone")) continue;
        const tr = body.insertRow();
        tr.appendChild(cell("th", t(name))).scope = "row";
        if (skipPhone) tr.appendChild(cell("td", t(why), "why"));
        const a = cell("a", "APK · " + mb(f.size));
        a.href = new URL(f.url, base).href;
        tr.appendChild(cell("td", "")).appendChild(a);
      }
    };

    fetch(new URL("releases.json", base), { cache: "no-cache" })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(({ channels }) => {
        const s = channels.stable, n = channels.nightly;
        if (s) {
          const phone = s.files.find((x) => x.kind === "phone");
          $("dl-ver").textContent = "Glucy " + s.name;
          $("dl-meta").textContent = t("Released {date} · Android 8.0 or newer").replace("{date}", day(s.published));
          $("dl-notes").href = s.notes;
          $("hero-dl").querySelector("small").textContent = s.name;
          if (phone) {
            main.href = new URL(phone.url, base).href;
            main.querySelector("small").textContent = mb(phone.size);
            if (phone.sha256) {
              $("dl-sha").textContent = phone.sha256;
              $("dl-hash").hidden = false;
              $("dl-copy").addEventListener("click", (e) => {
                navigator.clipboard.writeText(phone.sha256)
                  .then(() => { e.target.textContent = t("Copied"); })
                  .catch(() => getSelection().selectAllChildren($("dl-sha")));
              });
            }
          }
          rows($("dl-others"), s, true);
        }
        if (n) {
          $("dl-nightly-cap").textContent = t("Nightly · {date}").replace("{date}", day(n.published));
          rows($("dl-nightly"), n, false);
          $("dl-nightly").hidden = false;
        }
      })
      .catch(() => { /* The static GitHub links in the page stay as they are. */ });
  }
})();
