// ===================== ISO WORLD (low-poly, day/night, walking character) =====================
// Reads Sim.S for visuals; stations open the game windows through window.GAME.
const ISO = (function () {
  const W = 12, D = 9;
  const cfg = { todMode: 'game', todLock: 12, speed: 3.1, zoom: 1, shadows: true, labels: true, storesOpen: false, npcs: true, cars: true, rackStyle: 'auto', density: .5, minimap: true, autoPerf: true, showFps: false, renderScale: 'auto', fpsCap: 0 };
  try { Object.assign(cfg, JSON.parse(localStorage.getItem('btc_iso_cfg') || '{}')); } catch (e) { }
  if (!cfg.mm3) { cfg.minimap = true; cfg.mm3 = 1; }
  const saveCfg = () => { try { localStorage.setItem('btc_iso_cfg', JSON.stringify(cfg)); } catch (e) { } };
  const O = (id, name, x, y, w, d, h, kind, o) => Object.assign({ id, name, x, y, w, d, h, kind }, o || {});
  function cityObjs() {
    const B = (id, name, x, y, bw, bd, h, o) => O(id, name, x, y, bw, bd, h, 'bldg', Object.assign({ col: '#b0553a', roof: '#4a3a30', aw: ['#c43c3c', '#f1ebdc'], dx: bw / 2 - .9, dw: 1.8 }, o));
    return [
      B('hw', 'Ironwood Hardware', 21, 2.5, 8, 5.5, 3.0, { col: '#b86a3a', roof: '#3b2f27', aw: ['#e07a1f', '#f1ebdc'], win: 'hw', act: 'Tools and rack materials', sign: 'IRONWOOD HARDWARE' }),
      B('cafe', 'Joule Cafe', 31, 3, 5, 5, 2.6, { col: '#3c8c88', roof: '#2b3a3a', aw: ['#e8e0cf', '#3c8c88'], msg: 'Joule Cafe. Coffee break. Energy and morale come later.', sign: 'JOULE CAFE' }),
      B('cs', 'ByteBarn Computers', 38, 2.5, 9, 5.5, 3.4, { col: '#3f6fa8', roof: '#26354a', aw: ['#2b2f36', '#4f86c6'], win: 'cs', act: 'Parts and rack servers', sign: 'BYTEBARN COMPUTERS' }),
      B('bank', 'First Prairie Bank', 49, 2.5, 7, 5.5, 3.8, { col: '#d6cfb8', roof: '#6a6a6a', aw: ['#2f4a3a', '#d6cfb8'], msg: 'The bank. Loans and BTC deposits are coming later.', sign: 'FIRST PRAIRIE BANK' }),
      B('depot', 'Swift Courier Depot', 58, 1.5, 5.5, 6.5, 3.4, { col: '#2f6a8c', roof: '#22303a', aw: ['#f2b01e', '#22303a'], win: 'courier', act: 'Courier runs and vehicles', sign: 'SWIFT COURIER' }),
      B('apt2', 'Apartments', 38, 16.5, 8, 6, 4.6, { decor: 1, plain: 1, col: '#8b9aa8', roof: '#3b4048' }),
      B('apt3', 'Offices', 48.5, 16.5, 7, 6, 3.8, { decor: 1, plain: 1, col: '#c9b690', roof: '#5a5048' }),
      B('house1', 'House', 58, 16.5, 5, 5, 2.8, { decor: 1, plain: 1, col: '#c27a5c', roof: '#5b3a2c' }),
      O('fountain', 'Fountain', 27.4, 19, 2.2, 2.2, 1.0, 'fountain', { decor: 1 }),
    ];
  }
  const OFF = { x0: -8, x1: 0, y0: 0, y1: 9 }, OSLOT = [[-7.2, .5], [-3.9, .5], [-7.2, 4.6], [-3.9, 4.6]], OFFMOVE = [['door', 8.3], ['f_sa', 8], ['f_sw', 8], ['f_sc', 8]];
  let officeIds = [], officeSig = '#';
  const BZN = { trade: ['Trading desk', 'Manage the trading firm'], cons: ['Consulting desk', 'Manage the analytics consultancy'], pool: ['Pool operations desk', 'Manage your mining pool'], power: ['Power desk', 'Manage power export and curtailment'] };
  const OBJ = [
    O('laptop', 'Desk: laptop', 1.6, 0.5, 2.4, 1.0, 0.9, 'desk', { win: 'shop', act: 'Shop, gigs, wallet' }),
    O('panel', 'Breaker panel', 5.4, 0, 1, 0.3, 1.9, 'panel', { win: 'upg', act: 'Garage and circuits' }),
    O('bench', 'PC workbench', 7, 0.5, 2.2, 1.1, 0.95, 'bench', { win: 'bench', act: 'Unbox and build' }),
    O('rig', 'Mining rig', 9.7, 0.6, 2.0, 1.1, 1.5, 'rig', { win: 'console', act: 'Miner console' }),
    O('rack2', 'Mining rack 2', 9.7, 2.6, 2.0, 1.1, 1.5, 'rig', { win: 'rackwin', act: 'Machines in this rack', rackIdx: 1, hide: () => Sim.S.racks < 2 }),
    O('door', 'House door', 0, 3.4, 0.3, 1.3, 2.1, 'door', { msg: 'The house. Nothing to do inside yet.' }),
    ...['trade', 'cons', 'pool', 'power'].map(id => O('bz_' + id, BZN[id][0], -7.2, .5, 2.4, 1.5, 1.3, 'bdesk', { win: id, act: BZN[id][1], part: id, hide: () => !officeIds.includes(id) })),
    O('couch', 'Couch', 5.3, 5.9, 2.4, 1.0, 0.9, 'couch', { sit: 1, act: 'Sit and relax' }),
    O('shelf', 'Stash shelves', 0.3, 6, 0.9, 2.2, 1.4, 'shelf', { win: 'stash', act: 'Backpack and stash' }),
    O('heater', 'Water heater', 0.4, 1.2, 0.9, 0.9, 1.5, 'heater', { decor: 1, hide: () => true }),
    O('dcpc', 'Data center terminal', 10.6, 24.15, 1.1, .8, 1.1, 'dcpc', { win: 'dcdesk', act: 'Data center controls', hide: () => Sim.annex().dc.st !== 'done' }),
    ...Array.from({ length: 24 }, (_, i) => { const pp = CITY.PADS.find(q => q.id === 'padS'), c = (function () { const cw = pp.w / 6, ch = pp.d / 4; return { x: pp.x + (i % 6) * cw + .45, y: pp.y + Math.floor(i / 6) * ch + .55, w: cw - .9, d: ch - 1.1 }; })(); return O('solslot' + i, 'Solar array plot ' + (i + 1), c.x, c.y, c.w, c.d, .4, 'solslot', { slot: i, act: 'Place or inspect a solar array', hide: () => !Sim.solar().lic }); }),
    O('solyard', 'Inverter plant', -3.7, 20.4, 1.5, 1.2, 1.2, 'solyard', { win: 'dcdesk', act: 'Solar controls', hide: () => !Sim.solar().lic }),
    O('mail', 'Mailbox & deliveries', 13, 7, 0.5, 0.5, 1.0, 'mail', { win: 'mail', act: 'Unbox deliveries' }),
    O('sign', 'Downtown', 15.2, 2.2, 0.4, 0.4, 1.6, 'sign', { msg: 'Downtown is east: cross the road and follow the main street. Hardware store, computer store, cafe and bank.' }),
    O('forsale', 'Farm land (for sale)', 13.3, 17.2, 0.8, 0.3, 1.2, 'forsale', { msg: 'Part 3: save up and buy the land behind the house.' }),
    O('fan', 'Box fan', 3.4, 4.2, 0.6, 0.6, 0.7, 'fan', { decor: 1, hide: () => !Sim.hasUpg('fan_box') }),
    O('f_net', 'Router and internet', 4.1, 0.05, 1.2, 0.3, 1.5, 'f_net', { decor: 1 }),
    O('f_ups', 'UPS', 4.3, 0.55, 0.7, 0.7, 1.3, 'f_ups', { decor: 1, hide: () => !Sim.ftier('ups') }),
    O('f_pdu', 'Power strip / PDU', 6.5, 0.05, 0.5, 0.15, 0.6, 'f_pdu', { decor: 1 }),
    O('f_sw', 'Network switch', 0.05, 5.0, 0.3, 0.9, 1.5, 'f_sw', { decor: 1, hide: () => !Sim.ftier('sw') }),
    O('f_sa', 'Door lock', 0.3, 3.0, 0.1, 1.7, 2.0, 'f_sec', { decor: 1, part: 'door', hide: () => !Sim.ftier('sec') }),
    O('f_sb', 'Camera', 11.4, 0.05, 0.5, 0.4, 2.4, 'f_sec', { decor: 1, part: 'camB', hide: () => Sim.ftier('sec') < 2 }),
    O('f_sc', 'Camera', 0.1, 8.5, 0.4, 0.5, 2.4, 'f_sec', { decor: 1, part: 'camC', hide: () => Sim.ftier('sec') < 2 }),
    O('f_sd', 'Alarm siren and light', 8.2, 0.05, 0.6, 0.2, 2.5, 'f_sec', { decor: 1, part: 'siren', hide: () => Sim.ftier('sec') < 1 }),
    O('f_se', 'Guard booth', 12.4, 16.8, 1.6, 1.6, 2.2, 'f_sec', { decor: 1, part: 'booth', hide: () => Sim.ftier('sec') < 4 }),
    O('f_fw', 'Wall exhaust fans', 6.8, 0.04, 2.6, 0.2, 2.4, 'f_cx', { decor: 1, part: 'fw', hide: () => !Sim.hasUpg('fan_wall') }),
    O('f_ft', 'Tunnel fans', 0.6, 0.04, 4.6, 0.2, 2.4, 'f_cx', { decor: 1, part: 'ft', hide: () => !Sim.hasUpg('fan_tunnel') }),
    O('f_ch', 'Hot-aisle curtains', 9.0, 0.34, 3.2, 0.1, 2.3, 'f_cx', { decor: 1, part: 'ch', hide: () => !Sim.hasUpg('ct_hot') }),
    O('f_wp', 'Coolant pipes', 9.5, 0.04, 2.6, 0.2, 2.2, 'f_wc', { decor: 1, part: 'pipes', hide: () => !Sim.wcTier() }),
    O('f_wd', 'Dry cooler', 12.6, 3.0, 1.8, 1.8, 1.4, 'f_wc', { decor: 1, part: 'dry', hide: () => !Sim.wcTier() }),
    O('f_wt', 'Immersion tank', 6.4, 4.4, 2.2, 1.1, 1.0, 'f_wc', { decor: 1, part: 'tank', hide: () => { const t = Sim.wcTier(); return !t || t.id < 'wc_3'; } }),
    ...(function () { const r = []; const put = (idx, x, y) => r.push(O('arack' + idx, 'Mining rack ' + (idx + 1), x, y, 2.0, 1.1, 1.5, 'rig', { win: 'rackwin', act: 'Machines in this rack', rackIdx: idx, hide: () => Sim.S.racks <= idx })); let n = 2;
      const wing = (y0, y1) => { for (let rw = 0; rw < 2; rw++) for (let c = 0; c < 3; c++) put(n++, 1.4 + c * 3.6, rw ? y1 : y0); };
      wing(10.2, 12.8); for (let rw = 0; rw < 2; rw++) for (let c = 0; c < 2; c++) put(n++, 1.4 + c * 3.6, rw ? 19.4 : 16.6);
      // data center: 3 halls (start + 2 west), 6 rows of 3 cabinets each, south of the alley
      for (let hw = 0; hw < 3; hw++) for (let rw = 0; rw < 6; rw++) for (let c = 0; c < 3; c++) put(n++, 1.4 + c * 3.6 - 12 * hw, 25.4 + rw * 4.2);
      return r; })(),
    ...cityObjs(),
  ];
  const BLOCK = [{ x: -1, y: -1.3, w: 13.3, d: 1.3 }]; // the farm lot is not open yet; garage back wall
  CITY.build(OBJ); CITY.OBJS.forEach(o => OBJ.push(o));
  const byId = id => OBJ.find(o => o.id === id);
  function addrOf(o) { let best = null, bd = 1e9; const cxp = o.x + o.w / 2, cyp = o.y + o.d / 2; for (const sg of CITY.SEG) { if (sg.name === 'Pacific Hwy' && false) continue; let d, along; if (sg.d === 'H') { if (cxp < sg.a || cxp > sg.b) continue; d = Math.abs(cyp - sg.c); along = cxp; } else { if (cyp < sg.a || cyp > sg.b) continue; d = Math.abs(cxp - sg.c); along = cyp; } if (d < bd) { bd = d; best = [sg, along]; } } return best ? (100 + Math.round(best[1] * 9 + 7)) + ' ' + best[0].name : 'Unnamed lane'; }
  Sim.setPlaces(OBJ.filter(o => (o.kind === 'house' || (o.kind === 'bldg' && o.sign) || o.kind === 'whouse') && o.id !== 'depot' && o.id !== 'hw' && o.id !== 'cs').map(o => ({ id: o.id, name: o.kind === 'house' || o.kind === 'whouse' || !o.sign ? addrOf(o) : o.name + ', ' + addrOf(o), x: o.x + o.w / 2, y: o.y + o.d / 2, tx: o.x + o.w / 2, ty: o.y + o.d / 2, zone: CITY.zoneAt(o.x, o.y) })), { x: 60.7, y: 8.9 });
  const S = { px: 6, py: 5.2, fx: 1, fy: 1, moving: false, t: 0, near: null, lastSt: null, tip: null, todVis: 12, path: null, zone: '', zoneT: 0 };
  const BOUNDS = [CITY.X0 + .3, CITY.X1 - .3, CITY.Y0 + .3, CITY.Y1 - .3];
  // static collision raster (0.25 tile cells); objects that can hide (racks) are checked live
  const GC = .25, GNX = CITY.NX * 4, GNY = CITY.NY * 4, BG = new Uint8Array(GNX * GNY), DYN = OBJ.filter(o => o.hide);
  function rasterRect(x, y, bw, bd, r) { const i0 = Math.max(0, Math.floor((x - r - CITY.X0) / GC)), i1 = Math.min(GNX - 1, Math.ceil((x + bw + r - CITY.X0) / GC)), j0 = Math.max(0, Math.floor((y - r - CITY.Y0) / GC)), j1 = Math.min(GNY - 1, Math.ceil((y + bd + r - CITY.Y0) / GC)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const cx2 = CITY.X0 + (i + .5) * GC, cy2 = CITY.Y0 + (j + .5) * GC; if (cx2 > x - r && cx2 < x + bw + r && cy2 > y - r && cy2 < y + bd + r) BG[j * GNX + i] = 1; } }
  // ---------- wing and data center walls with door gaps (same list drives collision and drawing)
  const WDOOR = { shed: { W: [[11, 13.4]] }, wh: { W: [[17.4, 19.8]] }, dc: { N: [[1.3, 3.7], [4.8, 7.2], [8.3, 10.7]], S: [[2, 4.4], [7.6, 10]], E: [[30, 32.4], [42, 44.4]] } };
  function wallPieces(lo, hi, gaps) { const out = []; let c = lo; for (const [a, b] of gaps.slice().sort((p, q) => p[0] - q[0])) { if (a > c) out.push([c, a]); c = Math.max(c, b); } if (hi > c) out.push([c, hi]); return out; }
  function wingWalls() {   // [{x,y,w,d,side,gap:[a,b]|null}]
    const out = [], A = Sim.annex(); const st = id => A[id] ? A[id].st : 'none';
    for (const id of ['shed', 'wh']) { if (st(id) === 'none') continue; const p = CITY.PADS.find(q => q.id === (id === 'shed' ? 'padA' : 'padB')); wallPieces(p.y, p.y + p.d, (WDOOR[id].W || []).map(g => g)).forEach(([a, b]) => out.push({ id, x: -.3, y: a, w: .3, d: b - a, side: 'W' })); }
    const west = st('dcw2') !== 'none' ? 'dcw2' : st('dcw1') !== 'none' ? 'dcw1' : 'dc';
    for (const id of ['dc', 'dcw1', 'dcw2']) {
      if (st(id) === 'none') continue; const p = CITY.PADS.find(q => q.id === (id === 'dc' ? 'padC' : id === 'dcw1' ? 'padW1' : 'padW2'));
      wallPieces(p.x, p.x + p.w, WDOOR.dc.N.map(g => [g[0] + p.x, g[1] + p.x])).forEach(([a, b]) => out.push({ id, x: a, y: p.y - .3, w: b - a, d: .3, side: 'N' }));
      wallPieces(p.x, p.x + p.w, WDOOR.dc.S.map(g => [g[0] + p.x, g[1] + p.x])).forEach(([a, b]) => out.push({ id, x: a, y: p.y + p.d, w: b - a, d: .3, side: 'S' }));
      if (id === 'dc') wallPieces(p.y, p.y + p.d, WDOOR.dc.E).forEach(([a, b]) => out.push({ id, x: p.x + p.w, y: a, w: .3, d: b - a, side: 'E' }));
      if (id === west) wallPieces(p.y, p.y + p.d, WDOOR.dc.E).forEach(([a, b]) => out.push({ id, x: p.x - .3, y: a, w: .3, d: b - a, side: 'W' }));
    }
    return out;
  }
  function reraster() { BG.fill(0); OBJ.forEach(o => { if (!o.hide || (Sim.S && !o.hide())) rasterRect(o.x, o.y, o.w, o.d, (o.kind === 'house' || o.kind === 'bldg' || o.kind === 'whouse' || o.kind === 'museum') && o.x > 14.5 ? .62 : .2); }); BLOCK.forEach(o => rasterRect(o.x, o.y, o.w, o.d, .2)); if (officeIds.length) { rasterRect(-8.6, -1.3, 8.7, 1.3, .27); rasterRect(-8.9, -1.3, .6, 10.3, .27); } if (Sim.S && Sim.annex) wingWalls().forEach(s => rasterRect(s.x, s.y, s.w, s.d, .2)); }
  let annSig = '';
  const annexSig = () => Sim.ANNEX.map(a => Sim.annex()[a.id].st).join() + Sim.S.racks;
  function officeSync() {
    let ids = []; try { ids = Sim.officeSlots(); } catch (e) { } const sg = ids.join(); if (sg === officeSig) return false; officeSig = sg; officeIds = ids;
    ids.forEach((id, i) => { const o = byId('bz_' + id); o.x = OSLOT[i][0]; o.y = OSLOT[i][1]; });
    for (const [id, dx] of OFFMOVE) { const o = byId(id); if (!o) continue; if (o.ox == null) o.ox = o.x; o.x = ids.length ? o.ox - dx : o.ox; }
    return true;
  }
  reraster();
  const keys = {};
  const $ = s => document.querySelector(s);
  let cv, g, w = 800, h = 600, dpr = 1, k = 1, ox = 0, oy = 0, cx = 6, cy = 5.5, shiftX = 0;
  const HW = 32, HH = 16, ZH = 34;
  function init(c) {
    cv = c; g = c.getContext('2d'); cx = S.px; cy = S.py;
    addEventListener('keydown', e => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const key = e.key.toLowerCase(); if (window.GAME && GAME.blocked()) return;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) e.preventDefault();
      keys[key] = true; if (S.focusXY && key !== 'm') S.focusXY = null;
      if (key === 'g') setEdit();
      if (S.edit && key === 'escape') { if (S.sel) S.sel = null; else setEdit(false); }
      if (S.edit && S.sel && ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) { const o = byId(S.sel); const d = { arrowup: [-.5, -.5], arrowdown: [.5, .5], arrowleft: [-.5, .5], arrowright: [.5, -.5] }[key]; if (!placeSel(o.x + d[0], o.y + d[1])) GAME.toast('Blocked', 'bad'); }
      if (!S.edit && (key === 'e' || key === 'enter')) { if (S.near) interact(S.near); }
      if (key === 'm') { cfg.minimap = !cfg.minimap; saveCfg(); }
    });
    addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
    { const mc = $('#minimap'); if (mc) { mc.style.cursor = 'pointer'; mc.addEventListener('pointerdown', mmClick); mc.title = 'Click: look there (any key returns). Shift-click: follow the delivery route'; } }
    addEventListener('blur', () => { for (const q in keys) keys[q] = false; });
    c.addEventListener('wheel', e => { e.preventDefault(); cfg.zoom = Math.max(.6, Math.min(1.9, cfg.zoom * Math.exp(-e.deltaY * .0012))); saveCfg(); }, { passive: false });
    c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(); S.mx = e.clientX - r.left; S.my = e.clientY - r.top; });
    c.addEventListener('pointerdown', e => { if (S.edit) { editClick(e); return; } const r = c.getBoundingClientRect(); const gp = ground(e.clientX - r.left, e.clientY - r.top); const o = pick(e.clientX - r.left, e.clientY - r.top); if (o && o.msg !== undefined || o && o.win) { goTo(o); } else { S.path = [[gp.x, gp.y]]; S.goal = null; } });
  }
  function resize(a, b, d) { w = a; h = b; dpr = d; cv.width = a * d; cv.height = b * d; }
  function kk() { return Math.max(.7, Math.min(w / 1000, h / 640) * 1.15) * cfg.zoom; }
  const P = (x, y, z) => ({ x: ox + (x - y) * HW * k, y: oy + (x + y) * HH * k - (z || 0) * ZH * k });
  const ground = (sx, sy) => { const a = (sx - ox) / (HW * k), b = (sy - oy) / (HH * k); return { x: (a + b) / 2, y: (b - a) / 2 }; };
  function pick(sx, sy) {
    const list = OBJ.filter(o => !o.decor && !(o.hide && o.hide())).sort((a, b) => (b.x + b.w + b.y + b.d) - (a.x + a.w + a.y + a.d));
    for (const o of list) { const a = P(o.x, o.y + o.d, 0), b = P(o.x + o.w, o.y, 0), t = P(o.x, o.y, o.h), m = 4; if (sx > a.x - m && sx < b.x + m && sy > t.y - m && sy < P(o.x + o.w, o.y + o.d, 0).y + m) return o; }
    return null;
  }
  // ---------- collision + movement
  function blockedStatic(x, y) {
    if (x < BOUNDS[0] || x > BOUNDS[1] || y < BOUNDS[2] || y > BOUNDS[3]) return true;
    const t = CITY.tat(x, y); if ((t === 5 && !CITY.isBridge(Math.floor(x), Math.floor(y))) || t === 6) return true;
    return !!BG[Math.floor((y - CITY.Y0) / GC) * GNX + Math.floor((x - CITY.X0) / GC)];
  }
  function blockedDyn(x, y) { const r = .2; for (const o of DYN) { if (o.hide()) continue; if (x > o.x - r && x < o.x + o.w + r && y > o.y - r && y < o.y + o.d + r) return true; } return false; }
  function blocked(x, y) { return blockedStatic(x, y) || blockedDyn(x, y); }
  const dist = (o, x, y) => Math.hypot(Math.max(o.x - x, 0, x - o.x - o.w), Math.max(o.y - y, 0, y - o.y - o.d));
  function step(dx, dy, dt) { const l = Math.hypot(dx, dy); if (!l) return; dx /= l; dy /= l; const tv = cfg.speed * Sim.vehSpd() * dt, n = Math.max(1, Math.ceil(tv / .12)), v = tv / n; for (let q = 0; q < n; q++) { const nx = S.px + dx * v, ny = S.py + dy * v; if (!blocked(nx, S.py)) S.px = nx; if (!blocked(S.px, ny)) S.py = ny; } S.fx = dx; S.fy = dy; }
  const CS = .5;
  const PX0 = CITY.X0, PNX = Math.ceil((BOUNDS[1] - PX0 + 1) / CS), PNY = Math.ceil((BOUNDS[3] - CITY.Y0 + 1) / CS), PFREE = new Int8Array(PNX * PNY).fill(-1);
  function findPath(goalFn) {
    const nx = PNX, ny = PNY, cc = (i, j) => [PX0 + (i + .5) * CS, CITY.Y0 + (j + .5) * CS];
    const free = (i, j) => { if (i < 0 || j < 0 || i >= nx || j >= ny) return false; const id = j * nx + i; let v = PFREE[id]; if (v < 0) { const c = cc(i, j); v = PFREE[id] = blockedStatic(c[0], c[1]) ? 0 : 1; } if (!v) return false; if (DYN.length && i * CS + PX0 < 15 && j * CS + CITY.Y0 < 52) { const c = cc(i, j); return !blockedDyn(c[0], c[1]); } return true; };
    const si = Math.floor((S.px - PX0) / CS), sj = Math.floor((S.py - CITY.Y0) / CS);
    const prev = new Map(), key = (i, j) => i * 1000 + j, q = [[si, sj]]; prev.set(key(si, sj), null);
    let best = null, bd = 1e9;
    for (let qi = 0; qi < q.length && qi < 60000; qi++) {
      const [i, j] = q[qi]; const c = cc(i, j), d = goalFn(c[0], c[1]); if (d < bd) { bd = d; best = [i, j]; } if (d < 1e5) break;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const ni = i + a, nj = j + b, kk2 = key(ni, nj); if (prev.has(kk2) || !free(ni, nj)) continue; if (a && b && (!free(i + a, j) || !free(i, j + b))) continue; prev.set(kk2, [i, j]); q.push([ni, nj]); }
    }
    if (!best) return null;
    const out = []; let cur = best; while (cur) { out.push(cc(cur[0], cur[1])); cur = prev.get(key(cur[0], cur[1])); } out.reverse(); out.shift(); return out;
  }
  function goTo(o) { S.goal = o; if (dist(o, S.px, S.py) < .9) { interact(o); return; } S.path = findPath((x, y) => { const d = dist(o, x, y); return d < .85 ? Math.hypot(x - S.px, y - S.py) : 1e6 + d; }); }
  function routeLeg() {
    const cl = Sim.cst().load; let best = null, bd = 1e9; for (const p of cl) { const o = byId(p.pid); if (!o) continue; const d = Math.hypot(o.x + o.w / 2 - S.px, o.y + o.d / 2 - S.py); if (d < bd) { bd = d; best = o; } }
    if (!best) { S.route = false; if (cfg.autoHome !== false && Math.hypot(S.px - 6, S.py - 6) > 4) { walkTo(6, 6.5); GAME.toast('Deliveries done. Heading home.', 'ok'); } return; } S.goal = null; S.path = findPath((x, y) => { const d = dist(best, x, y); return d < 1.2 ? Math.hypot(x - S.px, y - S.py) : 1e6 + d; });
    if (!S.path || !S.path.length) S.route = false;
  }
  function mmClick(e) {
    const c = e.currentTarget, r = c.getBoundingClientRect(); const sc = c.width / mmBase.width; const x = CITY.X0 + ((e.clientX - r.left) / r.width * c.width / sc) / 2, y = CITY.Y0 + ((e.clientY - r.top) / r.height * c.height / sc) / 2;
    e.stopPropagation(); if (GAME.win) return;
    if (e.shiftKey) { if (!Sim.cst().load.length) { GAME.toast('Load parcels at the courier depot first, then shift-click the minimap to auto-run the route.'); return; } S.route = true; routeLeg(); GAME.toast('Following the delivery route. Move with the keys to stop.', 'ok'); }
    else { S.focusXY = { x, y }; GAME.toast('Camera moved. Press any key to return to your character.', 'ok'); }
  }
  function startRoute() { if (!Sim.cst().load.length) return; S.route = true; routeLeg(); GAME.toast('Route started. Watch him go, or press a move key to take over.', 'ok'); }
  function walkTo(x, y) { S.goal = null; S.path = findPath((cx2, cy2) => { const d = Math.hypot(cx2 - x, cy2 - y); return d < .45 ? 0 : 1e6 + d; }); }
  function teleport(id) { const o = byId(id); if (!o) return; const p = findPath((x, y) => { const d = dist(o, x, y); return d < .85 ? 0 : 1e6 + d; }); if (p && p.length) { const l = p[p.length - 1]; S.px = l[0]; S.py = l[1]; cx = S.px; cy = S.py; S.path = null; } }
  // ---------- arrange mode: move garage items
  const MOVABLE = ['laptop', 'bench', 'rig', 'rack2', 'shelf', 'fan', 'couch'].concat(['f_ch', 'f_wt', 'f_ups']).concat(OBJ.filter(o => /^arack/.test(o.id)).map(o => o.id)), ORIG = {};
  MOVABLE.forEach(id => { const o = byId(id); if (o) ORIG[id] = [o.x, o.y]; });
  const GB = { x0: .35, x1: 13.1, y0: .2, y1: 10.5 };
  let layRef = null;
  function applyLayout() {
    const L = (Sim.S.layout || {}); layRef = Sim.S.layout; let ch = false;
    MOVABLE.forEach(id => { const o = byId(id); if (!o) return; const t = L[id] || ORIG[id]; if (o.x !== t[0] || o.y !== t[1]) { o.x = t[0]; o.y = t[1]; ch = true; } });
    if (ch) { reraster(); PFREE.fill(-1); }
  }
  function validSpot(o, x, y) {
    const regs = [GB]; { const A = Sim.annex(); for (const a of Sim.ANNEX) if (A[a.id].st === 'done') { const p = CITY.PADS.find(q => q.id === a.pad); regs.push(/^dc/.test(a.id) ? { x0: p.x, x1: p.x + p.w - .1, y0: p.y, y1: p.y + p.d - .1 } : { x0: .35, x1: p.x + p.w - .1, y0: p.y - .6, y1: p.y + p.d - .1 }); } }
    const inR = (px, py) => regs.some(r => px >= r.x0 && px <= r.x1 && py >= r.y0 && py <= r.y1);
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) if (!inR(x + o.w * a / 4, y + o.d * b / 4)) return false;
    for (const q of OBJ) { if (q === o || (q.hide && q.hide())) continue; if (q.x > 14 || q.y > 40 || q.kind === 'door') continue; if (q.id === 'sign' || q.id === 'mail') continue; if (x < q.x + q.w + .12 && x + o.w > q.x - .12 && y < q.y + q.d + .12 && y + o.d > q.y - .12) return false; }
    return true;
  }
  function placeSel(x, y) {
    const o = byId(S.sel); if (!o) return false; x = Math.round(x * 2) / 2; y = Math.round(y * 2) / 2; if (!validSpot(o, x, y)) return false;
    if (!Sim.S.layout) Sim.S.layout = {}; Sim.S.layout[o.id] = [x, y]; applyLayout();
    if (blocked(S.px, S.py)) teleportXY(S.px, S.py + 1.5);
    S.path = null; return true;
  }
  function setEdit(on) { S.edit = on === undefined ? !S.edit : on; S.sel = null; const b = $('#arrBar'); if (b) b.style.display = S.edit ? 'flex' : 'none'; const nb = $('#arrBtn'); if (nb) nb.classList.toggle('on', S.edit); if (S.edit && window.GAME && GAME.win) GAME.close(); }
  function resetLayout() { Sim.S.layout = {}; applyLayout(); GAME.toast('Garage layout reset', 'ok'); }
  function editClick(e) {
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top; const gp = ground(sx, sy);
    const hit = (() => { const list = MOVABLE.map(byId).filter(o => o && !(o.hide && o.hide())).sort((a, b) => (b.x + b.w + b.y + b.d) - (a.x + a.w + a.y + a.d)); for (const o of list) { const a = P(o.x, o.y + o.d, 0), b2 = P(o.x + o.w, o.y, 0), t = P(o.x, o.y, o.h), m = 4; if (sx > a.x - m && sx < b2.x + m && sy > t.y - m && sy < P(o.x + o.w, o.y + o.d, 0).y + m) return o; } return null; })();
    if (hit && hit.id !== S.sel) { S.sel = hit.id; return; }
    if (hit && hit.id === S.sel) { S.sel = null; return; }
    if (S.sel) { const o = byId(S.sel); if (!placeSel(gp.x - o.w / 2, gp.y - o.d / 2)) GAME.toast('Does not fit there', 'bad'); else S.sel = null; }
  }
  function drawEdit() {
    if (!S.edit) return; const foot = (o, x, y, col, fill) => poly([P(x, y, .02), P(x + o.w, y, .02), P(x + o.w, y + o.d, .02), P(x, y + o.d, .02)], fill, col);
    g.save(); g.lineWidth = 2;
    for (const id of MOVABLE) { const o = byId(id); if (!o || (o.hide && o.hide())) continue; foot(o, o.x, o.y, id === S.sel ? '#ffd34d' : 'rgba(255,255,255,.5)', id === S.sel ? 'rgba(255,211,77,.22)' : 'rgba(255,255,255,.06)'); }
    if (S.sel) { const o = byId(S.sel); if (o) { const gp = ground(S.mx || 0, S.my || 0); const x = Math.round((gp.x - o.w / 2) * 2) / 2, y = Math.round((gp.y - o.d / 2) * 2) / 2, ok = validSpot(o, x, y); foot(o, x, y, ok ? '#43d17a' : '#ff4d3d', ok ? 'rgba(67,209,122,.3)' : 'rgba(255,77,61,.3)'); } }
    g.restore();
  }
  function sitDown(o) { if (S.edit) return; S.sitting = o.id; S.px = o.x + o.w / 2; S.py = o.y + .62; S.fx = 0; S.fy = 1; S.moving = false; S.path = null; S.goal = null; S.route = false; GAME.toast('Relaxing with a coffee. Work goes on without you. Press E, move, or click to get up.', 'ok'); }
  function standUp() { const o = byId(S.sitting); S.sitting = null; if (o) { S.px = o.x + o.w / 2; S.py = o.y + o.d + .6; if (blocked(S.px, S.py)) teleportXY(S.px, S.py); cx = S.px; cy = S.py; } }
  function interact(o) {
    S.path = null; S.goal = null;
    if (o.sit) { if (S.sitting) standUp(); else sitDown(o); return; }
    if (o.slot != null) { const V = Sim.solar(); if (V.built[o.slot]) GAME.toast('Array ' + (o.slot + 1) + ': ' + Math.round(Sim.solarSlotKW()) + ' kW peak. Field now ' + Math.round(Sim.solarNowKW(Sim.S.t)) + ' kW.', 'ok'); else { const r = Sim.solarBuy('slot', o.slot); GAME.toast(r.ok ? 'Array placed (' + V.slots + '/24). Next: ' + Sim.solarSlotCost().toLocaleString('en-US') + ' dollars.' : r.err, r.ok ? 'ok' : 'bad'); } return; }
    if (o.win) { S.lastSt = o; GAME.ctx = o; GAME.open(o.win); } else if (o.msg) GAME.toast(o.msg);
  }
  // ---------- time of day (follows the game clock unless the test panel locks it)
  function targetTod() {
    if (cfg.todMode === 'lock') return cfg.todLock;
    const sim = window.Sim && Sim.S; if (!sim) return 12;
    if (GAME.speed > 30) return 12;
    const d = Sim.dateOf(sim.t); return d.getUTCHours() + d.getUTCMinutes() / 60;
  }
  function stepTod(dt) {
    const t = targetTod(); let d = ((t - S.todVis + 36) % 24) - 12; const mx = 8 * dt; if (Math.abs(d) <= mx) S.todVis = t; else S.todVis = (S.todVis + Math.sign(d) * mx + 24) % 24;
  }
  // ---------- lighting
  const cache = {}; function rgb(hx) { return cache[hx] || (cache[hx] = [parseInt(hx.slice(1, 3), 16), parseInt(hx.slice(3, 5), 16), parseInt(hx.slice(5, 7), 16)]); }
  let dl = 1, L = [1, 1, 1], fl = .7, fr = .8, sdx = 0, sdy = .3, night = 0;
  function light() {
    const a = (S.todVis - 6) / 12 * Math.PI, sh = Math.sin(a); dl = Math.max(0, Math.min(1, sh * 1.7)); night = 1 - dl;
    const low = Math.max(0, Math.min(1, 1 - sh * 2.2)) * dl, warm = [1, .82, .62], dayc = warm.map(x => 1 - (1 - x) * low), nt = [.3, .38, .64];
    L = [0, 1, 2].map(i => nt[i] + (dayc[i] - nt[i]) * dl);
    const c = Math.cos(a); fr = .6 + .32 * (1 + c) / 2; fl = .6 + .32 * (1 - c) / 2;
    const len = 1 / Math.max(.35, sh); sdx = Math.max(-1, Math.min(1, c)) * .8 * Math.min(len, 2.6); sdy = .35 * Math.min(len, 2.6);
  }

  // ---------- server rack looks (prototypes A open shelving, B glass cabinet, C industrial bay) ----------
  function unit3D(u, ux, uy, ww, dd, z0, ts, ph) {
    const fy = uy + dd;
    if (u.kind === 'srv') {
      box(ux, uy, ww, dd, z0, .17, '#c3cad2'); poly(fq('y', fy, ux + .03, ux + ww - .03, z0 + .03, z0 + .14), '#262c33');
      for (let q = 0; q < 4; q++) { const p = P(ux + .08 + q * .09, fy, z0 + .09); g.fillStyle = '#4d5a66'; g.fillRect(p.x - 2 * k, p.y - 2 * k, 4 * k, 3 * k); }
      const p = P(ux + ww - .1, fy, z0 + .09); g.fillStyle = u.led; g.fillRect(p.x - 2 * k, p.y - 2 * k, 4 * k, 4 * k);
      box(ux, uy, ww, dd, z0 + .19, .17, '#aeb6bf'); poly(fq('y', fy, ux + .03, ux + ww - .03, z0 + .22, z0 + .33), '#262c33'); const p2 = P(ux + ww - .1, fy, z0 + .28); g.fillStyle = u.led; g.fillRect(p2.x - 2 * k, p2.y - 2 * k, 4 * k, 4 * k);
    } else if (u.kind === 'asic') {
      box(ux, uy, ww, dd, z0, .38, '#d4d8dc'); poly(fq('y', fy, ux + .04, ux + ww - .04, z0 + .04, z0 + .34), '#1c2126');
      const p = P(ux + ww * .5, fy, z0 + .19); g.strokeStyle = '#6b7783'; g.lineWidth = k; g.beginPath(); g.arc(p.x, p.y, 6 * k, 0, 6.3); g.stroke();
      const l = P(ux + ww - .07, fy, z0 + .08); g.fillStyle = u.led; g.fillRect(l.x - 2 * k, l.y - 2 * k, 4 * k, 4 * k);
    } else {
      box(ux, uy, ww, dd, z0, .4, '#2a3038'); box(ux + .04, uy + dd, ww - .08, .02, z0 + .03, .34, '#1a1f25', 1);
      for (let q = 0; q < 3; q++) { const p = P(ux + .1 + q * .09, fy + .02, z0 + .3); g.fillStyle = '#3d4852'; g.fillRect(p.x - 2 * k, p.y - k, 4 * k, 2 * k); }
      if (u.gp) { for (let q = 0; q < Math.min(4, u.gp); q++) { const p = P(ux + .1 + q * .08, fy + .02, z0 + .12); g.fillStyle = u.on ? '#52d1ff' : '#39556a'; g.fillRect(p.x - 2 * k, p.y - 2 * k, 4 * k, 5 * k); } }
      const l = P(ux + ww - .08, fy + .02, z0 + .32); g.fillStyle = u.led; g.fillRect(l.x - 2 * k, l.y - 2 * k, 4 * k, 4 * k);
    }
  }
  function miniUnit(u, ux, uy, ww, dd, z0) {
    const fy = uy + dd; box(ux, uy, ww, dd, z0, .2, u.kind === 'srv' ? '#b7bfc8' : u.kind === 'asic' ? '#d4d8dc' : '#2a3038');
    const p = P(ux + ww - .07, fy, z0 + .1); g.fillStyle = u.led; g.fillRect(p.x - 2 * k, p.y - 2 * k, 4 * k, 4 * k);
    if (u.gp) { const q = P(ux + .12, fy, z0 + .1); g.fillStyle = u.on ? '#52d1ff' : '#39556a'; g.fillRect(q.x - 2 * k, q.y - 2 * k, 8 * k, 4 * k); }
  }
  function rackDense(x, y, bw, bd, c, slots, ts) {   // dense open rack: 6 shelves of 3 compact machines (18)
    for (const [a, b2] of [[0, 0], [bw - .1, 0]]) box(x + a, y + b2, .1, .1, 0, 1.75, '#8793a0');
    for (let r = 0; r <= 6; r++) box(x, y, bw, bd, r * .27, .04, '#39414a');
    slots.forEach((u, i) => { const r = Math.floor(i / 3), cc = i % 3; miniUnit(u, x + .14 + cc * .6, y + .15, .5, bd - .3, .05 + r * .27); });
    for (const [a, b2] of [[0, bd - .1], [bw - .1, bd - .1]]) box(x + a, y + b2, .1, .1, 0, 1.75, c);
    box(x, y + bd - .02, bw, .02, 1.7, .08, c, 1);
  }
  function rackBlock(x, y, bw, bd, c, slots, rows) {   // racks that hold many machines: one strip per shelf instead of per-machine models
    const H = rows * .27 + .1; box(x, y, bw, bd, 0, H, '#1a1f25'); box(x - .03, y - .03, bw + .06, bd + .06, H, .05, c);
    const fy = y + bd, rh = (H - .12) / rows; for (let r = 0; r < rows; r++) { const z0 = .06 + (rows - 1 - r) * rh, u0 = slots[r * 3]; poly(fq('y', fy, x + .1, x + bw - .1, z0, z0 + rh * .78), u0 ? (u0.kind === 'srv' ? '#aeb6bf' : u0.kind === 'asic' ? '#d4d8dc' : '#2e353d') : '#10151a'); if (k > .8) for (let cc = 0; cc < 3; cc++) { const u = slots[r * 3 + cc]; if (u) { const p = P(x + .25 + cc * (bw - .5) / 2.2, fy, z0 + rh * .4); g.fillStyle = u.led; g.fillRect(p.x - k, p.y - k, 3 * k, 3 * k); } } }
    box(x + bw - .06, y + .1, .06, .3, .1, H - .3, '#e0a020', 1);
  }
  function rackCab(x, y, bw, bd, c, slots, ts) {   // 42U cabinet: 12 rows of 3 slim machines (36), PDU strip, glass door
    box(x, y, bw, bd, 0, 1.9, '#12161a'); box(x - .03, y - .03, bw + .06, bd + .06, 1.9, .06, '#1d2329');
    const fy = y + bd; poly(fq('y', fy, x + .1, x + bw - .1, .08, 1.83), '#05070a');
    const full = k > .8; for (let r = 0; r < 12; r++) { const z0 = .12 + (11 - r) * .145, u0 = slots[r * 3]; poly(fq('y', fy, x + .14, x + .14 + 1.6, z0, z0 + .11), u0 ? (u0.kind === 'srv' ? '#aeb6bf' : u0.kind === 'asic' ? '#d4d8dc' : '#2e353d') : '#10151a'); if (full) for (let cc = 0; cc < 3; cc++) { const u = slots[r * 3 + cc]; if (u) { const xa = x + .14 + cc * .55, p = P(xa + .44, fy, z0 + .055); g.fillStyle = u.led; g.fillRect(p.x - k, p.y - k, 3 * k, 3 * k); } } }
    poly(fq('y', fy + .01, x + .08, x + bw - .08, .06, 1.85), 'rgba(140,200,235,.10)', 'rgba(180,220,245,.25)');
    box(x + bw - .06, y + .1, .06, .3, .1, 1.7, '#e0a020', 1);
  }
  function rackA(x, y, bw, bd, c, slots, ts) {   // open steel shelving
    for (const [a, b2] of [[0, 0], [bw - .1, 0]]) box(x + a, y + b2, .1, .1, 0, 1.58, '#8793a0');
    for (const z of [0, .52, 1.04, 1.56]) box(x, y, bw, bd, z, .05, '#39414a');
    slots.forEach((u, i) => { const r = Math.floor(i / 3), cc = i % 3; unit3D(u, x + .14 + cc * .6, y + .15, .5, bd - .3, .05 + r * .52, ts); });
    for (const [a, b2] of [[0, bd - .1], [bw - .1, bd - .1]]) box(x + a, y + b2, .1, .1, 0, 1.58, c);
    box(x, y + bd - .02, bw, .02, 1.56, .08, c, 1);
  }
  function rackB(x, y, bw, bd, c, slots, ts) {   // enclosed glass-door 19-inch cabinet
    box(x, y, bw, bd, 0, 1.62, '#12161a'); box(x - .03, y - .03, bw + .06, bd + .06, 1.62, .06, '#1d2329');
    for (const a of [0, bw - .1]) box(x + a, y + bd - .06, .1, .06, 0, 1.62, '#1d2329', 1);
    const fy = y + bd; poly(fq('y', fy, x + .1, x + bw - .1, .08, 1.55), '#05070a');
    for (let i = 0; i < 9; i++) { const u = slots[i], z0 = .12 + (8 - i) * .16; poly(fq('y', fy, x + .14, x + bw - .14, z0, z0 + .13), u ? (u.kind === 'srv' ? '#aeb6bf' : u.kind === 'asic' ? '#d4d8dc' : '#2e353d') : '#10151a');
      if (u) { for (let q = 0; q < 7; q++) { const p = P(x + .22 + q * .1, fy, z0 + .065); g.fillStyle = '#3d4852'; g.fillRect(p.x - 2 * k, p.y - k, 4 * k, 2 * k); } if (u.gp) { const p = P(x + bw * .62, fy, z0 + .065); g.fillStyle = u.on ? '#52d1ff' : '#39556a'; g.fillRect(p.x - 5 * k, p.y - 2 * k, 10 * k, 4 * k); } const p = P(x + bw - .24, fy, z0 + .065); g.fillStyle = u.led; g.fillRect(p.x - 2 * k, p.y - 2 * k, 4 * k, 4 * k); } }
    poly(fq('y', fy + .01, x + .08, x + bw - .08, .06, 1.57), 'rgba(140,200,235,.10)', 'rgba(180,220,245,.25)');
    poly([P(x + .2, fy + .01, 1.3), P(x + .4, fy + .01, 1.3), P(x + .75, fy + .01, .3), P(x + .55, fy + .01, .3)], 'rgba(255,255,255,.07)');
    const ph = (Math.sin(ts * 2) + 1) / 2; poly(fq('x', x + bw, y + .1, y + bd - .1, .1, 1.5), 'rgba(' + (60 + ph * 40 | 0) + ',140,255,' + (.35 + ph * .3) + ')');
    const run = slots.some(u => u.on); for (const a of [.4, 1.3]) { const p = P(x + a, y + bd * .5, 1.7); g.fillStyle = run ? '#2a3944' : '#1a2128'; g.beginPath(); g.ellipse(p.x, p.y, 9 * k, 4.5 * k, 0, 0, 6.3); g.fill(); }
    const lp = P(x + bw / 2, fy, 1.58); g.fillStyle = c; g.fillRect(lp.x - 14 * k, lp.y - 2 * k, 28 * k, 3 * k);
  }
  function rackC(x, y, bw, bd, c, slots, ts) {   // industrial bay with hazard plinth, cable tray and PDU
    for (let i = 0; i < 8; i++) box(x + i * bw / 8, y, bw / 8, bd, 0, .1, i % 2 ? '#1a1a1a' : '#e0b020');
    for (const [a, b2] of [[0, 0], [bw - .12, 0]]) box(x + a, y + b2, .12, .12, .1, 1.5, '#e0b020');
    slots.forEach((u, i) => { const r = Math.floor(i / 3), cc = i % 3, z0 = .1 + r * .5; if (cc === 0) { box(x + .1, y + .1, bw - .2, bd - .2, z0 + (r ? 0 : 0), .04, '#262d34'); } });
    slots.forEach((u, i) => { const r = Math.floor(i / 3), cc = i % 3; unit3D(u, x + .16 + cc * .58, y + .18, .5, bd - .4, .14 + r * .5, ts); const cx = x + .16 + cc * .58 + .25; box(cx - .02, y + .1, .04, .08, .14 + r * .5 + .35, 1.5 - (.14 + r * .5 + .35), '#1a1a1a', 1); });
    for (const [a, b2] of [[0, bd - .12], [bw - .12, bd - .12]]) box(x + a, y + b2, .12, .12, .1, 1.5, '#e0b020');
    box(x - .05, y - .05, bw + .1, bd + .1, 1.6, .1, '#f2b705'); for (let q = 0; q < 5; q++) box(x + q * bw / 5 + .05, y + bd * .3, .2, bd * .4, 1.7, .03, '#1a1a1a', 1);
    for (let q = 0; q < 4; q++) { const p = P(x + bw - .06, y + bd * .25 + q * bd * .17, 1.35); g.fillStyle = ((ts * 2 + q) | 0) % 2 ? '#ffb02e' : '#7a5a14'; g.fillRect(p.x - 2 * k, p.y - 2 * k, 4 * k, 4 * k); }
    box(x + bw, y + bd * .15, .06, bd * .7, .2, 1.3, '#3a4048');
  }
  function sh(hx, f) { const c = rgb(hx); return 'rgb(' + Math.min(255, c[0] * L[0] * f | 0) + ',' + Math.min(255, c[1] * L[1] * f | 0) + ',' + Math.min(255, c[2] * L[2] * f | 0) + ')'; }
  function poly(pts, fill, stroke) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); } }
  function box(x, y, bw, bd, z0, hh, hx, noedge) {
    const z1 = z0 + hh, e = noedge ? null : 'rgba(0,0,0,.22)';
    poly([P(x, y + bd, z0), P(x + bw, y + bd, z0), P(x + bw, y + bd, z1), P(x, y + bd, z1)], sh(hx, fl), e);
    poly([P(x + bw, y, z0), P(x + bw, y + bd, z0), P(x + bw, y + bd, z1), P(x + bw, y, z1)], sh(hx, fr), e);
    poly([P(x, y, z1), P(x + bw, y, z1), P(x + bw, y + bd, z1), P(x, y + bd, z1)], sh(hx, 1), e);
  }
  const dk = (hx, f) => { const c = rgb(hx); return '#' + [0, 1, 2].map(i => Math.max(0, Math.min(255, c[i] * f | 0)).toString(16).padStart(2, '0')).join(''); };
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + [0, 1, 2].map(i => Math.round(x[i] + (y[i] - x[i]) * t).toString(16).padStart(2, '0')).join(''); };
  const fq = (pl, v, a0, a1, z0, z1) => pl === 'y' ? [P(a0, v, z0), P(a1, v, z0), P(a1, v, z1), P(a0, v, z1)] : [P(v, a0, z0), P(v, a1, z0), P(v, a1, z1), P(v, a0, z1)];
  function hull(pts) { pts = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y); const cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); const lo = [], up = []; for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); } for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); } lo.pop(); up.pop(); return lo.concat(up); }
  function shadow(x, y, bw, bd, hh) { if (dl < .05 || !cfg.shadows) return; const sx = sdx * hh, sy = sdy * hh, pts = []; for (const [a, b] of [[x, y], [x + bw, y], [x + bw, y + bd], [x, y + bd]]) pts.push(P(a, b, 0), P(a + sx, b + sy, 0)); poly(hull(pts), 'rgba(5,8,20,' + (.34 * dl) + ')'); }
  // ---------- scene
  function legacyColor(i, j) {
    if (officeIds.length && i >= OFF.x0 && i < OFF.x1 && j >= OFF.y0 && j < OFF.y1) return (i + j) % 2 ? '#56626e' : '#5d6a77';
    if (i >= 0 && i < W && j >= 0 && j < D) {
      const fc = COSM.hexOf('floor'), fm = COSM.cur('floor').m, a = (i + j) % 2;
      return fm === 'tile' ? (a ? fc : mix(fc, '#ffffff', .7)) : fm === 'epoxy' ? dk(fc, .94 + ((i * 7 + j * 3) % 4) * .03) : fm === 'planks' ? dk(mix(fc, '#9a6b35', .75), .88 + (j % 3) * .07 + (i % 4 === 0 ? -.05 : 0)) : (a ? dk(fc, .94) : fc);
    }
    if (i >= 19 && i < 66 && j >= 0 && j < 8) return (i + j) % 2 ? '#7a8087' : '#80868d';
    if (i >= 19 && i < 36 && j >= 15 && j < 26) return (j === 19 || i === 28) ? '#c8b98a' : (i + j) % 2 ? '#4a9a46' : '#52a24d';
    if (i >= 36 && i < 66 && j >= 15 && j < 26) return (i + j) % 2 ? '#7d838a' : '#848a91';
    if (i >= W && i < 16 && j >= 2 && j < 10) return (i + j) % 2 ? '#7d838b' : '#868c94';
    if (j >= 18 && i >= 13 && i < 16 && j < 37) return (i + j) % 2 ? '#8a6a3f' : '#7b5d36';
    return null;
  }
  function tileColor(i, j) {
    const lc = legacyColor(i, j); if (lc) return lc;
    const t = CITY.tget(i, j), br = CITY.isBridge(i, j), h = (i * 7 + j * 13) % 5;
    if (br) return t === 1 ? '#a8a49a' : '#8d9299';
    switch (t) {
      case 1: return (i + j) % 2 ? '#b9b5a8' : '#c4c0b3';
      case 2: case 3: return '#3d4249';
      case 4: return (i + j) % 2 ? '#7a8087' : '#80868d';
      case 5: return h === 0 ? '#5a7a3a' : h === 1 ? '#6f6038' : (i + j) % 2 ? '#7a6a3f' : '#6a7a3c';
      case 6: return '#2e3338';
      case 10: return (i + j) % 2 ? '#8c8270' : '#948a77';
      case 9: return (i + j) % 2 ? '#3f8f43' : '#46984a';
      default: return h === 0 ? '#468238' : (i + j) % 2 ? '#4f9340' : '#559a45';
    }
  }
  const vis0 = () => { const c = [ground(0, 0), ground(w, 0), ground(0, h), ground(w, h)]; return { i0: Math.floor(Math.min(...c.map(p => p.x))) - 2, i1: Math.ceil(Math.max(...c.map(p => p.x))) + 2, j0: Math.floor(Math.min(...c.map(p => p.y))) - 2, j1: Math.ceil(Math.max(...c.map(p => p.y))) + 2 }; };
  function groundDraw() {
    const v = vis0(), tl = CITY.tget; const batch = {}, extra = [];
    for (let j = Math.max(CITY.Y0, v.j0); j < Math.min(CITY.Y1, v.j1); j++) for (let i = Math.max(CITY.X0, v.i0); i < Math.min(CITY.X1, v.i1); i++) {
      const q = P(i + .5, j + .5); if (q.x < -70 || q.x > w + 70 || q.y < -50 || q.y > h + 60) continue;
      const col = sh(tileColor(i, j), 1), a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      (batch[col] || (batch[col] = [])).push(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y);
      const t = tl(i, j); if ((t === 3 && !legacyColor(i, j)) || (CITY.isBridge(i, j) && t !== 1)) extra.push(i, j, t);
    }
    for (const col in batch) { const A = batch[col]; g.beginPath(); for (let n = 0; n < A.length; n += 8) { g.moveTo(A[n], A[n + 1]); g.lineTo(A[n + 2], A[n + 3]); g.lineTo(A[n + 4], A[n + 5]); g.lineTo(A[n + 6], A[n + 7]); g.closePath(); } g.fillStyle = col; g.fill(); }
    for (let n = 0; n < extra.length; n += 3) {
      const i = extra[n], j = extra[n + 1], t = extra[n + 2];
      if (t === 3 && !legacyColor(i, j)) { const hz = tl(i, j - 1) !== 2 && tl(i, j - 1) !== 3 || tl(i, j + 1) !== 2 && tl(i, j + 1) !== 3; for (let s = 0; s < 3; s++) { const a = (s + .5) / 3; poly(hz ? [P(i + .1, j + a - .1), P(i + .9, j + a - .1), P(i + .9, j + a + .1), P(i + .1, j + a + .1)] : [P(i + a - .1, j + .1), P(i + a + .1, j + .1), P(i + a + .1, j + .9), P(i + a - .1, j + .9)], sh('#e8e4d0', 1)); } }
      if (CITY.isBridge(i, j) && t !== 1) { const e1 = tl(i, j - 1) === 5, e2 = tl(i, j + 1) === 5, e3 = tl(i - 1, j) === 5, e4 = tl(i + 1, j) === 5; if (e1) box(i, j - .06, 1, .12, 0, .5, '#9aa0a8', 1); if (e2) box(i, j + .94, 1, .12, 0, .5, '#9aa0a8', 1); if (e3) box(i - .06, j, .12, 1, 0, .5, '#9aa0a8', 1); if (e4) box(i + .94, j, .12, 1, 0, .5, '#9aa0a8', 1); }
    }
    // lane lines
    const dash = (x0, y0, x1, y1) => poly([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], sh('#d8d2a0', 1));
    for (const s of CITY.SEG) {
      if (s.d === 'V') { if (s.c < v.i0 || s.c > v.i1) continue; for (let t = Math.max(Math.ceil(s.a), v.j0); t < Math.min(s.b, v.j1); t += 2) if (tl(Math.floor(s.c), Math.floor(t)) === 2 && !legacyColor(Math.floor(s.c), Math.floor(t))) dash(s.c - .05, t, s.c + .05, t + 1); }
      else { if (s.c < v.j0 || s.c > v.j1) continue; for (let t = Math.max(Math.ceil(s.a), v.i0); t < Math.min(s.b, v.i1); t += 2) if (tl(Math.floor(t), Math.floor(s.c)) === 2) dash(t, s.c - .05, t + 1, s.c + .05); }
    }
    // freeway lane lines
    for (let j = Math.max(CITY.Y0, v.j0); j < Math.min(CITY.Y1, v.j1); j += 2) if (tl(83, j) === 6) dash(83.95, j, 84.05, j + 1);
    for (let i = Math.max(0, v.i0); i < Math.min(CITY.X1, v.i1); i += 2) dash(i, -12.95, i + 1, -13.05);
    // expansion pads: outlined, fenced, labelled
    for (const p of CITY.PADS) {
      { const an = Sim.annex(), ax = Sim.ANNEX.find(q => q.pad === p.id); if (ax && an[ax.id].st !== 'none') continue; }
      if (p.id === 'padS' && Sim.solar().lic) continue;
      if (p.x + p.w < v.i0 || p.x > v.i1 || p.y + p.d < v.j0 || p.y > v.j1) continue;
      const c4 = [P(p.x, p.y), P(p.x + p.w, p.y), P(p.x + p.w, p.y + p.d), P(p.x, p.y + p.d)];
      g.save(); g.setLineDash([8 * k, 6 * k]); g.strokeStyle = '#ffb000'; g.lineWidth = 2 * k; g.beginPath(); c4.forEach((q, n) => n ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.closePath(); g.stroke(); g.restore();
      if (cfg.labels !== false) { const m = P(p.x + p.w / 2, p.y + p.d / 2); g.save(); g.font = 'bold ' + Math.max(10, 12 * k) + 'px sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,176,0,.9)'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; g.strokeText(p.name.toUpperCase(), m.x, m.y); g.fillText(p.name.toUpperCase(), m.x, m.y); g.font = Math.max(9, 10 * k) + 'px sans-serif'; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(p.w + ' x ' + p.d + ' tiles. Order a contractor on the laptop (Farm tab)', m.x, m.y + 14 * k); g.restore(); }
    }
    // the old front-yard fence line by the farm lot
    for (let q = 18; q <= 51; q++) box(12.9, q, .14, .14, 0, .7, '#8a6a3f', 1); for (let q = 13; q <= 16; q++) box(q, 17.9, .14, .14, 0, .7, '#8a6a3f', 1); box(12.93, 18, .06, 19, .55, .06, '#8a6a3f', 1); box(13, 17.93, 3, .06, .55, .06, '#8a6a3f', 1);
  }
  function tree(x, y) { box(x, y, .35, .35, 0, 1.0, '#6b4a2a'); box(x - .55, y - .55, 1.45, 1.45, 1.0, .9, '#2f7a38'); box(x - .3, y - .3, .95, .95, 1.9, .8, '#37903f'); box(x - .05, y - .05, .45, .45, 2.7, .5, '#44a64c'); }
  function dcDraw(a, p, st, H, A, wc, ts) {
    const fl = COSM.hexOf('floor'), done = st.st === 'done'; const west = a.id === 'dcw2' || (a.id === 'dcw1' && A.dcw2.st === 'none') || (a.id === 'dc' && A.dcw1.st === 'none');
    poly([P(p.x, p.y), P(p.x + p.w, p.y), P(p.x + p.w, p.y + p.d), P(p.x, p.y + p.d)], done ? '#6d7580' : '#8d8a80');
    if (done) { for (let r = 0; r < 6; r++) { const cy = 25.4 + r * 4.2 + 1.1; const col = r % 2 ? 'rgba(255,90,60,.22)' : 'rgba(70,150,255,.22)'; poly([P(p.x, cy), P(p.x + p.w, cy), P(p.x + p.w, cy + 1.6), P(p.x, cy + 1.6)], col); } for (let q = 1; q < p.d; q += 3) { const a0 = P(p.x, p.y + q), b0 = P(p.x + p.w, p.y + q); g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = 1; g.beginPath(); g.moveTo(a0.x, a0.y); g.lineTo(b0.x, b0.y); g.stroke(); } }
    const f = done ? 1 : Math.min(1, (Sim.S.t - st.from) / (st.at - st.from)), hh = Math.max(.05, H * f), wc2 = dk(wc, .92);
    wallRun('N', p.x, p.x + p.w, WDOOR.dc.N.map(g => [g[0] + p.x, g[1] + p.x]), p.y - .3, hh, H, wc2, '#2d3138');
    if (done) { box(p.x, p.y - .38, p.w, .38, H, .16, '#4a5058'); for (let i = 0; i < 4; i++) box(p.x + 1 + i * 3, p.y - .34, .8, .1, H - .9, .5, '#3a4048', 1); }
    else for (const cx of [p.x, p.x + p.w - .12, p.x + p.w / 2]) box(cx, p.y - .3, .12, .3, 0, H, '#d68a1e', 1);
    if (west) wallRun('W', p.y, p.y + p.d, WDOOR.dc.E, p.x - .3, hh, H, wc2, '#2d3138');
    if (done || f > .3) { wallRun('N', p.x, p.x + p.w, WDOOR.dc.S.map(g => [g[0] + p.x, g[1] + p.x]), p.y + p.d, Math.min(hh, .9), H, '#6a7078', '#39414a'); if (a.id === 'dc') wallRun('W', p.y, p.y + p.d, WDOOR.dc.E, p.x + p.w, Math.min(hh, .9), H, '#6a7078', '#39414a'); }
    if (a.id === 'dc' || !done) { const m = P(p.x + p.w / 2, p.y - .3, H + .45); g.save(); g.font = 'bold ' + Math.max(9, 11 * k) + 'px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffb000'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3; const tx = done ? 'DATA CENTER' : 'BUILDING ' + a.name.toUpperCase() + ' ' + Math.round(f * 100) + '%'; g.strokeText(tx, m.x, m.y); g.fillText(tx, m.x, m.y); g.restore(); }
  }
  const solCell = (p, i) => { const cw = p.w / 6, ch = p.d / 4, col = i % 6, row = Math.floor(i / 6); return { x: p.x + col * cw + .45, y: p.y + row * ch + .55, w: cw - .9, d: ch - 1.1 }; };
  function solarDraw(ts) {
    const V = Sim.solar(), p = CITY.PADS.find(q => q.id === 'padS'); if (!p || !V.lic) return;
    const far = Math.hypot(p.x + p.w / 2 - S.px, p.y + p.d / 2 - S.py) > 24, PC = ['#2f5fa8', '#26467f', '#1b2a44', '#141c2b', '#3a2a66'][V.panel], FR = V.panel >= 3 ? '#c9d3df' : '#8a949e', tk = V.track;
    poly([P(p.x - .5, p.y - .5), P(p.x + p.w + 2.2, p.y - .5), P(p.x + p.w + 2.2, p.y + p.d + .5), P(p.x - .5, p.y + p.d + .5)], '#6c6a60');
    poly([P(p.x, p.y), P(p.x + p.w, p.y), P(p.x + p.w, p.y + p.d), P(p.x, p.y + p.d)], '#76736a');
    // gravel service paths between the rows and to the wing doors
    for (let r = 0; r <= 4; r++) { const yy = p.y + r * p.d / 4; poly([P(p.x, yy - .35), P(p.x + p.w + 2.2, yy - .35), P(p.x + p.w + 2.2, yy + .35), P(p.x, yy + .35)], '#8a867a'); }
    poly([P(p.x + p.w, p.y + 1), P(p.x + p.w + 2.2, p.y + 1), P(p.x + p.w + 2.2, p.y + 4.4), P(p.x + p.w, p.y + 4.4)], '#9a968a'); poly([P(p.x + p.w, p.y + 8.4), P(p.x + p.w + 2.2, p.y + 8.4), P(p.x + p.w + 2.2, p.y + 10.8), P(p.x + p.w, p.y + 10.8)], '#9a968a');
    const wireCol = ['#b87333', '#aab4be', '#e0a020'][V.wire];
    for (let i = 0; i < Sim.SOLAR_SLOTS; i++) {
      const c = solCell(p, i), x0 = c.x, y0 = c.y, bw2 = c.w, bd2 = c.d;
      if (!V.built[i]) { if (!far) { poly([P(x0, y0), P(x0 + bw2, y0), P(x0 + bw2, y0 + bd2), P(x0, y0 + bd2)], 'rgba(255,176,0,.10)', 'rgba(255,176,0,.45)'); if (S.near && S.near.slot === i) poly([P(x0, y0), P(x0 + bw2, y0), P(x0 + bw2, y0 + bd2), P(x0, y0 + bd2)], 'rgba(255,176,0,.35)'); } continue; }
      if (far) { box(x0, y0, bw2, bd2, 0, .5, PC); continue; }
      poly([P(x0 - .15, y0 - .15), P(x0 + bw2 + .15, y0 - .15), P(x0 + bw2 + .15, y0 + bd2 + .15), P(x0 - .15, y0 + bd2 + .15)], '#9a9a98');
      box(x0 + bw2 / 2 - .1, y0 + bd2 / 2 - .1, .2, .2, 0, tk ? .9 : .45, '#8a949e', 1);
      box(x0, y0, bw2, bd2, tk ? .85 : .4, .1, PC); box(x0 - .03, y0 - .03, bw2 + .06, .05, tk ? .85 : .4, .12, FR, 1);
      { const zz = tk ? .95 : .5; g.strokeStyle = 'rgba(200,225,255,.28)'; g.lineWidth = 1; g.beginPath(); for (let q = 1; q < 6; q++) { const a0 = P(x0 + q * bw2 / 6, y0, zz), b0 = P(x0 + q * bw2 / 6, y0 + bd2, zz); g.moveTo(a0.x, a0.y); g.lineTo(b0.x, b0.y); } for (let q = 1; q < 4; q++) { const a0 = P(x0, y0 + q * bd2 / 4, zz), b0 = P(x0 + bw2, y0 + q * bd2 / 4, zz); g.moveTo(a0.x, a0.y); g.lineTo(b0.x, b0.y); } g.stroke();
        const sun = Math.max(0, Math.min(1, Sim.solarNowKW(Sim.S.t) / Math.max(1, Sim.solarCapKW()))); poly([P(x0 + bw2 * .08, y0 + bd2 * .1, zz), P(x0 + bw2 * .38, y0 + bd2 * .1, zz), P(x0 + bw2 * .22, y0 + bd2 * .9, zz), P(x0 + bw2 * .02, y0 + bd2 * .9, zz)], 'rgba(255,255,255,' + (.1 + .18 * sun) + ')'); }
      if (!far) { const a0 = P(x0 + bw2, y0 + bd2 / 2, .05), b0 = P(p.x + p.w + 1.2, y0 + bd2 / 2, .05); g.strokeStyle = wireCol; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(a0.x, a0.y); g.lineTo(b0.x, b0.y); g.stroke(); }
    }
    for (let i = 0; i < V.batt; i++) { box(p.x + p.w + .3, p.y + .8 + i * 2.5, 1.6, 2.1, 0, 1.4 + (i > 2 ? .4 : 0), '#9aa3ab'); box(p.x + p.w + .3, p.y + .8 + i * 2.5 + 2.1, 1.6, .05, .6, .2, '#5bd17f', 1); }
    if (!far) { const m = P(p.x + p.w / 2, p.y - .6, .4); g.save(); g.font = 'bold ' + Math.max(9, 11 * k) + 'px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffb000'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3; const tx = 'SOLAR FIELD ' + Math.round(Sim.solarNowKW(Sim.S.t)) + ' kW'; g.strokeText(tx, m.x, m.y); g.fillText(tx, m.x, m.y); g.restore(); }
  }
  function wallRun(side, lo, hi, gaps, fixed, hh, H, col, doorCol) {   // draws a wall with door gaps; side 'W' runs along y at x=fixed, 'N' along x at y=fixed
    const pcs = wallPieces(lo, hi, gaps), thick = .3;
    pcs.forEach(([a, b]) => { if (side === 'W') box(fixed, a, thick, b - a, 0, hh, col); else box(a, fixed, b - a, thick, 0, hh, col); });
    if (hh >= H - .01) gaps.forEach(([a, b]) => { if (b <= lo || a >= hi) return; if (side === 'W') { box(fixed, a, thick, b - a, 2.3, H - 2.3, col); box(fixed - .02, a, .06, .1, 0, 2.3, '#d68a1e', 1); box(fixed - .02, b - .1, .06, .1, 0, 2.3, '#d68a1e', 1); box(fixed + .04, a + .08, .22, (b - a) / 2 - .1, 0, 2.2, doorCol); box(fixed + .04, a + (b - a) / 2 + .02, .22, (b - a) / 2 - .1, 0, 2.2, doorCol); } else { box(a, fixed, b - a, thick, 2.3, H - 2.3, col); box(a, fixed - .02, .1, .06, 0, 2.3, '#d68a1e', 1); box(b - .1, fixed - .02, .1, .06, 0, 2.3, '#d68a1e', 1); box(a + .08, fixed + .04, (b - a) / 2 - .1, .22, 0, 2.2, doorCol); box(a + (b - a) / 2 + .02, fixed + .04, (b - a) / 2 - .1, .22, 0, 2.2, doorCol); } });
    else gaps.forEach(([a, b]) => { if (b <= lo || a >= hi) return; const hh2 = Math.min(hh, .8); if (side === 'W') { box(fixed, a, thick, .1, 0, hh2, '#d68a1e', 1); box(fixed, b - .1, thick, .1, 0, hh2, '#d68a1e', 1); } else { box(a, fixed, .1, thick, 0, hh2, '#d68a1e', 1); box(b - .1, fixed, .1, thick, 0, hh2, '#d68a1e', 1); } });
  }
  function annexWalls(ts) {
    const A = Sim.annex(), wc = COSM.hexOf('wall'), HS = { shed: 2.6, wh: 3.0, dc: 3.8, dcw1: 3.8, dcw2: 3.8 };
    for (const a of Sim.ANNEX) {
      const st = A[a.id]; if (st.st === 'none') continue; const p = CITY.PADS.find(q => q.id === a.pad), H = HS[a.id];
      if (/^dc/.test(a.id)) { dcDraw(a, p, st, H, A, wc, ts); continue; }
      const fl = COSM.hexOf('floor');
      poly([P(p.x, p.y), P(p.x + p.w, p.y), P(p.x + p.w, p.y + p.d), P(p.x, p.y + p.d)], st.st === 'done' ? dk(fl, .82) : '#8d8a80');
      if (st.st === 'done') for (let q = 1; q < p.d; q++) if (q % 3 === 0) { const a0 = P(p.x, p.y + q), b0 = P(p.x + p.w, p.y + q); g.strokeStyle = 'rgba(0,0,0,.07)'; g.lineWidth = 1; g.beginPath(); g.moveTo(a0.x, a0.y); g.lineTo(b0.x, b0.y); g.stroke(); }
      if (st.st === 'building') {
        const f = Math.min(1, (Sim.S.t - st.from) / (st.at - st.from)), hh = H * f;
        wallRun('W', p.y, p.y + p.d, WDOOR[a.id].W, -.3, Math.max(.05, hh), H, dk(wc, .96), '#39414a');
        for (const cy of [p.y, p.y + p.d - .12, p.y + p.d / 2]) box(-.3, cy, .3, .12, 0, H, '#d68a1e', 1);
        box(p.x + p.w - .12, p.y + p.d - .12, .12, .12, 0, H, '#d68a1e', 1); box(-.3, p.y, .3, p.d, H, .05, '#d68a1e', 1);
        const m = P(p.x + p.w / 2, p.y + p.d / 2); g.save(); g.font = 'bold ' + Math.max(10, 12 * k) + 'px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffb000'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3; const tx = 'BUILDING ' + a.name.toUpperCase() + ' ' + Math.round(f * 100) + '%'; g.strokeText(tx, m.x, m.y); g.fillText(tx, m.x, m.y); g.restore();
      } else {
        wallRun('W', p.y, p.y + p.d, WDOOR[a.id].W, -.3, H, H, dk(wc, .96), '#39414a'); box(-.38, p.y, .38, p.d, H, .16, '#4a5058');
        // the roofline steps up wing by wing and stays one continuous cap
        if (a.id !== 'shed') box(-.38, p.y - .02, .38, .02, 0, 0.001, wc, 1);
        const nv = Math.floor(p.d / 2.4); for (let i = 0; i < nv; i++) { const vy = p.y + (i + .5) * p.d / nv - .3; box(-.36, vy, .06, .6, H - .95, .5, '#3a4048', 1); }
        // low curb on the open sides, so the wings read as one block
        box(p.x + p.w - .1, p.y, .1, p.d, 0, .22, '#6a7078', 1);
        if (a.id === 'dc') { box(p.x, p.y + p.d - .1, p.w, .1, 0, .22, '#6a7078', 1); for (let i = 0; i < 3; i++) box(-.3, p.y + 1.5 + i * 3.6, 1.0, 1.6, H + .16, .8, '#8a949e'); }
        if (a.id === 'wh') for (let i = 0; i < 2; i++) box(-.3, p.y + 1.8 + i * 4, .8, 1.2, H + .16, .6, '#8a949e');
        const m = P(-.3, p.y + p.d / 2, H + .35); g.save(); g.font = 'bold ' + Math.max(9, 11 * k) + 'px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffb000'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3; g.strokeText(a.name.toUpperCase(), m.x, m.y); g.fillText(a.name.toUpperCase(), m.x, m.y); g.restore();
      }
    }
  }
  function walls() {
    const H = 2.6;
    const wc = COSM.hexOf('wall'), wm = COSM.cur('wall').m;
    box(-.3, -.3, W + .3, .3, 0, H, wm === 'brick' ? dk(wc, .95) : wc); const wcol = wm === 'brick' ? dk(wc, .95) : wc, on = officeIds.length > 0; if (!on) box(-.3, 0, .3, D, 0, H, wm === 'brick' ? dk(wc, .95) : dk(wc, .96)); else { box(-8.3, -.3, 8.3, .3, 0, H, wcol); box(-8.3, 0, .3, D, 0, H, dk(wc, .96)); }
    if (wm !== 'paint') {
      g.lineWidth = Math.max(1, k * .9); g.strokeStyle = wm === 'metal' ? 'rgba(0,0,0,.22)' : 'rgba(0,0,0,.28)'; g.beginPath();
      const seg = (a, b) => { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); };
      const plane = (len, pt) => {
        if (wm === 'block') { for (let z = .4; z < H; z += .4) seg(pt(0, z), pt(len, z)); for (let r = 0; r * .4 < H; r++)for (let a = (r % 2 ? .4 : 0); a < len; a += .8) seg(pt(a, r * .4), pt(a, r * .4 + .4)); }
        else if (wm === 'metal') { for (let a = .3; a < len; a += .3) seg(pt(a, 0), pt(a, H)); }
        else { for (let z = .2; z < H; z += .2) seg(pt(0, z), pt(len, z)); for (let r = 0; r * .2 < H; r++)for (let a = (r % 2 ? .22 : 0); a < len; a += .45) seg(pt(a, r * .2), pt(a, r * .2 + .2)); }
      };
      plane(W, (a, z) => P(a, 0, z)); if (!officeIds.length) plane(D, (a, z) => P(0, a, z)); else { plane(8, (a, z) => P(a - 8, 0, z)); plane(D, (a, z) => P(-8, a, z)); } g.stroke();
    }
    poly(fq('y', 0, 8.4, 10.6, 1.2, 2.3), dl > .2 ? sh('#bfe4fa', 1.1) : '#1c2a44', '#2a2f36'); poly(fq('y', 0, 9.5, 9.5, 1.2, 2.3), null, '#2a2f36');
    { const dx = officeIds.length ? -7.98 : .02; poly(fq('x', dx, 3.4, 4.7, 0, 2.1), sh('#7a4e24', fr), 'rgba(0,0,0,.4)'); poly(fq('x', dx, 3.55, 4.55, .15, 1.95), sh('#8e5d2d', fr)); }
    if (officeIds.length) { for (const wx of [-6.9, -3.2]) { poly(fq('y', 0, wx, wx + 1.7, 1.4, 2.25), dl > .2 ? sh('#bfe4fa', 1.1) : '#1c2a44', '#2a2f36'); } poly(fq('y', 0, -5.2, -4.4, 1.5, 2.2), '#14181d'); faceText('y', 0, -4.8, 1.85, 'OFFICE', .3, '#ffd45a', .7); }
    // overhead door hint on the right edge: floor strip
    poly([P(W - .05, 0), P(W + .05, 0), P(W + .05, D), P(W - .05, D)], sh('#c9a227', 1));
  }
  function led(x, y, z, on, col, ts, ph) { const p = P(x, y, z), a = on && Math.sin(ts * 5 + ph) > -.2; g.fillStyle = on ? (a ? col : '#2a2f35') : '#2a2f35'; g.fillRect(p.x - 2 * k, p.y - 2 * k, 4 * k, 4 * k); }
  function faceText(pl, v, a, z, text, size, color, maxW) {
    const p = pl === 'y' ? P(a, v, z) : P(v, a, z); g.save(); g.translate(p.x, p.y); const s = size / 40;
    if (pl === 'y') g.transform(HW * k * s, HH * k * s, 0, ZH * k * s, 0, 0); else g.transform(HW * k * s, -HH * k * s, 0, ZH * k * s, 0, 0);
    g.font = '700 40px Segoe UI,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, 0, 0, maxW ? maxW / s : undefined); g.restore();
  }
  function drawBldg(o, ts) {
    const x = o.x, y = o.y, bw = o.w, bd = o.d, h = o.h, yf = y + bd, xf = x + bw, nt = night;
    box(x, y, bw, bd, 0, h, o.col); box(x - .12, y - .12, bw + .24, bd + .24, h, .28, o.roof);
    const open = o.win ? GAME.storeOpen(o.win) : false;
    const lit = (i, r) => o.plain ? ((i * 7 + r * 13 + Math.floor(x)) % 3 !== 0) : open || o.id === 'cafe' || o.id === 'bank' || o.shopf;
    const glass = lit2 => nt > .25 && lit2 ? '#ffd98a' : sh('#9ccbe6', 1.05);
    const rows = o.plain ? Math.max(1, Math.floor((h - .4) / 1.3)) : (h >= 3.6 ? 2 : 1);
    const nW = Math.max(2, Math.floor(bw / 2));
    for (let r = 0; r < rows; r++) for (let i = 0; i < nW; i++) {
      const wx = x + .5 + i * (bw - 1) / nW + .15, ww = Math.min(.9, (bw - 1) / nW - .3), z0 = o.plain ? .55 + r * 1.3 : (rows === 2 ? 1.1 + r * 1.2 : 1.0), z1 = z0 + (o.plain ? .75 : .85);
      if (!o.plain && r === 0 && wx + ww > x + o.dx - .3 && wx < x + o.dx + o.dw + .3) continue;
      poly(fq('y', yf, wx, wx + ww, z0, z1), glass(lit(i, r)), 'rgba(0,0,0,.35)');
    }
    const nD = Math.max(2, Math.floor(bd / 2));
    for (let r = 0; r < rows; r++) for (let i = 0; i < nD; i++) { const wy = y + .5 + i * (bd - 1) / nD + .15, ww = Math.min(.9, (bd - 1) / nD - .3), z0 = o.plain ? .55 + r * 1.3 : (rows === 2 ? 1.1 + r * 1.2 : 1.0); poly(fq('x', xf, wy, wy + ww, z0, z0 + (o.plain ? .75 : .85)), glass(lit(i + 3, r)), 'rgba(0,0,0,.35)'); }
    if (o.plain) return;
    const dxs = x + o.dx, dxe = dxs + o.dw;
    poly(fq('y', yf, dxs, dxe, 0, 1.95), '#262b31', 'rgba(0,0,0,.5)'); poly(fq('y', yf, dxs + .12, dxe - .12, .08, 1.85), nt > .25 && open ? '#ffe39a' : sh('#7fb4d4', 1.05));
    for (let q = 0; q < 6; q++) { const a = dxs - .35 + q * (o.dw + .7) / 6, b = a + (o.dw + .7) / 6; poly([P(a, yf, 2.4), P(b, yf, 2.4), P(b, yf + .6, 2.0), P(a, yf + .6, 2.0)], sh(o.aw[q % 2], 1.0), 'rgba(0,0,0,.25)'); }
    // sign band
    poly(fq('y', yf, x + .4, xf - .4, h - .8, h - .12), '#14181d'); if (o.sign) faceText('y', yf, x + bw / 2, h - .46, o.sign, .42, open || nt < .3 ? '#ffd45a' : '#7a6a30', bw - 1.2);
    // open / closed tag
    if (o.win) { const p = P(dxe + .18, yf, 1.35); g.fillStyle = open ? '#43d17a' : '#e5484d'; g.fillRect(p.x - 5 * k, p.y - 3 * k, 10 * k, 6 * k); }
  }
  function drawObj(o, ts) {
    const x = o.x, y = o.y, bw = o.w, bd = o.d, S0 = Sim.S;
    const run = S0.pc && S0.rig.status === 'running' && !S0.breaker.tripped, crash = S0.rig.status === 'crashed';
    switch (o.kind) {
      case 'solslot': break;
      case 'solyard': { box(x, y, bw, bd, 0, 1.2, '#2d3138'); box(x + .1, y + bd - .02, bw - .2, .03, .3, .7, '#1c4f6e', 1); { const p = P(x + bw / 2, y + bd, .9); g.fillStyle = Sim.solarNowKW(Sim.S.t) > 0 ? '#5bd17f' : '#55606b'; g.fillRect(p.x - 3 * k, p.y - 3 * k, 6 * k, 6 * k); } break; }
      case 'dcpc': { box(x, y, bw, bd, 0, .8, '#2a3038'); box(x + .15, y + .15, bw - .3, .12, .8, .5, '#12161a'); poly(fq('y', y + .27, x + .2, x + bw - .2, .9, 1.22), '#1c4f6e'); { const p = P(x + bw / 2, y + .27, 1.05); g.fillStyle = '#ffb000'; g.fillRect(p.x - 6 * k, p.y - k, 12 * k, 2 * k); } break; }
      case 'desk': {
        const m = COSM.cur('desk').m, c = COSM.hexOf('desk'), d2 = dk(c, .7);
        if (m === 'garage') box(x, y, bw, bd, 0, .9, c);
        else if (m === 'student') {
          box(x, y, bw, bd, .78, .12, c); box(x + bw - .8, y + .05, .75, bd - .1, 0, .78, d2); box(x + .05, y + .05, .1, bd - .1, 0, .78, d2);
          for (let i = 0; i < 3; i++) { poly(fq('y', y + bd - .05, x + bw - .72, x + bw - .12, .1 + i * .23, .28 + i * .23), dk(c, .85), 'rgba(0,0,0,.35)'); const p = P(x + bw - .42, y + bd - .05, .19 + i * .23); g.fillStyle = '#d8dde2'; g.fillRect(p.x - 3 * k, p.y - k, 6 * k, 2 * k); }
        } else if (m === 'standing') {
          box(x, y, bw, bd, .84, .06, c); for (const [a, b2] of [[.2, .15], [bw - .32, .15], [.2, bd - .27], [bw - .32, bd - .27]]) box(x + a, y + b2, .12, .12, 0, .84, '#2a2f35');
          box(x + .2, y + .15, bw - .4, .08, .3, .05, '#2a2f35', 1);
        } else {
          box(x + .05, y + .05, .12, bd - .1, 0, .86, '#3b4148'); box(x + bw - .17, y + .05, .12, bd - .1, 0, .86, '#3b4148');
          box(x, y, bw, bd, .86, .04, mix(c, '#bfe4fa', .65));
        }
        box(x + .5, y + .55, .8, .3, .9, .04, '#3a444e');        // laptop base
        { const q = fq('y', y + .55, x + .55, x + 1.25, .95, 1.5); poly(q, '#2bd48d'); g.fillStyle = 'rgba(0,60,40,.6)'; for (let i = 0; i < 4; i++) { const a = P(x + .6, y + .55, 1.4 - i * .1); g.fillRect(a.x, a.y, (13 - i * 2) * k, 2 * k); } }
        box(x + 1.7, y + .3, .5, .4, .9, .12, '#e8e0cf');       // papers
        break; }
      case 'bench': {
        const m = COSM.cur('bench').m, c = COSM.hexOf('bench'), d2 = dk(c, .7);
        if (m === 'plain') { box(x, y, bw, bd, 0, .95, c); box(x + .1, y + bd - .15, bw - .2, .1, .95, .5, '#59636e', 1); }
        else if (m === 'esd') {
          box(x, y, bw, bd, .85, .1, c); for (const [a, b2] of [[.08, .08], [bw - .2, .08], [.08, bd - .2], [bw - .2, bd - .2]]) box(x + a, y + b2, .12, .12, 0, .85, d2);
          box(x + .08, y + .08, bw - .16, bd - .16, .3, .05, d2); box(x + .12, y + .18, bw - .24, bd - .36, .95, .02, '#2b6cb0', 1);
        } else {
          box(x, y, bw, bd, 0, .95, c); box(x + .05, y + .04, bw - .1, .07, .95, .95, dk(c, .55));
          for (let r = 0; r < 4; r++)for (let a = 0; a < 8; a++) { const p = P(x + .25 + a * .24, y + .11, 1.15 + r * .2); g.fillStyle = (a + r) % 3 ? 'rgba(0,0,0,.45)' : '#ffb02e'; g.fillRect(p.x - k, p.y - k, 2 * k, 2 * k); }
        }
        const parts = Object.keys(S0.inv || {}).reduce((a, q) => a + (S0.inv[q] || 0), 0); const n = Math.min(5, parts);
        for (let i = 0; i < n; i++)box(x + .2 + i * .38, y + .3, .3, .3, .95, .22 + (i % 2) * .06, ['#3a78c2', '#2f8f4a', '#c2a13a', '#b0463a', '#7a5ac2'][i]);
        if (S0.pc && !S0.pc.booted) box(x + .4, y + .25, .7, .6, .95, .5, '#4a5562');
        break; }
      case 'rig': {
        if (Math.hypot(x - S.px, y - S.py) > 15) { const ri0 = o.rackIdx || 0; box(x, y, bw, bd, 0, ri0 >= 12 ? 1.9 : 1.5, ri0 >= 12 ? '#12161a' : '#39414a'); box(x + bw - .06, y + .1, .06, .3, .1, 1.2, '#e0a020', 1); break; }
        const ri = o.rackIdx || 0, units = []; if (S0.pc && ri === 0) units.push({ pc: 1 }); for (const e of S0.extras || []) if (e.rack === ri) units.push({ ex: e }); for (const d of S0.devices || []) if (d.rack === ri) units.push(d);
        let slots = units.map(u => {
          const kind = u.pc ? 'pc' : u.ex ? (u.ex.kind === 'srv' ? 'srv' : 'pc') : 'asic';
          const on = u.pc ? run : u.ex ? (u.ex.on && u.ex.status === 'running' && run) : (u.on && S0.rig.status === 'running');
          const bad = u.pc ? (crash || S0.rig.status === 'failed') : u.ex ? (u.ex.status === 'crashed' || u.ex.status === 'failed') : false;
          const off = u.ex ? !u.ex.on : u.pc ? false : !u.on;
          const gp = u.pc ? ((S0.pc && S0.pc.parts.gpus) || []).length : u.ex && u.ex.parts ? (u.ex.parts.gpus || []).length : u.ex && u.ex.sid === 'srv_gpu4' ? 4 : 0;
          return { kind, on, bad, off, gp, led: bad ? '#e5484d' : off ? '#55606b' : on ? '#6fe36f' : '#c98a1a' };
        });
        const acc = COSM.hexOf('rack'), lv = (S0.shop && S0.shop.lvl) || 0, st = cfg.rackStyle && cfg.rackStyle !== 'auto' ? cfg.rackStyle : (lv >= 4 ? 'C' : lv >= 3 ? 'B' : 'A');
        const rtype = Sim.rackType(ri).id;
        if (rtype === 'cab') rackCab(x, y, bw, bd, acc, slots, ts); else if (slots.length >= 4) rackBlock(x, y, bw, bd, acc, slots, rtype === 'dense' ? 6 : 4); else if (rtype === 'dense') rackDense(x, y, bw, bd, acc, slots, ts); else if (rtype === 'cab') rackCab(x, y, bw, bd, acc, slots, ts); else if (st === 'B') rackB(x, y, bw, bd, acc, slots, ts); else if (st === 'C') rackC(x, y, bw, bd, acc, slots, ts); else rackA(x, y, bw, bd, acc, slots, ts);
        break; }
      case 'panel':
        poly(fq('y', .02, x, x + bw, .7, 1.9), sh('#7a8590', fl));
        for (let i = 0; i < 6; i++) { const c = i % 2, r = Math.floor(i / 2); poly(fq('y', .02, x + .12 + c * .42, x + .12 + c * .42 + .3, .85 + r * .33, .85 + r * .33 + .22), (S0.breaker.tripped && i === 2) ? ((ts * 3 | 0) % 2 ? '#e5484d' : '#7a1f22') : '#e8ecef'); }
        break;
      case 'mail': {
        const m = COSM.cur('mail').m, c = COSM.hexOf('mail');
        if (m === 'classic') { box(x + .18, y + .18, .14, .14, 0, .7, '#6a7580'); box(x - .1, y, .7, .5, .7, .35, c); }
        else { box(x + .1, y + .1, .3, .3, 0, .8, '#3b4148'); box(x - .15, y - .05, .8, .6, .8, .3, c); poly(fq('y', y + .55, x - .05, x + .55, .88, .98), 'rgba(0,0,0,.5)'); }
        box(x + .6, y + .05, .05, .05, S0.boxes.length ? 1.05 : .75, .3, '#ffb02e');
        const n = Math.min(6, S0.boxes.length); for (let i = 0; i < n; i++)box(x - 1.3 + (i % 3) * .5, y + .8 + Math.floor(i / 3) * .5, .42, .42, 0, .34, '#b48c45');
        break; }
      case 'bdesk': {
        const id = o.part, dy = 1.0, wood = '#7a6650', led = (a, b, z, on, col, ph) => { const q = P(a, b, z), blink = on && Math.sin(ts * 4 + ph) > -.3; g.fillStyle = blink ? col : '#2a2f35'; g.fillRect(q.x - 1.6 * k, q.y - 1.6 * k, 3.2 * k, 3.2 * k); };
        box(x, y, bw, dy, .72, .08, wood); box(x + .06, y + .06, .1, dy - .12, 0, .72, '#4a4036'); box(x + bw - .16, y + .06, .1, dy - .12, 0, .72, '#4a4036'); box(x + .16, y + dy - .14, bw - .32, .06, .3, .4, '#5a4c3c');
        const run = Sim.S.pc && Sim.S.rig.status === 'running';
        if (id === 'trade') {
          for (let m = 0; m < 3; m++) { const mx = x + .2 + m * .72; box(mx, y + .12, .62, .07, .8, .5, '#15191e'); box(mx + .27, y + .2, .08, .1, .8, .08, '#15191e'); poly(fq('y', y + .2, mx + .04, mx + .58, .86, 1.26), '#071a12');
            for (let q = 0; q < 6; q++) { const hv = .05 + (Math.sin(q * 1.9 + m * 2.3 + Math.floor(ts * .7) * .8) + 1) * .09, bx = mx + .08 + q * .085, up = Math.sin(q * 1.3 + m + Math.floor(ts * .7)) > -.1; box(bx, y + .21, .05, .001, .9, hv, up ? '#43d17a' : '#e5484d', 1); } }
        } else if (id === 'cons') {
          box(x + .3, y + .3, .7, .46, .8, .03, '#9aa3ad'); box(x + .32, y + .22, .66, .05, .8, .42, '#1b2026'); poly(fq('y', y + .27, x + .36, x + .94, .88, 1.18), '#1c4f6e'); box(x + 1.3, y + .25, .45, .55, .8, .05, '#eef0f2'); box(x + 1.34, y + .29, .45, .55, .85, .04, '#e6e9ec'); box(x + 1.9, y + .3, .22, .22, .8, .2, '#c9a227');
        } else if (id === 'pool') {
          box(x + bw - .7, y + .12, .5, .7, .8, .78, '#252b32'); for (let q = 0; q < 4; q++) { led(x + bw - .45, y + .12, .92 + q * .15, true, q % 2 ? '#43d17a' : '#ffb000', q); } box(x + .3, y + .14, .8, .07, .8, .5, '#15191e'); poly(fq('y', y + .21, x + .34, x + 1.06, .86, 1.26), '#10243a'); box(x + 1.2, y + .35, .4, .3, .8, .04, '#d4d8dc');
        } else {
          box(x + .3, y + .14, .8, .07, .8, .5, '#15191e'); poly(fq('y', y + .21, x + .34, x + 1.06, .86, 1.26), '#2a2a10'); const cq = P(x + 1.7, y + .45, 1.05); g.fillStyle = '#e8e4d4'; g.beginPath(); g.arc(cq.x, cq.y, 9 * k, 0, 6.28); g.fill(); g.strokeStyle = '#222'; g.lineWidth = Math.max(1, k); g.beginPath(); g.moveTo(cq.x, cq.y); const an = -2.4 + (.5 + .5 * Math.sin(ts * .8)) * 1.8; g.lineTo(cq.x + Math.cos(an) * 7 * k, cq.y + Math.sin(an) * 7 * k); g.stroke(); box(x + 1.9, y + .5, .3, .2, .8, .14, '#c9a227');
        }
        const nW = id === 'trade' ? Math.min(2, Math.max(1, Sim.tradeRoster().length)) : 1;
        for (let wI = 0; wI < nW; wI++) { const px = nW === 2 ? x + .6 + wI * 1.2 : x + bw / 2, py = y + dy + .4, cl = OFFC[(id.length * 3 + wI * 2 + (id === 'pool' ? 1 : 0)) % OFFC.length]; seated(px, py, cl, ts + wI); }
        break;
      }
      case 'couch': {
        const c = '#7a4e3a', cd = dk(c, .78), cl = '#8d5c46';
        box(x, y, bw, .3, 0, .9, cd); box(x, y + .3, bw, bd - .3, 0, .22, c); box(x + .2, y + .3, bw / 2 - .2, bd - .3, .22, .16, cl); box(x + bw / 2, y + .3, bw / 2 - .2, bd - .3, .22, .16, cl);
        box(x, y + .3, .2, bd - .3, 0, .55, cd); box(x + bw - .2, y + .3, .2, bd - .3, 0, .55, cd);
        box(x + .25, y + .06, .5, .14, .5, .3, '#b8573a', 1); box(x + bw - .75, y + .06, .5, .14, .5, .3, '#3f6a8f', 1);
        if (S.sitting === o.id) {
          const cxp = x + bw / 2, ph = PL, sip = Math.pow(Math.max(0, Math.sin(ts * .9)), 2), bob = Math.sin(ts * 1.6) * .01;
          box(cxp - .17, y + .62, .14, .4, .38, .13, ph.pants, 1); box(cxp + .03, y + .62, .14, .4, .38, .13, ph.pants, 1);
          box(cxp - .17, y + .94, .14, .13, 0, .4, ph.pants, 1); box(cxp + .03, y + .94, .14, .13, 0, .4, ph.pants, 1);
          box(cxp - .2, y + .4, .4, .26, .36 + bob, .5, ph.torso, 1);
          box(cxp - .3, y + .42, .09, .34, .46 + bob, .1, ph.sleeve, 1);
          box(cxp + .21, y + .42 + sip * .0, .09, .3 - sip * .1, .5 + sip * .32, .1, ph.sleeve, 1);
          const cz = .62 + sip * .32 + bob, cyy = y + .76 - sip * .22; box(cxp + .19, cyy, .12, .12, cz, .13, '#f1f1ec', 1);
          for (let q = 0; q < 3; q++) { const t2 = (ts * .7 + q / 3) % 1, p = P(cxp + .25, cyy + .06, cz + .16 + t2 * .35); g.fillStyle = 'rgba(235,240,245,' + (.5 * (1 - t2)).toFixed(2) + ')'; g.beginPath(); g.arc(p.x + Math.sin(t2 * 6 + q) * 2 * k, p.y, (2 + t2 * 2) * k, 0, 7); g.fill(); }
          box(cxp - .14, y + .4, .28, .26, .86 + bob, .28, ph.skin, 1); box(cxp - .16, y + .38, .32, .3, 1.06 + bob, .1, ph.hair, 1);
          poly(fq('y', y + .66, cxp - .1, cxp + .1, .96 + bob, 1.02 + bob), '#12161b');
        }
        break; }
      case 'door': break;
      case 'shelf': {
        const m = COSM.cur('shelf').m, c = COSM.hexOf('shelf');
        if (m === 'steel') { box(x, y, bw, bd, 0, 1.4, c); for (let i = 1; i < 4; i++)poly(fq('x', x + bw, y + .05, y + bd - .05, i * .33, i * .33 + .05), sh('#1a1e24', fr)); }
        else if (m === 'wood') { box(x, y, bw, bd, 0, 1.4, mix(c, '#8a5a2b', .65)); for (let i = 1; i < 4; i++)poly(fq('x', x + bw, y + .05, y + bd - .05, i * .33, i * .33 + .04), sh('#3a2411', fr)); }
        else { box(x, y, bw, bd, 0, 1.4, c); for (let i = 0; i < 3; i++) { const y0 = y + .08 + i * .7; poly(fq('x', x + bw, y0, y0 + .64, .08, 1.32), sh(dk(c, .82), fr), 'rgba(0,0,0,.4)'); for (let q = 0; q < 4; q++)poly(fq('x', x + bw, y0 + .12, y0 + .52, 1.05 + q * .06, 1.08 + q * .06), 'rgba(0,0,0,.5)'); const hp = P(x + bw, y0 + .56, .7); g.fillStyle = '#d8dde2'; g.fillRect(hp.x - k, hp.y - 4 * k, 2 * k, 8 * k); } }
        { const n = Math.min(8, Object.keys(S0.inv || {}).filter(q => S0.inv[q] > 0).length); if (m !== 'locker') for (let i = 0; i < n; i++)box(x + .15, y + .15 + (i % 4) * .5, .5, .35, 1.4, .18, '#b89e63'); }
        break; }
      case 'f_net': {
        const t = Sim.ftier('net'), bl = ((ts * 3) | 0) % 2, z = 1.15;
        const led = (xx, yy, zz, col) => { const p = P(xx, yy, zz); g.fillStyle = col; g.fillRect(p.x - 1.5 * k, p.y - 1.5 * k, 3 * k, 3 * k); };
        if (t === 0) { box(x + .35, y, .45, .25, z, .1, '#e8e8e8'); box(x + .4, y + .1, .04, .04, z + .1, .35, '#222'); box(x + .72, y + .1, .04, .04, z + .1, .35, '#222'); led(x + .5, y + .26, z + .05, bl ? '#6fe36f' : '#2c5a2c'); }
        else if (t === 1) { box(x + .1, y, .4, .25, z, .13, '#2b2f36'); box(x + .6, y, .45, .25, z, .1, '#e8e8e8'); box(x + .65, y + .1, .04, .04, z + .1, .3, '#222'); led(x + .3, y + .26, z + .06, bl ? '#6fe36f' : '#2c5a2c'); led(x + .8, y + .26, z + .05, '#4aa3ff'); }
        else if (t === 2) { box(x + .05, y, .5, .26, z, .22, '#f4f4f4'); box(x + .65, y, .5, .26, z, .1, '#1d2330'); led(x + .2, y + .27, z + .1, bl ? '#6fe36f' : '#2c5a2c'); led(x + .35, y + .27, z + .1, '#6fe36f'); for (let i = 0; i < 4; i++) led(x + .75 + i * .1, y + .27, z + .05, (i + bl) % 2 ? '#ffb02e' : '#6fe36f'); }
        else { const n = t === 3 ? 2 : t === 4 ? 3 : 4; for (let i = 0; i < n; i++) { box(x + .05, y, 1.1, .3, z - .1 + i * .17, .14, '#1a1e26'); for (let j = 0; j < 8; j++) led(x + .15 + j * .12, y + .31, z - .03 + i * .17, ((ts * (2 + i) + j) | 0) % 3 ? '#6fe36f' : '#ffb02e'); } if (t >= 4) { const p0 = P(x + .6, y + .15, z - .1), p1 = P(x + .6, y + .15, 0); g.strokeStyle = 'rgba(80,170,255,' + (.6 + .3 * Math.sin(ts * 4)) + ')'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(p0.x, p0.y); g.lineTo(p1.x, p1.y); g.stroke(); } }
        break; }
      case 'f_ups': {
        const t = Sim.ftier('ups'), run = Sim.S.rig.status === 'running', led = (xx, yy, zz, col) => { const p = P(xx, yy, zz); g.fillStyle = col; g.fillRect(p.x - 1.5 * k, p.y - 1.5 * k, 3 * k, 3 * k); };
        if (t === 1) { box(x + .1, y + .1, .4, .35, 0, .3, '#3a3f48'); led(x + .2, y + .46, .22, '#6fe36f'); }
        else if (t === 2) { box(x, y, .7, .7, 0, .55, '#1f242c'); box(x + .08, y + .71, .54, .02, .3, .2, '#0a3a2a', 1); led(x + .15, y + .71, .1, '#6fe36f'); led(x + .3, y + .71, .1, run ? '#ffb02e' : '#555'); }
        else if (t === 3) { box(x, y, .7, .7, 0, 1.3, '#2a2f38'); for (let i = 0; i < 5; i++) led(x + .12 + i * .1, y + .71, 1.1, i < 4 ? '#6fe36f' : '#2c5a2c'); box(x + .05, y + .71, .6, .02, .3, .5, 'rgba(0,0,0,.35)', 1); }
        else { if (t >= 5) { box(x + .72, y, .7, .7, 0, 1.6, '#d68a1e'); box(x + .72, y, .7, .7, .75, .06, '#222'); for (let i = 0; i < 6; i++) led(x + .82 + i * .09, y + .71, 1.45, ((ts * 3 + i) | 0) % 3 ? '#6fe36f' : '#2c5a2c'); }
          box(x, y, .7, .7, 0, 1.6, '#d68a1e'); box(x, y, .7, .7, .75, .06, '#222'); box(x, y, .7, .7, 1.2, .06, '#222'); for (let i = 0; i < 6; i++) led(x + .1 + i * .09, y + .71, 1.45, ((ts * 2 + i) | 0) % 4 ? '#6fe36f' : '#2c5a2c'); box(x + .1, y + .71, .5, .02, .3, .3, 'rgba(0,0,0,.4)', 1); }
        break; }
      case 'f_pdu': {
        const t = Sim.ftier('pdu'), led = (xx, yy, zz, col) => { const p = P(xx, yy, zz); g.fillStyle = col; g.fillRect(p.x - 1.2 * k, p.y - 1.2 * k, 2.4 * k, 2.4 * k); };
        if (t === 0) { box(x, y, .45, .12, .4, .08, '#d9d4c0'); }
        else if (t === 1) { box(x, y, .5, .12, .4, .12, '#e8e8e8'); led(x + .08, y + .13, .48, '#6fe36f'); }
        else if (t === 2) { box(x - .05, y, .6, .14, .4, .12, '#1d2128'); for (let i = 0; i < 6; i++) led(x + i * .09, y + .15, .46, '#6fe36f'); }
        else if (t === 3) { box(x - .05, y, .6, .14, .4, .16, '#1d2128'); box(x + .35, y + .15, .12, .01, .45, .07, '#0a3a2a', 1); for (let i = 0; i < 6; i++) led(x + i * .06, y + .15, .5, ((ts + i) | 0) % 2 ? '#6fe36f' : '#ffb02e'); }
        else { if (t >= 5) box(x + .3, y, .22, .16, 0, 2.2, '#3a8fe0'); box(x, y, .22, .16, 0, 2.2, '#d68a1e'); for (let i = 0; i < 8; i++) led(x + .11, y + .17, .3 + i * .25, ((ts * 2 + i) | 0) % 3 ? '#6fe36f' : '#ffb02e'); }
        break; }
      case 'f_sw': {
        const t = Sim.ftier('sw'), led = (yy, zz, col) => { const p = P(x + bw + .01, yy, zz); g.fillStyle = col; g.fillRect(p.x - 1.2 * k, p.y - 1.2 * k, 2.4 * k, 2.4 * k); };
        const n = [0, 4, 8, 12, 16, 20][t], zb = 1.0;
        if (t >= 1) { box(x, y + .05, .12, .08 + t * .2, zb, .18 + (t > 2 ? .25 : 0), t === 1 ? '#6b7683' : '#1d2128'); for (let i = 0; i < n; i++) led(y + .1 + (i % 8) * .09, zb + .06 + Math.floor(i / 8) * .12, ((ts * 3 + i) | 0) % 5 ? '#6fe36f' : '#ffb02e'); }
        if (t >= 3) box(x, y + .05, .12, .08 + t * .2, zb + .35, .18, '#1d2128');
        if (t >= 4) { const p0 = P(x + .1, y + .4, zb), p1 = P(x + .1, y + .4, 0); g.strokeStyle = '#2a63b0'; g.lineWidth = 3 * k; g.beginPath(); g.moveTo(p0.x, p0.y); g.lineTo(p1.x, p1.y); g.stroke(); }
        break; }
      case 'f_sec': {
        const t = Sim.ftier('sec'), pt = o.part, fl = ((ts * 2) | 0) % 2;
        if (pt === 'door') { box(x, y + .55, .08, .1, 1.0, .1, '#d4a82c'); box(x, y + .55, .05, .16, .9, .04, '#b08a22'); if (t >= 3) { box(x, y + .05, .06, .2, 1.2, .3, '#1d2128'); const p = P(x + .07, y + .15, 1.4); g.fillStyle = '#6fe36f'; g.fillRect(p.x - 1.5 * k, p.y - 1.5 * k, 3 * k, 3 * k); } }
        else if (pt === 'camB') { box(x, y, .3, .25, 2.2, .18, '#e8e8e8'); box(x + .25, y + .02, .2, .14, 2.22, .1, '#1d2128'); const p = P(x + .45, y + .09, 2.26); g.fillStyle = fl ? '#e5484d' : '#552'; g.fillRect(p.x - 1.5 * k, p.y - 1.5 * k, 3 * k, 3 * k); }
        else if (pt === 'camC') { box(x, y, .25, .3, 2.2, .18, '#e8e8e8'); box(x + .02, y - .1, .12, .12, 2.22, .1, '#1d2128'); }
        else if (pt === 'siren') { box(x, y, .45, .15, 2.4, .14, t >= 3 ? '#b8272c' : '#d4cf6a'); if (t >= 3) { const p = P(x + .3, y + .18, 2.5); g.fillStyle = fl ? '#ff4040' : '#802020'; g.beginPath(); g.arc(p.x, p.y, 4 * k, 0, 7); g.fill(); } if (t >= 4) box(x + .5, y, .1, .1, 2.0, .4, '#aaa'); }
        else if (pt === 'booth') { box(x, y, bw, bd, 0, 1.9, '#e8e4d8'); box(x - .1, y - .1, bw + .2, bd + .2, 1.9, .14, '#2a4a8a'); box(x + .2, y + bd, bw - .4, .02, .9, .7, '#9ccbe6', 1); box(x + bw + .1, y + .2, .1, .1, 0, 1.0, '#999'); box(x + bw - .05, y - .1, .1, .1, 1.9, .3, '#ffd34d'); if (t >= 5) { box(x + bw + .6, y + .4, .14, .14, 0, 3.2, '#8a949e'); box(x + bw + .45, y + .3, .45, .3, 3.2, .18, '#ffe9a0'); } }
        break; }
      case 'f_wc': {
        const t = Sim.wcTier(), n = t ? +t.id.slice(3) : 0, pt = o.part, run = Sim.S.rig.status === 'running';
        if (pt === 'pipes') { box(x, y, bw, .1, 2.0, .09, '#3a8fe0'); box(x, y, bw, .1, 1.85, .09, '#e0623a'); for (const dx of [.2, bw * .5, bw - .3]) { box(x + dx, y, .09, .1, 1.0, 1.0, '#3a8fe0'); box(x + dx + .14, y, .09, .1, 1.0, 1.0, '#e0623a'); } if (n >= 2) { box(x - .6, y, .6, .1, 2.0, .09, '#3a8fe0'); box(x - .6, y, .6, .1, 1.85, .09, '#e0623a'); } if (n >= 2) { box(x + bw * .5 - .4, y + .02, .8, .16, 2.15, .3, '#cfd6dd'); const p = P(x + bw * .5, y + .19, 2.3); g.fillStyle = run ? '#6fe36f' : '#c98a1a'; g.fillRect(p.x - 2 * k, p.y - 2 * k, 4 * k, 4 * k); } }
        else if (pt === 'dry') { const nf = n >= 3 ? 3 : n >= 2 ? 2 : 1; box(x, y, bw, bd, 0, .9, '#c4cbd2'); box(x + .05, y + .05, bw - .1, bd - .1, .9, .08, '#8a949e'); for (let i = 0; i < nf; i++) { const p = P(x + bw * (i + .5) / nf, y + bd * .5, 1.0); g.fillStyle = '#1b2026'; g.beginPath(); g.ellipse(p.x, p.y, 15 * k, 7.5 * k, 0, 0, 6.3); g.fill(); } if (n >= 3) box(x - .05, y + bd * .4, .05, .2, 0, 1.2 + n * .1, '#3a8fe0'); }
        else if (pt === 'tank') { box(x, y, bw, bd, 0, .5, '#2a2f38'); box(x + .08, y + .08, bw - .16, bd - .16, .5, .5, n >= 4 ? 'rgba(160,230,255,.55)' : 'rgba(255,190,70,.5)', 1); box(x, y, bw, bd, 1.0, .07, '#2a2f38'); for (let i = 0; i < 8; i++) { const p = P(x + .2 + (i * .23) % (bw - .3), y + .2 + (i % 3) * .25, .55 + ((ts * (n >= 4 ? 1.2 : .4) + i * .37) % 1) * .4); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(p.x, p.y, (n >= 4 ? 2.4 : 1.4) * k, 0, 7); g.fill(); } }
        break; }
      case 'f_cx': {
        const pt = o.part, run = Sim.S.rig.status === 'running';
        if (pt === 'fw' || pt === 'ft') { const n = pt === 'fw' ? 3 : 5; box(x, y, bw, .12, 1.3, 1.0, pt === 'ft' ? '#3a4048' : '#5a6572', 1); for (let i = 0; i < n; i++) { const p = P(x + (i + .5) * bw / n, y + .13, 1.8); g.fillStyle = '#1b2026'; g.beginPath(); g.ellipse(p.x, p.y, 13 * k, 9 * k, 0, 0, 6.3); g.fill(); } }
        else if (pt === 'ch') { const cold = Sim.hasUpg('ct_cold'); for (let i = 0; i < 9; i++) box(x + i * bw / 9, y, bw / 9 - .03, .05, 1.05, 1.25, cold ? 'rgba(120,190,235,.4)' : 'rgba(90,105,130,.38)', 1); if (cold) { box(x - .05, y, .05, 1.6, 1.05, 1.25, 'rgba(120,190,235,.45)', 1); box(x + bw, y, .05, 1.6, 1.05, 1.25, 'rgba(120,190,235,.45)', 1); } }
        break; }
      case 'heater': box(x, y, bw, bd, 0, 1.5, '#b4bdc6'); break;
      case 'crate': box(x, y, bw, bd, 0, .6, '#b48c45'); break;
      case 'fan': box(x + .1, y + .2, .4, .2, 0, .7, '#5a6572'); { const p = P(x + .3, y + .4, .4); g.strokeStyle = '#d8e0e8'; g.lineWidth = 1.5 * k; const a = .6; g.beginPath(); g.moveTo(p.x + Math.cos(a) * 8 * k, p.y + Math.sin(a) * 5 * k); g.lineTo(p.x - Math.cos(a) * 8 * k, p.y - Math.sin(a) * 5 * k); g.stroke(); } break;
      case 'house': {
        const h = o.h, yf = y + bd, xf = x + bw, glass = (q) => night > .25 && (q + Math.floor(x * 3)) % 3 ? '#ffd98a' : sh('#9ccbe6', 1.05);
        box(x, y, bw, bd, 0, h, o.col);
        poly(fq('y', yf, x + bw * .5 - .3, x + bw * .5 + .3, 0, 1.4), '#5a3b22', 'rgba(0,0,0,.4)');
        poly(fq('y', yf, x + .35, x + 1.1, .75, 1.45), glass(1), 'rgba(0,0,0,.35)'); poly(fq('y', yf, xf - 1.1, xf - .35, .75, 1.45), glass(2), 'rgba(0,0,0,.35)');
        poly(fq('x', xf, y + .8, y + 1.5, .75, 1.45), glass(3), 'rgba(0,0,0,.35)');
        if (o.flat) { box(x - .1, y - .1, bw + .2, bd + .2, h, .25, dk(o.col, .8)); box(x + .6, y + .6, .5, .5, h + .25, .3, '#8a8f95', 1); }
        else if (o.ridge === 'x') { const r = .85, ym = y + bd / 2; poly([P(x - .25, yf + .25, h), P(xf + .25, yf + .25, h), P(xf + .25, ym, h + r), P(x - .25, ym, h + r)], sh(o.roof, fl), 'rgba(0,0,0,.25)'); poly([P(xf, y, h), P(xf, yf, h), P(xf, ym, h + r)], sh(o.col, fr), 'rgba(0,0,0,.2)'); }
        else { const r = .85, xm = x + bw / 2; poly([P(x, yf, h), P(xf, yf, h), P(xm, yf, h + r)], sh(o.col, fl), 'rgba(0,0,0,.2)'); poly([P(xf + .25, y - .25, h), P(xf + .25, yf + .25, h), P(xm, yf + .25, h + r), P(xm, y - .25, h + r)], sh(o.roof, fr), 'rgba(0,0,0,.25)'); }
        break; }
      case 'whouse': {
        const h = o.h, yf = y + bd; box(x, y, bw, bd, 0, h, o.col); box(x - .1, y - .1, bw + .2, bd + .2, h, .18, o.roof);
        const n = Math.max(2, Math.floor(bw / 3)); for (let q = 0; q < n; q++) { const a = x + .5 + q * (bw - 1) / n; poly(fq('y', yf, a, a + (bw - 1) / n - .5, 0, 1.4), sh('#4a5058', 1), 'rgba(0,0,0,.4)'); for (let s = 1; s < 4; s++) poly(fq('y', yf, a, a + (bw - 1) / n - .5, s * .35, s * .35 + .03), 'rgba(0,0,0,.35)'); }
        break; }
      case 'museum': {
        const h = o.h, yf = y + bd, xf = x + bw; box(x, y, bw, bd, 0, h, o.col);
        if (o.tower) { box(x + bw / 2 - .6, y + bd / 2 - .6, 1.2, 1.2, h, o.tower === 2 ? 1.2 : 1.6, o.col); box(x + bw / 2 - .8, y + bd / 2 - .8, 1.6, 1.6, h + (o.tower === 2 ? 1.2 : 1.6), .3, o.roof); }
        box(x - .2, y - .2, bw + .4, bd + .4, h, .3, o.roof);
        const n = Math.max(2, Math.floor(bw / 1.4)); for (let q = 0; q < n; q++) { const a = x + .4 + q * (bw - .8) / n, b2 = a + (bw - .8) / n - .35; poly([P(a, yf, 0), P(b2, yf, 0), P(b2, yf, h * .62), P((a + b2) / 2, yf, h * .8), P(a, yf, h * .62)], '#4a3a30', 'rgba(0,0,0,.3)'); }
        break; }
      case 'pylon': { box(x, y, .22, .22, 0, 3.0, '#6a7580'); box(x - .5, y - .2, 1.3, .3, 2.4, 1.0, '#2b2f36'); faceText('y', y + .1, x + .15, 2.9, 'HILLCREST', .3, '#ff4d6d', 1.2); break; }
      case 'stall': { const c = o.col; box(x, y, bw, bd, 0, .6, '#8a6a3f'); box(x - .1, y - .1, bw + .2, bd + .2, 1.0, .1, c); for (const [a, b2] of [[0, 0], [bw - .08, 0], [0, bd - .08], [bw - .08, bd - .08]]) box(x + a, y + b2, .08, .08, .6, .4, '#555', 1); break; }
      case 'bus': { box(x + .05, y + .1, .08, .08, 0, 1.4, '#6a7580'); box(x + .75, y + .1, .08, .08, 0, 1.4, '#6a7580'); box(x - .1, y, 1.1, .5, 1.4, .1, '#2f6aa3'); box(x + .1, y + .35, .7, .12, .3, .3, '#8a5a2b'); poly(fq('y', y + .5, x + .2, x + .7, 1.0, 1.3), '#ffffff'); break; }
      case 'bldg': drawBldg(o, ts); break;
      case 'fountain': box(x, y, bw, bd, 0, .3, '#9aa0a7'); poly([P(x + .15, y + .15, .32), P(x + bw - .15, y + .15, .32), P(x + bw - .15, y + bd - .15, .32), P(x + .15, y + bd - .15, .32)], sh('#4aa3d8', 1.05)); box(x + bw / 2 - .2, y + bd / 2 - .2, .4, .4, .3, .8, '#b8bec5'); box(x + bw / 2 - .45, y + bd / 2 - .45, .9, .9, 1.0, .12, '#9aa0a7'); { const p = P(x + bw / 2, y + bd / 2, 1.3); g.fillStyle = 'rgba(190,230,255,.8)'; for (let q = 0; q < 5; q++) { const a = ts * 3 + q * 1.3; g.fillRect(p.x + Math.cos(a) * 7 * k, p.y + 6 * k + Math.abs(Math.sin(a * 1.7)) * 8 * k, 2 * k, 2 * k); } } break;
      case 'pbench': box(x, y, bw, bd, .3, .1, '#8a5a2b'); box(x, y + bd - .08, bw, .08, .4, .35, '#8a5a2b'); box(x + .1, y + .1, .1, .3, 0, .3, '#3b4148'); box(x + bw - .2, y + .1, .1, .3, 0, .3, '#3b4148'); break;
      case 'sign': box(x + .1, y + .1, .12, .12, 0, 1.3, '#6a7580'); box(x - .4, y, 1.2, .12, 1.1, .5, '#2f8f4a'); poly(fq('y', y + .12, x - .2, x + .5, 1.25, 1.4), '#ffffff'); break;
      case 'forsale': box(x, y, .12, .12, 0, .9, '#8a6a3f'); box(x + .7, y, .12, .12, 0, .9, '#8a6a3f'); box(x - .1, y, 1.0, .1, .7, .5, '#d9d4c0'); poly(fq('y', y + .1, x, x + .8, .85, 1.0), '#d04040'); break;
    }
  }
  const lampPost = (x, y) => { box(x, y, .14, .14, 0, 2.4, '#444b53'); box(x - .3, y - .05, .7, .24, 2.4, .14, '#444b53'); };
  const PL = { torso: '#e08a22', sleeve: '#b8691a', pants: '#34495e', skin: '#e0a67a', hair: '#3a2a1a' };
  function person(px, py, fx, fy, ts, m, c) {
    const sw = m ? Math.sin(ts * 11) : 0, bob = m ? Math.abs(Math.sin(ts * 11)) * .05 : 0, sx = fx - fy, sy = fx + fy, lg = .12 * sw;
    box(px - .17 + fx * lg, py - .06 + fy * lg, .14, .14, 0, .36, c.pants, 1); box(px + .03 - fx * lg, py - .06 - fy * lg, .14, .14, 0, .36, c.pants, 1);
    box(px - .2, py - .12, .4, .26, .34 + bob, .5, c.torso, 1);
    if (c.pack) { const u = c.pack, hgt = .3 + .25 * u; const bt = Sim.ftier('bag'), bw2 = .22 + bt * .035; box(px - fx * .2 - bw2 / 2, py - fy * .2 - .09, bw2, .2 + bt * .02, .4 + bob, hgt + bt * .06, ['#7a5a34', '#3f6a8f', '#4a5a3a', '#b04a2a', '#d4a82c', '#2a2f38'][bt], 1); if (bt >= 3) box(px - fx * .45 - .14, py - fy * .45 - .1, .28, .25, 0, .12 + bt * .04, '#2a2f38', 1); }
    box(px - .28 - fx * lg * .6, py - .04 - fy * lg * .6, .09, .1, .45 + bob, .32, c.sleeve, 1); box(px + .2 + fx * lg * .6, py - .04 + fy * lg * .6, .09, .1, .45 + bob, .32, c.sleeve, 1);
    box(px - .14, py - .12, .28, .26, .84 + bob, .28, c.skin, 1); box(px - .16, py - .14, .32, .3, 1.04 + bob, .1, c.hair, 1);
    if (sy >= 0) { const e = sx >= 0 ? 1 : 0; poly(fq(e ? 'x' : 'y', e ? px + .14 : py + .14, e ? py - .1 : px - .1, e ? py + .1 : px + .1, .94 + bob, 1.0 + bob), '#12161b'); }
  }
  const OFFC = [{ torso: '#d9dde2', sleeve: '#c4c9d0', pants: '#2c3440', skin: '#e0a67a', hair: '#3a2a1a' }, { torso: '#3a6ea5', sleeve: '#2f5a88', pants: '#2c3440', skin: '#c68a5e', hair: '#16100c' }, { torso: '#8a5fb0', sleeve: '#74499a', pants: '#2a2a32', skin: '#f0c8a0', hair: '#7a4a22' }, { torso: '#4c9a6a', sleeve: '#3c8058', pants: '#2c3440', skin: '#8a5a3c', hair: '#0e0e0e' }];
  function seated(px, py, c, ts) {   // facing north (back to the camera), working at a desk
    const bob = Math.sin(ts * 7) * .012, arm = Math.sin(ts * 9) * .03;
    box(px - .24, py + .1, .48, .08, .45, .55, '#2a2f36'); box(px - .24, py - .28, .48, .46, .4, .07, '#2a2f36'); box(px - .03, py - .2, .06, .06, 0, .4, '#1c2026');
    box(px - .17, py - .5, .14, .14, 0, .44, c.pants, 1); box(px + .03, py - .5, .14, .14, 0, .44, c.pants, 1); box(px - .19, py - .42, .38, .44, .44, .12, c.pants, 1);
    box(px - .2, py - .12, .4, .26, .54 + bob, .46, c.torso, 1);
    box(px - .3, py - .42 + arm, .09, .34, .78, .1, c.sleeve, 1); box(px + .21, py - .42 - arm, .09, .34, .78, .1, c.sleeve, 1);
    box(px - .14, py - .1, .28, .24, 1.0 + bob, .27, c.skin, 1); box(px - .16, py - .12, .32, .28, 1.2 + bob, .1, c.hair, 1);
  }
  const AN = { x: -.9, y: 2.6, fx: 0, fy: 1, wp: 0, wait: 1.2, moving: false, ph: 0 };
  const ANWP = [[-.9, 2.6], [-.9, 7.2], [-4.35, 7.2], [-4.35, 3.4], [-7.6, 3.4], [-4.35, 3.4], [-.9, 3.4]];
  function analystUpdate(dt) {
    if (!officeIds.length) return; const w = ANWP[AN.wp]; if (AN.wait > 0) { AN.wait -= dt; AN.moving = false; return; }
    const dx = w[0] - AN.x, dy = w[1] - AN.y, d = Math.hypot(dx, dy);
    if (d < .08) { AN.wp = (AN.wp + 1) % ANWP.length; AN.wait = 1.5 + Math.random() * 2.5; AN.moving = false; return; }
    const sp = 1.0 * dt, mx = dx / d, my = dy / d; AN.x += mx * Math.min(sp, d); AN.y += my * Math.min(sp, d); AN.fx = mx; AN.fy = my; AN.moving = true;
  }
  function player(ts) { const S0 = Sim.S; person(S.px, S.py, S.fx, S.fy, ts, S.moving, Object.assign({}, PL, { pack: Math.min(1, Sim.packUsed() / Math.max(1, Sim.packCap())) })); }
  // ---- pedestrians and cars: spawned lazily around the player, removed when far away (keeps the big map cheap)
  const NPC = [], CARS = [], rnd = (a, b) => a + Math.random() * (b - a), pick1 = a => a[Math.floor(Math.random() * a.length)];
  const SHIRTS = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#f1c40f', '#16a085', '#d35400', '#ecf0f1', '#e84393'], PANTS = ['#2c3e50', '#34495e', '#5d4037', '#37474f', '#1f2d3d'], SKIN = ['#e0a67a', '#c68642', '#8d5524', '#f1c27d', '#ffdbac'], HAIR = ['#3a2a1a', '#1a1a1a', '#8a6a3a', '#c9a227', '#6a2a1a'];
  const walk = (i, j) => { const t = CITY.tget(i, j); return t === 1 || t === 3 || t === 4 || t === 9; };
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  function spawnNpc() {
    for (let tr = 0; tr < 12; tr++) {
      const a = rnd(0, 6.283), r = rnd(8, 24), i = Math.floor(S.px + Math.cos(a) * r), j = Math.floor(S.py + Math.sin(a) * r); if (!walk(i, j) || legacyColor(i, j) && i < 16) continue;
      const c = pick1(SHIRTS), d = pick1(DIRS); NPC.push({ x: i + .5, y: j + .5, tx: i + .5, ty: j + .5, hx: d[0], hy: d[1], lat: rnd(-.25, .25), fx: 1, fy: 0, sp: rnd(.8, 1.5), wait: rnd(0, 2), hide: 0, ph: rnd(0, 6), moving: false, c: { torso: c, sleeve: c, pants: pick1(PANTS), skin: pick1(SKIN), hair: pick1(HAIR) } }); return;
    }
  }
  function npcUpdate(n, dt) {
    if (n.wait > 0) { n.wait -= dt; n.moving = false; return; }
    const dx = n.tx - n.x, dy = n.ty - n.y, l = Math.hypot(dx, dy);
    if (l < .1) {
      const i = Math.floor(n.tx), j = Math.floor(n.ty); let best = null, bw = -1;
      for (const d of DIRS) { if (!walk(i + d[0], j + d[1])) continue; const back = d[0] === -n.hx && d[1] === -n.hy, str = d[0] === n.hx && d[1] === n.hy; const wt = (str ? 6 : back ? .15 : 1.5) * Math.random(); if (wt > bw) { bw = wt; best = d; } }
      if (!best) { n.hx = -n.hx; n.hy = -n.hy; n.wait = .5; return; }
      n.hx = best[0]; n.hy = best[1]; n.tx = i + best[0] + .5 + (best[1] ? n.lat : 0); n.ty = j + best[1] + .5 + (best[0] ? n.lat : 0);
      if (Math.random() < .05) n.wait = rnd(.4, 2.5);
    } else { n.x += dx / l * n.sp * dt; n.y += dy / l * n.sp * dt; n.fx = dx / l; n.fy = dy / l; n.moving = true; }
  }
  // roads for cars: nodes at intersections of the street segments, lanes keep right
  const FW = [];
  const CNODES = [];
  (function () {
    const V = CITY.SEG.filter(s => s.d === 'V'), H = CITY.SEG.filter(s => s.d === 'H'); CITY.SEG.forEach(s => s.nodes = []);
    V.forEach(v => H.forEach(h => { if (v.c >= h.a && v.c <= h.b && h.c >= v.a && h.c <= v.b) { const nd = { x: v.c, y: h.c, v, h }; CNODES.push(nd); v.nodes.push(nd); h.nodes.push(nd); } }));
    V.forEach(v => v.nodes.sort((a, b) => a.y - b.y)); H.forEach(h => h.nodes.sort((a, b) => a.x - b.x));
  })();
  const CAR_COL = ['#c0392b', '#2c7fb8', '#e0b020', '#4a4a4a', '#2e8b57', '#8e44ad', '#ecf0f1', '#d35400'];
  const laneOff = s => Math.min(.75, s.rw / 4);
  function carPlace(c) { const s = c.seg, off = laneOff(s); if (s.d === 'H') { c.tl = s.c + c.dir * off; c.dirn = c.dir > 0 ? 'e' : 'w'; c.x = c.along; c.y = c.lat; } else { c.tl = s.c - c.dir * off; c.dirn = c.dir > 0 ? 's' : 'n'; c.y = c.along; c.x = c.lat; } }
  function spawnCar() {
    for (let tr = 0; tr < 10; tr++) {
      let seg, along, dir = Math.random() < .5 ? 1 : -1;
      if (FW.length && Math.random() < .12) { seg = pick1(FW); along = seg.d === 'V' ? rnd(S.py - 25, S.py + 25) : rnd(S.px - 25, S.px + 25); if (Math.hypot((seg.d === 'V' ? seg.c : along) - S.px, (seg.d === 'V' ? along : seg.c) - S.py) > 28) continue; }
      else { const nd = pick1(CNODES); if (Math.hypot(nd.x - S.px, nd.y - S.py) > 26 || Math.hypot(nd.x - S.px, nd.y - S.py) < 8) continue; seg = Math.random() < .5 ? nd.v : nd.h; along = (seg.d === 'V' ? nd.y : nd.x) - dir * rnd(3, 6); }
      if (along < seg.a + 1 || along > seg.b - 1) continue;
      const c = { seg, dir, along, lat: 0, col: pick1(CAR_COL), sp: seg.fwy ? rnd(6, 9) : rnd(2.5, 4.5), ph: rnd(0, 6) }; carPlace(c); c.lat = c.tl; carPlace(c); CARS.push(c); return;
    }
  }
  function carUpdate(c, dt) {
    const s = c.seg, prev = c.along; c.along += c.dir * c.sp * dt;
    if (!s.fwy) for (const nd of s.nodes) {
      const p = s.d === 'V' ? nd.y : nd.x;
      if ((prev - p) * (c.along - p) <= 0 && prev !== c.along) {
        const cs = s.d === 'V' ? nd.h : nd.v, opts = [{ seg: s, dir: c.dir, w: 6 }, { seg: cs, dir: 1, w: 1.6 }, { seg: cs, dir: -1, w: 1.6 }];
        let r = Math.random() * 9.2, pick = opts[0]; for (const o of opts) { r -= o.w; if (r <= 0) { pick = o; break; } }
        if (pick.seg !== s) { const oldLat = c.lat; c.seg = pick.seg; c.dir = pick.dir; c.along = oldLat; c.lat = p; }
        break;
      }
    }
    const sg = c.seg; if (c.along < sg.a || c.along > sg.b) { c.dir = -c.dir; c.along = Math.max(sg.a, Math.min(sg.b, c.along)); }
    carPlace(c); c.lat += (c.tl - c.lat) * Math.min(1, dt * 5); carPlace(c);
  }
  const carBox = c => (c.dirn === 'e' || c.dirn === 'w') ? { x0: c.x - .85, y0: c.y - .42, x1: c.x + .85, y1: c.y + .42 } : { x0: c.x - .42, y0: c.y - .85, x1: c.x + .42, y1: c.y + .85 };
  function manageTraffic(dt) {
    const wantN = cfg.npcs ? Math.round(3 * cfg.density) : 0, wantC = cfg.cars ? Math.round(1 * cfg.density) : 0;
    for (let q = NPC.length - 1; q >= 0; q--) if (Math.hypot(NPC[q].x - S.px, NPC[q].y - S.py) > 32 || NPC.length > wantN) NPC.splice(q, 1);
    for (let q = CARS.length - 1; q >= 0; q--) if (Math.hypot(CARS[q].x - S.px, CARS[q].y - S.py) > 38 || CARS.length > wantC) CARS.splice(q, 1);
    for (let t = 0; t < 3 && NPC.length < wantN; t++) spawnNpc(); for (let t = 0; t < 2 && CARS.length < wantC; t++) spawnCar();
  }
  function drawCar(c) {
    const b = carBox(c), ew = c.dir === 'e' || c.dir === 'w', L = 1.7;
    for (const u of [.15, 1.3]) for (const v of [-.03, .6]) box(ew ? b.x0 + u : b.x0 + v, ew ? b.y0 + v : b.y0 + u, .26, .26, 0, .2, '#15181c', 1);
    box(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, .15, .38, c.col);
    const ce = ew ? { x: b.x0 + .45, y: b.y0 + .06, w: .85, d: .7 } : { x: b.x0 + .06, y: b.y0 + .45, w: .7, d: .85 };
    box(ce.x, ce.y, ce.w, ce.d, .53, .3, '#9ccbe6');
  }
  function drawWagon(S0) {
    const wx = S.wx, wy = S.wy; for (const [a, b] of [[-.38, -.28], [.22, -.28], [-.38, .2], [.22, .2]]) box(wx + a, wy + b, .16, .1, 0, .16, '#15181c', 1);
    box(wx - .42, wy - .3, .84, .6, .16, .12, '#b83a2e'); box(wx - .42, wy - .3, .84, .05, .28, .16, '#8e2c23', 1);
    const n = Math.min(4, Math.ceil(Sim.packUsed() / 6)); for (let i = 0; i < n; i++) box(wx - .3 + (i % 2) * .34, wy - .2 + Math.floor(i / 2) * .22, .3, .22, .28, .22, '#b48c45');
  }
  function cargoBoxes(x0, y0, n, z0, cols) { for (let i = 0; i < n; i++) box(x0 + (i % 4) * .3, y0 + Math.floor(i / 4 % 2) * .26, .26, .22, z0 + Math.floor(i / 8) * .22, .2, cols[i % cols.length]); }
  function drawBikeBox() { // cargo trailer on two wheels, dragged behind the bike
    const wx = S.wx, wy = S.wy, up = Sim.cst().up.bike || 0; for (const [a, b] of [[-.3, -.36], [-.3, .24]]) box(wx + a, wy + b, .3, .1, 0, .3, '#15181c', 1);
    box(wx - .45, wy - .3, .9, .6, .2, .22 + .05 * up, '#e07a1f'); box(wx - .45, wy - .3, .9, .05, .3, .12 + .05 * up, '#b45f14', 1); const n = Math.min(8, Math.ceil(Sim.courierUsed() / 4)); cargoBoxes(wx - .36, wy - .2, n, .42 + .05 * up, ['#c9a45a', '#e8e0cf', '#9a7b46']);
  }
  function drawTruck() {
    const wx = S.wx, wy = S.wy; for (const [a, b] of [[-.8, -.58], [.4, -.58], [-.8, .42], [.4, .42]]) box(wx + a, wy + b, .36, .16, 0, .36, '#15181c', 1);
    box(wx - .95, wy - .55, 1.35, 1.1, .3, .95, '#e8e8e8'); box(wx + .4, wy - .5, .55, 1.0, .3, .6, '#2f6aa3'); box(wx + .78, wy - .46, .1, .92, .55, .28, '#9ccbe6', 1); box(wx - .95, wy - .55, 1.35, .06, .75, .12, '#f2b01e', 1);
  }
  function glow(x, y, z, r, col, a) { const q = P(x, y, z); g.save(); g.translate(q.x, q.y); g.scale(1, .55); const gr = g.createRadialGradient(0, 0, 0, 0, 0, r * k); gr.addColorStop(0, 'rgba(' + col + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r * k, 0, 7); g.fill(); g.restore(); }
  const LEG_TREES = [[-3.6, 3], [-3.8, 8], [3, -3.6], [14, -3], [24, 24.5], [33.5, 24.8], [20, 22], [35.5, 16.5]].filter(t => t[0] >= 0 && t[1] >= -3.8);
  const TREES = LEG_TREES.map(t => [t[0], t[1], 0]).concat([30, 46].map(x => [x, 9.6, 1]), [41].map(x => [x, 13.2, 1]), CITY.TREES.filter((t, i) => i % 6 === 0));
  const LAMPS = [[13.4, 9.3], [15, 3.3]].concat([32, 48].map(x => [x, 9.6]), CITY.LAMPS.filter((t, i) => i % 5 === 0));
  function streetTree(x, y) { box(x, y, .2, .2, 0, 1.2, '#6b4a2a'); box(x - .45, y - .45, 1.1, 1.1, 1.2, .7, '#3f9a45'); box(x - .2, y - .2, .6, .6, 1.9, .4, '#4fb057'); }
  function onScr(x, y, r) { const q = P(x, y, 0), m = r * HW * k + 260; return q.x > -m && q.x < w + m && q.y > -r * HH * k - 460 && q.y < h + r * HH * k + 300; }
  function orderItems(list) {
    list.sort((a, b) => a.key - b.key); const n = list.length, out = [], st = new Array(n).fill(0);
    const before = (a, b) => { const ab = a.x1 <= b.x0 || a.y1 <= b.y0, ba = b.x1 <= a.x0 || b.y1 <= a.y0; return ab && !ba; };
    function visit(i) { if (st[i]) return; st[i] = 1; for (let j = 0; j < n; j++) if (j !== i && st[j] === 0 && before(list[j], list[i])) visit(j); st[i] = 2; out.push(list[i]); }
    for (let i = 0; i < n; i++) visit(i); return out;
  }
  // ---------- neighborhoods, discovered bus stops, street names, minimap
  function zoneTick(dt) {
    const z = CITY.zoneAt(S.px, S.py) + (S.px < 17 && S.py < 15.5 && S.py > -1.5 ? ' (home)' : '');
    if (z !== S.zone) { S.zone = z; S.zoneT = 3.2; const b = $('#zoneBanner'); if (b) { b.textContent = z; b.classList.add('on'); } }
    if (S.zoneT > 0) { S.zoneT -= dt; if (S.zoneT <= 0) { const b = $('#zoneBanner'); if (b) b.classList.remove('on'); } }
    const sim = window.Sim && Sim.S; if (!sim) return; if (!sim.visited) sim.visited = { stop_home: true };
    for (const s of CITY.STOPS) if (!sim.visited[s.id] && Math.hypot(s.x - S.px, s.y - S.py) < 4) { sim.visited[s.id] = true; GAME.toast('New bus stop discovered: ' + s.name + '. You can ride here from any stop you have found.'); }
  }
  function streetLabels() {
    g.font = '700 ' + (10 * Math.max(.9, k)) + 'px Segoe UI,sans-serif'; g.textAlign = 'center';
    const done = {};
    for (const s of CITY.SEG) {
      if (!s.nodes) continue; for (const nd of s.nodes) {
        if (Math.hypot(nd.x - S.px, nd.y - S.py) > 9) continue; const key = s.name + (s.d === 'V' ? nd.y : nd.x) + (s.d === 'V' ? '' : '');
        const sx = s.d === 'V' ? nd.x : nd.x + 2.5, sy = s.d === 'V' ? nd.y + 2.5 : nd.y; if (done[s.name + (s.d === 'V' ? Math.round(nd.y / 12) : Math.round(nd.x / 12))]) continue; done[s.name + (s.d === 'V' ? Math.round(nd.y / 12) : Math.round(nd.x / 12))] = 1;
        const q = P(sx, sy, 0), tw = g.measureText(s.name).width + 10; g.fillStyle = 'rgba(40,110,60,.88)'; g.fillRect(q.x - tw / 2, q.y - 8 * k, tw, 14 * k); g.fillStyle = '#fff'; g.fillText(s.name, q.x, q.y + 2 * k);
      }
    }
  }
  let mmBase = null;
  function buildMinimap() {
    mmBase = document.createElement('canvas'); mmBase.width = CITY.NX * 2; mmBase.height = CITY.NY * 2; const m = mmBase.getContext('2d');
    const col = { 0: '#4a8a3c', 1: '#b9b5a8', 2: '#3d4249', 3: '#3d4249', 4: '#7a8087', 5: '#6a6a3a', 6: '#222', 8: '#4a8a3c', 9: '#3a8a40', 10: '#948a77' };
    for (let j = CITY.Y0; j < CITY.Y1; j++) for (let i = CITY.X0; i < CITY.X1; i++) { m.fillStyle = CITY.isBridge(i, j) ? '#9aa0a8' : col[CITY.tget(i, j)] || '#4a8a3c'; m.fillRect((i - CITY.X0) * 2, (j - CITY.Y0) * 2, 2, 2); }
    OBJ.forEach(o => { if (o.kind === 'bldg' || o.kind === 'house' || o.kind === 'whouse' || o.kind === 'museum') { m.fillStyle = o.kind === 'bldg' && !o.plain ? '#d19a4a' : o.kind === 'museum' ? '#e6d2a8' : '#7a6a5a'; m.fillRect((o.x - CITY.X0) * 2, (o.y - CITY.Y0) * 2, Math.max(2, o.w * 2), Math.max(2, o.d * 2)); } });
    m.fillStyle = '#8a5a2b'; m.fillRect(0, 0, 24, 30);
    const mc = $('#minimap'); if (mc) { mc.height = Math.round(mmBase.height * mc.width / mmBase.width); mc.style.height = Math.round(300 * mmBase.height / mmBase.width) + 'px'; }
  }
  function drawMinimap() {
    const c = $('#minimap'); if (!c) return; const show = cfg.minimap && !GAME.win; c.style.display = show ? 'block' : 'none'; if (!show || !mmBase) return;
    const m = c.getContext('2d'), sc = c.width / mmBase.width; m.imageSmoothingEnabled = false; m.drawImage(mmBase, 0, 0, c.width, mmBase.height * sc);
    const sim = window.Sim && Sim.S, vis2 = (sim && sim.visited) || {};
    for (const s of CITY.STOPS) { m.fillStyle = vis2[s.id] ? '#ffb000' : '#555'; m.beginPath(); m.arc((s.x - CITY.X0) * 2 * sc, (s.y - CITY.Y0) * 2 * sc, 3, 0, 7); m.fill(); }
    { const dp = byId('depot'); if (dp) { m.fillStyle = '#f2b01e'; m.fillRect((dp.x - CITY.X0) * 2 * sc - 3, (dp.y - CITY.Y0) * 2 * sc - 3, 6, 6); } for (const p of Sim.cst().load) { const o = byId(p.pid); if (!o) continue; m.fillStyle = '#27d3e6'; m.strokeStyle = '#000'; m.beginPath(); m.arc((o.x + o.w / 2 - CITY.X0) * 2 * sc, (o.y + o.d / 2 - CITY.Y0) * 2 * sc, 3.5, 0, 7); m.fill(); m.stroke(); } }
    for (const n of NPC) { m.fillStyle = 'rgba(255,255,255,.5)'; m.fillRect((n.x - CITY.X0) * 2 * sc, (n.y - CITY.Y0) * 2 * sc, 1.5, 1.5); }
    const px = (S.px - CITY.X0) * 2 * sc, py = (S.py - CITY.Y0) * 2 * sc; m.fillStyle = '#ff4d3d'; m.strokeStyle = '#fff'; m.lineWidth = 1.5; m.beginPath(); m.arc(px, py, 4, 0, 7); m.fill(); m.stroke();
  }
  let chT = 0;
  function drawCourier(now) {
    const cl = Sim.cst().load, hd = $('#courierHud'); chT -= 1;
    if (!cl.length) { if (hd && hd.style.display !== 'none') hd.style.display = 'none'; return; }
    let near = null, nd = 1e9;
    for (const p of cl) {
      const o = byId(p.pid); if (!o) continue; const cxp = o.x + o.w / 2, cyp = o.y + o.d / 2, d = Math.hypot(cxp - S.px, cyp - S.py); if (d < nd) { nd = d; near = p; }
      const q = P(cxp, cyp, o.h + 1.6), b = Math.sin(now * 4 + cxp) * 5 * k, late = Sim.S.settings.courierDeadlines && Sim.S.t > p.due;
      const col = late ? '#e5484d' : '#27d3e6'; g.save(); g.globalAlpha = .9; g.fillStyle = col; g.beginPath(); g.moveTo(q.x, q.y + b + 16 * k); g.lineTo(q.x - 11 * k, q.y + b); g.lineTo(q.x, q.y + b - 9 * k); g.lineTo(q.x + 11 * k, q.y + b); g.fill(); g.strokeStyle = 'rgba(39,211,230,.35)'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(q.x, q.y + b + 18 * k); g.lineTo(q.x, P(cxp, cyp, o.h).y); g.stroke(); g.restore();
    }
    if (hd && chT <= 0) {
      chT = 8; hd.style.display = 'block'; const o = byId(near.pid); const ang = (() => { const a = P(S.px, S.py, 0), c2 = P(o.x + o.w / 2, o.y + o.d / 2, 0); return Math.atan2(c2.y - a.y, c2.x - a.x) * 180 / Math.PI; })();
      const left = Math.max(0, near.due - Sim.S.t); const late = Sim.S.settings.courierDeadlines && left <= 0;
      hd.innerHTML = `<span class="arr" style="transform:rotate(${ang}deg)">➤</span> <b>${cl.length}</b> parcel${cl.length > 1 ? 's' : ''} · next: ${near.dest.split(',')[0]} · <b>${Math.round(nd * 45)} m</b> · ${late ? '<span style="color:#ff7a7a">LATE</span>' : Math.floor(left / 60) + 'h ' + Math.round(left % 60) + 'm left'}`;
    }
  }
  let cityInit = false;
  const vis = o => !(o.hide && o.hide());
  function draw(now, dt) {
    dt = Math.min(.05, dt || .016);
    // ---- update
    const dockOpen = GAME.win && GAME.win !== 'test' || GAME.win === 'test';
    if (!GAME.blocked()) {
      const u = keys.w || keys.arrowup, d = keys.s || keys.arrowdown, l = keys.a || keys.arrowleft, r = keys.d || keys.arrowright, sx = S.edit ? 0 : (r ? 1 : 0) - (l ? 1 : 0), sy = S.edit ? 0 : (d ? 1 : 0) - (u ? 1 : 0);
      S.moving = false;
      if (S.sitting && (sx || sy || S.edit || (S.path && S.path.length))) { const pp = S.path; standUp(); S.path = pp; }
      if (S.sitting) { S.moving = false; S.stuck = 0; } else if (blocked(S.px, S.py)) { S.stuck = (S.stuck || 0) + dt; if (S.stuck > .2) { S.stuck = 0; teleportXY(S.px, S.py); S.path = null; } } else S.stuck = 0;
      if (S.sitting) { /* seated */ } else if (sx || sy) { step(sx + sy, sy - sx, dt); S.moving = true; S.path = null; S.goal = null; S.route = false; }
      else if (S.path && S.path.length) { const p = S.path[0], dx = p[0] - S.px, dy = p[1] - S.py, l2 = Math.hypot(dx, dy); if (l2 < Math.max(.1, cfg.speed * Sim.vehSpd() * dt * 1.1)) { S.path.shift(); if (!S.path.length) { S.path = null; if (S.goal) { const q = S.goal; S.goal = null; interact(q); } } } else { step(dx, dy, dt); S.moving = true; } }
    } else S.moving = false;
    if (S.route && !S.path && !GAME.win) routeLeg();
    if (S.moving) S.t += dt;
    // walking away closes the window opened at a station
    if (GAME.win && S.lastSt && S.moving && dist(S.lastSt, S.px, S.py) > 1.8) { GAME.close(); S.lastSt = null; }
    if (!GAME.win) S.lastSt = null;
    let near = null, nd = .95; for (const o of OBJ) { if (o.decor || !vis(o)) continue; const d = dist(o, S.px, S.py); if (d < nd) { nd = d; near = o; } }
    S.near = near;
    { const cl = Sim.cst().load; for (const p of cl.slice()) { const o = byId(p.pid); if (o && dist(o, S.px, S.py) < 1.7) GAME.deliver(p.id); } }
    const pr = $('#prompt'); if (pr) { if (near && !GAME.blocked()) { pr.textContent = '[E]  ' + near.name + (near.sit && S.sitting ? ' · Stand up' : near.act ? ' · ' + near.act : ''); pr.classList.add('on'); } else pr.classList.remove('on'); }
    stepTod(dt);
    if (!cityInit) { cityInit = true; S.wx = S.px - 1; S.wy = S.py; buildMinimap(); }
    manageTraffic(dt); analystUpdate(dt); if (cfg.npcs) for (const n of NPC) npcUpdate(n, dt);
    if (cfg.cars) for (const c of CARS) carUpdate(c, dt);
    zoneTick(dt);
    { const tx2 = S.px - S.fx * 1.15, ty2 = S.py - S.fy * 1.15, f2 = Math.min(1, dt * 5); S.wx += (tx2 - S.wx) * f2; S.wy += (ty2 - S.wy) * f2; }
    // ---- camera
    const f = Math.min(1, dt * 4); S.zf = (S.zf || 1) + ((S.focusXY ? 1.55 : 1) - (S.zf || 1)) * f; k = kk() * S.zf; const fo = S.focusXY ? S.focusXY : S.focus === 'room' ? { x: 6, y: 4.5 } : S.focus ? (o => o ? { x: o.x + o.w / 2, y: o.y + o.d / 2 } : null)(byId(S.focus)) : null; const tx = fo ? fo.x : S.px, ty = fo ? fo.y : S.py; cx += (tx - cx) * f; cy += (ty - cy) * f;
    const wantShift = GAME.win ? -150 : 0; shiftX += (wantShift - shiftX) * Math.min(1, dt * 5);
    ox = w / 2 + shiftX - (cx - cy) * HW * k; oy = h / 2 + 20 - ((cx + cy) * HH - 1.0 * ZH) * k;
    light();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, sh('#4f8fd0', 1)); sky.addColorStop(1, sh('#b8d8f0', 1)); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    groundDraw();
    const sOn = (x, y, r) => onScr(x, y, r);
    for (const o of OBJ) if (o.kind !== 'door' && o.kind !== 'panel' && vis(o) && o.kind !== 'mail' && sOn(o.x + o.w / 2, o.y + o.d / 2, o.w + o.d)) shadow(o.x, o.y, o.w, o.d, o.h);
    shadow(-.3, -.3, W + .3, .3, 2.6); if (officeIds.length) { shadow(-8.3, -.3, 8.3, .3, 2.6); shadow(-8.3, 0, .3, D, 2.6); } else shadow(-.3, 0, .3, D, 2.6);
    for (const t of TREES) if (!(officeIds.length && t[0] > -9 && t[0] < 1 && t[1] > -1.5 && t[1] < 9.8) && sOn(t[0], t[1], 3)) shadow(t[0] - .5, t[1] - .5, 1.4, 1.4, 3.2);
    shadow(S.px - .2, S.py - .12, .4, .26, 1.1);
    if (cfg.npcs) for (const n of NPC) if (n.hide <= 0 && sOn(n.x, n.y, 2)) shadow(n.x - .2, n.y - .12, .4, .26, 1.1);
    if (cfg.cars) for (const c of CARS) if (sOn(c.x, c.y, 3)) { const b = carBox(c); shadow(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, .7); }
    walls(); annexWalls(now); solarDraw(now);
    const S0 = Sim.S, list = [];
    const add = (x0, y0, x1, y1, fn) => list.push({ x0, y0, x1, y1, fn, key: x1 + y1 });
    for (const o of OBJ) if (vis(o) && sOn(o.x + o.w / 2, o.y + o.d / 2, o.w + o.d)) add(o.x, o.y, o.x + o.w, o.y + o.d, () => { const pf = window.__opsProf; if (pf) { const c0 = window.__cnt(); drawObj(o, now); pf[o.kind] = (pf[o.kind] || 0) + window.__cnt() - c0; pf.n = pf.n || {}; pf.n[o.kind] = (pf.n[o.kind] || 0) + 1; } else drawObj(o, now); });
    for (const t of TREES) if (!(officeIds.length && t[0] > -9 && t[0] < 1 && t[1] > -1.5 && t[1] < 9.8) && sOn(t[0], t[1], 3)) add(t[0] - .55, t[1] - .55, t[0] + .9, t[1] + .9, t[2] ? () => streetTree(t[0], t[1]) : () => tree(t[0], t[1]));
    for (const l of LAMPS) if (sOn(l[0], l[1], 2)) add(l[0] - .3, l[1] - .05, l[0] + .4, l[1] + .2, () => lampPost(l[0], l[1]));
    if (!S.sitting) add(S.px - .22, S.py - .14, S.px + .22, S.py + .16, () => player(now));
    { const vk = Sim.vehKey(); if (vk === 'bike') add(S.wx - .6, S.wy - .4, S.wx + .6, S.wy + .4, () => drawBikeBox()); else if (vk === 'truck') add(S.wx - 1, S.wy - .6, S.wx + 1, S.wy + .6, () => drawTruck()); }
    if (officeIds.length) add(AN.x - .22, AN.y - .14, AN.x + .22, AN.y + .16, () => person(AN.x, AN.y, AN.fx, AN.fy, now, AN.moving, { torso: '#f1f3f5', sleeve: '#d8dce0', pants: '#39424e', skin: '#d9a07a', hair: '#2a1d14' }));
    if (cfg.npcs) for (const n of NPC) if (n.hide <= 0 && sOn(n.x, n.y, 2)) add(n.x - .22, n.y - .14, n.x + .22, n.y + .16, () => person(n.x, n.y, n.fx, n.fy, now + n.ph, n.moving, n.c));
    if (cfg.cars) for (const c of CARS) if (sOn(c.x, c.y, 3)) { const b = carBox(c); add(b.x0, b.y0, b.x1, b.y1, () => drawCar(c)); }
    for (const it of orderItems(list)) it.fn();
    // night glow
    const run = S0.pc && S0.rig.status === 'running' && !S0.breaker.tripped;
    if (night > .05) { const n = night; g.save(); g.globalCompositeOperation = 'lighter';
      if (!S0.breaker.tripped) glow(6, 4.5, 0, 330, '255,214,150', .5 * n);
      glow(W + 3.4, 9.4, 0, 260, '255,214,150', .55 * n); glow(13.4, 9.3, 2.4, 260, '255,214,150', .5 * n);
      if (run) glow(10.7, 2, .6, 130, '111,227,111', .55 * n); glow(2.8, 1.8, 1.2, 110, '43,212,141', .5 * n);
      for (const l of LAMPS) if (sOn(l[0], l[1], 2)) glow(l[0] + .1, l[1] + .1, 2.3, 170, '255,214,150', .5 * n);
      for (const o of OBJ) if (o.kind === 'bldg' && o.win && GAME.storeOpen(o.win) && sOn(o.x + o.w / 2, o.y + o.d, 6)) glow(o.x + o.w / 2, o.y + o.d + 1.2, 0, 210, '255,214,150', .45 * n);
      if (cfg.cars) for (const c of CARS) if (sOn(c.x, c.y, 3)) { const fwd = { e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] }[c.dir]; glow(c.x + fwd[0] * 1.5, c.y + fwd[1] * 1.5, 0, 80, '255,240,190', .6 * n); }
      g.restore(); }
    // labels, highlight, tip marker
    if (cfg.labels) for (const o of OBJ) { if (o.decor || (o.slot != null && S.near !== o) || !vis(o) || !sOn(o.x + o.w / 2, o.y + o.d / 2, o.w + o.d)) continue; const nr = S.near === o, t = P(o.x + o.w / 2, o.y + o.d / 2, o.h + .3);
      if (nr) { const A = [P(o.x - .1, o.y - .1), P(o.x + o.w + .1, o.y - .1), P(o.x + o.w + .1, o.y + o.d + .1), P(o.x - .1, o.y + o.d + .1)]; poly(A, 'rgba(255,191,60,.25)', '#ffbf3c'); }
      if (nr || dist(o, S.px, S.py) < 3.2) { g.font = '700 ' + (11 * Math.max(.9, k)) + 'px Segoe UI,sans-serif'; g.textAlign = 'center'; const tw = g.measureText(o.name).width + 14; g.fillStyle = 'rgba(15,20,28,.78)'; g.beginPath(); g.roundRect(t.x - tw / 2, t.y - 16, tw, 18, 9); g.fill(); g.fillStyle = nr ? '#ffbf3c' : '#d6dde6'; g.fillText(o.name, t.x, t.y - 3); } }
    const tp = S.tip && byId(S.tip); if (tp) { const q = P(tp.x + tp.w / 2, tp.y + tp.d / 2, tp.h + 1.1), b = Math.sin(now * 5) * 6 * k; g.fillStyle = '#ffbf3c'; g.beginPath(); g.moveTo(q.x, q.y + b + 13 * k); g.lineTo(q.x - 10 * k, q.y + b); g.lineTo(q.x + 10 * k, q.y + b); g.fill(); }
    { const q = P(S.px, S.py, 2.25), b = Math.sin(now * 5) * 3 * k; g.save(); g.fillStyle = '#ff5a3c'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(q.x, q.y + b + 9 * k); g.lineTo(q.x - 7 * k, q.y + b - 3 * k); g.lineTo(q.x + 7 * k, q.y + b - 3 * k); g.closePath(); g.stroke(); g.fill(); g.restore(); }
    { const ch = officeSync(), sg = annexSig(); if (ch || sg !== annSig) { annSig = sg; reraster(); PFREE.fill(-1); } }
    if (Sim.S.layout !== layRef) applyLayout(); drawEdit(); drawCourier(now); streetLabels(); drawMinimap();
    const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .35, w / 2, h / 2, Math.max(w, h) * .75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(4,8,20,' + (.25 + .25 * night) + ')'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
  }
  function teleportXY(x, y) { S.sitting = null; if (blocked(x, y)) { let ok = false; for (let r = .4; r < 5 && !ok; r += .4) for (let an = 0; an < 6.28 && !ok; an += .5) { const qx = x + Math.cos(an) * r, qy = y + Math.sin(an) * r; if (!blocked(qx, qy)) { x = qx; y = qy; ok = true; } } } S.px = x; S.py = y; cx = x; cy = y; S.path = null; S.goal = null; S.wx = x - 1; S.wy = y; NPC.length = 0; CARS.length = 0; }
  return { sit() { const o = byId('couch'); if (o) { teleportXY(o.x + o.w / 2, o.y + o.d + .6); sitDown(o); } }, stand() { if (S.sitting) standUp(); }, get sitting() { return !!S.sitting; }, setEdit, resetLayout, get edit() { return S.edit; }, findPath, blocked, startRoute, init, resize, draw, cfg, saveCfg, S, OBJ, teleport, teleportXY, walkTo, byId, CITY, NPC, CARS, get zone() { return S.zone; }, get tod() { return S.todVis; }, set tip(v) { S.tip = v; }, set focus(v) { S.focus = v; }, get tip() { return S.tip; }, set lastSt(v) { S.lastSt = v; } };
})();
