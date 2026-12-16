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

  /* ---- Interactive dashboard. All samples and device details are fictional. ---- */
  const svg = $("chart");
  if (svg) {
    const STEP = 5, TOTAL = 72 * 60 / STEP, END = 13 * 60 + 22;
    const TARGET_LOW = 3.4, TARGET_HIGH = 8.8;
    const anchors = [[0, 5.7], [45, 5.3], [95, 6.1], [115, 8.3], [148, 6.0],
      [200, 6.3], [263, 5.1], [312, 7.3], [405, 6.0], [512, 7.8], [549, 9.0],
      [604, 5.9], [670, 6.3], [737, 5.8], [774, 8.7], [803, 7.6], [828, 5.9],
      [831, 6.14], [837, 5.72], [841, 5.63], [846, 6.45], [851, 6.35],
      [854, 6.55], [857, 6.07], [860, 6.27], [862, 6.42], [864, 6.12]];
    const data = Array.from({ length: TOTAL + 1 }, (_, idx) => {
      const cursor = anchors.findIndex(([i]) => i >= idx);
      if (cursor === 0) return anchors[0][1];
      const [[a, v], [b, w]] = anchors.slice(cursor - 1, cursor + 1);
      const f = (idx - a) / (b - a);
      return v + (w - v) * f * f * (3 - 2 * f)
        + Math.sin(idx * 1.22) * Math.sin(Math.PI * f) * .075;
    });
    let unit = store.get("unit") === "mgdl" ? "mgdl" : "mmol";
    let hours = 3, selected = TOTAL, hover = null, pointer = null, timer = null, marker;
    const scrub = $("demo-scrub"), play = $("demo-play");
    const units = [...document.querySelectorAll(".dashboard .units button")];
    const hourButtons = [...document.querySelectorAll(".demo-ranges button")];
    const num = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const integer = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
    const fmt = (v) => unit === "mgdl" ? integer.format(v * 18.016) : num.format(v);
    const unitLabel = () => unit === "mgdl" ? "mg/dL" : "mmol/L";
    const timestamp = (i) => {
      const minutes = ((END - (TOTAL - i) * STEP) % 1440 + 1440) % 1440;
      return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
    };
    const node = (name, attrs = {}, label, parent = svg) => {
      const n = document.createElementNS("http://www.w3.org/2000/svg", name);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      if (label != null) n.textContent = label;
      parent.appendChild(n);
      return n;
    };
    const delta = (i) => data[i] - data[Math.max(0, i - 2)];
    const direction = (i) => delta(i) > .32 ? "↗" : delta(i) < -.32 ? "↘" : "→";
    const start = () => TOTAL - hours * 60 / STEP;
    const x = (i) => (i - start()) * 752 / (TOTAL - start());
    const y = (v) => 1239 - v * 79.6;
    const display = () => {
      $("val").textContent = fmt(data[TOTAL]);
      $("island-reading").textContent = fmt(data[TOTAL]);
      $("arrow").style.transform = "rotate(" + ({ "↗": -36, "↘": 36 }[direction(TOTAL)] || 0) + "deg)";
      $("demo-row-time").textContent = timestamp(TOTAL);
      $("demo-row-reading").textContent = fmt(data[TOTAL]) + "    " + direction(TOTAL);
      $("demo-prev-time").textContent = timestamp(TOTAL - 1);
      $("demo-prev-reading").textContent = fmt(data[TOTAL - 1]) + "    " + direction(TOTAL - 1);
      scrub.value = selected;
      scrub.setAttribute("aria-valuetext", `${timestamp(selected)} · ${fmt(data[selected])} ${unitLabel()}`);
      marker(hover ?? selected);
    };
    const draw = () => {
      svg.setAttribute("viewBox", "0 0 919 1312");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.replaceChildren();
      const sample = data.slice(TOTAL - Math.floor(END / STEP));
      const mean = sample.reduce((a, v) => a + v, 0) / sample.length;
      const tir = Math.round(100 * sample.filter(v => v >= TARGET_LOW && v <= TARGET_HIGH).length / sample.length);
      const cv = 100 * Math.sqrt(sample.reduce((a, v) => a + (v - mean) ** 2, 0) / sample.length) / mean;
      $("demo-tir").textContent = integer.format(tir) + " %";
      $("demo-mean").textContent = fmt(mean);
      $("demo-cv").textContent = num.format(cv) + " %";
      document.querySelector(".demo-tir-bar").style.background =
        `linear-gradient(#75a996 ${tir}%,#bc777b ${tir}%)`;
      node("rect", { class: "target-band", x: 0, y: y(TARGET_HIGH), width: 919, height: y(TARGET_LOW) - y(TARGET_HIGH) });
      for (const v of [0, 2, 4, 6, 8, 10, 12, 14]) {
        node("line", { class: "axis-line", x1: 0, x2: 919, y1: y(v), y2: y(v) });
        if (v <= 10) node("text", { class: "axis-label", x: 32, y: y(v) + 8 }, unit === "mgdl" ? integer.format(v * 18.016) : v);
      }
      const timeTicks = [];
      const tickMinutes = hours === 1 ? 10 : hours === 3 ? 30 : hours === 6 ? 60 : hours === 12 ? 120 : hours === 24 ? 240 : 720;
      const windowStart = END - hours * 60;
      for (let m = Math.ceil(windowStart / tickMinutes) * tickMinutes; m < END + hours * 60 * .22; m += tickMinutes) {
        const xx = (m - windowStart) / (hours * 60) * 752;
        node("line", { class: "axis-line", x1: xx, x2: xx, y1: 0, y2: 1239 });
        if (xx > 80 && xx < 860) {
          const label = node("text", { class: "axis-label", x: xx, y: 1287, "text-anchor": "middle" }, timestamp(TOTAL + (m - END) / STEP));
          timeTicks.push([xx, label]);
        }
      }
      const endY = y(data[TOTAL]);
      node("path", { class: "forecast", d: `M752 ${endY} Q790 ${endY - 38} 919 ${endY - 79} V${endY + 36} Q780 ${endY + 56} 752 ${endY}Z` });
      node("path", { class: "forecast-line", d: `M752 ${endY} Q796 ${endY + 6} 920 ${endY - 20}` });
      node("path", { class: "trace", d: data.slice(start()).map((v, i) => `${i ? "L" : "M"}${x(start() + i).toFixed(2)},${y(v).toFixed(2)}`).join("") });
      const guide = node("line", { class: "cursor-guide", y1: 0, y2: 1239 });
      const cursor = node("g");
      for (const [cls, radius] of [["cursor-shell", 10], ["cursor-ring", 6.6], ["cursor-center", 2.45]]) {
        node("circle", { class: cls, r: radius }, null, cursor);
      }
      const chips = [[362, 116, 74], [1246, 112, 64]].map(([yy, w, h]) => {
        const group = node("g");
        node("rect", { class: "cursor-chip", x: -w / 2, y: yy, width: w, height: h, rx: 22 }, null, group);
        return [group, node("text", { class: "cursor-text", y: yy + h / 2 }, "", group)];
      });
      marker = (i) => {
        let cx = x(i);
        guide.setAttribute("x1", cx);
        guide.setAttribute("x2", cx);
        cursor.setAttribute("transform", `translate(${cx} ${y(data[i])})`);
        cx = Math.max(61, Math.min(857, cx));
        for (const [xx, label] of timeTicks) label.setAttribute("visibility", Math.abs(xx - cx) < 92 ? "hidden" : "visible");
        chips.forEach(([g, label], n) => {
          g.setAttribute("transform", `translate(${cx} 0)`);
          label.textContent = n ? timestamp(i) : fmt(data[i]);
        });
      };
      scrub.min = start();
      for (const b of units) b.setAttribute("aria-pressed", String(b.dataset.unit === unit));
      display();
    };
    const stop = () => {
      clearInterval(timer); timer = null;
      play.dataset.playing = "false";
      $("demo-play-label").textContent = t("Replay");
    };
    const at = (e) => {
      const rect = svg.getBoundingClientRect();
      const f = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width * 919 / 752));
      return Math.round(start() + f * (TOTAL - start()));
    };
    const select = (i) => { stop(); hover = null; selected = i; display(); };
    svg.addEventListener("pointermove", (e) => {
      if (!e.isPrimary) return;
      if (pointer === e.pointerId) select(at(e));
      else if (e.pointerType === "mouse" || e.pointerType === "pen") { hover = at(e); display(); }
    });
    svg.addEventListener("pointerleave", () => { hover = null; display(); });
    svg.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      pointer = e.pointerId;
      svg.setPointerCapture(e.pointerId);
      select(at(e));
    });
    svg.addEventListener("lostpointercapture", () => { pointer = null; hover = null; display(); });
    scrub.addEventListener("input", () => select(Number(scrub.value)));
    play.addEventListener("click", () => {
      if (timer !== null) { stop(); return; }
      hover = null;
      if (selected === TOTAL) selected = start();
      play.dataset.playing = "true";
      $("demo-play-label").textContent = t("Pause");
      display();
      timer = setInterval(() => {
        selected = Math.min(TOTAL, selected + 1);
        display();
        if (selected === TOTAL) stop();
      }, 155);
    });
    for (const b of hourButtons) b.addEventListener("click", () => {
      stop(); hover = null; hours = Number(b.dataset.hours); selected = Math.max(selected, start());
      for (const option of hourButtons) option.setAttribute("aria-pressed", String(option === b));
      draw();
    });
    for (const b of units) b.addEventListener("click", () => {
      unit = b.dataset.unit; store.set("unit", unit); draw();
    });
    svg.removeAttribute("hidden");
    for (const el of document.querySelectorAll(".dashboard .units, .demo-controls, .demo-stats, .demo-play")) el.hidden = false;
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
