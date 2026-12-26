/* geo.js: flat-map geometry for the play area.
   Points are metres east (x) and north (y) of the middle of the play area.
   A shape is a list of rings of {X,Y} whole numbers, SC units to the metre, the form the Clipper library works on. */
"use strict";
const Geo = (() => {
  const CL = ClipperLib, rad = Math.PI / 180, RE = 6371008.8, MILE = 1609.344;
  const { ctUnion, ctIntersection, ctDifference } = CL.ClipType, NZ = CL.PolyFillType.pftNonZero, EO = CL.PolyFillType.pftEvenOdd;
  let L0 = 0, sp = 0, cp = 1, kx = 1, ky = 1, SC = 100, BOX = 2e5;

  /* Equal-area projection around the centre, scaled to the ellipsoid there, so city distances are good to a few parts in 10,000. */
  function centre(lon, lat, reach) {
    L0 = lon * rad; sp = Math.sin(lat * rad); cp = Math.cos(lat * rad);
    const e2 = .00669437999, w = 1 - e2 * sp * sp, a = 6378137;
    kx = a / Math.sqrt(w) / RE; ky = a * (1 - e2) / Math.pow(w, 1.5) / RE;
    BOX = Math.max(reach * 2.5, 60000);
    SC = Math.max(1, Math.min(100, Math.floor(4.5e7 / BOX)));
  }
  function fwd(lon, lat) {
    const dl = lon * rad - L0, p = lat * rad, s = Math.sin(p), c = Math.cos(p), cd = Math.cos(dl);
    const k = RE * Math.sqrt(2 / (1 + sp * s + cp * c * cd));
    return [k * c * Math.sin(dl) * kx, k * (cp * s - sp * c * cd) * ky];
  }
  function inv(x, y) {
    x /= kx; y /= ky;
    const r = Math.hypot(x, y); if (r < 1e-9) return [L0 / rad, Math.asin(sp) / rad];
    const c = 2 * Math.asin(Math.min(1, r / 2 / RE)), sc = Math.sin(c), cc = Math.cos(c);
    return [(L0 + Math.atan2(x * sc, r * cp * cc - y * sp * sc)) / rad, Math.asin(cc * sp + y * sc * cp / r) / rad];
  }

  const pt = (x, y) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) });
  const ring = ll => ll.map(c => { const p = fwd(c[0], c[1]); return pt(p[0], p[1]); });
  const fromXY = xy => xy.map(p => pt(p[0], p[1]));

  function op(type, a, b, tree) {
    const c = new CL.Clipper(), out = tree ? new CL.PolyTree() : [];
    c.AddPaths(a, CL.PolyType.ptSubject, true);
    if (b && b.length) c.AddPaths(b, CL.PolyType.ptClip, true);
    c.Execute(type, out, NZ, NZ);
    return out;
  }
  const union = a => op(ctUnion, a), and = (a, b) => a.length && b.length ? op(ctIntersection, a, b) : [], minus = (a, b) => !a.length ? [] : b.length ? op(ctDifference, a, b) : a;
  const tidy = a => CL.Clipper.SimplifyPolygons(a, EO);              // GeoJSON rings of either direction in, clean shape out
  const area = a => Math.abs(a.reduce((s, r) => s + CL.Clipper.Area(r), 0)) / SC / SC;  // square metres
  /* GeoJSON Polygon or MultiPolygon to a shape */
  const shape = g => tidy((g.type === "Polygon" ? [g.coordinates] : g.coordinates).flatMap(p => p.map(ring)));
  /* shape to GeoJSON MultiPolygon, holes under their outlines */
  function toGeo(a) {
    if (!a.length) return { type: "MultiPolygon", coordinates: [] };
    const ex = CL.JS.PolyTreeToExPolygons(op(ctUnion, a, null, true));
    const r = q => { const o = q.map(p => inv(p.X / SC, p.Y / SC)); o.push(o[0]); return o; };
    return { type: "MultiPolygon", coordinates: ex.map(e => [r(e.outer), ...e.holes.map(r)]) };
  }

  /* the parts of a shape's outline that run through the inside of another shape, as GeoJSON lines */
  function edges(a, inner) {
    if (!a.length || !inner.length) return { type: "MultiLineString", coordinates: [] };
    const c = new CL.Clipper(), t = new CL.PolyTree();
    c.AddPaths(a.map(r => [...r, r[0]]), CL.PolyType.ptSubject, false); c.AddPaths(inner, CL.PolyType.ptClip, true); c.Execute(ctIntersection, t, NZ, NZ);
    return { type: "MultiLineString", coordinates: CL.Clipper.OpenPathsFromPolyTree(t).map(r => r.map(p => inv(p.X / SC, p.Y / SC))) };
  }
  const boxShape = () => [fromXY([[-BOX, -BOX], [BOX, -BOX], [BOX, BOX], [-BOX, BOX]])];
  function circle(x, y, r, n = 180) {
    const o = [];
    for (let i = 0; i < n; i++) { const t = i / n * 2 * Math.PI; o.push(pt(x + r * Math.cos(t), y + r * Math.sin(t))); }
    return [o];
  }
  /* Everything within r of any of the points. A point whose own Voronoi cell already lies inside its circle adds just that cell,
     which spares Clipper hundreds of overlapping circles when r is large. */
  function circles(pts, r) {
    if (!pts.length) return [];
    if (pts.length < 8) return union(pts.flatMap(p => circle(p.x, p.y, r)));
    const V = d3.Delaunay.from(pts, p => p.x, p => p.y).voronoi([-BOX, -BOX, BOX, BOX]), out = [];
    pts.forEach((p, i) => {
      const c = V.cellPolygon(i); let far = Infinity;
      if (c) { far = 0; for (const v of c) far = Math.max(far, (v[0] - p.x) ** 2 + (v[1] - p.y) ** 2); }
      out.push(far < r * r ? fromXY(c.slice(0, -1)) : circle(p.x, p.y, r, r > 1200 ? 180 : 96)[0]);
    });
    return union(out.map(q => CL.Clipper.Orientation(q) ? q : q.reverse()));
  }

  /* convex polygon [[x,y]..] cut to the side where f(x,y) >= 0; f must be linear */
  function cut(poly, f) {
    const o = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], u = f(a[0], a[1]), v = f(b[0], b[1]);
      if (u >= 0) o.push(a);
      if ((u > 0 && v < 0) || (u < 0 && v > 0)) { const t = u / (u - v); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return o;
  }
  const square = () => [[-BOX, -BOX], [BOX, -BOX], [BOX, BOX], [-BOX, BOX]];
  /* the ground nearer to b than to a (thermometer: a = start, b = finish) */
  function nearer(a, b) {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, nx = b.x - a.x, ny = b.y - a.y;
    return [fromXY(cut(square(), (x, y) => (x - mx) * nx + (y - my) * ny))];
  }
  /* the ground nearer to list[i] than to any other site in the list */
  function cell(list, i) {
    const a = list[i], o = [];
    for (let j = 0; j < list.length; j++) if (j !== i) { const s = list[j], d = (s.x - a.x) ** 2 + (s.y - a.y) ** 2; if (d > .01) o.push([d, s]); }
    o.sort((p, q) => p[0] - q[0]);
    let poly = square();
    for (const [d, s] of o) {
      let far = 0; for (const v of poly) far = Math.max(far, (v[0] - a.x) ** 2 + (v[1] - a.y) ** 2);
      if (d > 4 * far) break;
      const mx = (a.x + s.x) / 2, my = (a.y + s.y) / 2, nx = a.x - s.x, ny = a.y - s.y;
      poly = cut(poly, (x, y) => (x - mx) * nx + (y - my) * ny);
      if (poly.length < 3) return [];
    }
    return fromXY(poly);
  }
  const cells = (list, want) => { const p = []; list.forEach((s, i) => { if (want(s, i)) { const c = cell(list, i); if (c.length > 2) p.push(c); } }); return p.length ? union(p) : []; };
  function nearest(list, x, y) {
    let k = -1, d = Infinity;
    for (let i = 0; i < list.length; i++) { const q = (list[i].x - x) ** 2 + (list[i].y - y) ** 2; if (q < d) { d = q; k = i; } }
    return { i: k, d: Math.sqrt(d) };
  }

  /* ---- lines: a line is {p:[[x,y]..], b:[x0,y0,x1,y1]} ---- */
  function line(ll) { return lineXY(ll.map(c => fwd(c[0], c[1]))); }
  function lineXY(p) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const q of p) { if (q[0] < a) a = q[0]; if (q[0] > c) c = q[0]; if (q[1] < b) b = q[1]; if (q[1] > d) d = q[1]; }
    return { p, b: [a, b, c, d] };
  }
  function nearestOnLines(lines, x, y) {
    let best = Infinity, bx = x, by = y, bi = -1;
    for (let k = 0; k < lines.length; k++) {
      const { p, b } = lines[k], ex = Math.max(b[0] - x, 0, x - b[2]), ey = Math.max(b[1] - y, 0, y - b[3]);
      if (ex * ex + ey * ey >= best) continue;
      for (let i = 1; i < p.length; i++) {
        const ax = p[i - 1][0], ay = p[i - 1][1], dx = p[i][0] - ax, dy = p[i][1] - ay, l = dx * dx + dy * dy;
        let t = l ? ((x - ax) * dx + (y - ay) * dy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + t * dx, qy = ay + t * dy, d = (qx - x) ** 2 + (qy - y) ** 2;
        if (d < best) { best = d; bx = qx; by = qy; bi = k; }
      }
    }
    return { i: bi, d: Math.sqrt(best), x: bx, y: by };
  }
  /* The ground nearer to the samples that pass want() than to any other sample. The border between the two kinds is walked from
     triangle to triangle of the Delaunay net, which is far quicker than gluing thousands of single cells together. */
  function ground(S, want) {
    const n = S.length, far = 40, xy = new Float64Array(2 * (n + far)), on = new Uint8Array(n + far);
    for (let i = 0; i < n; i++) { xy[2 * i] = S[i].x; xy[2 * i + 1] = S[i].y; on[i] = want(S[i]) ? 1 : 0; }
    for (let k = 0; k < far; k++) { const t = k / far * 2 * Math.PI; xy[2 * (n + k)] = 3 * BOX * Math.cos(t); xy[2 * (n + k) + 1] = 3 * BOX * Math.sin(t); }   // a distant ring, so every border closes
    const { triangles: T, halfedges: H } = new d3.Delaunay(xy), used = new Uint8Array(T.length), out = [];
    const mid = t => {
      const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2], ax = xy[2 * a], ay = xy[2 * a + 1], bx = xy[2 * b] - ax, by = xy[2 * b + 1] - ay, cx = xy[2 * c] - ax, cy = xy[2 * c + 1] - ay;
      const d = 2 * (bx * cy - by * cx) || 1e-9, p = bx * bx + by * by, q = cx * cx + cy * cy; let x = (cy * p - by * q) / d, y = (bx * q - cx * p) / d; const r = Math.hypot(x, y); if (r > 2 * BOX) { x *= 2 * BOX / r; y *= 2 * BOX / r; } return [ax + x, ay + y];
    };
    const next = e => e % 3 === 2 ? e - 2 : e + 1, prev = e => e % 3 ? e - 1 : e + 2;
    for (let e = 0; e < T.length; e++) {
      if (used[e] || !on[T[e]] || on[T[next(e)]]) continue;
      const r = []; let k = e;
      do { used[k] = 1; r.push(mid(Math.floor(k / 3))); const h = H[k]; if (h < 0) break; k = on[T[prev(h)]] ? prev(h) : next(h); } while (k !== e && !used[k]);
      if (r.length > 2) out.push(fromXY(r));
    }
    return out.length ? union(out) : [];
  }
  /* True distance over the ellipsoid between two [lon,lat], for places too far off for the flat map (Vincenty). */
  function geodesic(p, q) {
    const A = 6378137, f = 1 / 298.257223563, B = A * (1 - f), U = l => Math.atan((1 - f) * Math.tan(l * rad)), su = Math.sin(U(p[1])), cu = Math.cos(U(p[1])), sv = Math.sin(U(q[1])), cv = Math.cos(U(q[1])), L = (q[0] - p[0]) * rad;
    let l = L, s, ss, cs, w, m;
    for (let i = 0; i < 30; i++) {
      const sl = Math.sin(l), cl = Math.cos(l); ss = Math.hypot(cv * sl, cu * sv - su * cv * cl); cs = su * sv + cu * cv * cl; s = Math.atan2(ss, cs); if (!ss) return 0;
      const sa = cu * cv * sl / ss; w = 1 - sa * sa; m = w ? cs - 2 * su * sv / w : 0; const C = f / 16 * w * (4 + f * (4 - 3 * w)), o = l;
      l = L + (1 - C) * f * sa * (s + C * ss * (m + C * cs * (2 * m * m - 1))); if (Math.abs(l - o) < 1e-12) break;
    }
    const u = w * (A * A - B * B) / B / B, P = 1 + u / 16384 * (4096 + u * (-768 + u * (320 - 175 * u))), Q = u / 1024 * (256 + u * (-128 + u * (74 - 47 * u)));
    return B * P * (s - Q * ss * (m + Q / 4 * (cs * (2 * m * m - 1) - Q / 6 * m * (4 * ss * ss - 3) * (4 * m * m - 3))));
  }
  /* Douglas-Peucker */
  function thin(p, tol) {
    if (p.length < 3) return p;
    const keep = new Uint8Array(p.length), st = [[0, p.length - 1]], t2 = tol * tol; keep[0] = keep[p.length - 1] = 1;
    while (st.length) {
      const [a, b] = st.pop(), A = p[a], dx = p[b][0] - A[0], dy = p[b][1] - A[1], l = dx * dx + dy * dy; let m = 0, k = -1;
      for (let i = a + 1; i < b; i++) {
        let t = l ? ((p[i][0] - A[0]) * dx + (p[i][1] - A[1]) * dy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = (p[i][0] - A[0] - t * dx) ** 2 + (p[i][1] - A[1] - t * dy) ** 2; if (d > m) { m = d; k = i; }
      }
      if (m > t2) { keep[k] = 1; st.push([a, k], [k, b]); }
    }
    return p.filter((_, i) => keep[i]);
  }
  /* A shape grown (or, below zero, shrunk) by d metres */
  function grow(a, d) {
    const co = new CL.ClipperOffset(2, Math.max(.3, Math.abs(d) * .0012) * SC), out = [];
    co.AddPaths(a, CL.JoinType.jtRound, CL.EndType.etClosedPolygon); co.Execute(out, d * SC); return out;
  }
  const slim = (a, tol) => a.map(r => { const p = r.map(q => [q.X / SC, q.Y / SC]); p.push(p[0]); const t = thin(p, tol); t.pop(); return t; }).filter(r => r.length > 2).map(fromXY);
  /* Shapes or lines swollen by d metres, square by square: one sweep over the whole city at once would take Clipper far longer. */
  const push = (T, x, y, o) => { const k = Math.floor(x / 4000) + "," + Math.floor(y / 4000); (T.get(k) || T.set(k, []).get(k)).push(...o); };
  const puff = (T, d, end) => union([...T.values()].flatMap(ps => { const co = new CL.ClipperOffset(2, Math.max(.6, d * .01) * SC), o = []; co.AddPaths(ps, CL.JoinType.jtRound, end); co.Execute(o, d * SC); return o; }));
  /* everything inside or within d metres of a list of {z: shape, b: its box} */
  function swell(list, d) { const T = new Map(); for (const o of list) push(T, (o.b[0] + o.b[2]) / 2, (o.b[1] + o.b[3]) / 2, o.z); return puff(T, d, CL.EndType.etClosedPolygon); }
  /* Everything within d metres of the lines. Far distances grow in stages: growing by a and then by b is the same as growing by a + b. */
  function near(lines, d) {
    if (d < 1) d = 1;
    let r = Math.min(d, 360); const T = new Map(), Q = 4000, tol = Math.min(4, Math.max(.5, d * .008));
    for (const l of lines) {
      const p = thin(l.p, tol); let run = [], key = null;
      p.forEach((v, i) => {
        const k = Math.floor(v[0] / Q) + "," + Math.floor(v[1] / Q); run.push(v); key = key ?? k;
        if ((k !== key || i === p.length - 1) && run.length > 1) { push(T, run[0][0], run[0][1], [fromXY(run)]); run = [v]; key = k; }
      });
    }
    let out = puff(T, r, CL.EndType.etOpenRound);
    while (r < d) { const s = Math.min(d - r, r * 1.6); out = grow(slim(out, Math.max(.6, r * .003)), s); r += s; }
    return out;
  }
  /* For long wiggly lines asked about again and again: distances on a 70 m grid worked out once, then a contour per question. */
  function field(lines, B, h = 70) {
    const s = [];
    for (const l of lines) for (let i = 1; i < l.p.length; i++) { const a = l.p[i - 1], b = l.p[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40)); for (let k = 0; k < n; k++) s.push(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); }
    const D = new d3.Delaunay(new Float64Array(s)), w = Math.ceil((B[2] - B[0]) / h) + 5, n = Math.ceil((B[3] - B[1]) / h) + 5, v = new Float32Array(w * n), x0 = B[0] - 2 * h, y0 = B[3] + 2 * h; let row = 0;
    for (let j = 0; j < n; j++) { let k = row; for (let i = 0; i < w; i++) { const x = x0 + i * h, y = y0 - j * h; k = D.find(x, y, k); if (!i) row = k; v[j * w + i] = Math.hypot(s[2 * k] - x, s[2 * k + 1] - y); } }
    return d => below(v, w, n, d, (i, j) => [x0 + i * h, y0 - j * h]);
  }

  /* is (x,y) inside the shape? non-zero winding */
  function inside(a, x, y) {
    const X = x * SC, Y = y * SC; let w = 0;
    for (const r of a) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const p = r[j], q = r[i];
      if (p.Y <= Y) { if (q.Y > Y && (q.X - p.X) * (Y - p.Y) - (X - p.X) * (q.Y - p.Y) > 0) w++; }
      else if (q.Y <= Y && (q.X - p.X) * (Y - p.Y) - (X - p.X) * (q.Y - p.Y) < 0) w--;
    }
    return w !== 0;
  }
  /* The same shape asked about many times: inside(x,y), and near(x,y,d) for "does its outline pass within d metres".
     Boxes around each ring, and around every 24 steps of it, let most of the shape be skipped. */
  function probe(a) {
    const box = (r, i, j) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let k = i; k <= j; k++) { const p = r[k % r.length]; if (p.X < x0) x0 = p.X; if (p.X > x1) x1 = p.X; if (p.Y < y0) y0 = p.Y; if (p.Y > y1) y1 = p.Y; } return [x0, y0, x1, y1]; };
    const R = a.map(r => { const c = []; for (let i = 0; i < r.length; i += 24) c.push([i, Math.min(r.length, i + 24), box(r, i, Math.min(r.length, i + 24))]); return { r, b: box(r, 0, r.length - 1), c }; });
    const off = (b, X, Y) => Math.max(b[0] - X, 0, X - b[2]) ** 2 + Math.max(b[1] - Y, 0, Y - b[3]) ** 2;
    return {
      inside(x, y) { const X = x * SC, Y = y * SC, l = []; for (const o of R) if (X >= o.b[0] && X <= o.b[2] && Y >= o.b[1] && Y <= o.b[3]) l.push(o.r); return inside(l, x, y); },
      near(x, y, d) {
        const X = x * SC, Y = y * SC, D = (d * SC) ** 2;
        for (const o of R) {
          if (off(o.b, X, Y) > D) continue;
          for (const [i, j, b] of o.c) {
            if (off(b, X, Y) > D) continue;
            for (let k = i; k < j; k++) {
              const p = o.r[k], q = o.r[(k + 1) % o.r.length], dx = q.X - p.X, dy = q.Y - p.Y, l = dx * dx + dy * dy; let t = l ? ((X - p.X) * dx + (Y - p.Y) * dy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
              if ((p.X + t * dx - X) ** 2 + (p.Y + t * dy - Y) ** 2 <= D) return true;
            }
          }
        }
        return false;
      }
    };
  }
  function bounds(a) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of a) for (const p of r) { if (p.X < x0) x0 = p.X; if (p.X > x1) x1 = p.X; if (p.Y < y0) y0 = p.Y; if (p.Y > y1) y1 = p.Y; }
    return [x0 / SC, y0 / SC, x1 / SC, y1 / SC];
  }

  /* Rings around the grid cells whose value is below h. at(i,j) turns a grid position (cell centres at whole numbers) into [x,y]. */
  function below(v, w, h, lim, at) {
    const W = w + 2, val = (i, j) => i < 0 || j < 0 || i >= w || j >= h ? Infinity : v[j * w + i], nx = new Map();
    const H = (i, j) => 2 * ((j + 1) * W + i + 1), V = (i, j) => H(i, j) + 1;     // edge ids: right of (i,j), below (i,j)
    for (let j = -1; j < h; j++) for (let i = -1; i < w; i++) {
      const a = val(i, j) < lim, b = val(i + 1, j) < lim, c = val(i + 1, j + 1) < lim, d = val(i, j + 1) < lim;
      const k = a * 8 + b * 4 + c * 2 + d * 1; if (!k || k === 15) continue;
      const T = H(i, j), B = H(i, j + 1), L = V(i, j), R = V(i + 1, j);
      /* the low side stays on the left of each step */
      switch (k) {
        case 8: nx.set(L, T); break; case 4: nx.set(T, R); break; case 2: nx.set(R, B); break; case 1: nx.set(B, L); break;
        case 12: nx.set(L, R); break; case 6: nx.set(T, B); break; case 3: nx.set(R, L); break; case 9: nx.set(B, T); break;
        case 14: nx.set(L, B); break; case 13: nx.set(B, R); break; case 11: nx.set(R, T); break; case 7: nx.set(T, L); break;
        case 10: nx.set(L, T); nx.set(R, B); break; case 5: nx.set(T, R); nx.set(B, L); break;
      }
    }
    const spot = id => {
      const e = id >> 1, i = e % W - 1, j = Math.floor(e / W) - 1, ver = id & 1, p = val(i, j), q = ver ? val(i, j + 1) : val(i + 1, j);
      let t = p === Infinity ? 1 : q === Infinity ? 0 : (lim - p) / (q - p);
      return ver ? at(i, j + t) : at(i + t, j);
    };
    const out = [];
    for (const s of nx.keys()) {
      if (!nx.has(s)) continue;
      const r = []; let e = s;
      while (nx.has(e)) { r.push(spot(e)); const n = nx.get(e); nx.delete(e); e = n; }
      if (r.length > 2) out.push(fromXY(r));
    }
    return out.length ? op(ctUnion, out) : [];
  }

  /* the packed line format of the data files (Google's polyline format, 5 decimals) to [[lon,lat]..] */
  function unpack(s) {
    const o = []; let i = 0, la = 0, lo = 0;
    const n = () => { let r = 0, k = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << k; k += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
    while (i < s.length) { la += n(); lo += n(); o.push([lo / 1e5, la / 1e5]); }
    return o;
  }
  return { MILE, centre, fwd, inv, ring, fromXY, union, and, minus, tidy, area, shape, toGeo, edges, boxShape, circle, circles, nearer, cell, cells, nearest, line, lineXY, nearestOnLines, ground, geodesic, thin, near, swell, field, grow, slim, inside, probe, bounds, below, unpack, square, get SC() { return SC; }, get BOX() { return BOX; } };
})();
