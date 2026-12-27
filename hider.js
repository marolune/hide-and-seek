/* hider.js: the hider's side of the game, without anything on screen.
   Hide.answer(q, me, W, S, o) works out the true answer to a question from where the hider is and where the seekers are. */
"use strict";
const Hide = (() => {
  const MI = Geo.MILE;
  const far = (a, b) => { const p = Geo.fwd(a[0], a[1]), q = Geo.fwd(b[0], b[1]); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  const same = (a, b) => a.len !== undefined ? a.len === b.len : a.div ? b.div && a.div.n === b.div.n : a.comp !== undefined ? a.comp === b.comp : a.i === b.i;

  /* q: { c, k, r } and, where they matter, line, shore, dist (metres, when a distance is all the seekers gave), alt (their height in metres) and mine (the hider's own).
     o: { them, from, stn }: the seekers' spot, where their thermometer started, and the hider's own station.
     Out comes { a } to log ("yes", "no", "none", "null" or the key of a place), with what it was worked out from, or { need } for what is still missing. */
  function answer(q, me, W, S, o) {
    const { them, from, stn } = o, look = p => Rules.look({ c: q.c, k: q.k, r: q.r, shore: q.shore, p }, W, S);
    if (q.c === "radar") { if (!them) return { need: "them" }; const d = far(me, them); return { a: d <= q.r * MI ? "yes" : "no", d }; }
    if (q.c === "thermo") {
      if (!them) return { need: "them" }; if (!from) return { need: "from" };
      const d = far(me, them), was = far(me, from), went = far(from, them); return went < q.r * MI * .995 ? { need: "farther", went } : { a: d < was ? "yes" : "no", d, was, went };      // no answer until they have gone the distance
    }
    if (q.c === "tent") {
      if (!them) return { need: "them" }; const d = far(me, them), list = look(them).list; if (d > q.r * MI) return { a: "none", d }; if (!list.length) return { a: "null", d };
      if (q.k === "metro") { const ids = new Set(list.map(l => l.s.id)), m = Rules.look({ c: "tent", k: "metro", r: 500, p: me }, W, S).list.find(l => ids.has(l.s.id)); return { a: m.s.id, d, at: m.s, near: m.d }; }
      const [x, y] = Geo.fwd(me[0], me[1]); let b = null, e = Infinity; for (const { s } of list) { const f = Math.hypot(s.x - x, s.y - y); if (f < e) { e = f; b = s; } } return { a: b.key, d, at: b, near: e };
    }
    if (q.c === "match" && q.k === "line") return q.line && stn ? { a: Rules.onLine(stn, q.line) ? "yes" : "no" } : { need: stn ? "line" : "spot" };
    const A = look(me); if (A.none) return A.wait ? { need: "wait" } : { a: "null", A };
    if (q.c === "match") { if (!them) return { need: "them", A }; const B = look(them); return B.none ? { a: "null", A, B } : { a: same(A, B) ? "yes" : "no", A, B }; }
    if (q.k === "alt") { const h = q.alt ?? (them ? look(them).alt : undefined); if (q.mine !== undefined) A.alt = q.mine; return h === undefined ? { need: "them", A } : { a: A.alt <= h ? "yes" : "no", A, B: { alt: h } }; }
    if (q.dist !== undefined) return { a: A.d <= q.dist ? "yes" : "no", A, B: { d: q.dist } };
    if (!them) return { need: "them", A }; const B = look(them); return { a: A.d <= B.d ? "yes" : "no", A, B };
  }

  /* the answer in a word for the list, in a short sentence once it is opened, and as a message to send */
  const WORD = { match: ["Yes", "No"], measure: ["Closer", "Further"], thermo: ["Hotter", "Colder"], radar: ["Hit", "Miss"] };
  const word = (q, R) => R.a === "null" ? "Null" : q.c === "tent" ? (R.a === "none" ? "Not in reach" : q.k === "metro" ? R.at.n + " line" : R.at.n) : WORD[q.c][R.a === "yes" ? 0 : 1];
  /* The sentence says who: "you" is the hider and "them" the seekers, like the two lines under it. A tentacle's answer is a name, which is clear by itself. */
  const NOUN = { airport: "airport", consulate: "consulate", street: "street" };
  function tell(q, R, it, S) {
    const y = R.a === "yes"; if (R.a === "null" || q.c === "tent") return word(q, R);
    if (q.c === "measure") return `You’re ${y ? "closer" : "further"} than them`;
    if (q.c === "radar") return `${y ? "Hit, you’re" : "Miss, you’re not"} within ${Rules.miles(q.r).replace(" ", "\u00a0")} of them`;      // the number and its unit stay on one line
    if (q.c === "thermo") return `They got ${y ? "hotter" : "colder"}`;
    if (q.k === "line") return y ? `Yes, the ${Rules.lineName(q.line)} stops at your station` : `No, the ${Rules.lineName(q.line)} doesn’t stop at your station`;
    if (q.k === "name") return y ? "Yes, the names are the same length" : "No, the names aren’t the same length";
    const n = it.adm ? Rules.ADM[S.adm[it.adm - 1]].toLowerCase() : NOUN[q.k] || it.w; return y ? `Yes, it’s the same ${n}` : `No, it’s a different ${n}`;
  }
  function say(q, R, it) {
    const y = R.a === "yes", r = q.r ? Rules.miles(q.r) : "";
    if (R.a === "null") return "Null.";
    if (q.c === "match") return q.k === "line" ? (y ? `Yes, the ${Rules.lineName(q.line)} stops at my station.` : `No, the ${Rules.lineName(q.line)} doesn’t stop at my station.`) : y ? `Yes, same ${it.w}.` : `No, different ${it.w}.`;
    if (q.c === "measure") return `I’m ${y ? "closer to" : "further from"} ${Rules.an(it.w)} than you.`;
    if (q.c === "thermo") return y ? "You got hotter." : "You got colder.";
    if (q.c === "radar") return y ? `Hit. I’m within ${r} of you.` : `Miss. I’m not within ${r} of you.`;
    return R.a === "none" ? `I’m not within ${r} of you.` : `I’m closest to ${q.k === "metro" ? "the " + R.at.n + " line" : R.at.n}.`;
  }
  return { answer, word, tell, say, far };
})();
