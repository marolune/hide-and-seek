/* rules.js: the map questions from the seekers' notepad and what each answer means on the ground.
   Rules.compile(q, W, S) turns one question into { z, keep }: z is a shape, and the hider is inside it (keep "in") or outside it ("out"). */
"use strict";
const Rules = (() => {
  const MI = Geo.MILE;
  const CATS = [
    { id: "match", n: "Matching", draws: 3, ask: "Is your nearest ___ the same as my nearest ___?", cost: "Hider draws 3, keeps 1", yes: "Yes, the same", no: "No, different" },
    { id: "measure", n: "Measuring", draws: 3, ask: "Compared to me, are you closer to or further from ___?", cost: "Hider draws 3, keeps 1", yes: "Closer", no: "Further" },
    { id: "thermo", n: "Thermometer", draws: 2, ask: "I’ve just traveled (at least) ___. Am I hotter or colder?", cost: "Hider draws 2, keeps 1", yes: "Hotter", no: "Colder" },
    { id: "radar", n: "Radar", draws: 2, ask: "Are you within ___ of me?", cost: "Hider draws 2, keeps 1", yes: "Yes", no: "No" },
    { id: "tent", n: "Tentacles", draws: 4, ask: "Of all the ___ within ___ of me, which are you closest to?", cost: "Hider draws 4, keeps 2" },
    { id: "photo", n: "Photos", draws: 1, ask: "Send a photo of ___.", cost: "Hider draws 1" }
  ];
  const POI = {
    airport: ["Commercial airport", "commercial airport"], mountain: ["Mountain", "mountain"], park: ["Park", "park"], amusement: ["Amusement park", "amusement park"], zoo: ["Zoo", "zoo"], aquarium: ["Aquarium", "aquarium"],
    golf: ["Golf course", "golf course"], museum: ["Museum", "museum"], cinema: ["Movie theater", "movie theater"], hospital: ["Hospital", "hospital"], library: ["Library", "library"], consulate: ["Foreign consulate", "foreign consulate"]
  };
  const PLURAL = { airport: "airports", mountain: "mountains", park: "parks", amusement: "amusement parks", zoo: "zoos", aquarium: "aquariums", golf: "golf courses", museum: "museums", cinema: "movie theaters", hospital: "hospitals", library: "libraries", consulate: "consulates" };
  const poi = k => ({ k, n: POI[k][0], w: POI[k][1], poi: true });
  /* in the order of the notepad pages */
  const ITEMS = {
    match: [
      ["Transit", [poi("airport"), { k: "line", n: "Transit line", w: "transit line" }, { k: "name", n: "Station’s name length", w: "station’s name length" }, { k: "street", n: "Street or path", w: "street or path" }]],
      ["Administrative divisions", [1, 2, 3, 4].map(i => ({ k: "adm" + i, n: ["1st", "2nd", "3rd", "4th"][i - 1] + " admin. division", w: ["1st", "2nd", "3rd", "4th"][i - 1] + " administrative division", adm: i }))],
      ["Natural", [poi("mountain"), { k: "land", n: "Landmass", w: "landmass" }, poi("park")]],
      ["Places of interest", ["amusement", "zoo", "aquarium", "golf", "museum", "cinema"].map(poi)],
      ["Public utilities", ["hospital", "library", "consulate"].map(poi)]
    ],
    measure: [
      ["Transit", [poi("airport"), { k: "hsr", n: "High speed train line", w: "a high speed train line" }, { k: "rail", n: "Rail station", w: "a rail station" }]],
      ["Borders", [{ k: "intl", n: "International border", w: "an international border" }, { k: "state", n: "1st admin. div. border", w: "a 1st admin. division border" }, { k: "county", n: "2nd admin. div. border", w: "a 2nd admin. division border" }]],
      ["Natural", [{ k: "alt", n: "Sea level", w: "sea level" }, { k: "water", n: "Body of water", w: "a body of water" }, { k: "coast", n: "Coastline", w: "a coastline" }, poi("mountain"), poi("park")]],
      ["Places of interest", ["amusement", "zoo", "aquarium", "golf", "museum", "cinema"].map(poi)],
      ["Public utilities", ["hospital", "library", "consulate"].map(poi)]
    ],
    thermo: [["Distance traveled", [[.5, "SML"], [3, "SML"], [10, "ML"], [50, "L"]].map(([r, z]) => ({ k: "d", r, z, n: miles(r) }))]],
    radar: [["Distance", [.25, .5, 1, 3, 5, 10, 25, 50, 100].map(r => ({ k: "r", r, n: miles(r) })).concat({ k: "r", r: 0, n: "Choose" })]],
    tent: [["Within 1 mile", ["museum", "library", "cinema", "hospital"].map(k => ({ ...poi(k), n: PLURAL[k][0].toUpperCase() + PLURAL[k].slice(1), r: 1, z: "ML" }))],
      ["Within 15 miles", [{ k: "metro", n: "Metro lines", w: "metro lines", r: 15, z: "L" }, ...["zoo", "aquarium", "amusement"].map(k => ({ ...poi(k), n: PLURAL[k][0].toUpperCase() + PLURAL[k].slice(1), r: 15, z: "L" }))]]]
  };
  /* the photo page, word for word: never touches the map, only the log */
  const snap = (z, l) => l.map(([k, n, d]) => ({ k, n, d, z }));
  ITEMS.photo = [
    ["All games", snap("SML", [
      ["tree", "A Tree", "Must include the entire tree."],
      ["sky", "The Sky", "Place phone on ground, shoot directly up."],
      ["you", "You", "Selfie mode. Arm parallel to the ground, fully extended."],
      ["street", "Widest Street", "Must include both sides of the street."],
      ["tallest", "Tallest Structure in Your Sightline", "Tallest from your current perspective/sightline. Must include top and both sides. The top must be in the top ⅓ of the frame."],
      ["building", "Any Building Visible from Station", "Must stand directly outside transit station entrance. If multiple entrances, you may choose. Must include roof, both sides, with the top of building in top ⅓ of the frame."]
    ])],
    ["Add for medium & large", snap("ML", [
      ["tower", "Tallest Building Visible from Station", "Tallest from your perspective/sightline. Must stand directly outside transit station entrance. If multiple entrances, you may choose. Must include roof, both sides, with the top of building in top ⅓ of the frame."],
      ["trace", "Trace Nearest Street/Path", "Street/path must be visible on mapping app. Trace intersection to intersection."],
      ["two", "Two Buildings", "Must include bottom and up to four stories."],
      ["dining", "Restaurant Interior", "No zoom. Must take the picture through the window from outside the restaurant."],
      ["platform", "Train Platform", "Must include a 5' x 5' section with three distinct elements."],
      ["park", "Park", "No zoom, phone perpendicular to ground. Must stand 5' from any obstruction."],
      ["grocery", "Grocery Store Aisle", "No zoom. Stand at the end of the aisle, shoot directly down."],
      ["worship", "Place of Worship", "Must include a 5' x 5' section with three distinct elements."]
    ])],
    ["Add for large", snap("L", [
      ["half", "½ Mile of Streets Traced", "Must be continuous, including 5 turns, no doubling back. Send N-S oriented. Streets must appear on mapping app."],
      ["mountain", "Tallest Mountain Visible from Station", "Tallest from your perspective/sightline. Max 3× zoom. Top of mountain must be in top ⅓ of frame."],
      ["water", "Biggest Body of Water in Your Zone", "Max 3× zoom. Must include either both sides of body of water or the horizon."],
      ["five", "Five Buildings", "Must include bottom & up to four stories."]
    ])]
  ];
  function miles(r) { return r === .25 ? "¼ mile" : r === .5 ? "½ mile" : r === 1 ? "1 mile" : +(+r).toFixed(2) + " miles"; }
  const span = r => r < .2 ? Math.round(r * 528) * 10 + " ft" : miles(r);
  const item = (c, k, r) => { for (const [, l] of ITEMS[c]) for (const i of l) if (i.k === k && (c === "match" || c === "measure" || i.r === r || (c === "radar" && i.r === 0 && !l.some(j => j.r === r)))) return i; return null; };
  const an = w => /^(a|an) /.test(w) || w === "sea level" ? w : (/^[aeiou]/i.test(w) ? "an " : "a ") + w;
  const dist = m => m < 160 ? Math.round(m / .3048 / 10) * 10 + " ft" : (m / MI < 10 ? (m / MI).toFixed(2) : (m / MI).toFixed(1)) + " mi";
  const feet = m => Math.round(m / .3048);
  const ADM = { state: "State", county: "County", city: "City", borough: "Borough", district: "Community district", hood: "Neighborhood" };

  /* the wording of a question, blanks filled in */
  function text(q, it) {
    const w = it.w;
    if (q.k === "line") return q.line ? `I’m on the ${lineName(q.line)}. Does it stop at your station?` : "Does the train I’m on stop at your station?";
    if (q.c === "match") return q.k === "name" ? "Is your nearest station’s name length the same as my nearest station’s name length?" : `Is your nearest ${w} the same as my nearest ${w}?`;
    if (q.c === "measure") return `Compared to me, are you closer to or further from ${an(w)}?`;
    if (q.c === "thermo") return `I’ve just traveled (at least) ${miles(q.r)}. Am I hotter or colder?`;
    if (q.c === "radar") return `Are you within ${q.r ? miles(q.r) : "___"} of me?`;
    return `Of all the ${(PLURAL[q.k] || w)} within ${miles(q.r)} of me, which are you closest to?`;
  }

  /* How many of this item are in play; null when counting makes no sense */
  function count(c, it, W, S) {
    if (it.poi) return W.sites(it.k, c === "measure").length;
    if (it.adm) return W.divs(S.adm[it.adm - 1]).length;
    if (it.k === "land") return W.land().length;
    if (it.k === "line") return W.lines.length;
    if (it.k === "name") return W.stations.length;
    if (it.k === "rail") return W.rail.length;
    if (it.k === "metro") return W.metro().groups.length;
    return null;
  }

  const inDiv = (l, x, y) => { let b = l.find(o => Geo.inside(o.z, x, y)); if (b) return b; let d = Infinity; for (const o of l) for (const r of o.z) for (const p of r) { const e = Math.hypot(p.X / Geo.SC - x, p.Y / Geo.SC - y); if (e < d) { d = e; b = o; } } return b; };

  /* What the pin alone tells you: the nearest place, its distance, the line to draw. Cheap enough to run while the map moves. */
  function look(q, W, S) {
    if (!q.p) return { d: q.dist, alt: q.alt };                       // the hider may only know a distance
    const [x, y] = Geo.fwd(q.p[0], q.p[1]), it = item(q.c, q.k, q.r);
    const site = (l) => { if (!l.length) return { none: true }; const h = Geo.nearest(l, x, y); return { x, y, i: h.i, d: h.d, at: l[h.i], to: l[h.i] }; };
    if (q.c === "radar" || q.c === "thermo") return { x, y };
    if (q.c === "tent") {
      const R = q.r * MI;
      if (q.k === "metro") return { x, y, list: near(W.metro().S, W.metro().groups, x, y, R) };
      return { x, y, list: W.sites(q.k).map(s => ({ s, d: Math.hypot(s.x - x, s.y - y) })).filter(o => o.d <= R).sort((a, b) => a.d - b.d) };
    }
    if (q.k === "park") { const h = W.parkAt(x, y, q.c === "measure"); return h ? { x, y, i: h.i, d: h.d, at: h.at, to: { x: h.x, y: h.y } } : { none: true }; }
    if (it.poi) return site(W.sites(q.k, q.c === "measure"));
    if (q.k === "intl") { const [lon, lat] = W.canada(); return { x, y, d: W.toCanada(q.p[0], q.p[1]), to: { lon, lat } }; }
    if (q.k === "rail") return site(W.rail);
    if (q.k === "name") { const o = site(W.stations); if (o.at) o.len = [...o.at.n].length; return o; }
    if (it.adm) { const l = W.divs(S.adm[it.adm - 1]); return l.length ? { x, y, div: inDiv(l, x, y), many: l.length } : { none: true }; }
    if (q.k === "land") { const l = W.land(); return l.length ? { x, y, div: inDiv(l, x, y), many: l.length } : { none: true }; }
    if (q.k === "street") { const h = W.nearestStreet(x, y); return h ? { x, y, d: h.d, at: { n: h.n }, to: h, comp: h.comp } : { none: true, wait: !W.streetsReady() }; }
    if (q.k === "alt") return { x, y, alt: q.alt ?? W.altitude(q.p[0], q.p[1]) };
    if (q.k === "line") return { x, y };
    const e = W.edge(q.k === "coast" ? (q.shore ? "shore" : "coast") : q.k);
    if (!e.length) return { none: true };
    const h = Geo.nearestOnLines(e, x, y); return { x, y, d: h.d, to: h };
  }
  function near(S, groups, x, y, R) {
    const best = new Map(); for (const s of S) { const d = (s.x - x) ** 2 + (s.y - y) ** 2; if (d < (best.get(s.g) ?? Infinity)) best.set(s.g, d); }
    return groups.map(g => ({ s: g, d: Math.sqrt(best.get(g.g)) })).filter(o => o.d <= R).sort((a, b) => a.d - b.d);
  }
  const zone = S => (S.size === "L" ? .5 : .25) * MI;

  /* Transit lines. The hider's own station decides, and they never leave its zone, so these answers are about hiding zones and nothing else.
     Yes leaves the zones of the stations that fit. No crosses out the zones of the stations that don't, except where one that does reaches too: no true hiding spot is ever lost.
     more: the other answers about lines, so that two of them together never leave a strip standing that belongs to no possible station. */
  const onLine = (s, l) => l === "S" ? s.lines.some(x => /^S( |$)/.test(x)) : s.lines.includes(l);      // a plain S is from an older save, before the three shuttles were told apart
  const lineName = l => /^S ./.test(l) ? l.slice(2) + " shuttle" : l;
  /* Practice adds one more kind: a guess that was wrong (c "not"). It rules out that station, and any other entrance to the same place. */
  const SAME = 150, stands = (s, o) => { if (o.c !== "not") return onLine(s, o.line) === (o.a === "yes"); const [x, y] = Geo.fwd(o.p[0], o.p[1]); return Math.hypot(s.x - x, s.y - y) >= SAME; };
  function byLine(q, W, S, more = []) {
    const all = [...more, q], fits = s => all.every(o => stands(s, o)), ok = W.stations.filter(fits), z = Geo.circles(ok, zone(S)), only = new Set(ok.map(s => s.key));
    return all.some(o => o.a === "yes") ? { z, keep: "in", only } : { z: Geo.minus(Geo.circles(W.stations.filter(s => !fits(s)), zone(S)), z), keep: "out", only };
  }

  function compile(q, W, S, more) {
    if (q.a === "null" || q.a === "veto" || q.c === "photo") return { z: [], keep: "all" };
    if (q.c === "not") return byLine(q, W, S, more);
    if (q.c === "draw" || q.c === "look") return { z: q.k === "circle" ? Geo.circle(...Geo.fwd(q.p[0], q.p[1]), q.r * MI, 240) : Geo.tidy([Geo.ring(q.ring)]), keep: q.a === "yes" ? "in" : "out" };
    if (q.c === "end") return { z: Geo.circle(...Geo.fwd(q.p[0], q.p[1]), zone(S), 240), keep: "in", only: new Set([q.key]) };
    const it = item(q.c, q.k, q.r); if (!it) return { z: [], keep: "all" };
    const L = look(q, W, S), io = q.a === "yes" ? "in" : "out"; let z = null;
    if (L.none) return { z: [], keep: "all", none: true };
    if (q.c === "radar") return { z: Geo.circle(L.x, L.y, q.r * MI, 240), keep: io, L };
    if (q.c === "thermo") {
      if (!q.p2) return { z: [], keep: "all" };
      const [x, y] = Geo.fwd(q.p2[0], q.p2[1]); if (Math.hypot(x - L.x, y - L.y) < 5) return { z: [], keep: "all" };
      return { z: Geo.nearer({ x: L.x, y: L.y }, { x, y }), keep: io, L };
    }
    if (q.c === "tent") {
      const ring = Geo.circle(L.x, L.y, q.r * MI, 240);
      if (q.a === "none") return { z: ring, keep: "out", L };
      if (q.k === "metro") { const o = L.list.find(o => o.s.id === q.a); return o ? { z: Geo.and(W.metro().ground(o.s.g), ring), keep: "in", L } : { z: [], keep: "all", lost: true }; }
      const l = L.list.map(o => o.s), i = l.findIndex(s => s.key === q.a);
      return i < 0 ? { z: [], keep: "all", lost: true } : { z: Geo.and([Geo.cell(l, i)], ring), keep: "in", L };
    }
    if (q.c === "match") {
      if (q.k === "park") z = W.parkGround(L.i);
      else if (it.poi) z = [Geo.cell(W.sites(q.k), L.i)];
      else if (q.k === "name") z = Geo.cells(W.stations, s => [...s.n].length === L.len);
      else if (q.k === "street") z = W.streetGround(L.comp);
      else if (q.k === "line") return { ...byLine(q, W, S, more), L };
      else z = L.div.z;
      return { z, keep: io, L };
    }
    if (q.k === "park") z = W.reach("park", L.d);
    else if (q.k === "intl") z = W.nearCanada(L.d);
    else if (it.poi || q.k === "rail") z = Geo.circles(it.poi ? W.sites(q.k, true) : W.rail, Math.max(2, L.d));
    else if (q.k === "alt") z = W.below(L.alt);
    else z = W.reach(q.k === "coast" ? (q.shore ? "shore" : "coast") : q.k, Math.max(2, L.d));
    return { z, keep: io, L };
  }

  /* one line for the log */
  function describe(q, W, S) {
    if (q.c === "draw") return q.k === "circle" ? { t: q.a === "yes" ? "Only inside it" : "Ruled out", a: span(q.r) + " circle" } : { t: q.a === "yes" ? "Only inside a drawn area" : "Ruled out", a: "Drawn" };
    if (q.c === "end") return { t: "", a: q.n };
    if (q.c === "not") return { t: "", a: "Not " + q.n };
    if (q.c === "look") return q.a === "yes" ? { t: "", a: "Found them" } : q.n ? { t: "nobody there", a: "Went " + q.n } : { t: "", a: "Nobody there" };
    const it = item(q.c, q.k, q.r), nul = q.a === "null" || q.a === "veto", L = nul ? {} : look(q, W, S), yes = q.a === "yes";
    let t = it ? it.n : q.k, a = q.a === "veto" ? "Vetoed" : nul ? "Null, none in play" : yes ? "Yes" : "No";
    if (nul) return { t, a };
    if (q.c === "radar") return { t: "", a: (yes ? "Within " : "Not within ") + miles(q.r), s: a };
    if (q.c === "thermo") { const [x, y] = q.p2 ? Geo.fwd(q.p2[0], q.p2[1]) : [L.x, L.y]; return { t: dist(Math.hypot(x - L.x, y - L.y)) + " traveled", a: yes ? "Hotter" : "Colder" }; }
    if (q.c === "tent") { const o = (L.list || []).find(o => (o.s.key || o.s.id) === q.a); return { t: it.n + " within " + miles(q.r), a: q.a === "none" ? "Not within " + miles(q.r) : o ? o.s.n : q.a.split("|")[0] }; }
    if (q.c === "match") {
      if (q.k === "line") return { t, a: `Station ${yes ? "" : "not "}on the ${lineName(q.line)}` };
      if (q.k === "name") return { t, a: (yes ? "" : "Not ") + L.len + " characters" };
      const n = L.at ? L.at.n : L.div ? L.div.n : ""; return { t, a: n ? (yes ? n : "Not " + n) : a };
    }
    if (q.k === "alt") return { t, a: (yes ? "Below " : "Above ") + feet(L.alt) + " ft" };
    return { t, a: L.d === undefined ? a : q.k === "park" && !L.d ? (yes ? "In a park" : "Not in a park") : (yes ? "Closer than " : "Further than ") + dist(L.d) };
  }
  return { CATS, ITEMS, PLURAL, ADM, item, text, count, look, compile, describe, onLine, stands, SAME, lineName, miles, span, dist, feet, zone, an, cat: id => CATS.find(c => c.id === id) };
})();
