/* world.js: what is on the ground in New York City.
   NYC.load() reads the data files, NYC.catalog lists the places you can pick as a play area, and NYC.world(...) answers
   "which museums, stations, borders... count" for the chosen play area. All positions come out as metres (x,y) from Geo. */
"use strict";
const NYC = (() => {
  const CENTRE = [-73.94, 40.70], REACH = 45000;
  const BORO = ["", "Manhattan", "The Bronx", "Brooklyn", "Queens", "Staten Island"];
  const COUNTY = ["", "New York County", "Bronx County", "Kings County", "Queens County", "Richmond County"];
  const RAIL = new Set(["Subway", "SIR", "LIRR", "Metro-North", "PATH", "AirTrain"]);
  let T, base, game, streets, units, catalog = [], byId = new Map();

  /* data/x.json, or a <script id="d-x"> in a single-file copy of the page */
  async function read(name, tick) {
    const el = document.getElementById("d-" + name);
    if (el) { const j = JSON.parse(el.textContent); el.remove(); return j; }
    const r = await fetch("data/" + name + ".json"); if (!r.ok) throw new Error(name + " " + r.status);
    if (!r.body || !tick) return r.json();
    const rd = r.body.getReader(), dec = new TextDecoder(); let s = "";
    for (;;) { const { done, value } = await rd.read(); if (done) break; tick(value.length); s += dec.decode(value, { stream: true }); }
    return JSON.parse(s + dec.decode());
  }

  async function load(tick) {
    [T, base, game] = await Promise.all([read("areas", tick), read("base", tick), read("game", tick)]);
    units = T.objects.nta.geometries;
    const u = f => units.reduce((a, g, i) => (g.properties.t < 10 && f(g.properties) && a.push(i), a), []);
    const add = (id, n, k, sub, list, alt) => { const o = { id, n, k, sub, units: list, alt: alt || "" }; catalog.push(o); byId.set(id, o); };
    add("nyc", "New York City", "City", "All five boroughs", u(() => true), "nyc big apple 5 five boroughs");
    [1, 3, 4, 2, 5].forEach(b => add("b" + b, BORO[b], "Borough", "New York City", u(p => p.b === b), COUNTY[b]));
    const cd = (id, n, sub, c, alt) => add(id, n, "Area", sub, u(p => c.includes(p.c)), alt);
    cd("lower", "Lower Manhattan", "Below about 14th St", ["MN01", "MN02", "MN03"], "downtown manhattan");
    cd("midtown", "Midtown Manhattan", "About 14th to 59th St", ["MN04", "MN05", "MN06"], "");
    cd("upper", "Upper Manhattan", "Above about 59th St", ["MN07", "MN08", "MN09", "MN10", "MN11", "MN12", "MN64"], "uptown harlem");
    const seen = new Map();
    units.forEach((g, i) => { const p = g.properties; if (p.t < 10) (seen.get(p.c) || seen.set(p.c, { p, l: [] }).get(p.c)).l.push(i); });
    [...seen].sort().forEach(([c, { p, l }]) => { if (l.length > 1) add("c" + c, p.cn, "District", BORO[p.b], l); });
    units.forEach((g, i) => { const p = g.properties; if (p.t < 10) add("n" + g.id, p.n, ["Neighborhood", , , , , "Island", "Site", "Cemetery", "Airport", "Park"][p.t] || "Place", BORO[p.b], [i]); });
    Geo.centre(CENTRE[0], CENTRE[1], REACH);
  }
  async function loadStreets(tick) { streets = await read("streets", tick); }

  const merge = list => topojson.merge(T, list.map(i => units[i]));
  const unitsOf = ids => [...new Set(ids.flatMap(id => (byId.get(id) || { units: [] }).units))];
  const areaGeo = ids => merge(unitsOf(ids));

  const norm = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  function findArea(text) {
    const q = norm(text).split(" ").filter(w => w && !["the", "of", "ny", "city", "new", "york", "nyc"].includes(w) || norm(text).length < 9 && w);
    const whole = norm(text), rank = { City: 0, Borough: 1, Area: 2, Neighborhood: 3, District: 4 };
    if (!whole) return catalog.slice(0, 9);
    if (/^(new york( city)?( ny| usa)?|nyc|ny)$/.test(whole)) return [byId.get("nyc"), ...catalog.slice(1, 6)];
    const out = [];
    for (const c of catalog) {
      const words = norm(c.n + " " + c.alt).split(" ");
      if (q.length && q.every(w => words.some(x => x.startsWith(w)))) out.push([norm(c.n) === whole ? -9 : norm(c.n).startsWith(whole) ? -4 : 0, rank[c.k] ?? 5, c]);
    }
    return out.sort((a, b) => a[0] + a[1] - b[0] - b[1] || a[2].n.length - b[2].n.length).slice(0, 14).map(o => o[2]);
  }

  /* ---- map picture ---- */
  const lls = s => Geo.unpack(s);
  const closed = s => { const r = lls(s); if (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])) r.push(r[0]); return r; };
  const feat = (geometry, properties = {}) => ({ type: "Feature", properties, geometry }), fc = features => ({ type: "FeatureCollection", features });
  const mpoly = l => ({ type: "MultiPolygon", coordinates: l.map(p => p.map(closed)) });
  function picture() {
    const label = [];
    units.forEach((g, i) => {
      const p = g.properties; if (p.t === 10) return;
      const m = merge([i]).coordinates.map(c => c[0]).sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a)))[0];
      label.push(feat({ type: "Point", coordinates: middle(m) }, { n: p.n.replace(/\((.*?)\)/g, "$1").replace("John F. Kennedy International Airport", "JFK Airport").replace(/^The Battery-Governors.*/, "The Battery and harbor islands"), t: p.t }));
    });
    const boro = [["Manhattan", -73.973, 40.7755], ["Brooklyn", -73.95, 40.647], ["Queens", -73.815, 40.715], ["The Bronx", -73.866, 40.852], ["Staten Island", -74.15, 40.583]];
    return {
      around: feat(mpoly(base.nb)), land: feat(merge(units.map((_, i) => i))), green: feat(mpoly(base.green)), cem: feat(mpoly(base.cem)), air: feat(mpoly(base.air)), lake: feat(mpoly(base.lake)),
      boro: fc(boro.map(b => feat({ type: "Point", coordinates: [b[1], b[2]] }, { n: b[0] }))), hoods: fc(label),
      /* drawn from game.track, where lines that share a tunnel sit side by side; the rules go by game.lines */
      sub: fc(game.track.map(([g, o, s]) => feat({ type: "LineString", coordinates: lls(s) }, { c: game.lines[g][1], o }))),
      rail: feat({ type: "MultiLineString", coordinates: [...game.rail.lirr, ...game.rail.mnr].map(lls) })
    };
  }
  const ringArea = r => { let s = 0; for (let i = 1; i < r.length; i++) s += r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1]; return s / 2; };
  function middle(r) { let a = 0, x = 0, y = 0; const [ox, oy] = r[0]; for (let i = 1; i < r.length; i++) { const p = r[i - 1], q = r[i], c = (p[0] - ox) * (q[1] - oy) - (q[0] - ox) * (p[1] - oy); a += c; x += (p[0] + q[0] - 2 * ox) * c; y += (p[1] + q[1] - 2 * oy) * c; } return a ? [ox + x / 3 / a, oy + y / 3 / a] : r[0]; }

  /* ---- streets ---- */
  let stLines = null, stNames = null, stComp = null;
  function buildStreets() {
    if (stLines || !streets) return;
    stLines = []; stNames = streets.n; stComp = new Map();
    for (const r of streets.s) for (let k = 3; k < r.length; k++) {
      const ll = lls(r[k]), l = Geo.line(ll); l.ll = ll; l.n = r[0]; l.c = r[1]; l.k = r[2]; stLines.push(l);
      if (l.c >= 0) (stComp.get(l.c) || stComp.set(l.c, []).get(l.c)).push(l);
    }
  }
  function streetPicture() {
    buildStreets();
    const g = new Map();
    for (const l of stLines) { const key = l.k + "|" + l.n; (g.get(key) || g.set(key, { k: l.k, n: l.n, c: [] }).get(key)).c.push(l.ll); }
    return fc([...g.values()].map(o => feat({ type: "MultiLineString", coordinates: o.c }, { k: o.k, n: o.n < 0 ? "" : stNames[o.n] })));
  }
  const SW = { west: "w", east: "e", north: "n", south: "s", avenue: "ave", av: "ave", street: "st", road: "rd", boulevard: "blvd", parkway: "pkwy", place: "pl", drive: "dr", lane: "ln", expressway: "expwy", expy: "expwy", saint: "st", first: "1", second: "2", third: "3", fourth: "4", fifth: "5", sixth: "6", seventh: "7", eighth: "8", ninth: "9", tenth: "10", eleventh: "11", twelfth: "12", americas: "americas", square: "sq" };
  const normStreet = s => norm(s).split(" ").map(w => w.replace(/^(\d+)(st|nd|rd|th)$/, "$1")).map(w => SW[w] || w).join(" ");
  let stIndex = null;
  /* "Broadway & W 72 St" to corner points */
  function corners(text) {
    const m = text.split(/\s*(?:&|\band\b|\bat\b|\/|@|\+)\s*/i).map(s => s.trim()).filter(Boolean); if (m.length !== 2 || !streets) return [];
    buildStreets();
    if (!stIndex) { stIndex = []; for (const [c, l] of stComp) if (l[0].k !== 4) stIndex.push([normStreet(stNames[l[0].n]), c, l]); }
    const pick = q => { q = normStreet(q); const bare = q.replace(/ (st|ave|rd|blvd|pl|dr|ln|pkwy)$/, ""); return stIndex.filter(([n]) => { const u = n.replace(/^[nsew] /, ""); return n === q || u === q || (bare === q && (n.startsWith(q + " ") || u.startsWith(q + " ") || n === q)); }); };
    const A = pick(m[0]), B = pick(m[1]), out = [];
    if (A.length * B.length > 60000) return [];
    const box = l => l.reduce((b, q) => [Math.min(b[0], q.b[0]), Math.min(b[1], q.b[1]), Math.max(b[2], q.b[2]), Math.max(b[3], q.b[3])], [1e9, 1e9, -1e9, -1e9]);
    const BB = B.map(b => box(b[2]));
    for (const a of A) {
      const ab = box(a[2]);
      B.forEach((b, i) => {
        if (a[1] === b[1]) return; const bb = BB[i]; if (ab[0] > bb[2] + 25 || bb[0] > ab[2] + 25 || ab[1] > bb[3] + 25 || bb[1] > ab[3] + 25) return;
        let best = [35];
        for (const l of a[2]) for (const v of dense(l.p, 25)) { if (v[0] < bb[0] - 40 || v[0] > bb[2] + 40 || v[1] < bb[1] - 40 || v[1] > bb[3] + 40) continue; const h = Geo.nearestOnLines(b[2], v[0], v[1]); if (h.d < best[0]) best = [h.d, h.x, h.y]; }
        if (best.length > 1) { const p = Geo.inv(best[1], best[2]); out.push({ n: stNames[a[2][0].n] + " & " + stNames[b[2][0].n], lon: p[0], lat: p[1], x: best[1], y: best[2] }); }
      });
    }
    return out.slice(0, 12);
  }
  function dense(p, step) {
    const o = [p[0]];
    for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / step); for (let k = 1; k <= n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    return o;
  }
  /* the ground nearer to one named street than to any other street or path */
  function streetGround(comp) {
    const own = stComp.get(comp), C = 300, cells = new Set(), S = [];
    for (const l of own) for (const v of dense(l.p, 16)) { S.push({ x: v[0], y: v[1], g: 1 }); const i = Math.floor(v[0] / C), j = Math.floor(v[1] / C); for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) cells.add((i + a) * 1e4 + j + b); }
    let B = [1e9, 1e9, -1e9, -1e9]; for (const l of own) B = [Math.min(B[0], l.b[0]), Math.min(B[1], l.b[1]), Math.max(B[2], l.b[2]), Math.max(B[3], l.b[3])];
    for (const l of stLines) {
      if (l.c < 0 || l.c === comp || l.k === 5 || l.b[0] > B[2] + 1500 || l.b[2] < B[0] - 1500 || l.b[1] > B[3] + 1500 || l.b[3] < B[1] - 1500) continue;
      for (const v of dense(l.p, 16)) if (cells.has(Math.floor(v[0] / C) * 1e4 + Math.floor(v[1] / C))) S.push({ x: v[0], y: v[1], g: 0 });
    }
    return Geo.ground(S, s => s.g === 1);
  }

  /* ---- elevation ---- */
  let demV = null;
  function dem() {
    if (demV) return demV;
    const { w, h, k, d, z, x, y, step } = game.dem, v = new Float32Array(w * h); let n = 0; const val = c => c > 92 ? c - 36 : c - 35;
    for (let i = 0; i < d.length; i++) { const c = d.charCodeAt(i); if (c === 33) { n += val(d.charCodeAt(++i)); continue; } v[n++] = (val(c) / k) ** 2; }
    const N = 256 * 2 ** z, ll = (i, j) => { const X = x + (i + .5) * step, Y = y + (j + .5) * step; return [X / N * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / N))) * 180 / Math.PI]; };
    return demV = {
      at(lon, lat) {
        const X = ((lon + 180) / 360 * N - x) / step - .5, r = lat * Math.PI / 180, Y = ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * N - y) / step - .5, i = Math.floor(X), j = Math.floor(Y);
        if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return 0; const a = X - i, b = Y - j, q = j * w + i;
        return (v[q] * (1 - a) + v[q + 1] * a) * (1 - b) + (v[q + w] * (1 - a) + v[q + w + 1] * a) * b;
      },
      below: m => Geo.below(v, w, h, m, (i, j) => { const p = ll(i, j); return Geo.fwd(p[0], p[1]); })
    };
  }

  /* ---- parks: each one is a shape, not a point ---- */
  let green = null;
  const parkShapes = () => green || (green = game.poi.park.map(p => {
    const rings = p.slice(5).map(s => { const r = lls(s); r.push(r[0]); return r; }), g = []; for (const r of rings) if (ringArea(r) > 0 || !g.length) g.push([r]); else g[g.length - 1].push(r);      // outlines run one way round, holes the other
    return { z: rings.map(r => Geo.ring(r.slice(0, -1))), l: rings.map(Geo.line), g };
  }));
  const around = l => l.reduce((b, q) => [Math.min(b[0], q.b[0]), Math.min(b[1], q.b[1]), Math.max(b[2], q.b[2]), Math.max(b[3], q.b[3])], [1e9, 1e9, -1e9, -1e9]);

  const shapes = new Map();
  const shapeOf = list => { const k = list.join(); return shapes.get(k) || shapes.set(k, Geo.shape(merge(list))).get(k); };
  let isles = null;
  /* the named landmasses, a little oversized so a shoreline point still falls inside its own */
  const islands = () => isles || (isles = game.land.map(l => { const p = Geo.fwd(l[2], l[1]), z = shapeOf(units.reduce((a, u, i) => (u.properties.t < 10 && a.push(i), a), [])).find(r => Geo.inside([r], p[0], p[1])); return { n: l[0], z: z ? Geo.grow([z], 25) : [] }; }));

  /* ---- everything inside one play area ----
     Matching and tentacles count what is in play (and all three airports). Measuring counts everything, in play or not: pass all = true. */
  function world(area, S) {
    const W = { name: "New York City", area }, B = Geo.bounds(area), wide = Geo.probe(Geo.grow(area, 140)), memo = {};
    const inB = (x, y, m) => x > B[0] - m && x < B[2] + m && y > B[1] - m && y < B[3] + m;
    const has = p => inB(p.x, p.y, 150) && wide.inside(p.x, p.y);
    const P = (n, lat, lon) => { const [x, y] = Geo.fwd(lon, lat); return { n, x, y, lon, lat, key: n + "|" + lat + "|" + lon }; };
    const once = (k, f) => memo[k] ?? (memo[k] = f());
    const city = Geo.area(area) > 7e8;

    const known = cat => once("k" + cat, () => {
      const o = S.places[cat] || {}, off = o.off || {}, park = cat === "park", make = (p, out) => { const q = P(p[0], p[1], p[2]); q.off = !!off[q.key]; q.out = !!out; return q; };
      const l = (game.poi[cat] || []).map((p, i) => {
        const q = make(p, park && p[4]); q.in = !q.out && (cat === "airport" || has(q));
        if (park) { Object.assign(q, parkShapes()[i]); q.b = around(q.l); q.ac = p[3]; q.small = p[3] < S.parkMin; if (!q.in && !q.out) q.in = q.l.some(r => r.p.some(v => inB(v[0], v[1], 150) && wide.inside(v[0], v[1]))); }
        return q;
      });
      for (const p of game.out[cat] || []) l.push(make(p, true));
      for (const a of o.add || []) { const q = make(a); q.mine = q.in = true; if (park) { q.ac = 0; q.z = Geo.circle(q.x, q.y, 40, 24); q.l = [Geo.lineXY([...q.z[0], q.z[0][0]].map(p => [p.X / Geo.SC, p.Y / Geo.SC]))]; q.b = q.l[0].b; q.g = Geo.toGeo(q.z).coordinates; } l.push(q); }
      return l;
    });
    W.pois = (cat, all) => all ? known(cat) : once("p" + cat, () => known(cat).filter(p => p.in));
    W.sites = (cat, all) => once("s" + cat + !!all, () => W.pois(cat, all).filter(p => !p.off && !p.small));

    /* the nearest park to a spot: the one you stand in, or else the one whose edge is closest */
    const parks = all => once("pk" + !!all, () => { const l = W.sites("park", all), e = l.flatMap((p, i) => p.l.map(r => ({ p: r.p, b: r.b, i }))); return { l, e, z: once("pz" + !!all, () => Geo.union(l.flatMap(p => p.z))) }; });
    W.parkAt = (x, y, all) => {
      const { l, e } = parks(all); let best = -1;
      l.forEach((p, i) => { if (x >= p.b[0] && x <= p.b[2] && y >= p.b[1] && y <= p.b[3] && (best < 0 || p.ac < l[best].ac) && Geo.inside(p.z, x, y)) best = i; });
      if (best >= 0) return { i: best, at: l[best], d: 0, x, y }; const h = Geo.nearestOnLines(e, x, y); return h.i < 0 ? null : { i: e[h.i].i, at: l[e[h.i].i], d: h.d, x: h.x, y: h.y };
    };
    /* The ground whose nearest park is number i. Its rivals are found on a coarse net of all park edges, then the borders are drawn on a fine one. */
    const rivals = () => once("rv", () => {
      const { l } = parks(), S = []; l.forEach((p, g) => p.l.forEach(r => dense(r.p, 60).forEach(v => S.push([v[0], v[1], g]))));
      const { triangles: T } = d3.Delaunay.from(S), near = l.map(() => new Set()); for (let i = 0; i < T.length; i++) { const a = S[T[i]][2], b = S[T[i % 3 === 2 ? i - 2 : i + 1]][2]; if (a !== b) { near[a].add(b); near[b].add(a); } } return near;
    });
    /* slow first steps, for the page to take one at a time while nothing else is going on */
    W.warm = () => [() => parks(), rivals, () => parks(true), () => field("park")];
    W.parkGround = i => once("pg" + i, () => {
      const { l } = parks(), near = rivals(), set = new Set([i]), S = []; for (const a of near[i]) { set.add(a); for (const b of near[a]) set.add(b); }
      for (const g of set) for (const r of l[g].l) for (const v of dense(r.p, 12)) S.push({ x: v[0], y: v[1], g });
      const rest = [...set].filter(g => g !== i), own = Geo.minus(l[i].z, rest.filter(g => l[g].ac < l[i].ac).flatMap(g => l[g].z));
      return Geo.union([...Geo.minus(Geo.ground(S, s => s.g === i), rest.flatMap(g => l[g].z)), ...own]);
    });

    /* three shuttles share the letter S, far apart from each other */
    const shuttle = lat => lat > 40.74 ? "S 42 St" : lat > 40.65 ? "S Franklin Av" : "S Rockaway Park";
    const every = game.stations.map(s => { const q = P(s[0], s[1], s[2]); q.sys = s[3]; q.lines = s[4].length ? s[4].map(l => l === "S" ? shuttle(s[1]) : l) : [s[3]]; return q; }), all = every.filter(has);
    W.stations = all.filter(s => S.sys.includes(s.sys));
    W.rail = [...every.filter(s => RAIL.has(s.sys)), ...game.out.rail.map(s => P(s[0], s[1], s[2]))];
    W.colour = {}; for (const l of game.lines) for (const r of l[2]) for (const n of r === "S" ? [r, shuttle(41), shuttle(40.7), shuttle(40)] : [r]) W.colour[n] = l[1];
    const rank = l => l.length < 2 ? 0 : l[1] === " " ? 1 : l === "SIR" ? 2 : 3;
    W.lines = [...new Set(W.stations.flatMap(s => s.lines))].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));

    /* keep only the parts of a line that lie within m metres of the play area */
    const clipTo = (list, m) => {
      const L = list.map(s => Geo.line(lls(s))); if (city) return L;
      const near = Geo.grow(area, m), out = [];
      for (const l of L) {
        if (l.b[0] > B[2] + m || l.b[2] < B[0] - m || l.b[1] > B[3] + m || l.b[3] < B[1] - m) continue;
        let run = []; const flush = () => { if (run.length > 1) out.push(Geo.lineXY(run)); run = []; };
        for (const v of dense(l.p, 120)) inB(v[0], v[1], m) && Geo.inside(near, v[0], v[1]) ? run.push(v) : flush();
        flush();
      }
      return out;
    };
    /* what measuring questions measure to. All of it, inside the play area or not. "div1" and "div2" are the edges of whatever the 1st and 2nd divisions are set to. */
    const lines = l => l.map(s => Geo.line(lls(s))), between = key => topojson.mesh(T, T.objects.nta, (a, b) => a !== b && key(a) !== key(b)).coordinates.map(c => Geo.line(c));
    const border = d => d === "state" ? lines(game.state) : d === "city" ? lines([game.state[0], ...game.county.slice(7)]) : [...lines([...game.state, ...game.county]), ...(d === "district" ? between(g => g.properties.c) : d === "hood" ? between(g => g.id) : [])];
    W.edge = k => once("e" + k, () => k === "park" ? parks(true).e : k === "water" ? lines([...game.shore, ...game.water.map(w => w[1])]) : k === "state" ? border(S.adm[0]) : k === "county" ? border(S.adm[1]) : lines(game[k]));

    const field = k => once("f" + k, () => Geo.field(W.edge(k), B, k === "park" ? 50 : 70));
    /* the ground within d metres of one of those lines */
    W.reach = (k, d) => {
      if (k === "park" && d <= 200) return d < 2 ? parks(true).z : Geo.swell(parks(true).l, d);
      const e = W.edge(k), z = e.reduce((a, l) => a + l.p.length, 0) > 1500 && d > 200 ? field(k)(d) : Geo.near(e, d);
      return k === "park" ? Geo.union([...z, ...parks(true).z]) : z;
    };
    /* Canada is some 245 miles off, and from anywhere in the city its nearest point is the same corner of the border, out in Lake Ontario */
    W.canada = () => [game.intl[1], game.intl[0]];
    W.toCanada = (lon, lat) => Geo.geodesic([lon, lat], W.canada());
    W.nearCanada = d => {
      const g = once("ca", () => { const h = 1500, x0 = B[0] - 3 * h, y0 = B[3] + 3 * h, w = Math.ceil((B[2] - B[0]) / h) + 7, n = Math.ceil((B[3] - B[1]) / h) + 7, v = new Float64Array(w * n); for (let j = 0; j < n; j++) for (let i = 0; i < w; i++) { const p = Geo.inv(x0 + i * h, y0 - j * h); v[j * w + i] = W.toCanada(p[0], p[1]); } return { v, w, n, at: (i, j) => [x0 + i * h, y0 - j * h] }; });
      return Geo.below(g.v, g.w, g.n, d, g.at);
    };

    /* administrative divisions and islands as shapes */
    const split = (k, key, name) => once("a" + k, () => {
      const g = new Map(); units.forEach((u, i) => { if (u.properties.t < 10) { const id = key(u.properties, u); (g.get(id) || g.set(id, { n: name(u.properties), l: [] }).get(id)).l.push(i); } });
      return [...g.values()].map(o => ({ n: o.n, z: shapeOf(o.l) })).filter(o => city || Geo.area(Geo.and(o.z, area)) > 4000);
    });
    W.divs = k => k === "state" ? [{ n: "New York State", z: area }] : k === "city" ? [{ n: "New York City", z: area }]
      : k === "district" ? split(k, p => p.c, p => p.cn) : k === "hood" ? split(k, (p, u) => u.id, p => p.n)
      : k === "county" ? W.divs("borough").map(o => ({ n: COUNTY[BORO.indexOf(o.n)], z: o.z })) : split("borough", p => p.b, p => BORO[p.b]);
    W.land = () => once("land", () => {
      const g = new Map();
      for (const r of area) {
        if (Geo.area([r]) < 4000) continue; const c = r[0], x = c.X / Geo.SC, y = c.Y / Geo.SC;
        const m = islands().find(m => Geo.inside(m.z, x, y)) || { n: "Small island at " + Math.round(x) + "," + Math.round(y) };
        (g.get(m.n) || g.set(m.n, { n: m.n, z: [] }).get(m.n)).z.push(r);
      }
      return [...g.values()];
    });

    /* where two lines share a tunnel or run side by side, the ground beside them counts for both */
    W.metro = () => once("metro", () => {
      const S = [], cell = new Map(), Q = 45, key = (x, y) => Math.floor(x / Q) * 1e5 + Math.floor(y / Q);
      game.lines.forEach((l, g) => l.slice(3).forEach(s => clipTo([s], 200).forEach(q => dense(q.p, 40).forEach(v => S.push({ x: v[0], y: v[1], g, all: new Set([g]) })))));
      for (const s of S) { const k = key(s.x, s.y); (cell.get(k) || cell.set(k, []).get(k)).push(s); }
      for (const s of S) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const t of cell.get(key(s.x + a * Q, s.y + b * Q)) || []) if (t.g !== s.g && (t.x - s.x) ** 2 + (t.y - s.y) ** 2 < Q * Q) s.all.add(t.g);
      return { S, groups: game.lines.map((l, g) => ({ g, id: l[0], n: l[2].join(" "), routes: l[2], c: l[1] })).filter(o => S.some(s => s.g === o.g)), ground: g => once("mg" + g, () => Geo.ground(S, s => s.all.has(g))) };
    });

    W.streetsReady = () => !!streets;
    W.nearestStreet = (x, y) => { buildStreets(); if (!stLines) return null; const L = once("stl", () => stLines.filter(l => l.c >= 0 && l.k !== 5)), h = Geo.nearestOnLines(L, x, y); return h.i < 0 ? null : { comp: L[h.i].c, n: stNames[L[h.i].n], kind: L[h.i].k, d: h.d, x: h.x, y: h.y }; };
    W.streetGround = c => once("sg" + c, () => { buildStreets(); return streetGround(c); });
    W.streetLines = c => { buildStreets(); return (stComp.get(c) || []).map(l => l.ll); };
    W.altitude = (lon, lat) => dem().at(lon, lat);
    W.below = m => dem().below(m);
    W.hoodOf = (x, y) => { const h = split("hood", (p, u) => u.id, p => p.n).find(o => Geo.inside(o.z, x, y)); return h ? h.n : ""; };

    /* search box: stations, places, neighborhoods, corners */
    W.find = text => {
      const q = norm(text); if (!q) return [];
      const w = q.split(" "), hit = n => { const t = norm(n).split(" "); return w.every(a => t.some(b => b.startsWith(a))); }, out = corners(text).map(c => ({ ...c, k: W.hoodOf(c.x, c.y) || "Corner" }));
      const push = (l, k) => l.forEach(p => { if (hit(p.n)) out.push({ n: p.n, k: typeof k === "function" ? k(p) : k, lon: p.lon, lat: p.lat, s: norm(p.n).startsWith(q) ? 0 : 1 }); });
      push(all, s => s.sys === "Subway" ? "Subway " + s.lines.map(l => l[0] === "S" && l !== "SIR" ? "S" : l).join(" ") : s.sys);
      const kind = { airport: "Airport", museum: "Museum", park: "Park", zoo: "Zoo", aquarium: "Aquarium", amusement: "Amusement park", cinema: "Movie theater", hospital: "Hospital", library: "Library", golf: "Golf course", mountain: "Hill", consulate: "Consulate" };
      for (const c in kind) push(W.pois(c), kind[c]);
      return out.sort((a, b) => (a.s || 0) - (b.s || 0)).slice(0, 20);
    };
    return W;
  }
  return { load, loadStreets, areaGeo, findArea, picture, streetPicture, world, CENTRE, get catalog() { return catalog; }, byId, unitsOf, norm, home: [[-74.27, 40.49], [-73.68, 40.92]], limit: [[-75.0, 40.08], [-73.0, 41.45]] };
})();
