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

  /* ---- Hero chart: a made-up day, drawn on the viewer's clock ---- */
  const svg = $("chart");
  if (svg) {
    const MGDL = 18.016, LOW = 3.9, HIGH = 10, MIN = 3, MAX = 13, HOURS = 12;
    let unit = store.get("unit") === "mgdl" ? "mgdl" : "mmol";

    const meal = (h, at, amp) => {
      const x = ((h - at) % 24 + 24) % 24 / 0.95;
      return amp * x * Math.exp(1 - x);
    };
    const glucose = (h) =>
      5.5 + 0.45 * Math.sin((h - 3) / 24 * 2 * Math.PI)
      + meal(h, 7.5, 3.1) + meal(h, 13, 2.5) + meal(h, 19.5, 4.4)
      + 0.14 * Math.sin(h * 5.3) + 0.09 * Math.sin(h * 11.7 + 1);

    const now = new Date();
    const nowH = now.getHours() + now.getMinutes() / 60;
    const fmt = (v) => unit === "mgdl" ? String(Math.round(v * MGDL))
      : v.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const el = (name, attrs, text) => {
      const n = document.createElementNS("http://www.w3.org/2000/svg", name);
      for (const k in attrs) n.setAttribute(k, attrs[k]);
      if (text != null) n.textContent = text;
      svg.appendChild(n);
      return n;
    };

    let animate = true;
    const draw = () => {
      const W = svg.clientWidth, H = svg.clientHeight;
      if (!W || !H) return;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.replaceChildren();
      const narrow = W < 700;
      const pad = narrow ? 16 : Math.max(16, (W - 1180) / 2 + Math.min(48, W * 0.04));
      const endX = narrow ? W - 30 : W - pad - Math.min(300, W * 0.24);
      const top = 14, bottom = H - 26;
      const y = (v) => bottom - (v - MIN) / (MAX - MIN) * (bottom - top);
      const x = (hAgo) => endX - hAgo / HOURS * endX;

      el("rect", { class: "target", x: 0, y: y(HIGH), width: W, height: y(LOW) - y(HIGH) });
      for (const v of [LOW, HIGH]) {
        el("line", { class: "grid", x1: 0, x2: W, y1: y(v), y2: y(v) });
        el("text", { x: pad, y: y(v) - 6 }, fmt(v));
      }
      const cap = el("text", { class: "cap", x: pad, y: H - 8 }, t("Example data").toLocaleUpperCase(lang));
      const capEnd = pad + cap.getComputedTextLength() + 40;
      for (let k = 0; k <= HOURS; k++) {
        const hAgo = k + now.getMinutes() / 60;
        const hour = ((now.getHours() - k) % 24 + 24) % 24;
        if (hAgo > HOURS || hour % 3 || x(hAgo) < capEnd) continue;
        el("line", { class: "grid", x1: x(hAgo), x2: x(hAgo), y1: bottom, y2: bottom + 5 });
        el("text", { x: x(hAgo), y: H - 8, "text-anchor": "middle" }, String(hour).padStart(2, "0") + ":00");
      }

      let d = "";
      for (let m = HOURS * 60 + 30; m >= 0; m -= 5) {
        d += (d ? "L" : "M") + x(m / 60).toFixed(1) + " " + y(glucose(nowH - m / 60)).toFixed(1);
      }
      el("path", { class: "trace" + (animate ? " draw" : ""), d, pathLength: 1 });

      const v = glucose(nowH), cy = y(v);
      const g = el("g", { class: animate ? "pop" : "" });
      for (const [cls, r] of [["s-rim", 17], ["s-body", 14.5], ["s-dot", 4.5]]) {
        g.appendChild(el("circle", { class: cls, cx: endX, cy, r }));
      }

      const slope = (v - glucose(nowH - 0.25)) / 15;
      const arrow = slope > 0.06 ? "↑" : slope > 0.025 ? "↗" : slope < -0.06 ? "↓" : slope < -0.025 ? "↘" : "→";
      $("val").textContent = fmt(v);
      $("arrow").textContent = arrow;
      for (const b of document.querySelectorAll(".units button")) {
        b.setAttribute("aria-pressed", String(b.dataset.unit === unit));
      }
      animate = false;
    };

    for (const b of document.querySelectorAll(".units button")) {
      b.addEventListener("click", () => { unit = b.dataset.unit; store.set("unit", unit); draw(); });
    }
    let raf = 0;
    addEventListener("resize", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); });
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
