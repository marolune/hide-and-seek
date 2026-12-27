/* app.js: the screen. Keeps the game (S), works out what is left (G) and draws it.
   S is saved in the browser and, where the page has a database, shared live with everyone who can edit the page. */
"use strict";
(async () => {
  const $ = s => document.querySelector(s), esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MI = Geo.MILE, KEY = "hide-seek-map.v1", clone = o => JSON.parse(JSON.stringify(o));
  /* The colors of the game's own question menu: navy, green, yellow, orange, purple, light blue. COL is for the map, deep enough to be seen on it.
     UI is for headers and buttons where that differs: yellow, orange and light blue only read as themselves when they are bright, so they carry dark words (ON). */
  const COL = { match: "#24478a", measure: "#21793b", thermo: "#bd8300", radar: "#dd6414", tent: "#7c4aa3", photo: "#2f7fa3", draw: "#51666b", end: "#c2371b", spot: "#0b7d5e", them: "#c2371b", from: "#bd8300", move: "#c2371b", look: "#c2371b", not: "#51666b" };
  const UI = { match: "light-dark(#253a5e,#33507f)", thermo: "#f5b833", from: "#f5b833", radar: "#f58040", photo: "#8cbfd6" }, ON = { thermo: "#0e333d", from: "#0e333d", radar: "#0e333d", photo: "#0e333d" }, PINS = { thermo: "#e6a417", radar: "#ea6f2b" };
  const hue = k => `--c:${UI[k] || COL[k]};--on:${ON[k] || "#fff"}`, HAND = { draw: "By hand", end: "Endgame zone", not: "Station guess", look: "Spot guess" };
  const SYS = { Subway: "Subway", SIR: "Staten Island Railway", LIRR: "LIRR", "Metro-North": "Metro-North", PATH: "PATH", Ferry: "NYC Ferry and SI Ferry", AirTrain: "AirTrain JFK", Tram: "Roosevelt Island Tram" };
  const SIZE = { S: ["Small", "¼ mile hiding zones. No tentacles."], M: ["Medium", "¼ mile hiding zones."], L: ["Large", "½ mile hiding zones. Every question."] };

  /* ---------- the game ---------- */
  const fresh = () => ({ v: 1, round: 0, su: 0, area: ["nyc"], ring: null, size: "M", sys: ["Subway", "SIR"], adm: ["state", "county", "city", "borough"], parkMin: 1, places: {}, qs: [], out: {} });
  let S = fresh(), G = null, V = { zones: false, names: true, pins: true, sat: false }, past = [];
  const repair = o => o && o.v === 1 && Array.isArray(o.qs) && Array.isArray(o.area) ? { ...fresh(), ...o, out: {} } : null;      // out: stations crossed off by hand, in older games. Nothing can bring them back now, so they all count again
  const readLocal = () => { try { return repair(JSON.parse(localStorage.getItem(KEY))); } catch { return null; } };
  const store = (k, o) => { try { localStorage.setItem(k, JSON.stringify(o)); } catch { } }, writeLocal = () => { if (drill) { drill.S = S; store(DKEY, drill); } else store(KEY, S); };
  /* Seeker practice: somebody is hidden at a random spot, and whoever holds the phone looks for them. drill is that round: a game of its own (drill.S), where the hider is, where you stand, and what you have spent.
     While it runs, S is the practice game. The real one waits in real: still saved, still in step with the other phones, and never touched by the practice. Like the hider's side, a round stays on this phone. */
  const DKEY = "hide-seek-map.practice.v1"; let drill = null, real = null, firm = false;
  const mendDrill = o => o && o.v === 1 && Array.isArray(o.spot) && Array.isArray(o.at) && repair(o.S) ? { ...o, S: repair(o.S) } : null, readDrill = () => { try { return mendDrill(JSON.parse(localStorage.getItem(DKEY))); } catch { return null; } };
  /* The hider's side is private. It is kept in this browser only and never goes into the shared game. While H.on, the log in use is the hider's own: what they have told the seekers so far. */
  const HKEY = "hide-seek-map.hider.v1", blank = () => ({ v: 1, on: false, spot: null, stn: "", them: null, from: null, shore: 0, qs: [], out: {} });
  let H = blank(); const mend = o => { if (!o || o.v !== 1 || !Array.isArray(o.qs)) return null; const h = blank(); for (const k in h) if (o[k] !== undefined) h[k] = o[k]; h.out = {}; return h; }, book = () => H.on ? H : S;
  const readHider = () => { try { return mend(JSON.parse(localStorage.getItem(HKEY))); } catch { return null; } }, saveH = () => store(HKEY, drill ? { ...H, on: drill.hide } : H);
  /* the questions that count, in order. Two phones may each have locked an endgame zone: the later one stands. */
  const live = () => { const l = book().qs.filter(q => !q.del), e = l.filter(q => q.c === "end").pop(); return l.filter(q => q.c !== "end" || q === e); };
  const endgame = () => live().find(q => q.c === "end" && !q.off);
  let push = () => { };
  const pc = v => v <= 0 ? "0" : v < .05 ? "<0.1" : v < 9.95 ? String(+v.toFixed(1)) : v < 99 ? String(Math.round(v)) : v >= 100 ? "100" : v < 99.95 ? String(+v.toFixed(1)) : ">99.9";

  /* every change goes through here: remember, change, stamp, work out, save, draw */
  function act(change, setup, soon) {      // soon: the map follows by itself, see setArea
    const mine = H.on && !setup; if (!soon || !wait) past.push(JSON.stringify(mine ? { H } : { S })); if (past.length > 60) past.shift(); if (firm) past = [];      // firm: what was asked or guessed in practice can't be taken back
    if (mine) { change(H); saveH(); } else { change(S); if (setup) S.su = Date.now(); writeLocal(); if (!drill) push(); }
    if (!soon) refresh();
  }
  function undo() {
    if (!past.length) return; const w = JSON.parse(past.pop()), o = w.S, now = Date.now(); if (view) clearView();
    if (w.H) { H = w.H; saveH(); } if (!o) { refresh(); toast("Undone"); return; }
    if (o.round !== S.round) o.round = now;
    for (const q of S.qs) { const p = o.qs.find(x => x.id === q.id); if (!p) o.qs.push({ ...q, del: true, u: now }); else if (JSON.stringify(p) !== JSON.stringify(q)) p.u = now; }
    o.su = now; S = o; writeLocal(); if (!drill) push(); refresh(); toast("Undone");
  }
  /* two copies of the same game into one: newest round wins, then the newest version of each question */
  function merge(a, b) {
    if ((a.round || 0) !== (b.round || 0)) return clone((a.round || 0) > (b.round || 0) ? a : b);
    const o = clone((b.su || 0) > (a.su || 0) ? b : a), m = new Map();
    for (const q of [...a.qs, ...b.qs]) { const p = m.get(q.id); if (!p || (q.u || 0) > (p.u || 0)) m.set(q.id, q); }
    o.qs = clone([...m.values()].sort((x, y) => x.t - y.t || (x.id < y.id ? -1 : 1)));
    return o;
  }

  /* ---------- working out what is left ---------- */
  let world = NYC;
  function compute() {
    const area = BORO.every(i => S.area.includes(i)) ? ["nyc"] : S.area, key = JSON.stringify([area, S.ring, S.size, S.sys, S.adm, S.parkMin, S.places]);
    if (!G || G.key !== key) {
      let z = S.ring ? Geo.tidy([Geo.ring(S.ring)]) : [], land = world.areaGeo(S.ring && !area.length ? ["nyc"] : area);
      const whole = Geo.shape(land); z = S.ring ? Geo.and(z, whole) : whole;
      if (!z.length) z = whole;
      G = { key, area: z, m2: Geo.area(z), W: world.world(z, S), cache: new Map(), steps: [] };
      G.zone = Rules.zone(S);
    }
    let z = G.area, chain = "", m2 = G.m2; const steps = []; let more = [];
    for (const q of live()) {
      const c = compiled(q, more); chain += "|" + q.id + (q.u || 0) + (q.off ? "x" : "") + (G.streets ? "s" : "");
      const old = G.steps[steps.length]; let s;
      if (old && old.chain === chain) s = old;
      else {
        let next = q.off || c.keep === "all" ? z : c.keep === "in" ? Geo.and(z, c.z) : Geo.minus(z, c.z); if (q.saw) next = Geo.minus(next, sight(q.p2 || q.p, q.saw));
        const a = next === z ? m2 : Geo.area(next);
        s = { chain, q, c, z: next, m2: a, was: m2 };
      }
      steps.push(s); z = s.z; m2 = s.m2; if (says(q)) more = [...more, q];
    }
    G.steps = steps; G.z = z; G.left = m2;
    /* a station stays possible while some part of its zone still fits every answer */
    for (const s of G.W.stations) {
      s.ok = true; const theirs = drill && s.key === drill.stn;      // a shape drawn a few feet off must not cost the hider's own station
      for (const { q, c } of steps) if (!q.off && !(theirs && q.c !== "draw") && !fits(c, s)) { s.ok = false; break; }
    }
    G.open = G.W.stations.filter(s => s.ok);
    G.lit = V.zones ? Geo.and(Geo.circles(G.open, G.zone), z) : z;
    G.litM2 = V.zones ? Geo.area(G.lit) : m2;
  }
  /* answers about transit lines count together: each one is worked out with the others (more) in mind */
  const says = q => (q.k === "line" || q.c === "not") && !q.off && (q.a === "yes" || q.a === "no"), others = id => live().filter(q => says(q) && q.id !== id);
  function compiled(q, more = []) {
    const k = q.id + "|" + (q.u || 0) + (q.k === "line" || q.c === "not" ? more.map(o => "|" + (o.line || o.key) + o.a).join("") : ""); let c = G.cache.get(k);
    if (!c || (c.none && q.k === "street")) { try { c = Rules.compile(q, G.W, S, more); } catch (e) { console.error(e); c = { z: [], keep: "all" }; } G.cache.set(k, c); }
    return c;
  }
  function fits(c, s) {
    if (c.keep === "all") return true; if (c.only) return c.only.has(s.key);
    c.memo = c.memo || new Map(); let v = c.memo.get(s.key); if (v !== undefined) return v;
    const p = c.probe = c.probe || Geo.probe(c.z);
    v = p.inside(s.x, s.y) === (c.keep === "in") || p.near(s.x, s.y, G.zone * .99); c.memo.set(s.key, v); return v;
  }
  function refresh() { compute(); draw(); dock(); if (sheetName) openSheet(sheetName, true); }

  /* ---------- the map ---------- */
  const LAND = "#f6f5f0", WATER = "#b5d9ea", INK = "#0e333d", CORAL = "#e8482b", FM = ["Map Medium"], FB = ["Map Bold"];
  const none = { type: "FeatureCollection", features: [] }, F = (geometry, properties = {}) => ({ type: "Feature", properties, geometry }), FC = features => ({ type: "FeatureCollection", features });
  const small = (a, b) => ["case", ["has", "s"], a, b], Z = (...a) => ["interpolate", ["exponential", 1.5], ["zoom"], ...a], LZ = (...a) => ["interpolate", ["linear"], ["zoom"], ...a];
  /* Satellite: the city's own air photos, laid over the drawn streets and under the lines and names. The drawn map stays below, so it shows wherever a photo hasn't loaded, or can't.
     Everything beyond the play area and the water around it is cut off (the cut layers): one flat color for the sea, close to the photographed one, and one for land that isn't in play.
     Only the version on its own address has this (window.hsSat: the address of the photos, and a line that stays inside them): the page inside Claude may not load pictures from elsewhere. */
  const SAT = window.hsSat || null, SKEY = "hide-seek-map.sat", NIGHT = "rgba(10,34,42,.88)", names = (w, c) => ({ "text-color": c || "#ffffff", "text-halo-color": NIGHT, "text-halo-width": w });
  const PHOTO = {
    "ln-fast": names(1.5), "ln-main": names(1.5), "ln-mid": names(1.5), "ln-local": names(1.5), "ln-path": names(1.5), hoods: names(1.9, ["match", ["get", "t"], 9, "#d3f0c0", "#ffffff"]), boro: names(2.4), "stn-n": names(2.1),
    out: { "fill-opacity": 0 }, dim: { "fill-opacity": .74 }, rail: { "line-color": "#dfe6e8" }, pz: { "fill-opacity": ["coalesce", ["get", "o"], .34] }
  }, CUT = ["cut", "cut-e", "cut-a", "cut-l"], SEA = ["#46565a", "#929c9e"], LAND2 = ["#2f3d40", "#858d8f"];      // [as it is, while a question is open]
  const plain = new Map(); let missed = false, asked = 0, seen = false, pale = false, cover = null, city = null;
  /* The names turn white and the rest is cut off when the first photo arrives. Without a signal that never happens, and the map stays the regular one. */
  function skin() {
    if (!SAT || !ready) return; const on = V.sat && seen; map.setLayoutProperty("sat", "visibility", V.sat ? "visible" : "none"); for (const l of CUT) map.setLayoutProperty(l, "visibility", on ? "visible" : "none"); cutOut();
    for (const id in PHOTO) for (const k in PHOTO[id]) { const at = id + k; if (!plain.has(at)) plain.set(at, map.getPaintProperty(id, k)); map.setPaintProperty(id, k, on ? PHOTO[id][k] : plain.get(at)); }
    fade();
  }
  /* while a question lies on the map the photos pale, so its colors read like they do on the drawn map */
  function fade() {
    const on = !!(view || C && !C.pin && C.q.c !== "draw"), i = on ? 1 : 0; if (!SAT || !ready || pale === on) return; pale = on;
    map.setPaintProperty("sat", "raster-brightness-min", on ? .46 : .08); map.setPaintProperty("cut", "fill-color", SEA[i]); map.setPaintProperty("cut-e", "line-color", SEA[i]); for (const l of ["cut-a", "cut-l"]) map.setPaintProperty(l, "fill-color", LAND2[i]);
  }
  /* Worked out once for each play area, and only when the photos are on. With some boroughs out of play, the water goes as far as a mile and a half from the ones in play.
     Out at sea the photos end in a ragged line, so there they fade into the flat color; along the play area itself the cut stays sharp. */
  function cutOut() {
    if (!SAT || !V.sat || !seen || !ready || G.cut) return; G.cut = 1;
    cover = cover || Geo.shape({ type: "Polygon", coordinates: [SAT.edge] }); city = city || Geo.shape(world.areaGeo(["nyc"]));
    const rest = Geo.minus(city, G.area), some = Geo.area(rest) > 2e4, slim = Geo.slim(G.area, 30), hole = some ? Geo.and(Geo.grow(slim, 2400), cover) : cover;
    set("cut", F(beyond(Geo.toGeo(hole).coordinates))); set("cute", F(Geo.edges(hole, Geo.minus(Geo.boxShape(), Geo.grow(slim, 480))))); set("cutl", some ? F(Geo.toGeo(rest)) : none);
  }
  const beyond = a => { const all = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]; return { type: "MultiPolygon", coordinates: [[all, ...a.map(p => p[0])], ...a.flatMap(p => p.slice(1)).map(h => [h])] }; };      // everything outside a shape
  function setSat(on) { V.sat = on; try { localStorage.setItem(SKEY, on ? "1" : "0"); } catch { } asked = on ? Date.now() : 0; skin(); if (on && navigator.onLine === false) noSat(); }
  const noSat = () => { missed = true; if (asked && Date.now() - asked < 2e4) { asked = 0; toast("The photos need a signal. Here’s the drawn map until then."); } };
  const retry = () => { if (missed && V.sat && ready && !document.hidden && navigator.onLine !== false) { missed = false; map.getSource("sat").setTiles([SAT.url]); } };
  if (SAT) { try { V.sat = localStorage.getItem(SKEY) === "1"; } catch { } addEventListener("online", retry); document.addEventListener("visibilitychange", retry); }
  const metres = m => ["interpolate", ["exponential", 2], ["zoom"], 8, m / 231.8, 16, m / .9055];      // a width on the ground at the city's latitude
  function style(p) {
    const src = (data, extra) => ({ type: "geojson", data, tolerance: .3, ...extra });
    const beside = Z(9, ["*", ["get", "o"], 1.15], 12, ["*", ["get", "o"], 2.6], 15, ["*", ["get", "o"], 5]);     // o: how many line widths to the side
    const streets = [];
    const road = (id, k, min, col, w, cas, cw) => {
      const f = ["in", ["get", "k"], ["literal", k]];
      if (cas) streets.unshift({ id: "st-" + id + "-c", type: "line", source: "streets", minzoom: min, filter: f, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": cas, "line-width": cw } });
      streets.push({ id: "st-" + id, type: "line", source: "streets", minzoom: min, filter: f, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": col, "line-width": w } });
    };
    road("path", [4], 14, "#c9bfa9", Z(14, .6, 17, 1.6));
    road("ramp", [5], 13, "#f7d9a8", Z(13, .8, 17, 4));
    road("local", [3], 12.6, "#ffffff", Z(12.6, .5, 15, 2.6, 17, 9), "#dcd8cc", Z(12.6, .9, 15, 3.8, 17, 11));
    road("mid", [2], 11.8, "#ffffff", Z(12, .9, 15, 4, 17, 12), "#d3cdbd", Z(12, 1.4, 15, 5.4, 17, 14));
    road("main", [1], 10.2, "#ffffff", Z(10.2, .6, 13, 2.4, 15, 5.4, 17, 15), "#c8c1ae", Z(10.2, 1, 13, 3.6, 15, 7, 17, 17));
    road("fast", [0, 6], 8, "#fbd590", Z(8, .7, 12, 2.2, 15, 5, 17, 11), "#dba955", Z(8, 1, 12, 3, 15, 6.4, 17, 13));
    const label = (id, k, min, size) => ({ id: "ln-" + id, type: "symbol", source: "streets", minzoom: min, filter: ["all", ["in", ["get", "k"], ["literal", k]], ["!=", ["get", "n"], ""]], layout: { "symbol-placement": "line", "text-field": ["get", "n"], "text-font": FM, "text-size": size, "symbol-spacing": 260, "text-padding": 4 }, paint: { "text-color": "#4d5b5c", "text-halo-color": "#ffffff", "text-halo-width": 1.6 } });
    return {
      version: 8, sources: {
        around: src(p.around), land: src(p.land), green: src(p.green), cem: src(p.cem), air: src(p.air), lake: src(p.lake), sub: src(p.sub), rail: src(p.rail), hoods: src(none), boro: src(none),
        streets: src(none, { tolerance: .2 }), out: src(none), dim: src(none), lit: src(none), rim: src(none), stn: src(none), pz: src(none), pg: src(none), pa: src(none), pp: src(none), ph: src(none), pins: src(none), trail: src(none), hz: src(none), gp: src(none),
        ...(SAT ? { cut: src(none), cute: src(none, { buffer: 512 }), cutl: src(none), sat: { type: "raster", tiles: [SAT.url], tileSize: devicePixelRatio > 1.5 ? 128 : 256, minzoom: 8, maxzoom: 20, bounds: [-74.277, 40.488, -73.69, 40.929], attribution: "Satellite view: NYC OTI" } } : {})
      },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": WATER } },
        { id: "around", type: "fill", source: "around", paint: { "fill-color": "#e9ebe4" } },
        { id: "land", type: "fill", source: "land", paint: { "fill-color": LAND } },
        { id: "cem", type: "fill", source: "cem", paint: { "fill-color": "#dde6d2" } }, { id: "air", type: "fill", source: "air", paint: { "fill-color": "#e2e4e8" } },
        { id: "green", type: "fill", source: "green", paint: { "fill-color": "#c5e3b4" } }, { id: "lake", type: "fill", source: "lake", paint: { "fill-color": WATER } },
        ...streets,
        ...(SAT ? [{ id: "sat", type: "raster", source: "sat", layout: { visibility: "none" }, paint: { "raster-fade-duration": calm ? 0 : 200, "raster-brightness-min-transition": { duration: calm ? 0 : 300 }, "raster-brightness-min": .08, "raster-contrast": .08, "raster-saturation": .16 } }] : []),      // turned on after the map is up, so slow photos never hold up the start
        { id: "rail", type: "line", source: "rail", paint: { "line-color": "#8a949b", "line-width": Z(9, .6, 15, 2), "line-dasharray": [4, 1.6] } },
        { id: "sub-c", type: "line", source: "sub", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#ffffff", "line-width": Z(9, 1.4, 12, 3.4, 15, 6.4), "line-offset": beside, "line-opacity": .8 } },
        { id: "sub", type: "line", source: "sub", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ["get", "c"], "line-width": Z(9, .9, 12, 2, 15, 4), "line-offset": beside } },
        label("fast", [0, 6], 12.5, 12), label("main", [1], 13, LZ(13, 11.5, 17, 15)), label("mid", [2], 14, LZ(14, 11.5, 17, 14)), label("local", [3], 15, LZ(15, 11.5, 17, 14)), label("path", [4], 16, 12),
        { id: "out", type: "fill", source: "out", paint: { "fill-color": "#dfe7e8", "fill-opacity": .72 } },
        ...(SAT ? [["cut", "cut", SEA], ["cut-e", "cute", SEA], ["cut-a", "around", LAND2], ["cut-l", "cutl", LAND2]].map(([id, source, c]) => id === "cut-e" ? { id, type: "line", source, layout: { visibility: "none", "line-join": "round" }, paint: { "line-color": c[0], "line-width": metres(900), "line-blur": metres(450) } } : { id, type: "fill", source, layout: { visibility: "none" }, paint: { "fill-color": c[0], "fill-antialias": id !== "cut" } }) : []),
        { id: "hoods", type: "symbol", source: "hoods", minzoom: 11.4, maxzoom: 15.5, layout: { "text-field": ["get", "n"], "text-font": FB, "text-size": LZ(11.4, 12, 15, 16), "text-max-width": 7, "text-padding": 6 }, paint: { "text-color": ["match", ["get", "t"], 9, "#3f7a3a", "#5a4a63"], "text-halo-color": "#ffffff", "text-halo-width": 1.8, "text-opacity": LZ(14.5, 1, 15.5, .5) } },
        { id: "dim", type: "fill", source: "dim", paint: { "fill-color": INK, "fill-opacity": .68, "fill-antialias": false } },
        { id: "rim", type: "line", source: "rim", paint: { "line-color": INK, "line-width": LZ(9, .5, 13, 1.4), "line-opacity": .55 } },
        { id: "pz", type: "fill", source: "pz", paint: { "fill-color": ["get", "c"], "fill-opacity": ["coalesce", ["get", "o"], .2] } },
        { id: "pa", type: "fill", source: "pa", paint: { "fill-color": ["get", "c"], "fill-opacity": ["case", ["boolean", ["feature-state", "hit"], false], .55, .22] } },
        { id: "pa-l", type: "line", source: "pa", paint: { "line-color": ["get", "c"], "line-width": ["case", ["boolean", ["feature-state", "hit"], false], 3, 1] } },
        { id: "lit", type: "line", source: "lit", layout: { "line-join": "round" }, paint: { "line-color": CORAL, "line-width": LZ(9, 1.6, 11, 2.4, 13, 3.4) } },
        { id: "boro", type: "symbol", source: "boro", maxzoom: 11.4, layout: { "text-field": ["get", "n"], "text-font": FB, "text-size": LZ(8, 13, 11, 22) }, paint: { "text-color": INK, "text-halo-color": "#ffffff", "text-halo-width": 2.2 } },
        { id: "pz-l", type: "line", source: "pz", filter: ["!", ["has", "o"]], layout: { "line-join": "round" }, paint: { "line-color": ["get", "c"], "line-width": LZ(9, small(.6, 2.5), 11, small(1.3, 2.5), 13, 2.5), "line-dasharray": [2, 1.4] } },
        { id: "hz", type: "fill", source: "hz", paint: { "fill-color": "#0b8f6c", "fill-opacity": .16 } }, { id: "hz-l", type: "line", source: "hz", paint: { "line-color": "#0b8f6c", "line-width": 2.5 } },
        { id: "trail", type: "line", source: "trail", layout: { "line-cap": "round" }, paint: { "line-color": ["get", "c"], "line-width": 3, "line-dasharray": [1, 1.8] } },
        { id: "stn-x", type: "circle", source: "stn", minzoom: 11, filter: ["!", ["get", "ok"]], paint: { "circle-radius": Z(11, 1.2, 15, 3.5), "circle-color": "#9fb3b7", "circle-opacity": .7 } },
        { id: "stn", type: "circle", source: "stn", filter: ["get", "ok"], paint: { "circle-radius": Z(9, .7, 11, 1.7, 13, 4, 15, 6.5), "circle-color": "#ffffff", "circle-stroke-color": INK, "circle-stroke-width": Z(9, .4, 11, .9, 13, 1.8, 15, 2.6) } },
        { id: "stn-n", type: "symbol", source: "stn", minzoom: 13.2, filter: ["get", "ok"], layout: { "text-field": ["get", "n"], "text-font": FB, "text-size": LZ(13, 12, 16, 15), "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": .7, "text-max-width": 8, "text-padding": 3 }, paint: { "text-color": INK, "text-halo-color": "#ffffff", "text-halo-width": 2 } },
        { id: "pg", type: "line", source: "pg", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "c"], "line-width": ["coalesce", ["get", "w"], 3], "line-opacity": ["coalesce", ["get", "o"], 1] } },
        { id: "pp", type: "circle", source: "pp", filter: ["!", ["has", "a"]], paint: { "circle-radius": Z(9, small(.8, 2.6), 11, small(1.6, 3.3), 13, 4.5, 16, 7), "circle-color": ["get", "c"], "circle-stroke-color": "#ffffff", "circle-stroke-width": Z(9, small(.3, 1.2), 12, 1.2) } },
        { id: "pp-n", type: "symbol", source: "pp", minzoom: 13.5, layout: { "text-field": ["get", "n"], "text-font": FB, "text-size": 13, "text-variable-anchor": ["top", "bottom", "left", "right"], "text-radial-offset": .9, "text-max-width": 9 }, paint: { "text-color": ["get", "c"], "text-halo-color": "#ffffff", "text-halo-width": 2.2, "text-opacity": ["case", ["boolean", ["feature-state", "hit"], false], 0, 1] } },
        { id: "ph", type: "circle", source: "ph", filter: ["!", ["has", "a"]], paint: { "circle-radius": Z(9, 7, 13, 8, 16, 9), "circle-color": ["get", "c"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 3 } },
        { id: "ph-n", type: "symbol", source: "ph", layout: { "text-field": ["get", "n"], "text-font": FB, "text-size": 14, "text-variable-anchor": ["top", "bottom", "left", "right"], "text-radial-offset": 1, "text-max-width": 9 }, paint: { "text-color": ["get", "c"], "text-halo-color": "#ffffff", "text-halo-width": 2.4 } },
        { id: "gp-a", type: "fill", source: "gp", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": ["get", "c"], "fill-opacity": .13 } },
        { id: "gp", type: "circle", source: "gp", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 7, "circle-color": ["get", "c"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.6 } },
        { id: "pins", type: "circle", source: "pins", paint: { "circle-radius": 11, "circle-color": ["get", "c"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.4, "circle-opacity": ["get", "o"] } },
        { id: "pins-n", type: "symbol", source: "pins", layout: { "text-field": ["get", "n"], "text-font": FB, "text-size": 14, "text-allow-overlap": true, "text-ignore-placement": true }, paint: { "text-color": ["get", "t"], "text-opacity": ["get", "o"] } }
      ]
    };
  }
  let map = null, ready = false, pic = null, paved = null;
  const set = (id, d) => { const s = ready && map.getSource(id); if (s) s.setData(d); };
  function draw() {
    if (!ready) return;
    if (G.drawn !== G.area) {
      const a = Geo.toGeo(G.area).coordinates; set("out", F(beyond(a))); set("rim", F({ type: "MultiLineString", coordinates: a.flat() })); G.drawn = G.area; cutOut();
      const here = l => FC(l.features.filter(f => { const p = Geo.fwd(f.geometry.coordinates[0], f.geometry.coordinates[1]); return Geo.inside(G.area, p[0], p[1]); }));
      set("hoods", here(pic.hoods)); set("boro", here(pic.boro));
    }
    const lit = C && C.edit ? G0().z : G.lit;
    if (G.shown !== lit) { const all = lit === G.area; set("dim", all ? none : F(Geo.toGeo(Geo.minus(G.area, lit)))); set("lit", all ? none : F(Geo.edges(lit, inner()))); G.shown = lit; }
    set("stn", FC(G.W.stations.map(s => F({ type: "Point", coordinates: [s.lon, s.lat] }, { n: s.n, ok: s.ok, key: s.key }))));
    const pins = [], trail = [];
    live().forEach((q, i) => {
      if (!q.p || q.c === "end" || (C && C.edit === q.id)) return; const c = COL[q.c], o = q.off ? .4 : 1, dot = (p, n) => pins.push(F({ type: "Point", coordinates: p }, { c: ON[q.c] ? UI[q.c] : c, t: ON[q.c] || "#ffffff", n, o, id: q.id }));
      if (q.p2) { trail.push(F({ type: "LineString", coordinates: [q.p, q.p2] }, { c })); dot(q.p2, String(i + 1)); } else dot(q.p, String(i + 1));
    });
    set("pins", FC(V.pins ? pins : [])); set("trail", FC(V.pins ? trail : [])); drawHider();
  }
  /* the play area drawn in by 5 m: what a cut runs through, as opposed to the shoreline */
  const inner = () => G.inner || (G.inner = Geo.grow(G.area, -5));
  /* the free part of the screen, between the top bar and the panel */
  const side = matchMedia("(min-width:760px),(min-width:600px) and (max-height:500px)");
  function hole() {
    const r = $("#map").getBoundingClientRect(), d = $("#dock").getBoundingClientRect(), wide = side.matches, t = 64 + (parseFloat(getComputedStyle($("#top")).top) || 10) - 10;
    return wide ? { left: d.right + 12, right: 12, top: t, bottom: 12, x: (d.right + 12 + r.width - 12) / 2, y: (t + r.height - 12) / 2, w: r.width, h: r.height }
      : { left: 12, right: 12, top: t, bottom: r.height - d.top + 10, x: r.width / 2, y: (t + d.top - 10) / 2, w: r.width, h: r.height };
  }
  function fit(z, max = 15, pad = 0) {
    if (!ready || !z.length) return; if (ME) { ME.cam = false; meLook(); } const b = Geo.bounds(z), p = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(q => Geo.inv(q[0], q[1])), h = hole();
    map.fitBounds([[Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1]))], [Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]], { padding: { left: h.left + 10 + pad, right: h.right + 10 + pad, top: h.top + 6 + pad, bottom: h.bottom + 8 + pad / 2 }, maxZoom: max, duration: calm ? 0 : 700 });
  }
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- the pin ----------
     While a question is open, the pin IS the middle of the map: the map's padding puts that middle in the free part of the screen.
     So nothing can pull pin and ground apart, and nothing but a finger, a tap or a search ever moves the map. */
  let spot = null, finger = 0, late = false;
  const flat = { top: 0, bottom: 0, left: 0, right: 0 };
  const room = p => { const r = $("#map").getBoundingClientRect(); return { left: Math.max(0, 2 * p.x - r.width), right: Math.max(0, r.width - 2 * p.x), top: Math.max(0, 2 * p.y - r.height), bottom: Math.max(0, r.height - 2 * p.y) }; };
  const resting = () => !finger && !map.isMoving();
  function go(lon, lat, zoom, fast) {
    const h = hole(), now = calm || fast, z = zoom ?? map.getZoom(), o = { center: [lon, lat], zoom: z, duration: now ? 0 : 500 };
    if (spot) { o.padding = room(spot); C.goal = now ? null : [lon, lat, z]; } else o.offset = [h.x - h.w / 2, h.y - h.h / 2];
    map.easeTo(o);
  }
  /* zooming with two fingers turns around the pin while there is one */
  function zoomRound(pin) { const o = pin ? { around: "center" } : undefined; map.touchZoomRotate.enable(o); map.scrollZoom.disable(); map.scrollZoom.enable(o); }
  function dropPin(at, zoom = 12, exact) {
    const h = hole(); spot = { x: h.x, y: h.y }; zoomRound(true);
    map.jumpTo({ center: at || map.unproject([h.x, h.y]), zoom: at ? exact ? zoom : Math.max(map.getZoom(), zoom) : map.getZoom(), padding: room(spot) });
    const e = $("#cross"); e.style.color = PINS[C.q.c] || COL[C.q.c]; e.classList.toggle("hollow", C.pin === "from"); $("#cross-t").textContent = C.th ? C.pin === "from" ? "Start" : "End" : ""; e.hidden = false; follow();
  }
  function liftPin() {
    if (spot) { spot = null; const r = $("#map").getBoundingClientRect(); map.jumpTo({ center: map.unproject([r.width / 2, r.height / 2]), padding: flat }); zoomRound(false); }
    $("#cross").hidden = true; late = false;
  }
  /* The panel or the window changed size. The pin stays where it is unless the panel now crowds it, and never moves under a finger. */
  function seat(force) {
    if (!C || !spot) return; const h = hole();
    if (!force && spot.y > h.top + 54 && spot.y < h.h - h.bottom - 20 && spot.x > h.left + 24 && spot.x < h.w - h.right - 24) return;
    if (!resting() && !C.goal) { late = true; return; }
    const t = C.goal || [...C.at, map.getZoom()]; spot = { x: h.x, y: h.y }; map.easeTo({ center: [t[0], t[1]], zoom: t[2], padding: room(spot), duration: calm ? 0 : 250 });
  }
  /* zoom so the whole radar circle fits the free part of the screen */
  function zoomRing(p = C.goal || C.at) {
    if (!spot) return; const h = hole(), px = Math.min(h.w - h.left - h.right, h.h - h.top - h.bottom) / 2 - 4; spot = { x: h.x, y: h.y };
    go(p[0], p[1], Math.max(map.getMinZoom(), Math.min(C.q.k === "circle" ? 17 : 15, Math.log2(40075016.7 * Math.cos(p[1] * Math.PI / 180) * px / 512 / (C.q.r * MI)))));
  }

  /* ---------- where this phone is ----------
     Only on a site that may ask for it (hsGPS).
     Seekers: live. A blue dot moves with the phone the whole time the map is open. While a question is open its pin starts on the dot and moves with it, until somebody moves the pin by hand.
     The hider: only while they set their spot. The pin starts on the dot, "Hide here" keeps it, and the phone stops looking. Nothing but the hider moves a spot that is set.
     No signal, or not allowed: the pin stays where it always started, to be dragged. The location itself is never stored or sent, only the pin that is set or logged. */
  const ME = window.hsGPS && navigator.geolocation ? { auto: true, known: false, watch: null, at: null, off: false, told: true, cam: false, old: false } : null, GPS = "hide-seek-map.gps";
  const keepMe = v => { try { localStorage.setItem(GPS, v); } catch { } };
  if (ME) {
    try { const v = localStorage.getItem(GPS); ME.auto = v !== "0"; ME.known = v === "1"; } catch { }
    document.addEventListener("visibilitychange", () => { if (!document.hidden && ME.watch !== null) { deaf(); listen(); } });      // phones let go of it in a pocket
  }
  const mayMe = () => !drill && (!H.on || !!(C && C.pin === "spot"));
  const meBtn = () => ME && mayMe() ? `<button class="ic me" id="c-me" data-do="me" aria-label="Put the pin at my location">${icon("gps")}</button>` : "";
  function meLook() {
    if (!ME) return; const look = (e, on) => { if (e) { e.setAttribute("aria-pressed", on && !!ME.at); e.classList.toggle("busy", on && !ME.at); } }; look($("#c-me"), !!(C && C.me)); look($("#loc"), ME.cam);
    const a = mayMe() && ME.watch !== null && ME.at, o = { c: ME.old ? "#7b8c90" : "#1a73e8" };
    set("gp", !a ? none : FC([...(a.acc > 15 ? [F(Geo.toGeo(Geo.circle(...Geo.fwd(a.lon, a.lat), Math.min(a.acc, 5000), 90)), o)] : []), F({ type: "Point", coordinates: [a.lon, a.lat] }, o)]));
  }
  const ASK = { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 };
  function listen() { if (ME.watch === null) ME.watch = navigator.geolocation.watchPosition(found, lost, ASK); }
  function deaf() { if (ME.watch !== null) navigator.geolocation.clearWatch(ME.watch); ME.watch = null; }
  /* once the phone has said yes, the dot is there from the moment the map opens */
  function meStart() { if (!ME) return; if (!drill && !H.on && ME.auto && ME.known && !ME.off) listen(); else if (!(C && C.me) && !ME.cam) deaf(); meLook(); }
  const fresh1 = () => ME.at && Date.now() - ME.at.t < 30000;
  function seekMe() { ME.told = false; listen(); if (!fresh1()) navigator.geolocation.getCurrentPosition(found, lost, ASK); }
  function followMe(near) { if (!ME || !C || !mayMe()) return; C.me = true; C.shown = !!near; seekMe(); if (fresh1()) toMe(); meLook(); }
  function byHand() { if (ME) ME.cam = false; if (C) C.me = C.due = false; meLook(); }
  function found(p) {
    if (!mayMe()) return; const age = Date.now() - p.timestamp; if (age > 120000 && age < 864e5) return;       // a leftover from before the tunnel
    ME.at = { lon: +p.coords.longitude.toFixed(6), lat: +p.coords.latitude.toFixed(6), acc: p.coords.accuracy, t: Date.now() }; ME.off = ME.old = false; if (!ME.known) { ME.known = true; if (ME.auto) keepMe("1"); }
    if (C ? C.me : ME.cam) toMe(); meLook();
  }
  function lost(e) {
    if (e.code === 1) { ME.off = true; ME.at = null; deaf(); byHand(); } else ME.old = !fresh1();
    if (!ME.told && !fresh1()) { ME.told = true; toast((e.code === 1 ? "Location is off for this map." : "Can’t find you right now.") + (C ? " Drag the map to put the pin where you are." : "")); }
    meLook();
  }
  /* the pin, or the map at rest, goes to the dot */
  function toMe() {
    const a = ME.at, [[w, s], [e, n]] = NYC.limit, p = [a.lon, a.lat]; if (C && !spot) return;
    if (a.lon < w || a.lon > e || a.lat < s || a.lat > n) { byHand(); toast(C ? "You’re outside the map. Drag it to put the pin by hand." : "You’re outside the map."); return; }
    if (!resting()) { if (C) C.due = true; return; } if (C) C.due = false;
    if (C ? !C.shown : ME.cam === "new") {
      if (C) C.shown = true; else ME.cam = true;
      if (C && C.q.c === "radar") zoomRing(p); else go(p[0], p[1], Math.max(map.getZoom(), C && C.pin ? 14.8 : 14)); const me = C;
      /* the first few seconds are often rough, so it gets those before a word is said */
      setTimeout(() => { if (C === me && (C ? C.me : ME.cam) && ME.at && ME.at.acc > (C && C.pin ? 60 : 300)) toast(`Your location is only good to about ${Rules.dist(ME.at.acc)}.` + (C ? " Check the pin." : "")); }, 4000);
    } else { const o = C ? C.at : (h => { const c = map.unproject([h.x, h.y]); return [c.lng, c.lat]; })(hole()); if (Hide.far(o, p) > 3) { quiet = true; go(p[0], p[1]); } }
    if (C && C.q.c === "draw") byHand();       // drawing takes the spot once, then the finger leads
  }
  let quiet = false;

  /* ---------- putting a question on the map ---------- */
  let C = null, timer = 0;
  function compose(c, k, r, edit) {
    closeSheet(); toast(""); const it = Rules.item(c, k, r), now = Date.now();
    const q = edit ? clone(edit) : { id: now.toString(36) + Math.random().toString(36).slice(2, 6), c, k, r: r || undefined, t: now };
    if (ME) ME.cam = false; C = { q, it, edit: edit && edit.id, step: c === "thermo" ? (edit ? 2 : 1) : 0, nopin: k === "line" };
    if (c === "radar" && !q.r) { q.r = 2; C.free = true; }
    if (k === "line" && !q.line) q.line = null;
    if (drill) { q.p = C.at = [...drill.at]; if (c === "thermo") C.step = 2; else C.nopin = true; }      // in practice every question is asked from where you stand
    document.body.classList.add("placing"); if (C.edit) draw(); panel(); if (ready) place();
  }
  /* start from the pin being edited, or where the seekers last were, or the nearest station to the middle of the screen */
  function place() {
    if (!C) return; if (C.pin) { placePin(); return; } const { q } = C;
    if (C.nopin) { dots(); follow(); if (q.line) frame(); settle(0); return; }
    let at = C.edit ? q.p2 || q.p : drill ? drill.at : null;
    if (!at && map.getZoom() < 12) {
      const l = live().filter(q => q.p).pop(), h = hole(), m = map.unproject([h.x, h.y]), [x, y] = Geo.fwd(m.lng, m.lat);
      at = l ? l.p2 || l.p : Geo.inside(G.area, x, y) ? [m.lng, m.lat] : (n => n < 0 ? null : [G.W.stations[n].lon, G.W.stations[n].lat])(Geo.nearest(G.W.stations, x, y).i);
    }
    dots(); dropPin(at && [+at[0], +at[1]]); if (q.c === "radar" || drill) zoomRing(); settle(0); if (ME && ME.auto && !ME.off && !C.edit) followMe();
  }
  function endCompose() {
    C = null; run++; clearTimeout(timer); clearTimeout(tellT); document.body.classList.remove("placing", "stale"); liftPin(); meStart();
    for (const s of ["pz", "pg", "pa", "pp", "ph"]) set(s, none); for (const e of document.querySelectorAll("#ov path")) e.setAttribute("d", "");
  }

  function panel() { fade();
    if (C.pin) { pinPanel($("#dock")); if (ready && spot) { seat(); follow(); } return; }
    const { q, it } = C, cat = q.c === "draw" ? { n: C.bound ? "Play area" : "Mark by hand" } : Rules.cat(q.c), dk = $("#dock"); let h = "";
    const head = (t, sub) => `<header class="ch" style="${hue(q.c)}"><div><b>${esc(t)}</b><p>${esc(sub)}</p></div><button class="ic" data-do="cancel" aria-label="Cancel">${icon("x")}</button></header>`;
    const find = C.nopin ? "" : `<div class="find"><button class="fld" data-do="finder">${icon("find")}Find a station, place or corner</button>${meBtn()}</div>`;
    C.fin = null; const two = (y, n) => drill ? odds(y, n) + askBtn(q) : `<div class="ans"><button data-do="answer" data-v="yes" style="${hue(q.c)}"><b>${y}</b><small id="c-y">&nbsp;</small></button><button data-do="answer" data-v="no"><b>${n}</b><small id="c-n">&nbsp;</small></button></div>`;
    const info = t => `<p id="c-info" class="info">${t || "&nbsp;"}</p>`;
    if (q.c === "draw") {
      const n = C.ring.length, round = q.k === "circle", wait = !round && n < 3 ? "disabled" : "", side = (v, t) => `<button data-do="answer" data-v="${v}" ${wait} style="${hue("draw")}"><b>${t}</b><small id="c-${v[0]}">&nbsp;</small></button>`;
      h = head(cat.n, round ? "Put the pin in the middle and pick how far out to go." : n < 3 ? "Drag the map and drop a corner at each turn." : "Add more corners, or finish.") + find;
      if (!C.bound && !C.edit) h += chips("shape", [["draw", "Corners"], ["circle", "Circle"]], q.k);
      h += round ? chips("reach", [...REACH.map(r => [r, Rules.span(r)]), ["x", "Choose"]], C.free ? "x" : q.r) + (C.free ? `<label class="num">Radius <input id="c-r" type="number" inputmode="decimal" min="0.01" max="50" step="0.05" value="${+q.r.toFixed(2)}"> miles</label>` : "")
        : `<div class="row"><button data-do="corner">Add corner${n ? " " + (n + 1) : ""}</button><button class="lite" data-do="uncorner" ${n ? "" : "disabled"}>Take back</button></div>`;
      h += C.bound ? `<button class="cta" data-do="bound" ${wait}>Play inside this boundary</button>` : `<div class="ans">${side("no", "Rule out inside")}${side("yes", "Keep only inside")}</div>`;
    } else {
      h = head(cat.n + (it && q.c !== "radar" && q.c !== "thermo" ? ": " + it.n.toLowerCase().replace(/^(1st|2nd)/, "$1") : ""), Rules.text(q, it));
      if (q.c === "radar") h += find + chips("radius", Rules.ITEMS.radar[0][1].map(i => [i.r || "x", i.n]), Rules.item("radar", "r", q.r)?.r ? q.r : "x") + (Rules.item("radar", "r", q.r)?.r && !C.free ? "" : `<label class="num">Distance <input id="c-r" type="number" inputmode="decimal" min="0.05" max="500" step="0.05" value="${q.r}"> miles</label>`) + (drill ? two("Hit", "Miss") : two("Yes, within", "No, farther"));
      else if (q.c === "thermo") {
        h += find + chips("travel", Rules.ITEMS.thermo[0][1].filter(i => i.z.includes(S.size)).map(i => [i.r, i.n]), q.r);
        h += C.step === 1 ? info("Put the pin where you started.") + `<button class="cta" data-do="start">Start is here</button>` : info() + two("Hotter", "Colder").replace(/data-do/g, "disabled data-do") + (drill ? "" : `<button class="link" data-do="restart">Move the start</button>`);
      } else if (q.c === "tent") h += find + info() + `<div id="c-list" class="plist"></div>` + (drill ? askBtn(q) : "");
      else {
        if (q.k === "line") { dk.innerHTML = h + linePanel(q); dk.className = "compose"; if (ready) { dots(); follow(); } return; }
        h += find;
        if (q.k === "coast") h += chips("coast", [["", "Rulebook coast"], ["1", "Any shoreline"]], q.shore ? "1" : "");
        h += info();
        if (q.k === "alt" && !drill) h += `<label class="num">Your altitude <input id="c-alt" type="number" inputmode="numeric" step="1" value=""> feet</label>`;
        const cc = Rules.cat(q.c); if (drill) h += two(cc.yes.replace(/,.*/, ""), cc.no.replace(/,.*/, "")); else h += `<div id="c-ans">${two(cc.yes, cc.no)}<button class="cta" data-do="answer" data-v="null">Log it as “null”</button></div>`;
        if (it && it.poi && !drill) h += `<button class="link" data-do="places" data-v="${it.k}">${G.W.sites(it.k, q.c === "measure").length} ${Rules.PLURAL[it.k]} counted. Edit</button>`;
      }
    }
    dk.innerHTML = h; dk.className = "compose" + (drill && C.nopin ? " still" : ""); C.said = null;
    meLook(); if (ready && (spot || C.nopin)) { dots(); seat(); follow(); }
  }
  /* Transit line: first which one, then what each answer does. The key uses the colors on the map. */
  const picker = (on, l = G.W.lines) => `<div class="bul">${l.map(l => bullet(l, true, l === on)).join("")}</div>`;
  function sides(q) { const more = others(q.id), at = a => G.W.stations.filter(s => [...more, { line: q.line, a }].every(o => Rules.stands(s, o))); return [at("yes"), at("no")]; }
  const frame = () => fit(Geo.circles(sides(C.q)[0], G.zone));
  function linePanel(q) {
    if (!q.line && drill) { const l = linesHere(); return l.length ? `<b>Which line are you riding?</b>` + picker(null, l) : `<p>You can ask this at any station. There’s none within ${Rules.miles(G.zone / MI)} of you.</p>`; }
    if (!q.line) return `<b>Which line are you riding?</b>` + picker();
    const [on, off] = sides(q), all = G.W.stations.filter(s => Rules.onLine(s, q.line)).length, R = 2 * G.zone, both = on.some(a => off.some(b => Math.hypot(a.x - b.x, a.y - b.y) < R)), far = Rules.miles(G.zone / MI), btn = (v, t, d) => `<button data-do="answer" data-v="${v}" style="${hue("match")}"><b>${t}</b><small>${d}</small><small id="c-${v[0]}">&nbsp;</small></button>`, re = `<button class="link" data-do="reline">Change the line</button>`;
    if (!on.length) return `<div class="key"><p><span>No ${bullet(q.line)}stop fits the other answers</span></p></div>` + (drill ? re : `<div class="ans">${btn("yes", "Yes, it does", "Can’t be")}${btn("no", "No, it doesn’t", "Changes nothing")}</div>` + re);
    return `<div class="key" style="--c:${COL.match}"><p><i${both ? "" : ` class="d"`}></i><span>${far} around every ${bullet(q.line)}stop${on.length < all ? " that still fits" : ""}</span></p>${both ? `<p><i class="d"></i><span>Where no other station is that close</span></p>` : ""}</div>` + (drill ? odds("Yes", "No", "Only the blue stays", `The ${both ? "dark " : ""}blue goes`) + askBtn(q) + (linesHere().length > 1 ? re : "") : `<div class="ans">${btn("yes", "Yes, it does", "Only the blue stays")}${btn("no", "No, it doesn’t", `The ${both ? "dark " : ""}blue goes`)}</div>` + re);
  }
  const chips = (act, l, on) => `<div class="chips" role="group">${l.map(([v, n]) => `<button data-do="${act}" data-v="${v}" aria-pressed="${String(v) === String(on)}">${esc(n)}</button>`).join("")}</div>`;
  const dark = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 > 150; };
  function bullet(l, btn, on) { const c = (G.W.colour && G.W.colour[l]) || "#51666b", t = (btn ? l : l = l.replace(/^S .*/, "S")).length < 3, st = `background:${c};color:${dark(c) ? "#111" : "#fff"}`; return btn ? `<button class="b${t ? "" : " w"}" style="${st}" data-do="line" data-v="${esc(l)}" aria-pressed="${on}">${esc(l)}</button>` : `<i class="b${t ? "" : " w"}" style="${st}">${esc(l)}</i>`; }

  /* What a question is about (its museums, its parks, its border...) goes on the map once, when the panel opens or a choice in it changes. */
  const EDGE = ["coast", "water", "hsr", "state", "county"];
  function dots() {
    if (C.pin) { C.l = []; C.hit = C.comp = -1; C.own = new Set(); for (const s of ["pp", "pa", "pg", "ph"]) set(s, none); return; }
    const { q, it } = C, col = COL[q.c], dot = (p, n) => F({ type: "Point", coordinates: p }, { c: col, n }); let l = [], g = [], a = [], h = none;
    if (q.k === "circle") l = []; else if (q.c === "draw") l = C.ring.map(p => ({ lon: p[0], lat: p[1], n: "" }));
    else if (q.c === "tent") l = q.k === "metro" ? [] : G.W.sites(q.k);
    else if (q.c === "match" || q.c === "measure") {
      l = it.poi ? G.W.sites(q.k, q.c === "measure") : q.k === "rail" ? G.W.rail : q.k === "name" ? G.W.stations : q.k === "line" && q.line ? sides(q)[0] : [];
      if (EDGE.includes(q.k)) g = G.W.edge(q.k === "coast" && q.shore ? "shore" : q.k).map(l => F({ type: "LineString", coordinates: l.p.map(p => Geo.inv(p[0], p[1])) }, { c: col, w: 2.5, o: .75 }));
      if (q.k === "park") a = l.map((p, i) => ({ ...F({ type: "MultiPolygon", coordinates: p.g }, { c: col }), id: i }));
    } else if (q.c === "thermo" && C.step === 2) {
      const [x, y] = Geo.fwd(q.p[0], q.p[1]), r = Geo.toGeo(Geo.circle(x, y, q.r * MI, 120)).coordinates; h = drill ? none : dot(q.p, "Start"); g = [F({ type: "MultiLineString", coordinates: r.flat() }, { c: col, w: 2, o: .4 })];
    }
    const own = new Set(q.k === "rail" || q.k === "name" || q.k === "line" ? G.W.stations : []); C.l = l; C.hit = -1; C.comp = -1; C.own = own;
    if (ready) for (const source of ["pp", "pa"]) map.removeFeatureState({ source });
    set("pp", FC(l.map((s, i) => ({ ...F({ type: "Point", coordinates: [s.lon, s.lat] }, { c: col, n: own.has(s) ? "" : s.n, ...(a.length && { a: 1 }), ...(q.k === "line" && { s: 1 }) }), id: i })))); set("pa", FC(a)); set("pg", FC(g)); set("ph", h);
  }
  /* runs in step with every movement of the map */
  let told = 0, tellT = 0;
  function follow() {
    if (!C || !ready) return; const { q } = C;
    if (spot) {
      const c = map.getCenter(), p = map.project(c), t = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`, e = $("#cross"); if (e.style.transform !== t) e.style.transform = t;
      C.at = [+c.lng.toFixed(6), +c.lat.toFixed(6)]; if (q.c === "thermo" && C.step === 2) q.p2 = C.at; else if (q.k !== "draw") q.p = C.at;
      if (q.k === "alt" && !C.typed) q.alt = undefined;
    }
    if (q.k === "circle") { const [x, y] = Geo.fwd(q.p[0], q.p[1]); C.look = { x, y }; } else if (C.pin) aim(); else if (q.c !== "draw") C.look = Rules.look(q, G.W, S); C.n = (C.n || 0) + 1;
    ink(); clearTimeout(tellT); const w = 90 - (performance.now() - told); if (w <= 0) tell(); else tellT = setTimeout(tell, w);
  }
  /* the line from the pin, and the radar circle, on a sheet of glass over the map */
  function ink() {
    const { q, look: L } = C, P = p => { const o = map.project(p); return o.x.toFixed(1) + " " + o.y.toFixed(1); }; let line = "", area = "";
    if (C.pin === "spot") { if (C.mine) { const m = C.mine.s; area = "M" + Geo.circle(m.x, m.y, G.zone, 120)[0].map(p => P(Geo.inv(p.X / Geo.SC, p.Y / Geo.SC))).join("L") + "Z"; line = "M" + P(C.at) + "L" + P([m.lon, m.lat]); } }
    else if (drill && C.pin) { area = "M" + sight(C.at)[0].map(p => P(Geo.inv(p.X / Geo.SC, p.Y / Geo.SC))).join("L") + "Z"; if (C.pin === "move") line = "M" + P(drill.at) + "L" + P(C.at); }
    else if (C.pin) { const o = otherEnd(), e = $("#cross"), f = o && flags[C.pin === "from" ? "them" : "from"]; if (o) line = "M" + P(o) + "L" + P(C.at); if (f) C.pin === "from" ? apart(C.at, o, e, f.getElement()) : apart(o, C.at, f.getElement(), e); else e.classList.remove("lf"); }
    else if (q.c === "radar" || q.k === "circle") area = "M" + Geo.circle(L.x, L.y, q.r * MI, 120)[0].map(p => P(Geo.inv(p.X / Geo.SC, p.Y / Geo.SC))).join("L") + "Z";
    else if (q.c === "draw") { const r = [...C.ring, C.at]; if (r.length > 1) area = "M" + r.map(P).join("L") + (r.length > 2 ? "Z" : ""); }
    else if (q.c === "thermo") { if (q.p2) line = "M" + P(q.p) + "L" + P(q.p2); }
    else if (L.to && !L.none && L.d) line = "M" + P(q.p) + "L" + P(L.to.lon === undefined ? Geo.inv(L.to.x, L.to.y) : [L.to.lon, L.to.lat]);
    const e = $("#ov"); if (e.dataset.c !== q.c) { e.dataset.c = q.c; e.style.color = COL[q.c]; }
    for (const i of ["#ov-b", "#ov-a"]) $(i).setAttribute("d", area); for (const i of ["#ov-h", "#ov-l"]) $(i).setAttribute("d", line);
  }
  /* the words, a few times a second. Only text and dimming change here, never the height of the panel. */
  function tell() {
    clearTimeout(tellT); told = performance.now(); if (!C || !ready || C.q.c === "draw") return; if (C.pin) { tellPin(); return; }
    const { q, it, look: L } = C; let info = "", hit = -1;
    if (q.c === "thermo") {
      if (C.step === 2 && q.p2) {
        const [x, y] = Geo.fwd(q.p2[0], q.p2[1]), d = Math.hypot(x - L.x, y - L.y), far = d >= q.r * MI * .995;
        if (drill) info = !inPlay(q.p2) ? "That’s outside the play area." : far ? `That’s ${Rules.dist(d)}, enough for ${Rules.miles(q.r)}.` : `Drag the map to where you’ll go. ${Rules.dist(d)} so far, ${Rules.miles(q.r)} needed.`; else info = far ? `You’ve gone ${Rules.dist(d)}, enough for ${Rules.miles(q.r)}.` : `Now put it where you are. ${Rules.dist(d)} so far, ${Rules.miles(q.r)} needed.`;
        for (const b of document.querySelectorAll("#dock .ans button")) if (b.disabled === far) b.disabled = !far;
      }
    } else if (q.c === "tent") info = q.k === "metro" ? (L.list.length ? "Which line is the hider closest to?" : "No metro lines within reach of this pin.") : !L.list.length ? `No ${Rules.PLURAL[q.k]} within ${Rules.miles(q.r)} of ${drill ? "you" : "this pin"}.` : `${L.list.length} within ${Rules.miles(q.r)}` + (drill ? " of you" : ". Tap the one they name.");
    else if (q.c !== "radar") {
      if (it.poi || q.k === "rail" || q.k === "name") {
        if (L.none) info = `No ${it.poi ? Rules.PLURAL[q.k] : "stations"} in this play area, so the hider answers “null”.`;
        else {
          hit = L.i; const one = it.poi && q.c === "match" && C.l.length === 1;
          info = q.k === "park" && !L.d ? (q.c === "match" ? `You’re in ${L.at.n}.` : `You’re in ${L.at.n}, so “closer” leaves only parks.`) : q.k === "name" ? `${L.at.n}, ${Rules.dist(L.d)} away: ${L.len} characters with spaces and hyphens.` : q.c === "measure" ? `You’re ${Rules.dist(L.d)} from ${L.at.n}.` : one ? `${L.at.n}, ${Rules.dist(L.d)} away. It’s the only one, so this can’t split the map.` : `Your nearest, ${Rules.dist(L.d)} away: ${L.at.n}`;
        }
      } else if (it.adm || q.k === "land") info = L.none ? "Nothing to compare here." : `You’re ${q.k === "land" ? "on" : "in"} ${L.div.n}` + (L.many < 2 ? ", like the whole play area, so this can’t split the map." : ".");
      else if (q.k === "street") {
        info = L.none ? (L.wait ? "Loading street names…" : "No street near this pin.") : `Your nearest: ${L.at.n}`;
        if (!L.none && L.comp !== C.comp) { C.comp = L.comp; set("pg", F({ type: "MultiLineString", coordinates: G.W.streetLines(L.comp) }, { c: COL[q.c], w: 5, o: .7 })); }
      } else if (q.k === "alt") { info = drill ? `You’re ${Rules.feet(L.alt)} ft up.` : "Use your phone’s compass reading if it differs."; const e = $("#c-alt"); if (e && document.activeElement !== e && !C.typed) e.value = Rules.feet(L.alt); }
      else if (L.none) info = "None in this play area, so the hider answers “null”.";
      else {
        const edge = i => ({ state: "the nearest state line", county: "the nearest county line", city: "the city line", borough: "the nearest borough line", district: "the nearest community district line", hood: "the nearest neighborhood line" }[S.adm[i]]);
        info = `You’re ${Rules.dist(L.d)} from ${q.k === "coast" && q.shore ? "the shoreline" : { coast: "the coast", water: "the nearest named water", hsr: "the Northeast Corridor", intl: "the Canadian border, across Lake Ontario", state: edge(0), county: edge(1) }[q.k]}.`;
      }
      const a = $("#c-ans"); if (a) a.classList.toggle("nul", !!L.none && !L.wait);
    }
    if (hit !== C.hit && q.c !== "thermo") {
      const s = C.l[hit]; for (const source of ["pp", "pa"]) { if (C.hit >= 0) map.removeFeatureState({ source, id: C.hit }); if (s) map.setFeatureState({ source, id: hit }, { hit: true }); } C.hit = hit;
      set("ph", s ? F({ type: "Point", coordinates: [s.lon, s.lat] }, { n: C.own.has(s) ? "" : s.n, c: COL[q.c], ...(s.g && { a: 1 }) }) : none);
    }
    const e = $("#c-info"); if (e && info && C.said !== info) e.textContent = C.said = info;
    const b = drill && $("#c-ask"); if (b) b.disabled = !askable();
  }
  /* Once the map has rested a moment: the outline, and what each answer would leave. Done in short steps, and dropped the moment a finger comes down. */
  let run = 0; const breath = () => new Promise(r => setTimeout(r, 0));
  /* the heavier the question, the longer it waits, so it stays clear of one swipe following another */
  function settle(ms = Math.min(500, Math.max(180, 1.5 * (C && C.cost || 0)))) { clearTimeout(timer); timer = setTimeout(work, ms); }
  async function work() {
    if (!C || !ready || C.bound || !resting()) return;     // the end of the movement calls again
    follow(); tell(); if (C.pin) { document.body.classList.remove("stale"); return; }
    const fixed = drill && C.nopin && [C.q.r, C.q.line, C.q.shore].join(); if (fixed && C.fin === fixed) return;      // nothing about it has changed, only the map was moved
    const me = C, n = ++run, at = C.n, { look: L = {} } = C, q = C.q.k === "draw" ? { ...C.q, ring: C.ring } : C.q, gone = () => C !== me || n !== run || me.n !== at || finger > 0, t0 = performance.now(), done = () => { me.cost = performance.now() - t0; me.fin = fixed; document.body.classList.remove("stale"); };
    const show = z => set("pz", z && z.length ? F(Geo.toGeo(z), { c: COL[q.c] }) : none), pct = (m, b) => "keeps " + pc(b.m2 ? m / b.m2 * 100 : 0) + "%";
    if (L.none || (q.c === "thermo" && (C.step === 1 || !q.p2 || drill && Hide.far(q.p, q.p2) < 5)) || (q.k === "line" && !q.line) || (q.k === "draw" && q.ring.length < 3)) { show(null); return done(); }
    try {
      await breath(); if (gone()) return; const base = G0();
      if (q.c === "tent") { tentList(base, show, m => pct(m, base)); done(); if (fixed) stand(Geo.circle(L.x, L.y, q.r * MI)); return; }
      if (q.k === "line") {
        const more = others(q.id), left = c => Geo.area(c.keep === "in" ? Geo.and(base.z, c.z) : Geo.minus(base.z, c.z)), w = m => { const v = base.m2 ? m / base.m2 * 100 : 0; return "keeps " + pc(v > 99.995 ? 100 : v) + "%"; };
        const yes = Rules.compile({ ...q, a: "yes" }, G.W, S, more); await breath(); if (gone()) return; const no = Rules.compile({ ...q, a: "no" }, G.W, S, more); await breath(); if (gone()) return;
        const blue = Geo.and(yes.z, G.area), dark = no.keep === "in" ? Geo.minus(blue, no.z) : Geo.and(blue, no.z); await breath(); if (gone()) return;
        set("pz", FC([F(Geo.toGeo(blue), { c: COL.match, s: 1 }), ...(dark.length ? [F(Geo.toGeo(dark), { c: COL.match, o: .45 })] : [])])); await breath(); if (gone()) return;
        const y = left(yes), x = left(no), a = $("#c-y"), b = $("#c-n"); if (a) { a.textContent = w(y); b.textContent = w(x); a.parentNode.classList.toggle("nil", y < 1); b.parentNode.classList.toggle("nil", x < 1); tilt(y, x); } return done();
      }
      const c = Rules.compile({ ...q, a: "yes" }, G.W, S); await breath(); if (gone()) return;
      const kept = Geo.and(base.z, c.z), y = Geo.area(kept); await breath(); if (gone()) return;
      const x = Math.max(0, base.m2 - y);
      me.done = { k: JSON.stringify([q.p, q.p2, q.r, q.alt, q.shore]), c };
      if (q.c !== "radar" && q.c !== "draw") show(Geo.and(c.z, G.area));
      const a = $("#c-y"), b = $("#c-n"); if (a) { a.textContent = pct(y, base); b.textContent = pct(x, base); tilt(y, x); }
      document.querySelectorAll("#dock .ans button").forEach(e => e.classList.toggle("nil", (e.dataset.v === "no" ? x : y) < 1)); done(); if (fixed) stand(kept);
    } catch (e) { console.error(e); }
  }
  /* what is left before the question being edited */
  function G0() { if (!C || !C.edit) return { z: G.z, m2: G.left }; if (C.base) return C.base; let z = G.area, more = []; for (const q of live()) if (q.id !== C.edit && !q.off) { const c = compiled(q, more); z = c.keep === "in" ? Geo.and(z, c.z) : c.keep === "out" ? Geo.minus(z, c.z) : z; if (says(q)) more = [...more, q]; } return C.base = { z, m2: Geo.area(z) }; }
  function tentList(base, show, pct) {
    const { q, look: L } = C, box = $("#c-list"), row = drill ? "div data-v" : `button data-do="answer" data-v`; if (!box) return;
    const ring = Geo.circle(L.x, L.y, q.r * MI, 240), z = Geo.and(base.z, ring); show(Geo.and(ring, G.area));
    const sites = L.list.map(o => o.s), rows = L.list.slice(0, 60).map(({ s, d }, i) => {
      const own = q.k === "metro" ? G.W.metro().ground(s.g) : [Geo.cell(sites, i)], m = Geo.area(Geo.and(z, own));
      return `<${row}="${esc(s.key || s.id)}" class="${m < 1 ? "nil" : ""}"><span>${q.k === "metro" ? s.routes.map(r => bullet(r)).join("") : esc(s.n)}</span><em>${Rules.dist(d)}</em><small>${pct(m)}</small></${row.slice(0, row.indexOf(" "))}>`;
    });
    const no = `<${row}="none"><span><b>Not within ${Rules.miles(q.r)}</b></span><em></em><small>${pct(base.m2 - Geo.area(z))}</small></${row.slice(0, row.indexOf(" "))}>`; box.innerHTML = drill ? no + rows.join("") : rows.join("") + no;
  }
  /* a tap on a button while the map still glides to a place found by search or tap: take that place */
  function land() { if (C.goal) { const g = C.goal; go(g[0], g[1], g[2], true); follow(); } }
  function answer(a) {
    land(); const q = C.q, was = G.left, edit = C.edit, d = C.done; if (q.k === "draw") { q.ring = C.ring; q.p = undefined; }
    if (q.k === "alt") q.alt = C.look.alt; if (q.k === "line" && !q.line) return;
    q.a = a; q.u = Date.now();
    if (d && (a === "yes" || a === "no") && q.k !== "line" && q.k !== "draw" && d.k === JSON.stringify([q.p, q.p2, q.r, q.alt, q.shore])) G.cache.set(q.id + "|" + q.u, { ...d.c, keep: a === "yes" ? "in" : "out" });
    endCompose(); act(s => { const i = s.qs.findIndex(x => x.id === q.id); if (i < 0) s.qs.push(q); else s.qs[i] = q; });
    const cut = was ? (was - G.left) / was * 100 : 0;
    if (!firm) toast(G.left < 1 ? "" : edit ? "Changed" : a === "null" ? "Logged as null" : cut < .05 ? "Logged. The map didn’t change." : `That cut ${pc(cut)}% of what was left`, true);
    if (G.left > 1 && !(q.k === "line" && a === "no")) fit(G.lit);      // after a No the map stays on the line, to show what went
  }

  /* ---------- the panel at rest ---------- */
  const areaName = () => { const l = S.area; return S.ring ? "Your boundary" : l.includes("nyc") ? nameOf("nyc") : l.length > 1 ? l.length + (odd().length ? " areas" : " boroughs") : nameOf(l[0]); };
  const sq = m => { const v = m / MI / MI; return v < 10 ? v.toFixed(v < 1 ? 2 : 1) : Math.round(v).toLocaleString("en-US"); };
  let card = null;
  function dock() {
    fade();
    const hs = H.on && G.W.stations.find(s => s.key === H.stn); document.body.classList.toggle("hiding", H.on); document.body.classList.toggle("drill", !!drill);
    $("#area-n").textContent = drill ? tally() : H.on ? "Hiding" : areaName(); $("#area-s").textContent = drill ? "Seeker practice" : hs ? hs.n : SIZE[S.size][0] + " game";
    if (C) return; if (drill) { drillDock($("#dock")); return; } if (H.on) { const d = $("#dock"), on = document.activeElement; if (!(view && on && on.tagName === "INPUT" && d.contains(on))) hiderDock(d); return; } const d = $("#dock"), n = live().length, end = endgame(), all = end ? Geo.area(Geo.and(G.area, compiled(end).z)) : G.m2, v = all ? G.litM2 / all * 100 : 0; d.className = "";
    if (card) {
      const s = G.W.stations.find(s => s.key === card);
      if (s) { d.innerHTML = `<header class="ch plain"><div><b>${esc(s.n)}</b><p>${s.lines.map(l => bullet(l)).join(" ")} ${s.ok ? "Still possible" : "Ruled out by the answers"}</p></div><button class="ic" data-do="uncard" aria-label="Close">${icon("x")}</button></header>${end && end.key === s.key ? `<button class="cta" data-do="unlock">Unlock the endgame</button>` : `<button class="cta" data-do="lock" data-v="${esc(s.key)}">Lock in for the endgame</button>`}`; return; }
      card = null;
    }
    const bad = G.left < 1 && n ? G.steps.find(s => s.m2 < 1 && s.was >= 1) : null;
    d.innerHTML = bad ? `<div class="bad"><b>Nowhere left to hide</b><p>${bad.q.c === "end" ? `The answers so far rule out all of the zone around ${esc(bad.q.n)}. Unlock it, or check the log.` : `The answers contradict each other. Question ${live().indexOf(bad.q) + 1} emptied the map, so check that one first.`}</p></div><div class="row">${bad.q.c === "end" ? `<button class="cta" data-do="unlock">Unlock</button>` : `<button class="cta" data-do="undo">Undo</button>`}<button data-do="log">Open the log</button></div>`
      : `<div class="stat"><b>${pc(v)}<i>%</i></b><p>${end ? "of the endgame zone left" : n ? (V.zones ? "of the map left, zones only" : "of the map left") : "Everywhere is possible"}<br><span>${end ? `${esc(end.n)}, ${Rules.miles(G.zone / MI)} around it` : `${sq(G.litM2)} sq mi, ${G.open.length} station${G.open.length === 1 ? "" : "s"}`}</span></p>${past.length ? `<button class="ic" data-do="undo" aria-label="Undo">${icon("undo")}</button>` : ""}</div><div class="bar" aria-hidden="true"><i style="width:${Math.max(v, .6)}%"></i></div><div class="row"><button class="cta" data-do="ask">Ask a question</button><button data-do="log">Log${n ? `<em>${n}</em>` : ""}</button>${end ? `<button data-do="unlock">Unlock</button>` : `<button data-do="stations">Stations</button>`}</div>`;
  }

  /* ---------- sheets ---------- */
  let sheetName = "", back = "", ruleTab = "match";
  const kinds = () => Rules.CATS.filter(c => (c.id !== "tent" || S.size !== "S") && (c.id !== "photo" || !drill));      // small games have no tentacles, and nobody in practice has a camera
  function openSheet(name, keep) {
    if (!keep) toast("");
    const s = $("#sheet"), body = $("#sheet-b"), y = keep ? body.scrollTop : 0, side = keep && $(".cat") ? $(".cat").scrollLeft : 0, on = document.activeElement, typed = {};
    if (keep) {
      if (on && body.contains(on) && (on.tagName === "SELECT" || on.type === "checkbox")) { if (name === "setup") areaBits(); return; }
      body.querySelectorAll("input[id]:not([type=checkbox]),textarea").forEach(e => { if (e.value) typed[e.id] = e.value; });
    }
    const [t, h] = SHEETS[name.split(":")[0]](name.split(":")[1]); sheetName = name; $("#sheet-t").textContent = t; body.innerHTML = h;
    for (const id in typed) { const e = document.getElementById(id); if (e) e.value = typed[id]; if (id === "code") $("#paste-q").hidden = false; if (SIFT[id]) sift(typed[id], SIFT[id]); }
    s.hidden = false; $("#veil").hidden = false; requestAnimationFrame(() => s.classList.add("up"));
    body.scrollTop = y; if ($(".cat")) { $(".cat").scrollLeft = side; spy(); } if (!keep) $("#sheet-t").focus({ preventScroll: true });
  }
  function closeSheet() { const s = $("#sheet"); if (!sheetName) return; sheetName = ""; if (wait) { clearTimeout(wait); wait = setTimeout(mapArea, 30); } s.classList.remove("up"); $("#toast").classList.remove("low", "hat"); $("#veil").hidden = true; setTimeout(() => { if (!sheetName) s.hidden = true; }, calm ? 0 : 220); if (back) { back = ""; if (C) { panel(); settle(); } } }
  const clock = t => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const SHEETS = {
    ask() {
      const last = new Map(), kept = ["match", "measure", "photo"]; live().forEach((q, i) => last.set(q.c + q.k + (kept.includes(q.c) ? "" : q.r), [q, i + 1]));
      const nav = `<nav class="chips cat" aria-label="Question types">${kinds().map(c => `<button data-do="jump" data-v="${c.id}" aria-pressed="${c.id === ruleTab}" style="${hue(c.id)}">${icon(c.id)}${c.n}</button>`).join("")}</nav>`;
      return ["Ask a question", nav + kinds().map(c => {
        const head = `<section class="qs" id="q-${c.id}" style="${hue(c.id)}"><header>${icon(c.id)}<div><h3>${c.n}</h3><p>${esc(c.ask)}</p><small>${drill ? `Hider draws ${c.draws}.` : `${c.cost}. ${c.id === "photo" ? S.size === "L" ? 20 : 10 : 5} minutes to answer.`}</small></div></header>`;
        if (c.id === "photo") return head + `<ul class="snap">` + shotList().map(i => {
          const a = last.get("photo" + i.k);
          return `<li${a ? ` class="done"` : ""}><div><b>${esc(i.n)}</b><p>${esc(i.d)}</p>${a ? `<small><u>${a[1]}</u>Asked at ${clock(a[0].t)}</small>` : ""}</div><button class="mini" data-do="snap" data-v="${i.k}" aria-label="Ask for this photo: ${esc(i.n)}">${a ? "Again" : "Ask"}</button></li>`;
        }).join("") + `</ul><p class="note">${morePhotos()} Photos go in the log and never change the map. If one rules somewhere out, mark it by hand from the log.</p></section>`;
        return head + Rules.ITEMS[c.id].map(([g, l]) => {
          l = l.filter(i => !i.z || i.z.includes(S.size)); if (!l.length) return "";
          return `<h4>${g}</h4><div class="grid${c.id === "radar" || c.id === "thermo" ? " three" : ""}">` + l.map(i => {
            const a = last.get(c.id + i.k + (c.id === "match" || c.id === "measure" ? "" : i.r)), n = c.id === "radar" || c.id === "thermo" ? null : Rules.count(c.id, i, G.W, S);
            const sub = a ? (d => d.s || d.a)(Rules.describe(a[0], G.W, S)) : n === null ? "" : n === 0 ? "None in play" : i.k === "line" ? (drill ? (linesHere().length || "None") + " here" : n + " lines") : i.k === "name" || i.k === "rail" ? n + " stations" : c.id === "measure" ? n + " counted" : n === 1 && c.id === "match" ? "Only 1 in play" : n + " in play";
            return `<button data-do="pick" data-v="${c.id}|${i.k}|${i.r ?? ""}" class="${a ? "done" : ""}"><b>${esc(i.n)}</b>${sub ? `<small>${a ? `<u>${a[1]}</u>` : ""}${esc(sub)}</small>` : ""}</button>`;
          }).join("") + "</div>";
        }).join("") + "</section>";
      }).join("")];
    },
    log() {
      const l = live(); const rows = G.steps.map(({ q, m2, was }, i) => {
        if (q.c === "photo") { const it = Rules.item("photo", q.k) || { n: "Photo", d: "" }; return `<li style="${hue("photo")}"><i>${i + 1}</i><div class="main"><b>${esc(it.n)}</b><span>Photo: ${esc(it.d)}</span><small>Asked at ${clock(q.t)}</small></div><button class="ic" data-do="drop" data-v="${q.id}" aria-label="Delete">${icon("bin")}</button></li>`; }
        const d = Rules.describe(q, G.W, S), cut = was ? (was - m2) / was * 100 : 0, c = HAND[q.c] || Rules.cat(q.c).n, tm = clock(q.t), at = q.p2 || q.p, n = at && G.W.stations.length ? (p => G.W.stations[Geo.nearest(G.W.stations, p[0], p[1]).i].n)(Geo.fwd(at[0], at[1])) : "";
        const spent = drill && q.c !== "draw", c1 = !spent ? c : q.c === "look" && q.n ? "Trip" : q.c === "end" ? HAND.not : c;
        return `<li class="${q.off ? "off" : ""}" style="${hue(q.c)}"><i>${i + 1}</i><button class="main" data-do="show" data-v="${q.id}"><b>${esc(d.a)}</b><span>${esc(c1)}${d.t ? ": " + esc(d.t.toLowerCase()) : ""}</span><small>${spent ? paid(q.mv, q.pay) : tm}${n && !(spent && q.n) ? ", near " + esc(n) : ""}. ${q.off ? "Switched off" : q.a === "null" || q.a === "veto" ? "No effect" : cut < .05 ? "Cut nothing" : "Cut " + pc(cut) + "%"}</small></button>` + (spent ? "</li>" : `<button class="ic" data-do="toggle" data-v="${q.id}" aria-label="${q.off ? "Switch on" : "Switch off"}" aria-pressed="${!q.off}">${icon(q.off ? "eyeoff" : "eye")}</button>${q.k === "draw" || q.c === "end" ? "" : `<button class="ic" data-do="edit" data-v="${q.id}" aria-label="Edit">${icon("pen")}</button>`}<button class="ic" data-do="drop" data-v="${q.id}" aria-label="Delete">${icon("bin")}</button></li>`);
      });
      if (H.on) return ["Log", l.length ? `<ol class="log">${l.map((q, i) => { const p = q.c === "photo", d = p ? { a: (Rules.item("photo", q.k) || { n: "Photo" }).n, t: "Photo" } : Rules.describe(q, G.W, S); return `<li class="${q.off ? "off" : ""}" style="${hue(q.c)}"><i>${i + 1}</i>${p ? `<div class="main">` : `<button class="main" data-do="show" data-v="${q.id}">`}<b>${esc(d.a)}</b><span>${esc(d.t || Rules.cat(q.c).n)}</span></${p ? "div" : "button"}><button class="ic" data-do="drop" data-v="${q.id}" aria-label="Delete">${icon("bin")}</button></li>`; }).join("")}</ol><button class="wide lite" data-do="round">Start a new round</button><div id="round-q" class="ask2" hidden><p>Clear your spot and your answers?</p><div class="row"><button class="cta" data-do="again">Clear</button><button data-do="round0">Cancel</button></div></div>` : `<p class="note">Nothing yet</p>`];
      return ["Question log", (l.length ? `<ol class="log">${rows.join("")}</ol>` : `<div class="empty"><b>Nothing asked yet (・_・ヾ</b><p>Every answer lands here.${drill ? "" : " You can switch one off to see what it changed, fix it, or delete it."}</p><button class="cta" data-do="ask">Ask a question</button></div>`)
        + (drill && drill.over ? "" : `<h4>By hand</h4><button class="wide" data-do="byhand">Rule out an area yourself</button><p class="note">Draw its corners, or a circle around a point. For photo clues, spots you’ve searched, or anything the questions don’t cover.</p>`) + (l.length && !drill ? `<button class="wide lite" data-do="round">Start a new round</button><div id="round-q" class="ask2" hidden><p>This clears the questions. The play area stays.</p><div class="row"><button class="cta" data-do="round2">Clear and start</button><button data-do="round0">Keep playing</button></div></div>` : "")];
    },
    stations() {
      const s = [...G.W.stations].sort((a, b) => a.n.localeCompare(b.n, "en", { numeric: true })), on = s.filter(x => x.ok);
      if (drill) return [on.length + (on.length === 1 ? " possible station" : " possible stations"), `<p class="note">A guess takes you there, and counts as 1 move.</p><label class="fld">${icon("find")}<input id="stn-q" type="search" autocomplete="off" placeholder="Station or line" aria-label="Filter stations"></label><ul class="stn">${on.map(x => `<li data-n="${esc(NYC.norm(x.n + " " + x.lines.join(" ") + " " + x.sys))}"><button class="main" data-do="gostn" data-v="${esc(x.key)}"><b>${esc(x.n)}</b><span>${x.lines.map(l => bullet(l)).join(" ")}</span></button><button class="mini lock" data-do="try" data-v="${esc(x.key)}" aria-label="Guess ${esc(x.n)}">Guess</button></li>`).join("")}</ul>`];
      const end = endgame(); if (end) on.splice(0, on.length, ...s.filter(x => x.key === end.key));
      const hold = x => end && end.key === x.key ? `<button class="mini cta" data-do="unlock">Unlock</button>` : `<button class="mini lock" data-do="lock" data-v="${esc(x.key)}" aria-label="Lock in ${esc(x.n)} as the endgame zone">Lock in</button>`;
      const row = x => `<li data-n="${esc(NYC.norm(x.n + " " + x.lines.join(" ") + " " + x.sys))}"><button class="main" data-do="gostn" data-v="${esc(x.key)}"><b>${esc(x.n)}</b><span>${x.lines.map(l => bullet(l)).join(" ")}</span></button>${hold(x)}</li>`;
      return [end ? "Endgame zone" : on.length + " possible stations", end ? `<p class="note">The map is down to ${Rules.miles(G.zone / MI)} around ${esc(end.n)}. Unlock it to bring everything else back.</p>` : `<p class="note">Found their station? Lock it in, and the map shrinks to the ${Rules.miles(G.zone / MI)} around it. A station stays on this list while any part of its zone still fits every answer.</p><label class="fld">${icon("find")}<input id="stn-q" type="search" autocomplete="off" placeholder="Station or line" aria-label="Filter stations"></label><ul class="stn">${on.map(row).join("")}</ul>`];
    },
    setup() {
      const sel = (i, v) => `<label class="sel"><span>${["1st", "2nd", "3rd", "4th"][i]} division</span><select data-ch="adm" data-v="${i}" id="adm-${i}">${Object.entries(Rules.ADM).map(([k, n]) => `<option value="${k}"${k === v ? " selected" : ""}>${n}</option>`).join("")}</select></label>`;
      return ["Game setup", `<h4 class="t0">You are</h4><div class="opt two"><button data-do="mode" data-v="seek" aria-pressed="${!H.on}"><b>Seeking</b></button><button data-do="mode" data-v="hide" aria-pressed="${H.on}"><b>Hiding</b></button></div>
        <h4 id="area-h">Play area</h4><ul id="areas" role="group" aria-labelledby="area-h">${areaRows()}</ul><button class="wide lite" data-do="bounds">Draw a boundary on the map</button>
        <h4>Game size</h4><div class="opt">${Object.entries(SIZE).map(([k, [n, t]]) => `<button data-do="size" data-v="${k}" aria-pressed="${S.size === k}"><b>${n}</b><small>${t}</small></button>`).join("")}</div>
        <h4>Stations the hider can use</h4>${chips("sys", Object.entries(SYS), "").replace(/data-v="([^"]+)" aria-pressed="false"/g, (m, k) => `data-v="${k}" aria-pressed="${S.sys.includes(k)}"`)}
        <h4>Smallest park that counts</h4>${chips("park", [[0, "Any size"], [1, "1 acre"], [5, "5 acres"], [25, "25 acres"]], S.parkMin)}
        <h4>Administrative divisions</h4><div class="sels">${S.adm.map((v, i) => sel(i, v)).join("")}</div><p class="note">The rulebook has New York’s boroughs as the 4th division. Pick smaller ones if your group agrees.</p>
        <h4>Play as a team</h4><div class="team"><claude-share></claude-share><claude-people></claude-people></div><div class="row"><button data-do="copy">Copy game code</button><button class="lite" data-do="paste">Paste a code</button></div><div id="paste-q" class="ask2" hidden><textarea id="code" rows="3" placeholder="Paste the code here" aria-label="Game code"></textarea><button class="cta" data-do="load">Load this game</button></div><p id="sync" class="note">${esc(syncNote)}</p>
        <h4>Seeker practice</h4><button class="wide lite" data-do="drill">Find a random hider</button><p class="note">Track down somebody hidden in this play area. Your real game stays as it is.</p>
        <h4>Appearance</h4><div class="opt mid">${[["", "System"], ["light", "Light"], ["dark", "Dark"]].map(([k, n]) => `<button data-do="look" data-v="${k}" aria-pressed="${look() === k}"><b>${n}</b></button>`).join("")}</div>
        <h4>Start over</h4><button class="wide lite" data-do="reset">Reset everything</button><div id="reset-q" class="ask2" hidden><p>This clears the questions and every game setting, for everyone sharing this game. Your hiding spot goes too. You’re back to a medium game in New York City.</p><div class="row"><button class="cta" data-do="reset2">Reset everything</button><button data-do="reset0">Keep playing</button></div></div>
        <h4>Where the map comes from</h4><p class="note">Streets, neighborhoods, parks and water: NYC Open Data. Stations and lines: MTA, December 2026. Consulates: the city’s 2014 register with newer addresses filled in, so a few may have moved. Other places: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Shores and borders past the city limits: US Census. Heights: Terrain Tiles (USGS). ${SAT ? "Satellite view: NYC Office of Technology and Innovation. " : ""}Rules go by your own map app, so check a place there if it decides the game.</p>`];
    },
    places(k) {
      const l = [...G.W.pois(k, !!C && C.q.c === "measure")].filter(p => !p.small).sort((a, b) => a.n.localeCompare(b.n, "en", { numeric: true }));
      return [Rules.PLURAL[k][0].toUpperCase() + Rules.PLURAL[k].slice(1) + " that count", `<p class="note">Untick anything your map app doesn’t call a ${Rules.item("match", k).w}, and add what’s missing.</p><div class="find"><label class="fld"><input id="pl-new" type="text" autocomplete="off" maxlength="60" placeholder="Name of a missing one" aria-label="Name of a missing place"></label><button class="mini" data-do="addplace" data-v="${k}">Add at pin</button></div><label class="fld">${icon("find")}<input id="pl-q" type="search" autocomplete="off" placeholder="Search this list" aria-label="Search this list"></label><ul class="pl">${l.map(p => `<li data-n="${esc(NYC.norm(p.n))}"><label><input type="checkbox" data-ch="place" data-k="${k}" data-v="${esc(p.key)}"${p.off ? "" : " checked"}><span>${esc(p.n)}${p.ac ? ` <small>${p.ac < 10 ? p.ac : Math.round(p.ac)} acres</small>` : ""}${p.mine ? " <small>added by you</small>" : p.out ? " <small>outside the city</small>" : ""}</span></label></li>`).join("")}</ul>`];
    },
    find: () => ["Move the pin to", `<label class="fld">${icon("find")}<input id="c-find" type="search" autocomplete="off" autocorrect="off" enterkeyhint="search" placeholder="Station, place or corner" aria-label="Find a station, place or street corner"></label><div id="c-hits" class="hits in"></div><p class="note">Corners work too, like “Broadway & W 72 St”, and so do coordinates copied from your map app.</p>`],
    layers() {
      const t = (k, n, s) => `<li><label class="sw"><span><b>${n}</b><small>${s}</small></span><input type="checkbox" role="switch" data-ch="layer" data-v="${k}"${V[k] ? " checked" : ""}></label></li>`;
      return ["What the map shows", `<ul class="sws">${SAT ? t("sat", "Satellite", "Photos from March 2024. Needs a signal.") : ""}${t("zones", "Hiding zones only", `Lights up only what’s left within ${Rules.miles(G.zone / MI)} of a possible station.`)}${t("names", "Neighborhood names", "")}${t("pins", "Question pins", "Numbered like the log.")}${ME && !H.on && !drill ? `<li><label class="sw"><span><b>My live location</b><small>Question pins start where you are. Only this phone sees it.</small></span><input type="checkbox" role="switch" data-ch="gps"${ME.auto ? " checked" : ""}></label></li>` : ""}</ul><button class="wide lite" data-do="fit">Zoom to what’s left</button>`];
    }
  };
  /* The play area: the whole city, or any of its boroughs. While the city is ticked its boroughs are ticked and locked with it. Untick it and they come loose, all still on, ready for one to be dropped.
     A boundary drawn on the map, or a smaller place from an older game, is one more row until it is unticked. */
  const BORO = ["b1", "b3", "b4", "b2", "b5"], nameOf = i => (world.byId.get(i) || { n: "?" }).n, whole = () => !S.ring && S.area.includes("nyc"), odd = () => S.area.filter(i => i !== "nyc" && !BORO.includes(i));
  function areaRows() {
    const city = whole(), row = (id, n, on, t) => { const b = BORO.includes(id), off = b && city; return `<li${b ? ` class="in${off ? " off" : ""}" data-do="locked"` : ""}><label><input type="checkbox" data-ch="area" data-v="${id}"${on ? " checked" : ""}${off ? " disabled" : ""}><b>${esc(n)}</b>${t ? `<small>${t}</small>` : ""}</label></li>`; };
    return row("nyc", nameOf("nyc"), city, "All five boroughs") + BORO.map(i => row(i, nameOf(i), city || !S.ring && S.area.includes(i))).join("")
      + (S.ring ? row("x", "Your boundary", true, "Drawn on the map") : !city && odd().length ? row("x", odd().map(nameOf).join(" + "), true) : "");
  }
  /* the rows stay the same elements, so a quick second tap never lands on one that was just swapped out */
  function areaBits() {
    const e = $("#areas"); if (!e) return; const had = e.contains(document.activeElement), t = document.createElement("ul"); t.innerHTML = areaRows(); const rows = [...t.children];
    while (e.children.length > rows.length) e.lastElementChild.remove();
    rows.forEach((r, i) => { const o = e.children[i]; if (!o) e.append(r); else if (i > BORO.length) o.replaceWith(r); else { const a = o.querySelector("input"), b = r.querySelector("input"); o.className = r.className; a.checked = b.checked; a.disabled = b.disabled; } });
    if (had && !e.contains(document.activeElement)) e.querySelector("input").focus({ preventScroll: true });
  }
  /* A tick shows and is saved at once. The map follows when the finger rests, so a few quick ticks are one change and one undo. */
  let wait = 0; const mapArea = () => { wait = 0; compute(); draw(); dock(); fit(G.lit); };
  function setArea(v, on) {
    const had = S.ring ? [] : S.area.filter(i => i !== "nyc"), own = S.ring, l = v === "nyc" ? on ? ["nyc"] : BORO : v === "x" ? had.filter(i => BORO.includes(i)) : on ? [...had, v] : had.filter(i => i !== v);
    if (!l.length && v !== "x") { areaBits(); toast("Tick another borough first"); return; }
    act(s => { s.area = l.length ? [...BORO.filter(i => l.includes(i)), ...l.filter(i => !BORO.includes(i))] : ["nyc"]; s.ring = null; }, true, true);
    areaBits(); if (!H.on) $("#area-n").textContent = areaName(); toast(own ? "Boundary removed" : "", true); clearTimeout(wait); wait = setTimeout(mapArea, 500);
  }
  /* light, dark, or whatever the phone does. Only this phone's business, so it isn't part of the game and a reset leaves it alone. index.html puts it back before the first paint. */
  const look = () => document.documentElement.dataset.look || "";
  function setLook(v) { const r = document.documentElement; if (v) r.dataset.look = v; else delete r.dataset.look; try { if (v) localStorage.setItem("hide-seek-map.look", v); else localStorage.removeItem("hide-seek-map.look"); } catch { } document.querySelectorAll('[data-do="look"]').forEach(b => b.setAttribute("aria-pressed", b.dataset.v === v)); }
  /* the category chip follows the scroll */
  let io = null;
  function spy() { if (io) io.disconnect(); io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { const id = e.target.id.slice(2); ruleTab = id; document.querySelectorAll(".cat button").forEach(b => { const on = b.dataset.v === id; b.setAttribute("aria-pressed", on); if (on) b.parentNode.scrollTo({ left: b.offsetLeft - 60, behavior: calm ? "auto" : "smooth" }); }); } }, { root: $("#sheet-b"), rootMargin: "-25% 0px -70% 0px" }); document.querySelectorAll(".qs").forEach(s => io.observe(s)); }

  let tt = 0;
  function toast(t, un) { const e = $("#toast"); clearTimeout(tt); if (!t) { e.hidden = true; return; } e.innerHTML = `<span>${esc(t)}</span>${un ? `<button data-do="undo">Undo</button>` : ""}`; e.classList.toggle("low", !!sheetName && !H.on); e.classList.toggle("hat", !!sheetName && H.on); e.hidden = false; tt = setTimeout(() => e.hidden = true, un ? 6000 : 3200); }

  /* ---------- the hider's side: what is on the screen ----------
     view: the question being answered. nopin: this time the seekers gave no position. */
  let view = null, nopin = false, ansW = null, ansKey = "", weighing = 0, askedY = 0, copied = "";
  const ANS = new Map(), PIN = { spot: ["Where are you hiding?", "Hide here"], them: ["Where are they?", "They’re here"], from: ["Where did they start?", "They started here"], end: ["Where did they end?", "They ended here"], move: ["Where to?", "Go here (1 move)"], look: ["Where are they hiding?", "Look here (1 move)"] };
  const pinIcon = k => `<svg class="pin" viewBox="0 0 40 54" aria-hidden="true"><path d="M20 52C20 52 3 32 3 19a17 17 0 0134 0c0 13-17 33-17 33z" fill="${k === "me" ? "#0e333d" : k === "from" ? "#fff" : "#d93c1d"}" stroke="${k === "from" ? COL.from : "#fff"}" stroke-width="${k === "from" ? 4 : 2.5}"/>${k === "me" ? `<circle cx="20" cy="14.500" r="4.200" fill="#3fd3a6"/><path d="M11.500 27.500c.6-5 3.800-7.300 8.500-7.300s7.900 2.300 8.500 7.300z" fill="#3fd3a6"/>` : k === "from" ? `<circle cx="20" cy="19" r="6.5" fill="${COL.from}"/>` : `<path d="M18.500 23.500a6 6 0 100-12 6 6 0 000 12zM23 22l5 5" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/>`}</svg>`;
  const stnNow = () => G.W.stations.find(s => s.key === H.stn) || null;
  const nearStn = p => { const [x, y] = Geo.fwd(p[0], p[1]), h = Geo.nearest(G.W.stations, x, y); return h.i < 0 ? null : G.W.stations[h.i]; };
  const morePhotos = () => S.size === "L" ? "" : (S.size === "M" ? "Large games have 4 more." : "Medium and large games have more.") + " Change the size in game setup.";
  const shotList = () => Rules.ITEMS.photo.flatMap(([, l]) => l.filter(i => i.z.includes(S.size)));

  /* the true answer, remembered until somebody moves */
  function solve(q) {
    if (q.c === "photo") return { a: "sent" };
    const o = { them: nopin ? null : H.them, from: H.from, stn: stnNow() }, key = JSON.stringify([H.spot, H.stn, o.them, o.from, !!G.streets]);
    if (key !== ansKey || ansW !== G.W) { ANS.clear(); ansKey = key; ansW = G.W; }
    const k = JSON.stringify([q.c, q.k, q.r, q.line, q.shore, q.dist, q.alt, q.mine]); let R = ANS.get(k);
    if (!R) { try { R = Hide.answer(q, H.spot, G.W, S, o); } catch (e) { console.error(e); R = { need: "wait" }; } ANS.set(k, R); }
    return R;
  }
  /* what the map opens on: their zone, until the answers have cut a good part of the city away */
  function home() { if (!ready) return; const s = H.on && H.spot && stnNow(); if (s && G.left > G.m2 * .4) fit(Geo.circle(s.x, s.y, G.zone * 2), 15); else fit(G.lit, 14); }

  /* ---- the panel ---- */
  function hiderDock(d) {
    d.className = "hid"; if (view) { answerDock(d); return; } const stn = stnNow(), here = stn && H.spot, n = live().length;
    if (card) {
      const s = G.W.stations.find(s => s.key === card);
      if (s) { d.innerHTML = `<header class="ch plain"><div><b>${esc(s.n)}</b><p>${s.lines.map(l => bullet(l)).join(" ")}${s.ok ? "" : " Ruled out"}</p></div><button class="ic" data-do="uncard" aria-label="Close">${icon("x")}</button></header><button class="cta" data-do="spotat" data-v="${esc(s.key)}">Hide here</button>`; return; }
      card = null;
    }
    const v = G.m2 ? G.left / G.m2 * 100 : 0, k = G.open.length;
    d.innerHTML = (n ? `<div class="stat"><b>${pc(v)}<i>%</i></b><p>of their map left<br><span>${here && !stn.ok ? esc(stn.n) + " is ruled out" : k + (k === 1 ? " station" : " stations")}</span></p></div><div class="bar" aria-hidden="true"><i style="width:${Math.max(v, .6)}%"></i></div>` : "")
      + (here ? `<button class="cta" data-do="asked">Answer a question</button>` : `<button class="cta" data-do="myspot">Set my hiding spot</button>`)
      + `<div class="row">${n ? `<button data-do="log">Log<em>${n}</em></button>` : ""}<button data-do="shots">Photos</button>${here ? `<button data-do="myspot">My spot</button>` : ""}</div>`;
  }

  /* ---- placing the hider's pins ----
     o.th: for a thermometer, where "them" is the end and "from" the start. Each is only ever moved by its own button. */
  function pick(k, then, o = {}) {
    closeSheet(); toast(""); if (view) clearView(); if (C) endCompose(); card = null;
    C = { ...o, q: { c: k, k }, pin: k, then, step: 0, want: H.stn }; document.body.classList.add("placing"); draw(); panel(); if (ready) placePin();
  }
  function placePin() {
    if (drill) { dots(); const h = hole(), m = map.unproject([h.x, h.y]), at = [m.lng, m.lat];
      if (C.pin === "look") dropPin(isLeft(at) ? at : midLeft(), 14.6); else dropPin(inPlay(at) ? undefined : (s => [s.lon, s.lat])(nearStn(at)), 0); settle(0); return; }
    const h = hole(), mid = map.unproject([h.x, h.y]), m = [mid.lng, mid.lat], other = otherEnd(); let at = C.at0 || { spot: H.spot, them: H.them, from: H.from }[C.pin], z = C.pin === "spot" ? 14.8 : 13.6;
    if (!at && other) at = [other[0] - .006, other[1]];      // an end that isn't set yet begins beside the other one, not on top of it
    if (!at && map.getZoom() < 12) { const s = nearStn(m); at = s ? [s.lon, s.lat] : m; }
    dots(); dropPin(at || undefined, other ? bothIn(at, other) : z, !!other); settle(0);
    if (ME && C.pin === "spot" && !H.spot && !C.at0 && ME.auto && !ME.off) followMe();      // a spot that is already set, or a station that was tapped, comes first
  }
  /* the thermometer's other pin while one of them is being moved */
  const otherEnd = () => C && C.th ? C.pin === "from" ? !nopin && H.them : H.from : null;
  /* the zoom that keeps both ends on the screen, with one of them in the middle */
  function bothIn(at, other) { const h = hole(), px = Math.min(h.w - h.left - h.right, h.h - h.top - h.bottom) * .36; return Math.max(map.getMinZoom(), Math.min(15.5, Math.log2(40075016.7 * Math.cos(at[1] * Math.PI / 180) * px / 512 / Math.max(60, Hide.far(at, other))))); }
  /* with every movement: which station's zone the pin is in */
  function aim() {
    if (C.pin !== "spot") return; const [x, y] = Geo.fwd(C.at[0], C.at[1]);
    C.near = G.W.stations.map(s => ({ s, d: Math.hypot(s.x - x, s.y - y) })).filter(o => o.d <= G.zone).sort((a, b) => a.d - b.d); C.mine = C.near.find(o => o.s.key === C.want) || C.near[0] || null;
  }
  function pinPanel(dk) {
    const k = C.pin, [t, go] = PIN[C.th && k === "them" ? "end" : k]; dk.className = "compose hid"; C.chips = null;
    dk.innerHTML = `<header class="ch one" style="${hue(k)}"><div><b>${t}</b></div><button class="ic" data-do="cancel" aria-label="Cancel">${icon("x")}</button></header><div class="find"><button class="fld" data-do="finder">${icon("find")}Find a station, place or corner</button>${meBtn()}</div>`
      + (k === "spot" ? `<div id="c-stn" class="chips one"></div>` : drill ? `<p id="c-by" class="by"></p>` : "") + `<div class="row">${C.first ? `<button data-do="skip">Skip</button>` : ""}<button class="cta" id="c-go" data-do="pinned">${go}</button></div>`; meLook();
  }
  /* the stations whose zone the pin is in. The button itself says when there is none. */
  function tellPin() {
    if (drill) { tellStep(); return; }
    if (C.pin !== "spot") return; const m = C.mine, e = $("#c-stn"), g = $("#c-go"), t = m ? PIN.spot[1] : "Too far from a station", h = C.near.slice(0, 8).map(o => `<button data-do="mystn" data-v="${esc(o.s.key)}" aria-pressed="${o === m}">${esc(o.s.n)} ${o.s.lines.map(l => bullet(l)).join("")}</button>`).join("");
    if (e && C.chips !== h) e.innerHTML = C.chips = h; if (g && g.textContent !== t) { g.textContent = t; g.disabled = !m; }
  }
  /* the two sides on the map */
  const flags = {};
  function flag(k, at, tag = "") {
    if (!at) { if (flags[k]) { flags[k].remove(); delete flags[k]; } return; }
    if (!flags[k]) { const e = document.createElement("div"); e.className = "flag"; e.innerHTML = pinIcon(k) + `<span class="tag"></span>`; flags[k] = new maplibregl.Marker({ element: e, anchor: "bottom" }).setLngLat(at).addTo(map); } else flags[k].setLngLat(at);
    const e = flags[k].getElement(); e.lastChild.textContent = tag; e.setAttribute("aria-label", drill ? k === "me" ? "The hider" : "You" : { me: "You", them: "The seekers", from: "Where they started" }[k]);
  }
  function drawHider() {
    if (drill) { const o = drill.over, s = o && hid(); set("hz", s ? F(Geo.toGeo(Geo.circle(s.x, s.y, G.zone, 180))) : none); flag("me", o && drill.spot); flag("them", !o && drill.at, "You"); flag("from"); return; }
    const on = H.on, pin = C && C.pin, stn = on && stnNow(), th = on && (view ? view.q.c === "thermo" : pin && C.th);
    set("hz", stn && H.spot && pin !== "spot" ? F(Geo.toGeo(Geo.circle(stn.x, stn.y, G.zone, 180))) : none);
    flag("me", on && pin !== "spot" && H.spot); flag("them", on && pin !== "them" && !(nopin && (view || pin)) && H.them, th ? "End" : ""); flag("from", th && pin !== "from" && H.from, "Start");
    if (th && view && flags.from && flags.them) apart(H.from, H.them, flags.from.getElement(), flags.them.getElement());
  }
  /* the labels point away from each other, so two pins close together stay readable */
  function apart(from, to, a, b) { const left = from[0] <= to[0]; a.classList.toggle("lf", left); b.classList.toggle("lf", !left); }

  /* ---- one question, answered ---- */
  function see(v) { const [c, k, r] = v.split("|"), q = { c, k, r: r ? +r : r === "0" ? 0 : undefined }; view = { q, it: Rules.item(c, k, q.r) }; if (c === "radar" && !q.r) q.r = 2; if (k === "coast" && H.shore) q.shore = 1; closeSheet(); draw(); dock(); showView(); }
  function clearView() { view = null; weighing++; for (const s of ["pg", "ph", "pa"]) set(s, none); }
  const named = (q, L) => L.none ? "None" : L.div ? L.div.n : L.at ? L.at.n : "", good = a => a === "yes" || (a !== "no" && a !== "none" && a !== "null");
  /* your own side of it: a distance, a height, a length or a name */
  const mineOf = (q, L) => q.c === "match" ? q.k === "name" ? String(L.len) : named(q, L) : q.k === "alt" ? Rules.feet(L.alt) + " ft" : !L.d && q.k === "park" ? "Inside" : Rules.dist(L.d);
  function answerDock(d) {
    const { q, it } = view, R = view.R = solve(q), cat = Rules.cat(q.c), wide = q.c === "radar" || q.c === "thermo", cta = (t, a) => `<button class="cta" data-do="${a}">${t}</button>`;
    let h = `<header class="ch bk" style="${hue(q.c)}"><button class="ic" data-do="toasked" aria-label="Back">${icon("back")}</button><div><b>${cat.n}${wide ? it.r === 0 ? "" : ": " + Rules.miles(q.r) : ": " + esc(q.c === "photo" ? it.n : it.n.toLowerCase())}</b></div></header>`;
    if (q.c === "photo") { d.innerHTML = h + `<p>${esc(it.d)}</p>` + cta("Log it", "answered"); return; }
    if (q.k === "coast") h += chips("coast", [["", "Rulebook coast"], ["1", "Any shoreline"]], q.shore ? "1" : "");
    if (q.c === "radar" && it.r === 0) h += `<label class="num"><input id="v-r" type="number" inputmode="decimal" min="0.05" max="500" step="0.05" value="${q.r}" aria-label="Distance"> miles</label>`;
    if (R.need && q.c !== "thermo" && !(q.c === "measure" && R.need === "them")) { d.innerHTML = h + { them: cta("Set their pin", "themat"), line: `<b>Which line are they on?</b>` + picker(), wait: "<p>Loading streets…</p>", spot: cta("Set my hiding spot", "myspot") }[R.need]; return; }
    const wait = R.a ? "" : "disabled"; d.innerHTML = h + (R.need === "farther" ? `<p class="bad">They’ve only gone ${Rules.dist(R.went)}</p>` : `<div class="tb"><b id="v-word"></b><p id="v-eff"></p></div>`) + facts(q, R) + `<div class="row"><button data-do="copyans" ${wait}>Copy</button><button class="cta" id="v-go" data-do="answered" ${wait}>Log it</button></div>`;
    fillView();
  }
  function facts(q, R) {
    const D = Rules.dist, { A, B } = R, line = (who, what, val) => `<p class="ft"><b>${who}</b><span>${what}</span>${val}</p>`, box = l => l ? `<div>${l}</div>` : "";
    if (q.c === "measure") {
      const alt = q.k === "alt", mi = L => !L ? "" : alt ? Rules.feet(L.alt) : +(L.d / MI).toFixed(2), who = { me: "your", them: "their" };
      const type = (w, L) => `<label class="ty"><input id="v-${w}" type="number" inputmode="decimal" min="0" step="any" value="${mi(L)}" aria-label="${cap(who[w])} ${alt ? "height" : "distance"}"> ${alt ? "ft" : "mi"}</label>`, pen = (w, L) => `<button class="ty" data-do="type" data-v="${w}" aria-label="Type ${who[w]} ${alt ? "height" : "distance"}">${mineOf(q, L)}${icon("pen")}</button>`;
      return box(line("You", esc(named(q, A)), alt ? view.me ? type("me", A) : pen("me", A) : `<em>${mineOf(q, A)}</em>`) + line("Them", view.them || !B ? "" : esc(named(q, B)), view.them || !B ? type("them", B) : pen("them", B)));
    }
    if (q.k === "line") { const s = stnNow(); return box(`<p class="ft"><b>You</b><span>${esc(s.n)} ${s.lines.map(l => bullet(l)).join("")}</span></p><p class="ft"><b>Them</b><span>${bullet(q.line)}${/^S ./.test(q.line) ? esc(Rules.lineName(q.line)) : ""}</span><button class="mini" data-do="reline">Change</button></p>`); }
    if (q.c === "match") return R.a === "null" ? "" : q.k === "name" ? box(line("You", esc(A.at.n), `<em>${A.len}</em>`) + line("Them", esc(B.at.n), `<em>${B.len}</em>`)) : box(R.a === "yes" ? line("Both", esc(named(q, A)), "") : line("You", esc(named(q, A)), "") + line("Them", esc(named(q, B)), ""));
    if (q.c === "thermo") { const pin = (k, t, at, act) => `<p class="ft pn">${pinIcon(k)}<b>${t}</b><span>${at ? D(Hide.far(H.spot, at)) + " away" : "Not set"}</span>${moveBtn(at, act, t)}</p>`; return box(pin("from", "Start", H.from, "fromat") + pin("them", "End", !nopin && H.them, "themat")); }
    return box(`<p class="ft wide"><span>${R.a === "none" || q.c === "radar" ? D(R.d) + " apart" : R.a === "null" ? "None near them" : D(R.near) + " from you"}</span></p>`);
  }
  const cap = t => t[0].toUpperCase() + t.slice(1), moveBtn = (at, act, t) => `<button class="mini${at ? "" : " cta"}" data-do="${act}" aria-label="${at ? "Move" : "Set"} the ${t.toLowerCase()}">${at ? "Move" : "Set"}</button>`;
  /* the parts that change while a number is being typed */
  function fillView() {
    const { q, it } = view, R = view.R = solve(q), w = $("#v-word"); if (!w) return; const t = R.a ? Hide.tell(q, R, it, S) : "?", line = R.a && R.a !== "null" && q.c !== "tent", big = t.length > 14;
    w.textContent = t; w.className = (R.a && good(R.a) ? "y" : "") + (line ? " t" : big ? " s" : t.length > 8 ? " m" : ""); w.parentNode.classList.toggle("l", line || big);
    for (const e of [$("#v-go"), $('[data-do="copyans"]')]) e.disabled = !R.a; weigh();
  }
  /* the answer the way the log keeps it */
  function entry() {
    const { q, R } = view, now = Date.now(), e = { id: now.toString(36) + Math.random().toString(36).slice(2, 6), c: q.c, k: q.k, r: q.r, a: R.a, t: now, u: now }; if (q.line) e.line = q.line; if (q.shore) e.shore = 1; if (q.c === "photo") return e;
    if (q.c === "thermo") { e.p = H.from; e.p2 = H.them; } else if (q.dist !== undefined) e.dist = q.dist; else if (H.them && !nopin && q.k !== "line") e.p = H.them;
    if (q.k === "alt" && R.B) e.alt = R.B.alt; return e;
  }
  /* what that answer leaves the seekers */
  async function weigh() {
    const v = view, n = ++weighing, box = $("#v-eff"); if (!v || !box) return; box.textContent = ""; if (!v.R.a || v.R.a === "null") return; const gone = () => n !== weighing || view !== v;
    await breath(); await breath(); if (gone()) return;
    try {
      const c = Rules.compile(entry(), G.W, S, others()); await breath(); if (gone()) return;
      const m = c.keep === "all" ? G.left : Geo.area(c.keep === "in" ? Geo.and(G.z, c.z) : Geo.minus(G.z, c.z)); if (gone()) return;
      box.innerHTML = `Leaves them <b>${pc(m / G.m2 * 100)}%</b>`;
    } catch (e) { console.error(e); }
  }
  /* both nearest places, or the circle in question, on the map */
  function showView() {
    if (!ready || !view || view.q.c === "photo") return; const { q, R } = view, them = nopin ? null : H.them, g = [], pts = [], areas = [], see = [], P = p => Geo.fwd(p[0], p[1]);
    const line = (a, b, c) => g.push(F({ type: "LineString", coordinates: [a, b] }, { c, w: 3.5 })), ring = (p, r, c) => { const z = Geo.toGeo(Geo.circle(...P(p), r, 180)).coordinates; g.push(F({ type: "MultiLineString", coordinates: z.flat() }, { c, w: 2.5 })); };
    const place = (L, p, c) => { if (!L || !p || L.none || !L.to && !L.at) return; const to = L.to ? (L.to.lon === undefined ? Geo.inv(L.to.x, L.to.y) : [L.to.lon, L.to.lat]) : [L.at.lon, L.at.lat], close = Hide.far(p, to) < 40 * MI; if (L.d > 1 && q.k !== "intl") line(p, to, c); if (close) see.push(to); if (L.at) { const at = L.at.lon === undefined ? to : [L.at.lon, L.at.lat]; if (close) see.push(at); if (L.at.g) areas.push({ ...F({ type: "MultiPolygon", coordinates: L.at.g }, { c }), id: areas.length }); pts.push(F({ type: "Point", coordinates: at }, { n: L.at.n, c, ...((L.at.g || L.at.lon === undefined) && { a: 1 }) })); } };
    if (q.c === "match" || q.c === "measure") { const one = R.A && R.B && R.A.at && R.A.at === R.B.at; place(R.A, H.spot, one ? "#0e333d" : COL.spot); if (!one) place(R.B, them, COL.them); else if (them) { const L = R.B; if (L.to && L.d > 1) line(them, L.to.lon === undefined ? Geo.inv(L.to.x, L.to.y) : [L.to.lon, L.to.lat], "#0e333d"); } }
    if (q.c === "radar" && them) { ring(them, q.r * MI, COL.radar); line(them, H.spot, COL.radar); }
    if (q.c === "thermo" && H.from) { if (them) line(H.from, them, COL.thermo); see.push(H.from); }
    if (q.c === "tent" && them) { ring(them, q.r * MI, COL.tent); if (R.at && R.at.lon !== undefined) { line(H.spot, [R.at.lon, R.at.lat], COL.tent); pts.push(F({ type: "Point", coordinates: [R.at.lon, R.at.lat] }, { n: R.at.n, c: COL.tent })); see.push([R.at.lon, R.at.lat]); } }
    map.removeFeatureState({ source: "pa" }); set("pg", FC(g)); set("ph", FC(pts)); set("pa", FC(areas));
    see.push(H.spot); if (them) see.push(them); fit([Geo.fromXY(see.map(P))], 15, 44);
  }
  async function copy(t) { try { await navigator.clipboard.writeText(t); toast("Copied"); } catch { copied = t; openSheet("text"); const e = $("#cp"); e.focus(); e.select(); } }

  Object.assign(SHEETS, {
    /* one kind of question at a time, each with its answer. Without their pin, your own side of it. */
    asked() {
      const near = at => { const s = at && nearStn(at); return s ? "Near " + esc(s.n) : "Not set"; }, end = !nopin && H.them, cats = kinds();
      const right = (q, R) => R.a ? `<i class="${good(R.a) ? "y" : ""}">${esc(Hide.word(q, R))}</i>` : R.need === "line" ? `<i class="o">Which line?</i>` : R.need === "farther" ? "<span>Too short</span>" : R.A ? `<span>${esc(mineOf(q, R.A))}</span>` : "";
      const row = (q, n, end) => `<button class="ar" data-do="see" data-v="${q.c}|${q.k}|${q.r ?? ""}"><b>${esc(n)}</b>${end}</button>`;
      const c = cats.find(c => c.id === ruleTab) || cats[0], l = c.id === "photo" ? shotList() : Rules.ITEMS[c.id].flatMap(([, l]) => l).filter(i => !i.z || i.z.includes(S.size));
      return ["What did they ask?", (c.id === "thermo" ? `<div class="wh">${pinIcon("from")}<b>Start</b><span>${near(H.from)}</span>${moveBtn(H.from, "fromat", "Start")}</div><div class="wh">${pinIcon("them")}<b>End</b><span>${near(end)}</span>${moveBtn(end, "themat", "End")}</div>` : `<div class="wh">${pinIcon("them")}<b class="w">${end ? near(end) : "No pin"}</b>${moveBtn(end, "themat", "pin")}</div>`) + `<div class="tabs" role="group" aria-label="Question types">${cats.map(t => `<button data-do="tab" data-v="${t.id}" aria-pressed="${t === c}" style="${hue(t.id)}">${t.n}</button>`).join("")}</div>`
        + l.map(i => { const q = { c: c.id, k: i.k, r: i.r }; return row(q, i.r === 0 ? "Other distance" : i.n, c.id === "photo" || i.r === 0 ? "" : right(q, solve(q))); }).join("")];
    },
    shots: () => ["Photos", `<ul class="snap">${shotList().map(p => `<li><div><b>${esc(p.n)}</b><p>${esc(p.d)}</p></div></li>`).join("")}</ul>${morePhotos() ? `<p class="note">${morePhotos()}</p>` : ""}`],
    text: () => ["Copy this", `<textarea id="cp" rows="4" readonly aria-label="Your answer">${esc(copied)}</textarea>`]
  });

  /* ---------- buttons ---------- */
  const DO = {
    ask: () => openSheet("ask"), log: () => openSheet("log"), stations: () => openSheet("stations"), setup: () => openSheet(drill ? "drill" : "setup"), layers: () => openSheet("layers"), close: closeSheet, undo: () => { toast(""); undo(); },
    snap: k => { const now = Date.now(); act(s => { s.qs.push({ id: now.toString(36) + Math.random().toString(36).slice(2, 6), c: "photo", k, t: now, u: now, a: "sent" }); }); toast(Rules.item("photo", k).n + ": in the log", true); },
    pick: v => { const [c, k, r] = v.split("|"); compose(c, k, r === "" ? undefined : +r); }, cancel: () => { const back = C.back; endCompose(); draw(); dock(); if (back) back(); }, answer,
    jump: v => $("#q-" + v).scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }),
    radius: v => { if (v === "x") C.free = true; else { C.free = C.seen = false; C.q.r = +v; } panel(); if (v !== "x") zoomRing(); settle(); if (v === "x") $("#c-r").focus(); },
    travel: v => { C.q.r = +v; panel(); if (drill) zoomRing(C.q.p); settle(0); }, coast: v => { if (view) { view.q.shore = v ? 1 : undefined; H.shore = view.q.shore; saveH(); dock(); showView(); return; } C.q.shore = v ? 1 : undefined; panel(); settle(0); }, line: v => { if (view) { view.q.line = v; dock(); return; } C.q.line = v; panel(); frame(); settle(0); }, reline: () => { if (view) { view.q.line = undefined; dock(); return; } C.q.line = null; set("pz", none); panel(); },
    start: () => { land(); C.q.p = C.at; C.step = 2; panel(); settle(0); if (ME && (C.me || ME.auto && !ME.off)) followMe(true); }, restart: () => { byHand(); C.step = 1; const p = C.q.p; delete C.q.p2; panel(); go(p[0], p[1]); set("pz", none); },
    corner: () => { land(); C.ring.push(C.at); panel(); }, uncorner: () => { const p = C.ring.pop(); panel(); if (p) go(p[0], p[1]); },
    byhand: () => startDraw(false), bounds: () => startDraw(true),
    shape: v => { shape = C.q.k = v; if (v === "circle") C.q.r = C.q.r || .25; else delete C.q.p; set("pz", none); panel(); if (v === "circle") zoomRing(); settle(0); },
    reach: v => { C.free = v === "x"; if (!C.free) C.q.r = +v; panel(); if (!C.free) zoomRing(); settle(); if (C.free) $("#c-r").focus(); },
    lock: v => { const s = G.W.stations.find(s => s.key === v), now = Date.now(); if (!s) return; closeSheet(); card = null; act(o => { for (const q of o.qs) if (q.c === "end" && !q.del) { q.del = true; q.u = now; } o.qs.push({ id: now.toString(36) + "e", c: "end", k: "end", key: s.key, n: s.n, p: [s.lon, s.lat], a: "yes", t: now, u: now }); }); toast(s.n + " is the endgame zone", true); fit(compiled(endgame()).z, 16); },
    unlock: () => { closeSheet(); card = null; act(o => { for (const q of o.qs) if (q.c === "end" && !q.del) { q.del = true; q.u = Date.now(); } }); toast("Endgame zone unlocked", true); fit(G.lit); },
    reset: () => { $("#reset-q").hidden = false; $("#reset-q").scrollIntoView({ block: "nearest" }); }, reset0: () => { $("#reset-q").hidden = true; },
    reset2: () => { V = { zones: false, names: true, pins: true, sat: V.sat }; for (const l of ["hoods", "boro"]) map.setLayoutProperty(l, "visibility", "visible"); card = null; const was = H; act(s => { Object.assign(s, fresh(), { round: Date.now() }); }, true); H = blank(); saveH(); past[past.length - 1] = JSON.stringify({ S: JSON.parse(past[past.length - 1]).S, H: was }); refresh(); closeSheet(); toast("Everything’s back to the start", true); fit(G.lit); },
    bound: () => { const r = C.ring; endCompose(); act(s => { s.ring = r; s.area = ["nyc"]; }, true); fit(G.lit); },
    places: v => { back = "places"; openSheet("places:" + v); }, show: v => { const q = book().qs.find(q => q.id === v); closeSheet(); const c = q.c === "not" ? { z: Geo.circle(...Geo.fwd(q.p[0], q.p[1]), G.zone) } : q.k === "line" ? Rules.compile(q, G.W, S) : compiled(q); if (c.z.length && q.a !== "null") { set("pz", F(Geo.toGeo(Geo.and(c.z, G.area)), { c: COL[q.c] })); fit(Geo.and(c.z, G.area).length ? Geo.and(c.z, G.area) : c.z); setTimeout(() => { if (!C) set("pz", none); }, 4000); } },
    toggle: v => act(s => { const q = s.qs.find(q => q.id === v); q.off = !q.off; q.u = Date.now(); }), drop: v => { act(s => { const q = s.qs.find(q => q.id === v); q.del = true; q.u = Date.now(); }); toast("Deleted", true); },
    edit: v => { const q = S.qs.find(q => q.id === v); if (q.c === "draw") startDraw(false, q); else compose(q.c, q.k, q.r, q); },
    round: () => { $("#round-q").hidden = false; $("#round-q").scrollIntoView({ block: "nearest" }); }, round0: () => $("#round-q").hidden = true, round2: () => { act(s => { s.round = Date.now(); s.qs = []; s.out = {}; }); closeSheet(); toast("New round. Good luck!", true); fit(G.lit); },
    look: setLook, locked: () => { if (whole()) toast("Untick New York City to choose boroughs"); }, gostn: v => { const s = G.W.stations.find(s => s.key === v); closeSheet(); card = v; dock(); go(s.lon, s.lat, 14.5); }, uncard: () => { card = null; dock(); },
    size: v => { act(s => { s.size = v; }, true); }, sys: v => { act(s => { s.sys = s.sys.includes(v) ? s.sys.filter(x => x !== v) : [...s.sys, v]; if (!s.sys.length) s.sys = [v]; }, true); }, park: v => { act(s => { s.parkMin = +v; }, true); },
    addplace: k => { const e = $("#pl-new"), n = e.value.trim(), p = C && C.q.p; if (!n || !p) { e.focus(); return; } act(s => { const o = s.places[k] = s.places[k] || {}; (o.add = o.add || []).push([n, p[1], p[0]]); }, true); e.value = ""; e.blur(); openSheet("places:" + k, true); toast(n + " added at the pin", true); },
    me: () => { ME.off = false; followMe(); }, here: () => { ME.off = false; ME.cam = "new"; seekMe(); if (fresh1()) toMe(); meLook(); }, fit: () => { closeSheet(); fit(G.lit); }, finder: () => { openSheet("find"); $("#c-find").focus({ preventScroll: true }); }, hit: v => { const [lon, lat] = v.split(",").map(Number); byHand(); if (document.activeElement) document.activeElement.blur(); closeSheet(); const o = otherEnd(); if (C.q.c === "radar") zoomRing([lon, lat]); else go(lon, lat, o ? bothIn([lon, lat], o) : Math.max(map.getZoom(), 14)); },
    copy: async () => { const t = pack(); try { await navigator.clipboard.writeText(t); toast("Code copied. Paste it on the other phone."); } catch { $("#paste-q").hidden = false; const e = $("#code"); e.value = t; e.select(); toast("Select the code and copy it"); } },
    paste: () => { $("#paste-q").hidden = false; $("#code").focus(); }, load: () => { const o = unpackGame($("#code").value); if (!o) { toast("That isn’t a game code from this map"); return; } act(s => { Object.assign(s, o, { round: Date.now() }); }, true); $("#code").blur(); closeSheet(); fit(G.lit); toast("Game loaded", true); }
  };
  /* the hider's buttons */
  const openAsked = () => { openSheet("asked"); $("#sheet-b").scrollTop = askedY; };
  const again = keep => () => { if (!keep) { openAsked(); return; } view = keep; keep.them = false; keep.q.dist = keep.q.alt = undefined; draw(); dock(); showView(); };
  Object.assign(DO, {
    mode: v => { const on = v === "hide"; if (on === H.on) return; if (C) endCompose(); if (ME) ME.cam = false; if (view) clearView(); card = null; past = []; nopin = false; H.on = on; saveH(); closeSheet(); toast(""); refresh(); home(); meStart(); },
    again: () => { act(h => { Object.assign(h, blank(), { on: true }); }); closeSheet(); toast("New round", true); home(); }, shots: () => openSheet("shots"),
    myspot: () => pick("spot"), spotat: v => { const s = G.W.stations.find(s => s.key === v); pick("spot", null, { at0: [s.lon, s.lat] }); C.want = v; follow(); }, mystn: v => { C.want = v; aim(); ink(); tellPin(); },
    asked: () => { nopin = false; askedY = 0; pick("them", openAsked, { first: 1 }); }, skip: () => { const then = C.then; nopin = true; endCompose(); draw(); dock(); then(); },
    themat: () => pick("them", again(view), { back: again(view), th: view ? view.q.c === "thermo" : ruleTab === "thermo" }), fromat: () => pick("from", again(view), { back: again(view), th: true }),
    pinned: () => {
      if ($("#c-go").disabled) return; land(); if (drill) { const k = C.pin, at = C.at; endCompose(); visit(at, k === "look"); return; } const at = C.at, k = C.pin, then = C.then, m = C.mine; endCompose(); if (k === "them") nopin = false;
      act(h => { if (k === "spot") { h.spot = at; h.stn = m.s.key; } else if (k === "from") h.from = at; else h.them = at; });
      if (then) then(); else home();
    },
    tab: v => { ruleTab = v; openSheet("asked"); }, see: v => { askedY = $("#sheet-b").scrollTop; see(v); }, toasked: () => { clearView(); draw(); dock(); openAsked(); }, type: v => { view[v] = true; dock(); const e = $("#v-" + v); if (e) { e.focus(); e.select(); } },
    copyans: () => copy(Hide.say(view.q, view.R, view.it)), answered: () => { if (!view || !view.R.a) return; const e = entry(); clearView(); nopin = false; act(h => { h.qs.push(e); if (e.c === "thermo") h.from = null; }); toast("Logged", true); if (G.left > 1) fit(G.lit); }
  });
  /* ---------- seeker practice ----------
     The same map, questions and log as a real game, with the app in the hider's place. Every question is asked from where you stand, and standing somewhere else is a move. */
  const any = l => l[Math.floor(Math.random() * l.length)], hid = () => G.W.stations.find(s => s.key === drill.stn);
  const some = (n, w) => n + " " + w + (n === 1 ? "" : "s"), paid = (mv, pay) => [mv && some(mv, "move"), pay && some(pay, "card")].filter(Boolean).join(", "), tally = () => some(drill.moves, "move") + ", " + some(drill.cards, "card");
  /* the cards a question gives the hider. The same one again costs double, then triple; every distance is a question of its own. */
  const sameQ = (a, b) => a.c === b.c && a.k === b.k && (a.c !== "radar" && a.c !== "thermo" || Rules.item(a.c, a.k, a.r) === Rules.item(b.c, b.k, b.r)), before = q => S.qs.filter(o => sameQ(o, q)).length, price = q => Rules.cat(q.c).draws * (1 + before(q));
  const askBtn = q => `<button class="cta" id="c-ask" data-do="askit">${q.c === "thermo" ? "Go there and ask" : before(q) ? "Ask again" : "Ask"} (${paid(q.c === "thermo" ? 1 : 0, price(q))})</button>`;
  /* what each answer would leave: the more even, the better the question */
  const odds = (y, n, yt, nt) => { const one = (t, sub, id) => `<p><b>${t}</b>${sub ? `<small>${sub}</small>` : ""}<small id="${id}">&nbsp;</small></p>`; return `<div class="odds" style="${hue(C.q.c)}">${one(y, yt, "c-y")}${one(n, nt, "c-n")}<i aria-hidden="true"></i></div>`; };
  const tilt = (y, n) => { const e = $(".odds"); if (e) e.style.setProperty("--y", (y + n ? y / (y + n) * 100 : 50).toFixed(1) + "%"); };
  const inPlay = p => { const [x, y] = Geo.fwd(p[0], p[1]); return (G.probe = G.probe || Geo.probe(G.area)).inside(x, y); };
  const askable = () => { const { q, look: L } = C; return !L ? false : q.c === "thermo" ? !!q.p2 && Hide.far(q.p, q.p2) >= q.r * MI * .995 && inPlay(q.p2) : q.c === "tent" ? L.list.length > 0 : !L.none; };
  const linesHere = () => { const [x, y] = Geo.fwd(drill.at[0], drill.at[1]), on = new Set(G.W.stations.filter(s => Math.hypot(s.x - x, s.y - y) <= G.zone).flatMap(s => s.lines)); return G.W.lines.filter(l => on.has(l)); };
  /* Wherever you go, you see some way around you: 300 ft, or 600 ft in a large game. If they're in sight, the round is over. If not, that ground is crossed out. */
  const reachOf = () => G.zone / MI * 1200 * .3048, sight = (p, r = reachOf()) => Geo.circle(...Geo.fwd(p[0], p[1]), r, 90), sees = p => Hide.far(p, drill.spot) <= reachOf();
  const isLeft = p => { const [x, y] = Geo.fwd(p[0], p[1]); return Geo.inside(G.z, x, y); }, midLeft = () => {      // the middle of the largest piece left, or the closest to it that is still open
    const big = G.z.reduce((m, r) => !m || Geo.area([r]) > Geo.area([m]) ? r : m, null); if (!big) return drill.at;
    const b = Geo.bounds([big]), n = 25, w = b[2] - b[0], h = b[3] - b[1]; let best = null, e = Infinity; for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) { const u = i / n - .5, v = k / n - .5, d = Math.hypot(u * w, v * h); if (d < e && Geo.inside(G.z, b[0] + (u + .5) * w, b[1] + (v + .5) * h)) { e = d; best = [u, v]; } }
    return best ? Geo.inv(b[0] + (best[0] + .5) * w, b[1] + (best[1] + .5) * h) : Geo.inv(big[0].X / Geo.SC, big[0].Y / Geo.SC);
  };
  const tight = () => !!endgame() || G.left < 6 * Math.PI * reachOf() ** 2;      // little enough left to go straight for the spot, whatever the station
  /* The first look at a question: you, and the part a yes would keep. Where the panel leaves too little room for all of that, just you and what's around. */
  function stand(z) {
    if (C.seen) return; C.seen = true; const all = [...(z.length ? z : G.z), Geo.fromXY([Geo.fwd(drill.at[0], drill.at[1])])], b = Geo.bounds(all), h = hole();
    if (Math.max((b[2] - b[0]) / (h.w - h.left - h.right), (b[3] - b[1]) / (h.h - h.top - h.bottom)) > 125) go(drill.at[0], drill.at[1], 9.3); else fit(all, 14.5);      // metres to a pixel
  }

  /* A new round: a random station, then a random street or path in its zone. You start at one of the busier stations, over a mile away. The play area and the settings are the real game's. */
  async function begin() {
    closeSheet(); toast(""); if (C) endCompose(); if (view) clearView(); if (paved && !G.streets) await paved;
    const hide = drill ? drill.hide : H.on, game = fresh(); if (!drill) real = S; for (const k of ["area", "ring", "size", "sys", "adm", "parkMin", "places"]) game[k] = clone(real[k]);
    H.on = false; S = game; compute(); const all = G.W.stations;
    if (!all.length) { S = real; H.on = hide; drill = real = null; refresh(); toast("No stations in this play area"); return; }
    const s = any(all), v = G.W.anySpot(s.x, s.y, G.zone * .96), p = Geo.inv(v[0], v[1]), most = all.map(t => t.lines.length).sort((a, b) => b - a)[Math.min(all.length, Math.max(5, Math.round(all.length * .12))) - 1];
    const far = m => all.filter(t => Math.hypot(t.x - v[0], t.y - v[1]) > m), away = far(MI), a = any([away.filter(t => t.lines.length >= most), away, far(reachOf()), all].find(l => l.length));
    drill = { v: 1, S, hide, spot: [+p[0].toFixed(6), +p[1].toFixed(6)], stn: s.key, at: [a.lon, a.lat], moves: 0, cards: 0, said: null, over: null };
    if (ruleTab === "photo") ruleTab = "match"; if (ME) ME.cam = false; card = null; past = []; writeLocal(); refresh(); home(); meStart(); toast("Somebody’s hiding. Go find them!");
  }
  /* back to the real game, just as it was left, or as the others have moved it on since */
  function leave() { S = real; H.on = drill.hide; drill = real = null; past = []; try { localStorage.removeItem(DKEY); } catch { } }

  const step = f => { firm = true; try { f(); } finally { firm = false; } }, mark = (c, k, o) => { const now = Date.now(); return { id: now.toString(36) + Math.random().toString(36).slice(2, 6), c, k, ...o, mv: 1, t: now, u: now }; };
  /* going somewhere: a trip, or a guess at the spot. The last ground left counts as found, even if a line was drawn a few feet off. */
  function visit(at, spot) {
    const last = spot && !S.qs.some(q => q.c === "draw" && !q.del && !q.off) && Geo.area(Geo.minus(G.z, sight(at))) < 600, yes = last || sees(at), q = mark("look", "circle", { r: reachOf() / MI, p: [...at], a: yes ? "yes" : "no" }); if (!spot) { const s = nearStn(at); q.n = (Hide.far(at, [s.lon, s.lat]) < 60 ? "to " : "near ") + s.n; }
    drill.moves++; drill.at = q.p; card = null; drill.said = spot ? { id: q.id, t: "Nobody here" } : null; if (yes) finish(q); else step(() => act(g => { g.qs.push(q); }));
  }
  /* a station is right when it is theirs, or another entrance to the same place */
  function guess(key) {
    const s = G.W.stations.find(s => s.key === key), h = hid(); if (!s || endgame()) return; closeSheet(); card = null;
    const yes = Math.hypot(s.x - h.x, s.y - h.y) < Rules.SAME, o = yes ? h : s, c = yes ? "end" : "not", q = mark(c, c, { key: o.key, n: o.n, p: [o.lon, o.lat], a: yes ? "yes" : "no", saw: reachOf() }); if (sees(q.p)) { visit(q.p); return; }
    drill.moves++; drill.at = q.p; drill.said = { id: q.id, t: yes ? `Yes, it’s ${o.n}!` : `No, it’s not ${o.n}` }; step(() => act(g => { g.qs.push(q); })); fit(yes ? compiled(endgame()).z : G.lit, yes ? 16 : 15);
  }
  let ended = 0; const early = () => performance.now() - ended < 700;      // a double tap on "Look here" must not run on into "Play again"
  function finish(q) { ended = performance.now() || 1; drill.over = { won: !!q }; drill.said = card = null; step(() => act(g => { if (q) g.qs.push(q); })); const s = hid(), e = $(".fin b"); if (e) e.classList.add("pop"); fit(Geo.circle(s.x, s.y, G.zone), 16); }

  /* The grade: moves and cards added up, against par: what a careful seeker needs with this many stations in play. Par was worked out by letting the computer play a few thousand rounds, and it is the same for every game size. */
  const GRADE = [["S", .75, "#f5b833", "#0e333d"], ["A", 1.08, "#21793b"], ["B", 1.5, "#2f66b3"], ["C", 2, "#f58040", "#0e333d"], ["D", 0, "#7c4aa3"], ["F", 0, "#51666b"]];
  const limits = () => { const par = Math.max(9, 1 + 3.65 * Math.log2(G.W.stations.length)); return GRADE.slice(0, 4).map(g => Math.round(par * g[1])); };
  const graded = () => { if (!drill.over.won) return 5; const n = drill.moves + drill.cards, i = limits().findIndex(m => n <= m); return i < 0 ? 4 : i; };
  const badge = i => `--c:${GRADE[i][2]};--on:${GRADE[i][3] || "#fff"}`, scale = on => `<ol class="scale">${limits().concat(0).map((m, i) => `<li style="${badge(i)}"${i === on ? ` aria-current="true"` : ""}><b>${GRADE[i][0]}</b><small>${m ? "up to " + m : "more"}</small></li>`).join("")}</ol>`;

  /* the hider's last words, or where you are */
  function said() {
    const o = drill.said, q = o && S.qs.find(q => q.id === o.id);
    if (!q) { const s = nearStn(drill.at), d = Hide.far(drill.at, [s.lon, s.lat]); return `<header class="ch plain"><div><b>You’re ${d < 60 ? "at" : d <= G.zone ? "near" : Rules.dist(d) + " from"} ${esc(s.n)}</b><p>${d <= G.zone ? s.lines.map(l => bullet(l)).join(" ") : ""}</p></div></header>`; }
    const t = G.steps.find(s => s.q.id === q.id), cut = t && t.was ? (t.was - t.m2) / t.was * 100 : 0, spent = [q.mv && "1 move", q.pay && "hider draws " + q.pay].filter(Boolean).join(", ");
    return `<header class="ch" style="${hue(q.c === "end" ? "spot" : q.c)}"><div><b>${esc(o.t)}</b><p>${cap(spent)}. ${q.c === "end" ? "Now find the exact spot." : cut < .05 ? "The map didn’t change." : `That cut ${pc(cut)}%.`}</p></div></header>`;
  }
  function drillDock(d) {
    const o = drill.over, n = live().length, end = endgame(), v = esc(card || ""); d.className = "hid";
    if (o) {
      const g = graded(), s = hid(), st = G.W.nearestStreet(...Geo.fwd(drill.spot[0], drill.spot[1]));
      d.innerHTML = `<div class="fin"><b style="${badge(g)}">${GRADE[g][0]}</b><div><h2>${o.won ? "Found them!" : "They got away"}</h2><p>${st && st.n ? `On ${esc(st.n)}, near` : "Near"} ${esc(s.n)}</p><p><strong>${tally()}</strong></p></div></div>${o.won ? scale(g) : ""}<div class="row"><button class="cta" data-do="drill">Play again</button><button data-do="log">Log</button><button data-do="quit">Done</button></div>`; return;
    }
    if (card) {
      const s = G.W.stations.find(s => s.key === card), here = s && Hide.far(drill.at, [s.lon, s.lat]) < 30, b = s ? (s.ok && !end ? `<button class="cta" data-do="try" data-v="${v}">Guess (1 move)</button>` : "") + (here ? "" : `<button data-do="ride" data-v="${v}">Go here (1 move)</button>`) : "";
      if (s) { d.innerHTML = `<header class="ch plain"><div><b>${esc(s.n)}</b><p>${s.lines.map(l => bullet(l)).join(" ")} ${here ? "You’re here" : s.ok ? "Still possible" : "Ruled out"}</p></div><button class="ic" data-do="uncard" aria-label="Close">${icon("x")}</button></header>${b ? `<div class="row even">${b}</div>` : ""}`; return; }
      card = null;
    }
    const all = end ? Geo.area(Geo.and(G.area, Geo.minus(compiled(end).z, sight(end.p, end.saw)))) : G.m2, left = all ? G.litM2 / all * 100 : 0, log = `<button data-do="move">Move</button><button data-do="log">Log${n ? `<em>${n}</em>` : ""}</button></div>`;
    d.innerHTML = said() + (G.left < 1 && n ? `<div class="bad"><b>Nowhere left to hide</b><p>Something you marked by hand covers them. ${past.length ? "Undo it" : "Delete it in the log"} to go on.</p></div>` + (past.length ? `<button data-do="undo">Undo</button>` : "")
      : `<div class="stat"><b>${left > 99.5 ? 100 : pc(left)}<i>%</i></b><p>${end ? "of their zone left" : n ? "of the map left" : "Everywhere is possible"}<br><span>${end ? esc(end.n) : `${sq(G.litM2)} sq mi, ${some(G.open.length, "station")}`}</span></p>${past.length ? `<button class="ic" data-do="undo" aria-label="Undo">${icon("undo")}</button>` : ""}</div><div class="bar" aria-hidden="true"><i style="width:${Math.max(left, .6)}%"></i></div>`)
      + (tight() ? `<button class="cta" data-do="spotit">Guess the spot</button><div class="row lead"><button data-do="ask">Ask a question</button>` : `<button class="cta" data-do="ask">Ask a question</button><div class="row lead"><button data-do="stations">Guess the station</button>`) + log;
  }
  /* under the pin of a trip or a guess */
  function tellStep() {
    const at = C.at, k = C.pin, s = nearStn(at), d = Hide.far(at, [s.lon, s.lat]), end = k === "look" && endgame(), ok = end ? Hide.far(at, end.p) < G.zone + reachOf() : inPlay(at), e = $("#c-by"), g = $("#c-go"), t = ok ? PIN[k][1] : end ? "Outside their zone" : "Outside the play area";
    const h = k === "look" ? `You can see ${Math.round(reachOf() / .3048)} ft around you` : d <= G.zone ? `<span>${esc(s.n)}</span>${s.lines.map(l => bullet(l)).join("")}` : `<span>${Rules.dist(d)} from ${esc(s.n)}</span>`;
    if (e && C.chips !== h) e.innerHTML = C.chips = h; if (g && g.textContent !== t) { g.textContent = t; g.disabled = !ok; }
  }
  SHEETS.drill = () => ["Seeker practice", `<ul class="how"><li>Somebody is hiding on a street near a random station. Find the station, then the exact spot.</li><li>Each question is asked from where you are and gives the hider cards. The same one again costs double, then triple.</li><li>Each trip and each guess is 1 move. Wherever you go, you see ${Math.round(reachOf() / .3048)} ft around you.</li></ul>
    <h4>Grades</h4>${scale()}<p class="note">Your moves and cards added together.</p>
    <h4>This round</h4>${drill.over ? "" : `<button class="wide t0" data-do="giveup">Give up and show me</button>`}<button class="wide" data-do="drill">New hider</button><button class="wide lite" data-do="quit">Leave practice</button>`];
  Object.assign(DO, {
    drill: () => { if (!early()) begin(); }, quit: () => { if (early()) return; closeSheet(); toast(""); if (C) endCompose(); card = null; leave(); refresh(); home(); meStart(); }, giveup: () => { closeSheet(); if (C) endCompose(); finish(); },
    move: () => pick("move"), spotit: () => pick("look"), try: guess, ride: v => { const s = G.W.stations.find(s => s.key === v); visit([s.lon, s.lat]); },
    askit: () => {
      land(); const { q, it } = C; if (!askable() || q.k === "line" && !q.line) return; const to = q.c === "thermo" && q.p2; if (to && sees(to)) { endCompose(); visit(to); return; }
      const R = Hide.answer(q, drill.spot, G.W, S, { them: to || drill.at, from: drill.at, stn: hid() }); if (!R.a) return;
      q.pay = price(q); drill.cards += q.pay; if (to) { q.mv = 1; q.saw = reachOf(); drill.moves++; drill.at = [...to]; } drill.said = { id: q.id, t: `“${Hide.say(q, R, it)}”` }; step(() => answer(R.a));
    }
  });
  /* ruling out by hand: corners, or a circle around the pin. The last one used comes up first. */
  const REACH = [500 / 5280, .25, .5, 1, 3]; let shape = "draw";
  function startDraw(bound, edit) {
    closeSheet(); toast(""); const now = Date.now(), q = edit ? clone(edit) : { id: now.toString(36) + "d", c: "draw", k: bound ? "draw" : shape, t: now }; if (q.k === "circle") q.r = q.r || .25;
    C = { q, edit: edit && edit.id, ring: [], bound, step: 0, free: q.k === "circle" && !REACH.some(r => Math.abs(r - q.r) < 1e-6) }; document.body.classList.add("placing"); if (edit) draw(); panel();
    if (ready) { dots(); dropPin(edit && q.p); if (q.k === "circle") zoomRing(); settle(0); }
  }
  const pack = () => { const o = clone(S); o.qs = o.qs.filter(q => !q.del); return "HS1." + btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unpackGame = t => { try { const m = /HS1\.([\w-]+)/.exec(t); return repair(JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")))))); } catch { return null; } };

  document.addEventListener("click", e => { const b = e.target.closest("[data-do]"); if (!b || b.disabled) { if (e.target.id === "veil") closeSheet(); return; } const f = DO[b.dataset.do]; if (f) f(b.dataset.v); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { if (sheetName) closeSheet(); else if (C) DO.cancel(); else if (view) DO.toasked(); } if (e.key === "Enter" && e.target.id === "pl-new") $('[data-do="addplace"]').click(); if (e.key === "Enter" && e.target.id === "c-find") { finder(e.target.value); const b = $("#c-hits button"); if (b) b.click(); } });
  document.addEventListener("change", e => {
    const k = e.target.dataset.ch, v = e.target.dataset.v; if (e.target.id === "c-r" && C) { zoomRing(); return; } if (!k) return;
    if (k === "area") setArea(v, e.target.checked);
    if (k === "adm") act(s => { s.adm[+v] = e.target.value; }, true);
    if (k === "place") act(s => { const o = s.places[e.target.dataset.k] = s.places[e.target.dataset.k] || {}; o.off = o.off || {}; if (e.target.checked) delete o.off[v]; else o.off[v] = 1; }, true);
    if (k === "gps") { ME.auto = e.target.checked; ME.off = ME.cam = false; keepMe(ME.auto ? "1" : "0"); ME.known = true; meStart(); }
    if (k === "layer" && v === "sat") { setSat(e.target.checked); return; }
    if (k === "layer") { V[v] = e.target.checked; if (v === "names") for (const l of ["hoods", "boro"]) map.setLayoutProperty(l, "visibility", V.names ? "visible" : "none"); compute(); draw(); dock(); }
  });
  const SIFT = { "stn-q": ".stn li", "pl-q": ".pl li" }, sift = (q, sel) => { const w = NYC.norm(q).split(" ").filter(Boolean); document.querySelectorAll(sel).forEach(li => { const t = li.dataset.n.split(" "); li.hidden = !w.every(a => t.some(b => b.startsWith(a))); }); };
  let ft = 0;
  document.addEventListener("input", e => {
    const id = e.target.id, v = e.target.value;
    if (SIFT[id]) sift(v, SIFT[id]);
    if (id === "c-r") { const r = parseFloat(v); if (r > 0 && r <= 5000) { C.q.r = r; if (C.it) $("#dock .ch p").textContent = Rules.text(C.q, C.it); follow(); settle(); } }
    if (id === "c-alt") { const f = parseFloat(v); C.typed = v !== ""; if (Number.isFinite(f)) { C.q.alt = f * .3048; settle(); } }
    if (view && /^v-/.test(id)) { const f = v === "" ? NaN : parseFloat(v), ok = Number.isFinite(f) && f >= 0, q = view.q; if (id === "v-r") { if (ok && f > 0) q.r = f; } else if (id === "v-me") q.mine = ok ? f * .3048 : undefined; else if (q.k === "alt") q.alt = ok ? f * .3048 : undefined; else q.dist = ok ? f * MI : undefined; fillView(); return; }
    if (id === "c-find") { clearTimeout(ft); ft = setTimeout(() => finder(v), 90); }
  });
  function finder(v) {
    const box = $("#c-hits"); if (!box) return; v = v.trim(); if (!v) { box.innerHTML = ""; return; }
    const m = /(-?\d{1,2}\.\d{3,})\s*(?:,|%2C|\s)\s*(-?\d{1,3}\.\d{3,})/.exec(v), l = m ? [{ n: "Go to these coordinates", k: m[1] + ", " + m[2], lat: +m[1], lon: +m[2] }] : G.W.find(v);
    box.innerHTML = l.length ? l.map(h => `<div><button data-do="hit" data-v="${h.lon},${h.lat}"><b>${esc(h.n)}</b><small>${esc(h.k)}</small></button></div>`).join("") : `<p class="note">Nothing called that in this play area.</p>`;
  }

  /* ---------- icons ---------- */
  function icon(n) {
    const P = {
      x: "M6 6l12 12M18 6L6 18", find: "M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20 20", undo: "M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11h-3", pen: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3", bin: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13", back: "M15 5l-7 7 7 7", eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 14.8a2.8 2.8 0 100-5.6 2.8 2.8 0 000 5.6z", eyeoff: "M4 4l16 16M9.5 6a9 9 0 0112 6 13 13 0 01-2.6 3.5M6 8a13 13 0 00-3.5 4s3.500 6.500 9.500 6.500a9 9 0 004-1",
      gps: "M12 3v3M12 18v3M3 12h3M18 12h3M12 17a5 5 0 100-10 5 5 0 000 10z", layers: "M12 4l9 5-9 5-9-5zM4 13.500l8 4.500 8-4.500",
      match: "M9 17a5.500 5.500 0 100-11 5.500 5.500 0 000 11zM15 18a5.500 5.500 0 100-11 5.500 5.500 0 000 11z", measure: "M3 9h18v7H3zM7 9v3M11 9v4M15 9v3M19 9v4", thermo: "M10 14V5a2 2 0 114 0v9a4 4 0 11-4 0zM12 9v8", radar: "M12 19v-6M8.500 15a5 5 0 117 0M5.500 17.500a9 9 0 1113 0", photo: "M4 8h3.5l1.500-3h6l1.500 3H20v11H4zM12 16.500a3.300 3.300 0 100-6.600 3.300 3.300 0 000 6.600z", tent: "M12 5v5M12 10c0 5-7 3-7 9M12 10c0 5 7 3 7 9M12 10v9"
    };
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
  }

  /* ---------- shared copy ---------- */
  let syncNote = "Saved in this browser.";
  const note = t => { syncNote = t; const e = $("#sync"); if (e) e.textContent = t; };
  async function sync() {
    let db = null; try { db = window.claude && window.claude.use ? await window.claude.use("db") : null; } catch { }
    if (!db) return;
    const ref = db.doc("game/now"); let busy = false, want = false, seen = false, ro = false, fails = 0;
    push = async () => {
      if (ro) return; if (!seen || busy) { want = true; return; } busy = true; want = false;
      try { await ref.set(clone(drill ? real : S)); fails = 0; note("Saved. Anyone who can edit this page sees the same map, live."); }
      catch (e) { if (e && e.code === "invalid_argument") { ro = true; note("You can look at the shared map. Changes you make stay on this phone."); } else if (e && e.code !== "revoked" && ++fails < 6) { setTimeout(push, 4000 * fails + Math.random() * 2000); } else note("Saved in this browser."); }
      busy = false; if (want) push();
    };
    ref.onSnapshot(s => {
      const sure = !s.metadata.fromCache; if (s.metadata.hasPendingWrites) return;
      if (s.exists) {
        const r = repair(clone(s.data())), mine = drill ? real : S; if (!r) return; const m = merge(mine, r), a = JSON.stringify(sorted(m)); if (sure) seen = true;
        if (a !== JSON.stringify(sorted(mine))) { if (drill) store(KEY, real = m); else { S = m; writeLocal(); refresh(); } }
        if (sure) { if (a !== JSON.stringify(sorted(r))) push(); else note("Saved. Anyone who can edit this page sees the same map, live."); }
      } else if (sure) { seen = true; const o = drill ? real : S; if (o.su || o.qs.length) push(); }
    }, () => note("Saved in this browser."));
  }
  const sorted = o => Array.isArray(o) ? o.map(sorted) : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).sort().filter(k => o[k] !== undefined).map(k => [k, sorted(o[k])])) : o;

  if (ME) { const b = document.createElement("button"); b.id = "loc"; b.className = "ic me"; b.dataset.do = "here"; b.setAttribute("aria-label", "Show where I am"); b.innerHTML = icon("gps"); $("#top").after(b); }

  /* ---------- start ---------- */
  const say = (t, p) => { const e = $("#load-t"); if (e) e.textContent = t; const b = $("#load-b"); if (b && p !== undefined) b.style.width = Math.min(100, p * 100) + "%"; };
  let got = 0; const tick = n => { got += n; say("Loading the map of New York City", .15 + .85 * got / 693400); };
  try {
    say("Loading the map of New York City", .15);
    const fonts = Promise.race([Promise.all([document.fonts.load('500 24px "Map Medium"'), document.fonts.load('700 24px "Map Bold"')]).catch(() => { }), new Promise(r => setTimeout(r, 2500))]);
    await NYC.load(tick);
    const hot = window.claude && window.claude.hot && window.claude.hot.data; S = repair(hot && hot.S) || readLocal() || fresh(); H = mend(hot && hot.H) || readHider() || blank(); drill = mendDrill(hot && hot.drill) || readDrill();
    try { window.claude && window.claude.hot && window.claude.hot.snapshot(() => drill ? { S: real, H: { ...H, on: drill.hide }, drill } : { S, H }); } catch { }
    if (!S.area.every(a => NYC.byId.has(a))) S.area = ["nyc"];
    if (drill) { drill.hide = H.on; H.on = false; real = S; S = drill.S; if (!S.area.every(a => NYC.byId.has(a))) leave(); }      // a round that was still going
    compute(); if (drill && !hid()) { leave(); compute(); } dock(); await fonts;
    map = new maplibregl.Map({ container: "map", style: style(pic = NYC.picture()), bounds: NYC.home, fitBoundsOptions: { padding: 10 }, minZoom: 8.2, maxZoom: 18.5, maxBounds: NYC.limit, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false, fadeDuration: calm ? 0 : 150, renderWorldCopies: false });
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "© OpenStreetMap contributors, NYC Open Data, MTA" }), "top-left");
    window.hsmap = map;
    map.on("load", () => {
      ready = true; draw(); skin(); if (!C) home(); meStart(); document.body.classList.add("ready"); if ("app" in document.documentElement.dataset && innerHeight > innerWidth && $("#edge").offsetHeight > 20) setTimeout(() => toast("Blurry at the top? Delete this icon and add it again from Safari."), 900); if (C && C.q.c === "draw") { dots(); dropPin(); settle(0); } else place();
      const at = document.querySelector(".maplibregl-ctrl-attrib"); if (at) at.classList.remove("maplibregl-compact-show"), at.removeAttribute("open");
      paved = NYC.loadStreets().then(() => { map.getSource("streets").setData(NYC.streetPicture()); G.streets = 1; if (H.on || S.qs.some(q => q.k === "street")) refresh(); if (C && C.q.k === "street") { follow(); settle(0); } }).catch(() => toast("Street names didn’t load. Everything else works."));
    });
    /* fingers on the map: while one is down nothing else may move it, and nothing heavy runs */
    const rest = () => { if (!C) { if (ME && ME.cam === "new" && ME.at && resting()) toMe(); return; } if (!map.isEasing()) C.goal = null; if (late && resting()) { late = false; seat(); } if (C.due && resting()) toMe(); settle(); };
    const box = $("#map"), touch = e => { const was = finger; finger = e.touches.length; if (was && !finger) rest(); };
    for (const t of ["touchstart", "touchend", "touchcancel"]) box.addEventListener(t, touch, { passive: true, capture: true });
    box.addEventListener("mousedown", () => { finger = 1; }, true); addEventListener("mouseup", () => { if (finger) { finger = 0; rest(); } }, true);
    map.on("movestart", () => { if (C && !quiet && !(drill && C.nopin)) document.body.classList.add("stale"); quiet = false; }); map.on("move", follow); map.on("moveend", rest); map.on("dragstart", byHand);
    map.on("click", e => {
      if (C) { byHand(); if (!C.nopin) go(e.lngLat.lng, e.lngLat.lat); return; } if (view || drill && drill.over) return;
      const box = [[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]], pin = map.queryRenderedFeatures(box, { layers: ["pins"] })[0], f = map.queryRenderedFeatures(box, { layers: ["stn", "stn-x"] });
      if (pin && !(drill && f.length && map.getZoom() > 12)) { DO.show(pin.properties.id); return; }      // in practice the pins stand right on the stations you've been to, and those can still be guessed
      if (f.length && map.getZoom() > 10.5) { f.sort((a, b) => { const d = q => { const p = map.project(q.geometry.coordinates); return Math.hypot(p.x - e.point.x, p.y - e.point.y); }; return d(a) - d(b); }); card = f[0].properties.key; dock(); } else if (card) { card = null; dock(); }
    });
    if (SAT) map.on("sourcedata", e => { if (!seen && e.sourceId === "sat" && e.tile && e.tile.state === "loaded") { seen = true; setTimeout(skin); } });
    map.on("error", e => { if (e && e.sourceId === "sat" && e.error && "status" in e.error) noSat(); else console.warn(e && e.error && e.error.message); });
    new ResizeObserver(() => seat()).observe($("#dock")); let mine = false; addEventListener("pointerdown", () => { mine = true; }, { once: true, capture: true }); map.on("resize", () => { seat(true); if (!mine && ready && !C && !view) setTimeout(() => { if (!mine && !C && !view) home(); }, 60); });
    /* the slow first steps, one at a time, whenever nobody is touching anything */
    const W = G.W, jobs = [...S.adm.map(k => () => W.divs(k)), () => W.land(), inner, ...W.warm()], idle = f => window.requestIdleCallback ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 300);
    const next = () => { if (finger || C || map.isMoving()) { setTimeout(next, 1200); return; } const f = jobs.shift(); if (!f) return; try { f(); } catch (e) { console.error(e); } idle(next); }; setTimeout(next, 1200);
    sync();
  } catch (e) { console.error(e); say("The map didn’t load. Check your signal and open the page again."); const b = $("#load-b"); if (b) b.parentNode.hidden = true; }
})();
