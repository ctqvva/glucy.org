(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  /* Translations come from the page (build.py writes them); English is the key. */
  const base = document.currentScript.src || document.baseURI;
  const lang = document.documentElement.lang || "en";
  let strings = {};
  try { strings = JSON.parse($("strings").textContent); } catch { /* English */ }
  const t = (s) => strings[s] || s;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  /* ---- Interactive dashboard: fictional readings on the viewer's clock ---- */
  const svg = $("chart");
  if (svg) {
    const MGDL = 18.016, LOW = 3.9, HIGH = 8.4, MAX = 16.8;
    const STEP = 5, STEP_MS = STEP * 60_000;
    const end = 72 * 60 / STEP;
    // Like the original homepage, anchor the demo once per visit to local time.
    const demoNow = Math.floor(Date.now() / STEP_MS) * STEP_MS;
    const timeAt = (i) => new Date(demoNow + (i - end) * STEP_MS);
    // One seed per visit. Randomize the fictional day, never individual renders.
    const seed = Math.floor(Math.random() * 0x100000000);
    const variation = (day, slot) => {
      let n = seed ^ Math.imul(day, 0x9e3779b1) ^ Math.imul(slot, 0x85ebca6b);
      n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
      n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
      return (n ^ (n >>> 16)) >>> 0;
    };
    const signed = (day, slot) => variation(day, slot) / 0x80000000 - 1;
    // Correlated movement over several readings, not white noise on each point.
    const texture = (position, slot) => {
      const i = Math.floor(position);
      const f = position - i;
      return signed(i, slot) + (signed(i + 1, slot) - signed(i, slot)) * f * f * (3 - 2 * f);
    };
    const meal = (h, at, amp, width) => {
      const phase = (h - at) / width;
      if (phase <= 0) return 0;
      // Rounded onset and shoulders, without per-sample sawtooth.
      return amp * phase ** 1.65 * Math.exp(1.65 * (1 - phase));
    };
    const baselineAt = (i) => {
      const at = timeAt(i);
      const h = at.getHours() + at.getMinutes() / 60;
      const day = Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) / 86_400_000;
      const elapsedHours = at.getTime() / 3_600_000;
      const breakfast = 7.6 + signed(day, 1) * .55;
      const lunch = 13 + signed(day, 2) * .7;
      const dinner = 19 + signed(day, 3) * .75;
      const dip = .7 + .7 * signed(day, 7);
      return 5.45 + .40 * Math.sin((h - 3) * Math.PI / 12)
        + .28 * Math.sin(elapsedHours * .31 + signed(0, 9) * Math.PI)
        + .17 * Math.sin(elapsedHours * 1.38 + signed(0, 10) * Math.PI)
        + .32 * texture(elapsedHours * 60 / 28, 12)
        + .13 * texture(elapsedHours * 60 / 13, 13)
        + meal(h, breakfast, 2.45 + signed(day, 4) * .9, 1.03)
        + meal(h, lunch, 2.55 + signed(day, 5) * 1.05, 1.23)
        + meal(h, dinner, 3.65 + signed(day, 6) * 1.3, 1.42)
        + meal(h + 24, 19 + signed(day - 1, 3) * .75, 3.65 + signed(day - 1, 6) * 1.3, 1.42)
        - dip * Math.exp(-(((h - lunch - 3.7) / .95) ** 2));
    };
    // Make the default three-hour demo show a brief excursion, not just
    // different colors on the same readings. Keep it earlier than the live value.
    const demoPeak = end - 17 - Math.round(signed(0, 23) * 5);
    const demoWidth = 8 + signed(0, 24) * 1.4;
    const demoHigh = signed(0, 25) > -.58;
    const target = demoHigh ? 9.05 + signed(0, 26) * .30 : 3.48 + signed(0, 26) * .19;
    const correction = target - baselineAt(demoPeak);
    const delta = demoHigh ? Math.max(0, correction) : Math.min(0, correction);
    const readingAt = (i) => {
      const x = (i - demoPeak) / demoWidth;
      const weight = Math.abs(x) < 1 ? (.5 + .5 * Math.cos(Math.PI * x)) ** 1.25 : 0;
      return baselineAt(i) + delta * weight;
    };
    const data = Array.from({ length: end + 1 }, (_, i) => readingAt(i));
    let unit = store.get("unit") === "mgdl" ? "mgdl" : "mmol";
    let hours = 3;
    let selected = end;
    let hover = null;
    let range = null;
    let dragging = false;
    let frame = 0;
    let playbackFrame = 0;
    let playing = false;
    let replaySample = false;
    let playbackDistance = null;
    let playbackIncludesLead = false;
    let arriving = false;
    // The original homepage draws once, then lets the endpoint settle.
    const leadDelay = 150, drawDuration = 1600, rangeDuration = 1000, replayDuration = 2100;
    const bezier = (t, a, b) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
    const drawEase = (x) => {
      // CSS cubic-bezier(.3, .1, .2, 1): solve x(t), then evaluate y(t).
      let lo = 0, hi = 1;
      for (let i = 0; i < 16; i++) {
        const mid = (lo + hi) / 2;
        if (bezier(mid, .3, .2) < x) lo = mid;
        else hi = mid;
      }
      return bezier((lo + hi) / 2, .1, 1);
    };
    const sampleAt = (i) => data[i] ?? readingAt(i);
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const replay = $("demo-replay");
    const playbackLabels = {
      en: ["Replay", "Pause replay", "Back to now"],
      de: ["Wiedergabe", "Wiedergabe pausieren", "Zurück zu jetzt"],
      fr: ["Rejouer", "Mettre en pause", "Revenir à maintenant"],
      ru: ["Воспроизвести", "Приостановить", "Вернуться к текущему"],
    }[lang] || ["Replay", "Pause replay", "Back to now"];
    const units = [...document.querySelectorAll(".dashboard .units button")];
    const hourButtons = [...document.querySelectorAll(".demo-ranges button")];
    const scrub = $("demo-scrub");
    const num = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const fmt = (v) => unit === "mgdl" ? String(Math.round(v * MGDL)) : num.format(v);
    const unitLabel = () => unit === "mgdl" ? "mg/dL" : "mmol/L";
    const timestamp = (i) => {
      const at = timeAt(i);
      return String(at.getHours()).padStart(2, "0") + ":" + String(at.getMinutes()).padStart(2, "0");
    };
    const node = (name, attrs = {}, label, parent = svg) => {
      const n = document.createElementNS("http://www.w3.org/2000/svg", name);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      if (label != null) n.textContent = label;
      parent.appendChild(n);
      return n;
    };
    const velocityAt = (i) => (sampleAt(i) - sampleAt(i - 3)) * MGDL / (3 * STEP);
    const arrowRotation = (velocity) => {
      const magnitude = Math.abs(velocity);
      return magnitude <= .5 ? 0 : -Math.sign(velocity) *
        Math.min(90, magnitude < 1 ? 90 * (magnitude - .5) : 45 * magnitude);
    };
    const display = () => {
      const shown = replaySample ? selected : end;
      svg.classList.toggle("is-replaying", playing);
      const playbackMode = playing ? 1 : selected < end ? 2 : 0;
      replay.dataset.mode = ["play","pause","now"][playbackMode];
      replay.setAttribute("aria-label", playbackLabels[playbackMode]);
      replay.title = playbackLabels[playbackMode];
      const hero = document.querySelector(".demo-glucose");
      const sensor = document.querySelector(".demo-sensor");
      // Same dead zone, rotation curve and directional corner weights as the app.
      const velocity = velocityAt(shown);
      const direction = Math.max(-90, Math.min(90, -velocity * 25)) * Math.PI / 180;
      const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y]) => {
        const dot = (Math.cos(direction) * x + Math.sin(direction) * y) * Math.SQRT1_2;
        return dot >= 0 ? .88 - .8 * dot : .88 - .12 * dot;
      });
      const radii = (limits) => limits.map(([lo,hi], i) => (lo + (hi - lo) * corners[i]) * .225 + "cqw").join(" ");
      hero.style.borderRadius = radii([[22,52],[8,24],[8,24],[22,46]]);
      sensor.style.borderRadius = radii([[8,24],[20,46],[22,52],[8,24]]);
      hero.dataset.tone = sampleAt(shown) < LOW ? "low" : sampleAt(shown) > HIGH ? "high" : "range";
      $("val").textContent = fmt(sampleAt(shown));
      $("arrow").style.transform = `rotate(${arrowRotation(velocity)}deg)`;
      $("demo-row-reading").querySelector("svg").style.transform = `rotate(${arrowRotation(velocity)}deg)`;
      $("demo-prev-reading").querySelector("svg").style.transform = `rotate(${arrowRotation(velocityAt(shown - 1))}deg)`;
      $("demo-row-time").textContent = timestamp(shown);
      $("demo-row-value").textContent = fmt(sampleAt(shown));
      $("demo-prev-time").textContent = timestamp(shown - 1);
      $("demo-prev-value").textContent = fmt(sampleAt(shown - 1));
      scrub.value = selected;
      scrub.setAttribute("aria-valuetext", `${timestamp(selected)} · ${fmt(sampleAt(selected))} ${unitLabel()}`);
      if (range) {
        range.reveal(playbackDistance, playbackIncludesLead);
        range.setMarker(hover ?? selected, playing, arriving);
      }
    };
    const draw = () => {
      const W = svg.clientWidth;
      const H = svg.clientHeight;
      if (!W || !H) return;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.replaceChildren();
      const start = end - hours * 60 / STEP;
      const left = 0, right = W * .82, top = 0, bottom = H * .943;
      // Summarize local midnight through now, regardless of chart zoom.
      const midnight = timeAt(end);
      midnight.setHours(0, 0, 0, 0);
      const sample = data.slice(end - Math.floor((demoNow - midnight.getTime()) / STEP_MS));
      const highCount = sample.filter(v => v > HIGH).length;
      const lowCount = sample.filter(v => v < LOW).length;
      const inCount = sample.length - highCount - lowCount;
      $("demo-tir").textContent = Math.round(100 * inCount / sample.length) + "%";
      document.querySelectorAll(".demo-tir-bar i").forEach((el, i) => {
        el.style.flexGrow = [highCount, inCount, lowCount][i];
      });
      const mean = sample.reduce((a, v) => a + v, 0) / sample.length;
      $("demo-mean").textContent = fmt(mean);
      // The app’s glucose-derived estimate, calculated from the fictional day.
      $("demo-a1c").textContent = num.format(3.31 + .02392 * mean * MGDL) + "%";
      $("demo-cv").textContent = num.format(Math.sqrt(sample.reduce((s, v) => s + (v - mean) ** 2, 0) / sample.length) / mean * 100) + "%";
      const x = (i) => left + (i - start) / (end - start) * (right - left);
      const y = (v) => bottom - v / MAX * (bottom - top);
      node("rect", { class: "target-band", x: left, y: y(HIGH), width: W, height: y(LOW) - y(HIGH) });
      for (const v of [0, 2, 4, 6, 8, 10, 12, 14, 16]) {
        node("line", { class: "axis-line", x1: left, x2: W, y1: y(v), y2: y(v) });
        if (v <= 12) node("text", { class: "axis-label", x: W * .035, y: y(v) + 3 }, unit === "mgdl" ? fmt(v) : v);
      }
      const cols = hours > 24 ? 3 : W < 330 ? 4 : 6;
      const weekday = new Intl.DateTimeFormat(lang, { weekday: "short" });
      for (let i = 0; i <= cols; i++) {
        const index = Math.round(start + (end - start) * i / cols);
        node("line", { class: "axis-line", x1: x(index), x2: x(index), y1: top, y2: bottom });
        node("text", { class: "axis-label", x: i === 0 ? 8 : x(index), y: H - 5, "text-anchor": i === 0 ? "start" : "middle" }, hours > 24 ? weekday.format(timeAt(index)) : timestamp(index));
      }
      const bounds = svg.getBoundingClientRect();
      let lead = null;
      if (matchMedia("(min-width: 801px)").matches) {
        const cta = [...document.querySelectorAll(".hero-showcase .cta a")].map(link => link.getBoundingClientRect());
        const edge = -bounds.left - 2;
        const span = -edge;
        const startY = y(sampleAt(start));
        const firstStep = Math.max(1, x(start + 1));
        const slope = Math.max(-1, Math.min(1, (y(sampleAt(start + 1)) - startY) / firstStep));
        // Continue the chart's time scale, not a second trace stretched to fit.
        // On wide windows the lead-in is an overview: average away detail that
        // can't be resolved at page scale, while retaining the actual timeline.
        const buttonBottom = Math.max(...cta.map(rect => rect.bottom)) - bounds.top;
        const downloadTop = $("download").getBoundingClientRect().top - bounds.top;
        const baseline = Math.max(startY + 28, buttonBottom + Math.min(56, (downloadTop - buttonBottom) * .37));
        const clearX = Math.max(...cta.map(rect => rect.right)) - bounds.left + 18;
        const turn = Math.min(-44, Math.max(edge * .72, clearX - span * .33));
        const samplesPerPixel = (end - start) / right;
        const smooth = (f) => f * f * (3 - 2 * f);
        const clamp = (f) => Math.max(0, Math.min(1, f));
        const interpolate = (i) => {
          const left = Math.floor(i);
          const a = sampleAt(left);
          return a + (sampleAt(left + 1) - a) * (i - left);
        };
        const average = (i, radius) => {
          let sum = 0, count = 0;
          for (let k = -4; k <= 4; k++) {
            const w = 5 - Math.abs(k);
            sum += interpolate(i + k * radius / 4) * w;
            count += w;
          }
          return sum / count;
        };
        const leadPath = Array.from({ length: 193 }, (_, i) => {
          const xx = edge + i / 192 * span;
          const index = start + xx * samplesPerPixel;
          const lift = smooth(clamp((xx - turn) / -turn));
          const radius = Math.max(2, samplesPerPixel * 34) * smooth(clamp(-xx / 67));
          const signal = y(average(index, radius)) - startY;
          const height = .57 + .43 * lift;
          const clearance = 1 - smooth(clamp((xx - clearX) / 85));
          // Give the layout a buffer under the copy instead of clamping the
          // readings to a horizontal shelf.
          const lifted = startY + (baseline - startY) * (1 - lift);
          const overlap = buttonBottom + 38 - lifted;
          const keepClear = overlap <= -14 ? 0 : overlap >= 14 ? overlap : (overlap + 14) ** 2 / 56;
          const terrain = signal * height;
          const safe = lifted + keepClear * clearance
            + terrain * (1 - clearance) + 20 * Math.tanh(terrain / 20) * clearance;
          const join = smooth(clamp(1 + xx / 12));
          const yy = safe + (startY + xx * slope - safe) * join;
          return `${i ? "L" : "M"}${xx.toFixed(2)},${yy.toFixed(2)}`;
        }).join("");
        lead = node("path", { class: "trace trace-lead", d: leadPath, pathLength: 1,
          stroke: "var(--demo-line)", "aria-hidden": "true", "pointer-events": "none" });
      }
      const points = Array.from({ length: end - start + 1 }, (_, step) => {
        const i = start + step;
        return [x(i), y(sampleAt(i))];
      });
      const path = points.map(([xx, yy], i) => `${i ? "L" : "M"}${xx.toFixed(2)},${yy.toFixed(2)}`).join("");
      const endY = y(data[end]);
      const forecastEndY = y(data[end] + velocityAt(end) * 18 / MGDL);
      const forecastMidY = (endY + forecastEndY) / 2;
      node("path", { class: "forecast", d: `M${right},${endY} Q${right + (W-right)*.45},${forecastMidY - 5} ${W},${forecastEndY - 9} V${forecastEndY + 9} Q${right + (W-right)*.45},${forecastMidY + 5} ${right},${endY}Z` });
      const defs = node("defs");
      const colors = node("linearGradient", { id: "demo-range-ink", gradientUnits: "userSpaceOnUse",
        x1: 0, x2: 0, y1: top, y2: bottom }, null, defs);
      for (const [offset, color] of [
        [0, "var(--demo-high)"], [1 - HIGH / MAX, "var(--demo-high)"],
        [1 - HIGH / MAX, "var(--demo-line)"], [1 - LOW / MAX, "var(--demo-line)"],
        [1 - LOW / MAX, "var(--demo-low)"], [1, "var(--demo-low)"],
      ]) node("stop", { offset, "stop-color": color }, null, colors);
      const region = node("clipPath", { id: "demo-range-region" }, null, defs);
      node("rect", { x: 0, y: 0, width: W, height: bottom }, null, region);
      const trace = node("path", { class: "trace", d: path, stroke: "var(--demo-line)", pathLength: 1 });
      const rangeTrace = node("path", { class: "trace-range", d: path, stroke: "url(#demo-range-ink)",
        "clip-path": "url(#demo-range-region)", "pointer-events": "none", pathLength: 1 });
      const leadLength = lead?.getTotalLength() ?? 0;
      const traceLength = trace.getTotalLength();
      const wholeLength = leadLength + traceLength;
      const fractionInside = (progress, includeLead) => includeLead
        ? Math.max(0, Math.min(1, (progress * wholeLength - leadLength) / traceLength))
        : progress;
      node("path", { class: "forecast-line", d: `M${right},${endY} Q${right + (W-right)*.45},${forecastMidY} ${W},${forecastEndY}` });
      const guide = node("line", { class: "cursor-guide", y1: top, y2: bottom });
      const cursor = node("g");
      const cursorInk = node("g", { class: "cursor-ink" }, null, cursor);
      // Same layer ratios as drawDashboardCursorMarkers in Android.
      for (const [cls, radius] of [["cursor-outer", 6.5], ["cursor-face", 5.3], ["cursor-ring", 4.25], ["cursor-center", 1.35]]) {
        node("circle", { class: cls, r: radius }, null, cursorInk);
      }
      const tooltip = node("g", { class: "cursor-tooltip", "pointer-events": "none" });
      node("rect", { width: 46, height: 24, x: -23, rx: 8 }, null, tooltip);
      const read = node("text", { "text-anchor": "middle", y: 16 }, "", tooltip);
      const timeChip = node("g", { class: "cursor-tooltip", "pointer-events": "none" });
      node("rect", { width: 49, height: 20, x: -24.5, rx: 6 }, null, timeChip);
      const timeText = node("text", { "text-anchor": "middle", y: 14 }, "", timeChip);
      range = {
        x: left, right, start,
        indexAtProgress(progress, includeLead) {
          if (progress === 1) return end;
          const point = trace.getPointAtLength(fractionInside(progress, includeLead) * traceLength);
          return Math.min(end - 1, start + Math.floor(point.x / right * (end - start)));
        },
        reveal(progress, includeLead) {
          const revealLayer = (layer, fraction) => {
            layer.style.strokeDasharray = fraction === null ? "" : "1";
            layer.style.strokeDashoffset = fraction === null ? "" : 1 - fraction;
          };
          if (lead) revealLayer(lead, progress === null || !includeLead ? null : Math.min(1, progress * wholeLength / leadLength));
          for (const layer of [trace, rangeTrace]) revealLayer(layer, progress === null ? null : fractionInside(progress, includeLead));
        },
        setMarker(i, playing, arriving) {
          const showMarker = !playing;
          cursorInk.style.visibility = showMarker ? "" : "hidden";
          cursorInk.classList.toggle("is-arriving", arriving);
          guide.style.visibility = showMarker && i !== end ? "" : "hidden";
          const cx = x(i), cy = y(sampleAt(i));
          for (const attr of ["x1", "x2"]) guide.setAttribute(attr, cx);
          cursor.setAttribute("transform", `translate(${cx} ${cy})`);
          const chipX = Math.max(26, Math.min(W - 26, cx));
          tooltip.setAttribute("transform", `translate(${chipX} ${Math.max(top, cy - 54)})`);
          timeChip.setAttribute("transform", `translate(${chipX} ${bottom + 4})`);
          read.textContent = fmt(sampleAt(i));
          timeText.textContent = timestamp(i);
          for (const chip of [tooltip, timeChip]) chip.setAttribute("visibility", i === end || playing ? "hidden" : "visible");
        }
      };
      scrub.min = start;
      scrub.max = end;
      display();
    };
    const stopReplay = () => {
      cancelAnimationFrame(playbackFrame);
      playing = false;
      playbackDistance = null;
      arriving = false;
    };
    const startReplay = (mode = "manual") => {
      if (!range) return;
      const includeLead = mode !== "manual";
      const duration = mode === "landing" ? drawDuration : mode === "range" ? rangeDuration : replayDuration;
      if (reduceMotion.matches) { select(end); return; }
      const begin = performance.now();
      playing = true;
      replaySample = false;
      playbackDistance = 0;
      playbackIncludesLead = includeLead;
      arriving = false;
      hover = null;
      selected = mode === "range" ? end : range.start;
      display();
      const advance = (now) => {
        if (!playing) return;
        const elapsed = now - begin;
        const t = Math.min(1, Math.max(0, (elapsed - (mode === "landing" ? leadDelay : 0)) / duration));
        playbackDistance = t === 0 || t === 1 ? t : drawEase(t);
        if (mode !== "range") {
          selected = range.indexAtProgress(playbackDistance, includeLead);
          replaySample ||= selected > range.start;
        }
        if (t === 1) {
          playing = false;
          arriving = true;
          playbackDistance = null;
        }
        display();
        if (playing) playbackFrame = requestAnimationFrame(advance);
      };
      playbackFrame = requestAnimationFrame(advance);
    };
    replay.addEventListener("click", () => {
      if (playing) { stopReplay(); display(); return; }
      if (selected < end) { select(end); return; }
      startReplay();
    });
    const select = (i) => {
      stopReplay();
      replaySample = false;
      hover = null;
      selected = Math.max(Number(scrub.min), Math.min(end, i));
      display();
    };
    const indexAt = (e) => {
      if (!range) return;
      const x = e.clientX - svg.getBoundingClientRect().left;
      return Math.max(range.start, Math.min(end, Math.round(range.start + (x - range.x) / (range.right - range.x) * (end - range.start))));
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
    for (const button of hourButtons) {
      button.addEventListener("click", () => {
        const nextHours = Number(button.dataset.hours);
        if (nextHours === hours) return;
        stopReplay();
        replaySample = false;
        hover = null;
        dragging = false;
        hours = nextHours;
        selected = end;
        for (const b of hourButtons) b.setAttribute("aria-pressed", String(b === button));
        draw();
        startReplay("range");
      });
    }
    const displayUnitButtons = () => {
      for (const b of units) b.setAttribute("aria-pressed", String(b.dataset.unit === unit));
    };
    const setUnit = (value) => {
      unit = value === "mg/dL" || value === "mgdl" ? "mgdl" : "mmol";
      store.set("unit", unit);
      displayUnitButtons();
      draw();
      demoTabs?.refreshUnits();
    };
    const demoTabs = window.mountGlucyDemoTabs?.({ data, fmt, unitLabel, setUnit, step: STEP, demoNow,
      leaveDashboard: () => { if (playing) select(end); } });
    for (const b of units) b.addEventListener("click", () => setUnit(b.dataset.unit));
    displayUnitButtons();
    demoTabs?.refreshUnits();
    svg.removeAttribute("hidden");
    document.querySelector(".dashboard .units").hidden = false;
    document.querySelector(".demo-controls").hidden = false;
    replay.hidden = false;
    document.querySelector(".demo-stats").hidden = false;
    const queueDraw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
    if (typeof ResizeObserver === "function") new ResizeObserver(queueDraw).observe(svg);
    addEventListener("resize", queueDraw);
    document.fonts?.ready.then(queueDraw);
    draw();
    // The landing sweep joins the page trace to the phone. Replay only redraws the phone.
    if (!reduceMotion.matches && typeof IntersectionObserver === "function") {
      const firstView = new IntersectionObserver((entries) => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        firstView.disconnect();
        if (!reduceMotion.matches && !playing && selected === end) startReplay("landing");
      }, { threshold: .18 });
      firstView.observe(svg);
    }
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

    const snapshot = $("release-snapshot");
    const releaseData = snapshot
      ? Promise.resolve().then(() => JSON.parse(snapshot.textContent))
      : fetch(new URL("releases.json", base), { cache: "no-cache" })
          .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    releaseData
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
          const buildDate = /^nightly-(\d{4}-\d{2}-\d{2})(?:-|$)/.exec(n.tag)?.[1];
          const nightlyDate = buildDate
            ? new Date(buildDate).toLocaleDateString(lang, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })
            : day(n.published);
          $("dl-nightly-cap").textContent = t("Nightly · {date}").replace("{date}", nightlyDate);
          rows($("dl-nightly"), n, false);
          $("dl-nightly").hidden = false;
        }
      })
      .catch(() => { /* The static GitHub links in the page stay as they are. */ });
  }
})();
