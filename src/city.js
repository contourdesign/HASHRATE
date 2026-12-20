// ===================== CITY: stylized map of ZIP 92103 (San Diego) =====================
// Mission Hills (NW, home garage), Hillcrest (centre), Bankers Hill (south), Middletown (SW), Mission Valley (north edge),
// University Heights (east), Balboa Park (SE), with Maple Canyon and the Cabrillo (SR-163) canyon cutting through.
// Scale: only the main streets are drawn. About 1 tile = 45 m, so the map is roughly 4.7 km x 3.2 km.
// Terrain is a tile grid; buildings, trees and lamps are generated deterministically, so the city is the same every run.
const CITY = (function () {
  const X0 = -26, X1 = 68, Y0 = -5, Y1 = 54, NX = X1 - X0, NY = Y1 - Y0;
  const TT = { PAD: 10, LOT: 0, SW: 1, ROAD: 2, CROSS: 3, PLAZA: 4, CANYON: 5, FWY: 6, BLD: 8, LAWN: 9 };
  const T = new Uint8Array(NX * NY), BR = new Uint8Array(NX * NY);   // BR = bridge deck flag
  const inb = (i, j) => i >= X0 && i < X1 && j >= Y0 && j < Y1;
  const ix = (i, j) => (j - Y0) * NX + (i - X0);
  const tget = (i, j) => inb(i, j) ? T[ix(i, j)] : TT.CANYON;
  const tat = (x, y) => tget(Math.floor(x), Math.floor(y));
  const isBridge = (i, j) => inb(i, j) && BR[ix(i, j)] === 1;
  function fill(x0, y0, x1, y1, t, only) { for (let j = Math.floor(y0); j < Math.ceil(y1); j++) for (let i = Math.floor(x0); i < Math.ceil(x1); i++) if (inb(i, j) && (!only || only.includes(T[ix(i, j)]))) T[ix(i, j)] = t; }
  let seed = 92103; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const rr = (a, b) => a + rnd() * (b - a), pk = a => a[Math.floor(rnd() * a.length)];
  const O = (id, name, x, y, w, d, h, kind, o) => Object.assign({ id, name, x, y, w, d, h, kind }, o || {});

  // ---------- streets: [dir, name, centre, roadWidth, sidewalk, [[from,to],...], options]
  const ST = [
    ['H', 'Fort Stockton Dr', -3.5, 2, 1, [[0, 104]]],
    ['H', 'Washington St', 11.5, 3, 2, [[19, 104]], { major: 1 }],
    ['H', 'University Ave', 29.5, 3, 1, [[16, 104]], { major: 1 }],
    ['H', 'Robinson Ave', 38.5, 2, 1, [[16, 82]]],
    ['H', 'Upas St', 46.5, 2, 1, [[4, 82]]],
    ['H', 'Laurel St', 55.5, 2, 1, [[4, 96]]],
    ['V', 'Hawk St', 17.5, 3, 1, [[-14, 58]], { major: 1 }],
        ['V', 'Lark St', 30, 2, 1, [[-14, -5]]],
    ['V', 'Kite St', 45, 2, 1, [[-14, -5]]],
    ['V', 'Pringle St', 60, 2, 1, [[-14, -5]]],
    ['V', 'Goldfinch St', 35, 2, 1, [[33, 58]]],
    ['V', 'Fourth Ave', 54, 2, 1, [[33, 58]]],
    ['V', 'Fifth Ave', 69.5, 3, 1, [[-14, 58]], { major: 1 }],
    ['V', 'Park Blvd', 100, 3, 1, [[-14, 58]], { major: 1 }],
  ];
  const SEG = [];   // {d,name,c,rw,a,b}
  ST.forEach(s => s[5].forEach(r => SEG.push({ d: s[0], name: s[1], c: s[2], rw: s[3], sw: s[4], a: r[0], b: r[1], major: !!(s[6] && s[6].major) })));

  // ---------- legacy region (the original garage, driveway, shop strip, park): kept exactly as it was
  function legacyType(i, j) {
    if (i >= 0 && i < 12 && j >= 0 && j < 9) return TT.BLD;
    if (i >= -2 && i < 17 && j >= -2 && j < 16) return TT.BLD;
    if (i >= 19 && i < 66 && j >= 0 && j < 8) return TT.PLAZA;
    if (i >= 19 && i < 36 && j >= 15 && j < 26) return TT.LAWN;
    if (i >= 36 && i < 66 && j >= 15 && j < 26) return TT.PLAZA;
    return -1;
  }
  // expansion land south of the garage: the pads are where later buildings go
  const PADS = [
    { id: 'padA', name: 'Shed wing', x: 0, y: 9, w: 12, d: 6 },
    { id: 'padB', name: 'Warehouse wing', x: 0, y: 15, w: 12, d: 7 },
    { id: 'padC', name: 'Data center', x: 0, y: 24, w: 12, d: 27 },
    { id: 'padW1', name: 'Data center west 1', x: -12, y: 24, w: 12, d: 27 },
    { id: 'padW2', name: 'Data center west 2', x: -24, y: 24, w: 12, d: 27 },
    { id: 'padS', name: 'Solar field', x: -24, y: 9, w: 20, d: 13 },
  ];
  const OBJS = [], TREES = [], LAMPS = [], SIGNS = [], STOPS = [];
  let legacyRects = [];
  function reserve(x, y, w, d, t) { fill(x, y, x + w, y + d, t === undefined ? TT.BLD : t); }
  function freeRect(x, y, w, d, m) { m = m || 0; for (let j = Math.floor(y - m); j < Math.ceil(y + d + m); j++) for (let i = Math.floor(x - m); i < Math.ceil(x + w + m); i++) if (!inb(i, j) || T[ix(i, j)] !== TT.LOT) return false; return true; }

  function buildRaw(legacyObjs) {
    // 1. legacy terrain
    for (let j = Y0; j < Y1; j++) for (let i = X0; i < X1; i++) { const t = legacyType(i, j); T[ix(i, j)] = t >= 0 ? t : TT.LOT; }
    legacyObjs.forEach(o => { if (o.kind !== 'door') reserve(o.x - .2, o.y - .2, o.w + .4, o.d + .4, TT.BLD); });
    // 2. freeway on the north edge (I-8, Mission Valley)
    fill(0, -14, 104, -12, TT.FWY);
    // 3. canyons: Cabrillo (SR-163) north-south, Maple east-west. Roads that cross become bridge decks.
    const canyons = [[82, -12, 86, 58, 'cab'], [17, 41, 82, 44.5, 'maple']];
    // 4. streets (sidewalks only on empty lots; roads override)
    SEG.forEach(s => {
      const half = s.rw / 2, e = s.sw;
      if (s.d === 'V') { if (e) { fill(s.c - half - e, s.a, s.c - half, s.b, TT.SW, [TT.LOT]); fill(s.c + half, s.a, s.c + half + e, s.b, TT.SW, [TT.LOT]); } }
      else if (e) { fill(s.a, s.c - half - e, s.b, s.c - half, TT.SW, [TT.LOT]); fill(s.a, s.c + half, s.b, s.c + half + e, TT.SW, [TT.LOT]); }
    });
    SEG.forEach(s => { const half = s.rw / 2; if (s.d === 'V') fill(s.c - half, s.a, s.c + half, s.b, TT.ROAD, [TT.LOT, TT.SW, TT.PLAZA, TT.LAWN, TT.FWY]); else fill(s.a, s.c - half, s.b, s.c + half, TT.ROAD, [TT.LOT, TT.SW, TT.PLAZA, TT.LAWN, TT.FWY]); });
    // crosswalks: road tiles that join the sidewalks of the crossing street
    SEG.filter(a => a.d === 'V').forEach(v => SEG.filter(h => h.d === 'H').forEach(h => {
      if (v.c < h.a || v.c > h.b || h.c < v.a || h.c > v.b) return; const vh = v.rw / 2, hh = h.rw / 2;
      [[h.c - hh - h.sw, h.c - hh], [h.c + hh, h.c + hh + h.sw]].forEach(r => fill(v.c - vh, r[0], v.c + vh, r[1], TT.CROSS, [TT.ROAD]));
      [[v.c - vh - v.sw, v.c - vh], [v.c + vh, v.c + vh + v.sw]].forEach(r => fill(r[0], h.c - hh, r[1], h.c + hh, TT.CROSS, [TT.ROAD]));
    }));
    // canyon tiles
    canyons.forEach(c => { for (let j = Math.floor(c[1]); j < Math.ceil(c[3]); j++) for (let i = Math.floor(c[0]); i < Math.ceil(c[2]); i++) { if (!inb(i, j)) continue; const t = T[ix(i, j)]; if (t === TT.ROAD || t === TT.CROSS || t === TT.SW) BR[ix(i, j)] = 1; else if (t !== TT.FWY) T[ix(i, j)] = TT.CANYON; } });
    // Quince Walk: a pedestrian path with a footbridge across Maple Canyon
    fill(43, 33, 45, 58, TT.SW, [TT.LOT, TT.SW]); for (let j = 41; j < 45; j++) for (let i = 43; i < 45; i++) { T[ix(i, j)] = TT.SW; BR[ix(i, j)] = 1; }
    // SR-163 in the canyon floor
    fill(83, -12, 85, 58, TT.FWY, [TT.CANYON]);
    // 5. landmarks and zones
    const named = [];
    const put = (id, name, x, y, w, d, h, kind, o) => { const ob = O(id, name, x, y, w, d, h, kind, o); if (!freeRect(x, y, w, d, 0) && !(o && o.force)) return null; OBJS.push(ob); reserve(x - .3, y - .3, w + .6, d + .6); return ob; };
    // Presidio Park and the old mission museum
    fill(0, -12, 16, -5, TT.LAWN, [TT.LOT]);
    put('presidio', 'Old Mission Museum', 5, -10, 6, 4, 2.8, 'museum', { col: '#efe7d2', roof: '#b4553a', msg: 'Old Mission Museum on the hill. The founding mission site. Exhibits come later.', tower: 1, decor: 0, force: 1 });
    // Hillcrest landmarks
    put('hosp', 'Hillcrest Medical Center', 73.5, 15, 8, 7, 5.6, 'bldg', { plain: 1, decor: 1, col: '#d8dde2', roof: '#6a7078', sign: 'MEDICAL CENTER', msgs: 1 });
    put('cinema', 'Uptown Cinemas', 74, 1, 7.5, 5.5, 3.4, 'bldg', { col: '#8b3a52', roof: '#2e2630', aw: ['#e6c34a', '#8b3a52'], dx: 3, dw: 1.8, sign: 'UPTOWN CINEMAS', msg: 'Uptown Cinemas. Movies and popcorn are a later feature.' });
    put('mall', 'Valley Plaza', 78, -10.5, 20, 5, 3.8, 'bldg', { col: '#c7b8a0', roof: '#5a5048', aw: ['#2f5a8a', '#e8e0cf'], dx: 9, dw: 2.2, sign: 'VALLEY PLAZA', msg: 'Valley Plaza mall. Shops and jobs are coming.' });
    fill(76, -10.5, 99, -5, TT.PLAZA, [TT.LOT]);
    put('pylon', 'Hillcrest sign', 64.8, 24.6, .9, .9, 3.6, 'pylon', { msg: 'The big HILLCREST sign at University and Fifth.' });
    // Balboa Park museums (Spanish colonial)
    [['Art Museum', 87, 39], ['History Museum', 87, 45], ['Science Hall', 91, 52]].forEach((m, i) => put('bmus' + i, m[0], m[1], m[2], 6, 4, 3.0, 'museum', { col: '#f0e6cf', roof: '#b4553a', msg: m[0] + ' in Balboa Park. Closed for now.', decor: 0, force: 1 }));
    put('ptower', 'Park Tower', 96, 41, 2, 2, 6.5, 'museum', { col: '#efe3c8', roof: '#4a8a8a', msg: 'The tower over the park.', tower: 2, decor: 0, force: 1 });
    fill(86, 36, 96, 58, TT.LAWN, [TT.LOT]); fill(86, 36, 96, 58, TT.LAWN, [TT.PLAZA]);
    for (let i = 86; i < 96; i++) { if (tget(i, 48) === TT.LAWN) T[ix(i, 48)] = TT.PLAZA; if (tget(i, 49) === TT.LAWN) T[ix(i, 49)] = TT.PLAZA; }
    for (let j = 36; j < 58; j++) { if (tget(90, j) === TT.LAWN) T[ix(90, j)] = TT.PLAZA; }
    OBJS.push(O('bfount', 'Fountain', 87.2, 55.6, 2.2, 2.2, 1.0, 'fountain', { decor: 1 })); reserve(87, 55.4, 2.6, 2.6);
    // farmers market plaza on Sixth: stalls
    fill(73, 33, 82, 37, TT.PLAZA, [TT.LOT]);
    for (let q = 0; q < 6; q++) OBJS.push(O('stall' + q, 'Market stall', 74 + q * 1.35, 34.2, 1.1, 1.0, 1.1, 'stall', { decor: 1, col: ['#c0392b', '#2980b9', '#27ae60', '#f1c40f', '#8e44ad', '#e67e22'][q] }));
    OBJS.push(O('market', 'Farmers Market', 74, 35.8, 7, .9, .7, 'crate', { msg: 'Sunday farmers market. Produce and odd jobs are a later feature.' }));
    // Washington Street edge shops (existing strip) stay; Mission Hills park sign
    // 6. bus stops
    const stops = [['stop_home', 'Home (Mission Hills)', 14.2, 14.6, 'The garage'], ['stop_wash', 'Washington St shops', 40, 14.2], ['stop_presidio', 'Presidio Park', 12.5, -4.8], ['stop_hill', 'Hillcrest sign', 66.2, 33.4], ['stop_med', 'Medical Center', 73.2, 24.4], ['stop_valley', 'Valley Plaza', 82, -4.6], ['stop_balboa', 'Balboa Park', 96.9, 37], ['stop_bank', 'Bankers Hill', 50, 49], ['stop_mid', 'Middletown', 12, 47.8], ['stop_cab', 'Cabrillo Bridge', 79.2, 53]];
    stops.forEach(s => { const ob = O(s[0], s[1], s[2], s[3], .9, .5, 1.5, 'bus', { win: 'bus', act: 'Bus stop. Travel to places you have visited.', stopName: s[1] }); OBJS.push(ob); STOPS.push(ob); reserve(s[2] - .3, s[3] - .3, 1.5, 1.1, TT.BLD); });
    PADS.forEach(p => fill(p.x, p.y, p.x + p.w, p.y + p.d, TT.PAD));
    fill(-26, 22, 13, 24, TT.ROAD);
    // 7. fill blocks with buildings
    const zones = [
      ['mh', 19, 26.5, 66, 37], ['mix', 19, 26.5, 66, 29.5],
      ['mix', 66, -8, 82, -1], ['mix', 73, 8, 82, 14.5], ['mix', 19, 32.5, 82, 37],
      ['uh', 86, -11, 97, 36],
      ['mt', 0, 47, 40, 58], ['mt', 5, 33, 17, 58],
      ['bh', 17, 47, 82, 54.5], ['bh', 5, 36, 25, 41], ['bh', 27, 36, 82, 41],
    ];
    zones.forEach(z => lattice(z[0], z[1], z[2], z[3], z[4]));
    // 8. trees and lamps
    streetFurniture();
    scatterTrees();
    // minimap bitmap
    return { OBJS, TREES, LAMPS };
  }

  // ---------- building lattice
  const STUCCO = ['#e8d8b8', '#d9c4a0', '#e6c9a8', '#c9b79c', '#e5dfc9', '#d0b9a3', '#c8d2b8', '#e8cfc0', '#bfc9c4', '#d9a98a'];
  const ROOFS = ['#9a4a35', '#a85a3a', '#6b4a3a', '#7a7068', '#5a4a40', '#8a5a3a'];
  const APT = ['#b5a08a', '#9aa4ae', '#c9b690', '#a6b3a0', '#c4a79a', '#8f9aa6'];
  const SHOPN = ['Corner Deli', 'Noodle House', 'Vinyl and Books', 'Thrift Store', 'Ink Studio', 'Yoga Studio', 'Taqueria', 'Pharmacy', 'Barber Shop', 'Coffee Roasters', 'Pet Supply', 'Bike Shop', 'Ice Cream', 'Bar and Grill', 'Flower Shop', 'Print Shop', 'Pizza Slice', 'Game Cafe', 'Tailor', 'Wine Bar'];
  let objN = 0;
  function ringClear(x, y, w, d) { for (let j = y - 2; j <= y + d + 1; j++) for (let i = x - 2; i <= x + w + 1; i++) { if (i >= x && i < x + w && j >= y && j < y + d) continue; if (inb(i, j) && T[ix(i, j)] === TT.BLD) return false; } return true; }
  function lattice(kind, x0, y0, x1, y1) {
    const rowD = { mh: 4, uh: 3, bh: 4, mix: 3, mt: 4 }[kind] || 4;
    for (let y = Math.ceil(y0); y + rowD <= y1 + .01; y++) {
      for (let x = Math.ceil(x0); x < x1 - 2;) {
        let w, h, o;
        if (kind === 'mh' || kind === 'uh') { w = Math.round(rr(3, kind === 'mh' ? 5 : 3.8)); h = rr(1.8, 2.5); }
        else if (kind === 'bh') { w = Math.round(rr(4, 7)); h = rr(3.4, 6.2); }
        else if (kind === 'mix') { w = Math.round(rr(4, 6.5)); h = rr(2.4, 3.4); }
        else { w = Math.round(rr(7, 10)); h = rr(2.0, 2.6); }
        if (x + w > x1) break;
        if (!freeRect(x, y, w, rowD, 0) || !ringClear(x, y, w, rowD) || rnd() < .06) { x++; continue; }
        const id = 'g' + (objN++);
        if (kind === 'mh' || kind === 'uh') o = O(id, 'House', x, y, w, rowD, h, 'house', { decor: 1, col: pk(STUCCO), roof: pk(ROOFS), ridge: rnd() < .5 ? 'x' : 'y', flat: rnd() < .22 });
        else if (kind === 'bh') o = O(id, 'Condos', x, y, w, rowD, h, 'bldg', { decor: 1, plain: 1, col: pk(APT), roof: '#4a4a50' });
        else if (kind === 'mix') { const nm = pk(SHOPN); o = O(id, nm, x, y, w, rowD, h, 'bldg', { decor: 1, col: pk(['#b5733f', '#4f8f8a', '#a35a7a', '#c8a24a', '#6a7fa8', '#8a9a5a']), roof: '#3a3a40', aw: [pk(['#c43c3c', '#2f6aa3', '#2f8f5a', '#d19a2a']), '#f1ebdc'], dx: w / 2 - .9, dw: 1.8, sign: nm.toUpperCase(), shopf: 1, msg: nm + '. Shops here may hire you later.' }); }
        else o = O(id, 'Warehouse', x, y, w, rowD, h, 'whouse', { decor: 1, col: pk(['#8a949e', '#a39a86', '#7d8c96', '#9c8a7a']), roof: '#5b646c' });
        OBJS.push(o); reserve(x, y, w, rowD, TT.BLD); x += w;
      }
    }
  }
  function streetFurniture() {
    SEG.forEach(s => {
      const half = s.rw / 2; const every = s.major ? 6 : 8;
      for (let t = Math.ceil(s.a) + 2; t < s.b - 1; t += every) {
        const side = ((t / every) | 0) % 2 ? 1 : -1, off = side * (half + .5);
        const x = s.d === 'V' ? s.c + off : t, y = s.d === 'V' ? t : s.c + off;
        if (tat(x, y) !== TT.SW || isBridge(Math.floor(x), Math.floor(y))) continue;
        if (rnd() < .55) TREES.push([x - .1, y - .1, 1]); else LAMPS.push([x - .07, y - .07]);
        if (s.major || t % 3 === 0) { const lx = s.d === 'V' ? s.c - off : t + 3, ly = s.d === 'V' ? t + 3 : s.c - off; if (tat(lx, ly) === TT.SW && !isBridge(Math.floor(lx), Math.floor(ly))) LAMPS.push([lx - .07, ly - .07]); }
      }
    });
  }
  function scatterTrees() {
    let n = 0;
    for (let j = Y0; j < Y1 && n < 1400; j++) for (let i = X0; i < X1; i++) {
      const t = T[ix(i, j)]; let p = 0;
      if (t === TT.LAWN) p = .22; else if (t === TT.CANYON) p = .42; else if (t === TT.LOT) p = .05;
      if (p && rnd() < p) { const x = i + .5 + rr(-.25, .25), y = j + .5 + rr(-.25, .25); if (t === TT.LOT && !freeRect(i - 1, j - 1, 3, 3, 0)) continue; TREES.push([x, y, 0]); n++; }
    }
  }
  function trim() { // the southern half of the zip code is cropped to save frames
    const keep = o => o.y + (o.d || 0) < Y1 - .3 && o.x + (o.w || 0) < X1 - .3 && o.y >= Y0;
    for (let i = OBJS.length - 1; i >= 0; i--) if (!keep(OBJS[i])) OBJS.splice(i, 1);
    for (let i = STOPS.length - 1; i >= 0; i--) if (!keep(STOPS[i])) STOPS.splice(i, 1);
    for (let i = TREES.length - 1; i >= 0; i--) if (TREES[i][1] >= Y1 - .5 || TREES[i][1] < Y0 || TREES[i][0] >= X1 - .5) TREES.splice(i, 1);
    for (let i = TREES.length - 1; i >= 0; i--) if (TREES[i][0] < 14.6 && TREES[i][1] > 8.5 && TREES[i][1] < 37.5) TREES.splice(i, 1);
    for (let i = LAMPS.length - 1; i >= 0; i--) { const l = LAMPS[i]; const ly = l.y != null ? l.y : l[1], lx = l.x != null ? l.x : l[0]; if (ly >= Y1 - .5 || ly < Y0 || lx >= X1 - .5) LAMPS.splice(i, 1); }
    for (let i = HOODS.length - 1; i >= 0; i--) if (HOODS[i].y >= Y1 - 1 || HOODS[i].x >= X1 - 1 || HOODS[i].y < Y0) HOODS.splice(i, 1);
    for (let i = SEG.length - 1; i >= 0; i--) { const g = SEG[i]; if (g.d === 'H') { if (g.c >= Y1 - 1 || g.c < Y0) SEG.splice(i, 1); else { if (g.b > X1) g.b = X1; if (g.a >= X1) SEG.splice(i, 1); } } else if (g.d === 'V') { if (g.c >= X1 - 1 || g.a >= Y1 - 2 || g.b <= Y0) SEG.splice(i, 1); else { if (g.b > Y1) g.b = Y1; if (g.a < Y0) g.a = Y0; } } }
  }
  function build(o) { buildRaw(o); trim(); }
  // ---------- neighborhoods
  function zoneAt(x, y) {
    if (x < 16 && y >= 16) return 'Your lot';
    if (x < 16 && y < -5) return 'Presidio Park';
    if (x >= 82 && x < 86.5) return 'Cabrillo Canyon (SR-163)';
    if (y >= 40.5 && y < 44.5 && x >= 17 && x < 82) return 'Maple Canyon';
    if (y < -5.5 && x >= 74) return 'Mission Valley';
    if (x >= 86.5 && y >= 36) return 'Balboa Park';
    if (x >= 86.5) return 'University Heights';
    if ((x < 17 && y >= 16) || (x < 40 && y >= 44.5)) return 'Middletown';
    if (y >= 44.5) return 'Bankers Hill';
    if (x >= 36 && y >= -1) return 'Hillcrest';
    if (x >= 66) return 'Hillcrest';
    return 'Mission Hills';
  }
  const HOODS = [
    { name: 'Mission Hills (home)', x: 8, y: 4 }, { name: 'Washington St shops', x: 40, y: 12.5 }, { name: 'Presidio Park', x: 9, y: -8 }, { name: 'Hillcrest', x: 71.5, y: 31 },
    { name: 'Valley Plaza', x: 86, y: -3.5 }, { name: 'University Heights', x: 92, y: 15 }, { name: 'Balboa Park', x: 91, y: 44 }, { name: 'Bankers Hill', x: 50, y: 50 }, { name: 'Middletown', x: 10, y: 50 }, { name: 'Maple Canyon bridge', x: 44.5, y: 38.2 },
  ];
  return { PADS, X0, X1, Y0, Y1, NX, NY, TT, T, BR, SEG, OBJS, TREES, LAMPS, STOPS, HOODS, build, tget, tat, isBridge, ix, zoneAt, inb };
})();
