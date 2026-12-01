/* Interactive state map + poverty chart.
   Data: data/states.json (USDA ERS food insecurity), data/poverty.json (Census SAIPE poverty via FRED).
   Shapes: data/us-states.json (U.S. Census via us-atlas). */
(async function () {
  const ROOT = (window.SITE && SITE.ROOT) || "";
  const esc = (window.SITE && SITE.esc) || ((s) => s);
  const $ = (id) => document.getElementById(id);
  const HIGHLIGHT = ["MN"];

  // Two single-hue sequential scales, same cut points: green = food insecurity, blue = poverty
  const CUTS = [10, 12, 14, 16, Infinity];
  const LABELS = ["Under 10%", "10–11.9%", "12–13.9%", "14–15.9%", "16% or more"];
  const RAMPS = {
    food: ["#e2efe7", "#b3d6c3", "#79b498", "#3e8a6b", "#17513d"],
    pov: ["#e4e9f3", "#b9c6df", "#8499c2", "#4f6a9c", "#263b63"]
  };
  const colorFor = (v, mode) => RAMPS[mode][CUTS.findIndex((c) => v < c)];

  let shapes, data, pov = null;
  try {
    [shapes, data] = await Promise.all([
      fetch(ROOT + "data/us-states.json").then((r) => r.json()),
      fetch(ROOT + "data/states.json").then((r) => r.json())
    ]);
  } catch (e) {
    $("info").innerHTML = '<p>The map data could not load. If you opened this file directly, run a local server instead (see README).</p>';
    return;
  }
  try { pov = await fetch(ROOT + "data/poverty.json").then((r) => r.json()); } catch (e) { pov = null; }

  const US = data.us;
  const byAbbr = Object.fromEntries(data.states.map((s) => [s.abbr, s]));
  if (pov) for (const p of pov.states) if (byAbbr[p.abbr]) byAbbr[p.abbr].poverty_pct = p.avg_pct;
  const hasPov = !!pov && data.states.every((s) => typeof s.poverty_pct === "number");
  const US_POV = hasPov ? pov.us.avg_pct : null;
  const svg = $("usmap"), tip = $("tip"), box = $("mapBox");
  const NS = "http://www.w3.org/2000/svg";
  let mode = "food";
  const val = (s) => (mode === "pov" ? s.poverty_pct : s.food_insecure_pct);

  // ---------- Draw ----------
  const gAll = document.createElementNS(NS, "g");
  const gTop = document.createElementNS(NS, "g"); gTop.setAttribute("class", "top");
  const paths = {};
  for (const sh of shapes.states) {
    const s = byAbbr[sh.abbr]; if (!s) continue;
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", sh.d);
    p.setAttribute("tabindex", "0");
    p.setAttribute("role", "button");
    p.dataset.abbr = s.abbr;
    if (HIGHLIGHT.includes(s.abbr)) p.classList.add("hl");
    (HIGHLIGHT.includes(s.abbr) ? gTop : gAll).appendChild(p);
    paths[s.abbr] = p;
  }
  svg.append(gAll, gTop);
  for (const sh of shapes.states) {          // labels for the highlighted states
    if (!HIGHLIGHT.includes(sh.abbr) || !sh.label) continue;
    const t = document.createElementNS(NS, "text");
    t.setAttribute("x", sh.label[0]); t.setAttribute("y", sh.label[1] + 5);
    t.setAttribute("text-anchor", "middle");
    t.textContent = sh.abbr;
    svg.appendChild(t);
  }

  function paint() {
    for (const [a, p] of Object.entries(paths)) {
      const s = byAbbr[a];
      p.setAttribute("fill", colorFor(val(s), mode));
      p.setAttribute("aria-label", mode === "pov"
        ? `${s.name}: ${s.poverty_pct.toFixed(1)}% of people in poverty`
        : `${s.name}: ${s.food_insecure_pct.toFixed(1)}% of households food insecure`);
    }
    $("legend").innerHTML = LABELS.map((l, i) => `<span><i class="sw" style="background:${RAMPS[mode][i]}"></i>${l}</span>`).join("")
      + `<span><i class="hlk"></i>Minnesota</span>`
      + `<span class="muted">U.S.: ${(mode === "pov" ? US_POV : US.food_insecure_pct).toFixed(1)}%</span>`;
    $("mapCite").innerHTML = mode === "pov"
      ? "Data: (U.S. Census Bureau SAIPE, via FRED, 2025). Percent of people of all ages below the poverty line, 3-year average, 2022–2024. Boundaries: (U.S. Census Bureau, 2017)."
      : "Data: (USDA ERS, 2025). State figures are 3-year averages, 2022–2024. Boundaries: (U.S. Census Bureau, 2017).";
    svg.setAttribute("aria-label", mode === "pov"
      ? "Map of U.S. states colored by poverty rate. Each state can be focused with the Tab key."
      : "Map of U.S. states colored by food insecurity rate. Each state can be focused with the Tab key.");
    document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  }

  // ---------- Map view switch ----------
  const sw = $("mapSwitch");
  if (hasPov && sw) {
    sw.hidden = false;
    sw.addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (!b || b.dataset.mode === mode) return; mode = b.dataset.mode; paint(); if (selected) show(selected); });
  }

  // ---------- Info panel ----------
  const pts = (d) => Math.abs(d).toFixed(1) + " percentage point" + (Math.abs(d).toFixed(1) === "1.0" ? "" : "s");
  function compare(v, us) {
    const d = v - us;
    if (Math.abs(d) < 0.05) return `the same as the U.S. average (${us.toFixed(1)}%)`;
    return `${pts(d)} ${d > 0 ? "above" : "below"} the U.S. average (${us.toFixed(1)}%)`;
  }
  function infoHTML(s) {
    const povStat = hasPov ? `<div class="stat pov"><span>In poverty<small>% of people, all ages</small></span><b>${s.poverty_pct.toFixed(1)}%</b></div>` : "";
    return `<h3>${esc(s.name)}</h3>
      <div class="stat"><span>Food insecure<small>% of households (±${s.food_insecure_moe.toFixed(1)})</small></span><b>${s.food_insecure_pct.toFixed(1)}%</b></div>
      <div class="stat"><span>Very low food security<small>% of households (±${s.very_low_moe.toFixed(1)})</small></span><b>${s.very_low_pct.toFixed(1)}%</b></div>
      ${povStat}
      <p class="cmp">Food insecurity is <strong>${compare(s.food_insecure_pct, US.food_insecure_pct)}</strong>.
        ${s.food_insecure_sig_diff_from_us ? "ERS found this difference statistically significant." : "ERS found this difference <em>not</em> statistically significant."}</p>
      <p class="cmp">Very low food security is ${compare(s.very_low_pct, US.very_low_pct)}.</p>
      ${hasPov ? `<p class="cmp">The poverty rate is ${compare(s.poverty_pct, US_POV)}.</p>` : ""}
      <span class="cite">(USDA ERS, 2025)${hasPov ? "; poverty: (U.S. Census Bureau SAIPE, via FRED, 2025)" : ""} · 2022–2024 average</span>`;
  }
  let selected = null;
  function show(abbr) { const s = byAbbr[abbr]; if (s) $("info").innerHTML = infoHTML(s); }
  function select(abbr, fromSelect) {
    if (selected && paths[selected]) paths[selected].classList.remove("sel");
    selected = abbr;
    if (paths[abbr]) { paths[abbr].classList.add("sel"); paths[abbr].parentNode.appendChild(paths[abbr]); }
    show(abbr);
    markDot(abbr);
    if (!fromSelect) $("stateSelect").value = abbr;
  }

  // ---------- Tooltip ----------
  function tipHTML(s) {
    return `<strong>${esc(s.name)}</strong><br>${s.food_insecure_pct.toFixed(1)}% food insecure` + (hasPov ? `<br>${s.poverty_pct.toFixed(1)}% in poverty` : "");
  }
  // keep a tooltip inside its box (phones)
  function clampTip(t, bx, left, top) {
    t.style.left = left + "px"; t.style.top = top + "px";
    const half = t.offsetWidth / 2, w = bx.clientWidth;
    t.style.left = Math.max(half + 4, Math.min(w - half - 4, left)) + "px";
  }
  function placeTip(evt, s) {
    const r = box.getBoundingClientRect();
    tip.innerHTML = tipHTML(s);
    clampTip(tip, box, evt.clientX - r.left, evt.clientY - r.top);
    tip.classList.add("on");
  }

  // ---------- Events ----------
  svg.addEventListener("pointermove", (e) => {
    const p = e.target.closest("path"); if (!p || e.pointerType === "touch") { tip.classList.remove("on"); return; }
    const s = byAbbr[p.dataset.abbr]; placeTip(e, s); show(s.abbr);
  });
  svg.addEventListener("pointerleave", () => { tip.classList.remove("on"); if (selected) show(selected); });
  svg.addEventListener("click", (e) => { const p = e.target.closest("path"); if (p) { tip.classList.remove("on"); select(p.dataset.abbr); } });
  svg.addEventListener("focusin", (e) => { const p = e.target.closest("path"); if (p) show(p.dataset.abbr); });
  svg.addEventListener("focusout", () => { if (selected) show(selected); });
  svg.addEventListener("keydown", (e) => {
    const p = e.target.closest("path");
    if (p && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); select(p.dataset.abbr); }
  });

  // ---------- Select menu ----------
  const sorted = [...data.states].sort((a, b) => a.name.localeCompare(b.name));
  $("stateSelect").innerHTML = sorted.map((s) => `<option value="${s.abbr}">${esc(s.name)}</option>`).join("");
  $("stateSelect").addEventListener("change", (e) => select(e.target.value, true));

  // ---------- Minnesota callout ----------
  $("callouts").innerHTML = HIGHLIGHT.map((a) => {
    const s = byAbbr[a];
    return `<div class="callout"><button type="button" data-pick="${a}" aria-label="Show ${esc(s.name)} details">
      <span>${esc(s.name)}</span><b>${s.food_insecure_pct.toFixed(1)}%</b>
      <span>food insecure · ${s.very_low_pct.toFixed(1)}% very low food security</span></button></div>`;
  }).join("");
  $("callouts").addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) select(b.dataset.pick); });

  // ---------- Table ----------
  const rows = [...data.states].sort((a, b) => b.food_insecure_pct - a.food_insecure_pct);
  const povTh = hasPov ? '<th class="n">In poverty</th>' : "";
  const povTd = (s) => (hasPov ? `<td class="n">${s.poverty_pct.toFixed(1)}%</td>` : "");
  $("tableWrap").innerHTML = `<div style="overflow-x:auto"><table>
    <caption class="muted" style="text-align:left;padding:4px 0 8px">Sorted from highest to lowest food insecurity</caption>
    <thead><tr><th>State</th><th class="n">Food insecure</th><th class="n">Very low food security</th>${povTh}<th>Food insecurity different from U.S.?</th></tr></thead>
    <tbody>
    <tr><td><strong>U.S. average</strong></td><td class="n"><strong>${US.food_insecure_pct.toFixed(1)}%</strong></td><td class="n"><strong>${US.very_low_pct.toFixed(1)}%</strong></td>${hasPov ? `<td class="n"><strong>${US_POV.toFixed(1)}%</strong></td>` : ""}<td>—</td></tr>
    ${rows.map((s) => `<tr class="${HIGHLIGHT.includes(s.abbr) ? "hl" : ""}"><td>${esc(s.name)}</td>
      <td class="n">${s.food_insecure_pct.toFixed(1)}% <span class="muted">±${s.food_insecure_moe.toFixed(1)}</span></td>
      <td class="n">${s.very_low_pct.toFixed(1)}% <span class="muted">±${s.very_low_moe.toFixed(1)}</span></td>
      ${povTd(s)}
      <td>${s.food_insecure_sig_diff_from_us ? "Yes" : "No"}</td></tr>`).join("")}
    </tbody></table></div>`;

  // ---------- Scatter: poverty (x) vs food insecurity (y) ----------
  let markDot = () => {};
  const sc = $("scatter");
  if (hasPov && sc) {
    $("povSection").hidden = false;
    let W, H, M, x, y;
    const draw = () => {
    const small = sc.parentNode.clientWidth < 520;
    W = small ? 360 : 640; H = small ? 360 : 420; M = small ? { l: 44, r: 10, t: 12, b: 46 } : { l: 52, r: 16, t: 14, b: 50 };
    sc.setAttribute("viewBox", `0 0 ${W} ${H}`); sc.classList.toggle("small", small);
    const X0 = 6, X1 = 20, Y0 = 8, Y1 = 20;
    x = (v) => M.l + (v - X0) / (X1 - X0) * (W - M.l - M.r);
    y = (v) => H - M.b - (v - Y0) / (Y1 - Y0) * (H - M.t - M.b);
    const S = data.states;
    // least-squares line and correlation
    const n = S.length, mx = S.reduce((a, s) => a + s.poverty_pct, 0) / n, my = S.reduce((a, s) => a + s.food_insecure_pct, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (const s of S) { const dx = s.poverty_pct - mx, dy = s.food_insecure_pct - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    const slope = sxy / sxx, icpt = my - slope * mx, r = sxy / Math.sqrt(sxx * syy);
    const byPov = [...S].sort((a, b) => a.poverty_pct - b.poverty_pct);
    const avgFI = (arr) => arr.reduce((a, s) => a + s.food_insecure_pct, 0) / arr.length;
    const lo = avgFI(byPov.slice(0, 10)), hi = avgFI(byPov.slice(-10));

    let g = "";
    for (let v = Y0; v <= Y1; v += 2) g += `<line class="grid" x1="${M.l}" x2="${W - M.r}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${M.l - 8}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`;
    for (let v = X0; v <= X1; v += 2) g += `<text class="tick" x="${x(v)}" y="${H - M.b + 20}" text-anchor="middle">${v}%</text>`;
    g += `<line class="axis" x1="${M.l}" x2="${W - M.r}" y1="${H - M.b}" y2="${H - M.b}"/>`;
    g += `<text class="atitle" x="${(M.l + W - M.r) / 2}" y="${H - 6}" text-anchor="middle">People in poverty (%)  →</text>`;
    g += `<text class="atitle" transform="translate(14 ${(M.t + H - M.b) / 2}) rotate(-90)" text-anchor="middle">Households food insecure (%)  →</text>`;
    const xa = 7, xb = 19.5;
    g += `<line class="trend" x1="${x(xa)}" y1="${y(slope * xa + icpt)}" x2="${x(xb)}" y2="${y(slope * xb + icpt)}"/>`;
    const LABEL = new Set(["MN", "NH", "LA", "MS", "KY", "UT", "NM"]);
    const dots = S.map((s) => `<g class="dot${HIGHLIGHT.includes(s.abbr) ? " hl" : ""}" data-abbr="${s.abbr}" tabindex="0" role="button" aria-label="${esc(s.name)}: ${s.poverty_pct.toFixed(1)}% in poverty, ${s.food_insecure_pct.toFixed(1)}% of households food insecure">
        <circle class="hit" cx="${x(s.poverty_pct)}" cy="${y(s.food_insecure_pct)}" r="12"/>
        <circle class="mk" cx="${x(s.poverty_pct)}" cy="${y(s.food_insecure_pct)}" r="${HIGHLIGHT.includes(s.abbr) ? 8 : 6}"/>
        ${LABEL.has(s.abbr) ? `<text class="dl" x="${x(s.poverty_pct) + 10}" y="${y(s.food_insecure_pct) + 4}">${s.abbr}</text>` : ""}</g>`).join("");
    // Minnesota last so it sits on top
    sc.innerHTML = g + dots;
    const mn = sc.querySelector('.dot.hl'); if (mn) sc.appendChild(mn);
    if (selected) markDot(selected);

    $("povStats").innerHTML = `
      <div class="pstat"><span class="pk">Least poverty</span><b>${lo.toFixed(1)}%</b><span>of households food insecure</span></div>
      <div class="pstat hi"><span class="pk">Most poverty</span><b>${hi.toFixed(1)}%</b><span>of households food insecure</span></div>`;
    $("povR").textContent = `Correlation across all 50 states and D.C.: r = ${r.toFixed(2)} (1 would mean they always move together; 0 would mean no link).`;
    };

    const stip = $("stip"), sbox = $("scatterBox");
    const showTip = (el) => {
      const s = byAbbr[el.dataset.abbr], c = el.querySelector(".mk");
      const br = sbox.getBoundingClientRect(), cr = c.getBoundingClientRect();
      stip.innerHTML = tipHTML(s);
      clampTip(stip, sbox, cr.left + cr.width / 2 - br.left, cr.top - br.top);
      stip.classList.add("on");
    };
    sc.addEventListener("pointerover", (e) => { const d = e.target.closest(".dot"); if (d) showTip(d); });
    sc.addEventListener("pointerleave", () => stip.classList.remove("on"));
    sc.addEventListener("focusin", (e) => { const d = e.target.closest(".dot"); if (d) showTip(d); });
    sc.addEventListener("focusout", () => stip.classList.remove("on"));
    sc.addEventListener("click", (e) => { const d = e.target.closest(".dot"); if (d) { showTip(d); select(d.dataset.abbr); } });
    sc.addEventListener("keydown", (e) => { const d = e.target.closest(".dot"); if (d && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); select(d.dataset.abbr); } });
    draw();
    let lastSmall = sc.classList.contains("small");
    $("povMore").addEventListener("toggle", (e) => { if (e.target.open) { lastSmall = sc.parentNode.clientWidth < 520; draw(); } });
    addEventListener("resize", () => { const sm = sc.parentNode.clientWidth < 520; if (sm !== lastSmall) { lastSmall = sm; draw(); } });
    markDot = (abbr) => { sc.querySelectorAll(".dot.sel").forEach((d) => d.classList.remove("sel")); const d = sc.querySelector(`.dot[data-abbr="${abbr}"]`); if (d) d.classList.add("sel"); };
  }

  paint();
  select("MN");
})();
