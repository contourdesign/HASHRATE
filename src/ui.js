// ===================== UI + CANVAS (reads Sim, sends commands) =====================
(function () {
  const $ = s => document.querySelector(s);
  const S0 = () => Sim.S;
  const PAL = { bg: '#101214', floor: '#1c2024', floor2: '#23282d', wall: '#8b939b', line: '#c9ced4', dim: '#5b636b', amber: '#ffb000', hot: '#ff4d3d', ok: '#43d17a', cyan: '#52d1ff', hazard: '#ffcc00' };

  // ---------- formatting ----------
  const NF = {}; const fmt = (n, d = 2) => (NF[d] || (NF[d] = new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }))).format(Number(n));   // cached formatter: toLocaleString per call was the top CPU cost
  const usd = n => (n < 0 ? '-$' : '$') + fmt(Math.abs(n), Math.abs(n) < 100 ? 2 : 0);
  const abbr = (n, d = 3) => { const a = Math.abs(n), U = [[1e15, 'Q'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M']]; for (const [v, s] of U) if (a >= v) return (n < 0 ? '-' : '') + (a / v).toFixed(d) + s; return null; };
  const usdA = n => { const s = abbr(n); return s ? (n < 0 ? '-$' + s.slice(1) : '$' + s) : usd(n); };
  function fmtBTC(n) { return n >= 1000 ? fmt(n, 1) : n >= 1 ? fmt(n, 3) : fmt(n, 6); }
  function fmtPrice(p) { return p >= 100 ? '$' + fmt(p, 0) : p >= 1 ? '$' + fmt(p, 2) : p > 0 ? '$' + p.toPrecision(3) : 'no market'; }
  function fmtHash(th) { let h = th * 1e12; const u = ['H/s', 'kH/s', 'MH/s', 'GH/s', 'TH/s', 'PH/s', 'EH/s']; let i = 0; while (h >= 1000 && i < u.length - 1) { h /= 1000; i++; } return (h >= 100 ? h.toFixed(0) : h >= 10 ? h.toFixed(1) : h.toFixed(2)) + ' ' + u[i]; }
  function fmtDur(min) {
    if (!isFinite(min)) return 'never'; if (min < 1) return Math.round(min * 60) + ' s'; if (min < 120) return Math.round(min) + ' min';
    const h = min / 60; if (h < 48) return h.toFixed(1) + ' h'; const d = h / 24; if (d < 365) return d.toFixed(1) + ' days'; return (d / 365.25).toFixed(1) + ' years';
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- audio ----------
  let AC = null, muted = false;
  function tone(freqs, dur = 0.12, type = 'square', vol = 0.06) {
    if (muted) return; try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); let t = AC.currentTime; freqs.forEach(f => { const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur); t += dur * 0.8; }); } catch (e) { }
  }

  // ---------- game loop state ----------
  let speed = 0, last = performance.now(), openWin = null, uiTick = 0, autoFix = false;
  const view = { z: 60, cx: 3.05, cy: 3.4, w: 1, h: 1, drag: null, hover: null };
  const cv = $('#world');

  let blockToast = null, blockN = 0, blockSum = 0, blockTimer = 0;
  function blockToastShow(btc, p) {
    blockN++; blockSum += btc; const txt = '⛏ Block +' + fmt(btc, 2) + ' BTC' + (p > 0 ? ' · ' + usd(btc * p) : '') + (blockN > 1 ? '  (' + blockN + ' blocks, ' + fmt(blockSum, 1) + ' BTC)' : '');
    const box = $('#blockNote'); if (!box) return; box.textContent = txt; box.classList.remove('on'); void box.offsetWidth; box.classList.add('on'); clearTimeout(blockTimer); blockTimer = setTimeout(() => { box.classList.remove('on'); blockN = 0; blockSum = 0; }, 2600);
  }
  function toast(text, cls) { const d = document.createElement('div'); d.className = 'toast ' + (cls || ''); d.textContent = text; $('#toasts').appendChild(d); setTimeout(() => d.remove(), cls ? 3500 : 4500); while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove(); }

  // ---------- windows ----------
  const WINS = {};
  function openWindow(name) {
    if (openWin === name) { closeWindow(); return; }
    if (openWin === 'decor' && name !== 'decor') leaveDecor();
    openWin = name; $('#dock').classList.add('open'); document.body.classList.remove('nodock');
    $('#dockTitle').textContent = WINS[name].title; WINS[name].render(); setNav();
  }
  function closeWindow() { if (openWin === 'decor') leaveDecor(); openWin = null; $('#dock').classList.remove('open'); document.body.classList.add('nodock'); setNav(); }
  function setNav() { document.querySelectorAll('#nav .btn').forEach(b => b.classList.toggle('on', b.dataset.w === openWin)); }
  function refreshWin() { if (openWin && WINS[openWin].render) WINS[openWin].render(); }
  const body = () => $('#dockBody');

  // ---------- SHOP ----------
  const cart = {}; let shopTab = 'cpu';
  const SHOP_TABS = [['cpu', 'CPU'], ['mobo', 'Board'], ['ram', 'RAM'], ['hdd', 'Storage'], ['psu', 'PSU'], ['case', 'Case'], ['cooler', 'Cooler'], ['os', 'OS'], ['gpu', 'GPU'], ['miner', 'Miners'], ['soon', 'Coming soon']];
  function specOf(p) {
    switch (p.cat) {
      case 'cpu': return p.socket + ' · ' + fmt(p.mh, 0) + ' MH/s · ' + p.tdp + ' W';
      case 'mobo': return p.socket + ' · ' + p.ram + ' · ' + p.pcie + ' PCIe';
      case 'ram': return p.type + ' · ' + p.gb + ' GB';
      case 'hdd': return p.w + ' W';
      case 'psu': return p.watts + ' W · ' + Math.round(p.eff * 100) + '% eff';
      case 'case': return 'airflow ' + p.cool + ' · ' + p.gpuMax + ' GPUs · ' + (p.note || '');
      case 'cooler': return 'thermal x' + p.rth;
      case 'os': return p.note;
      case 'gpu': return fmt(p.mh, 0) + ' MH/s · ' + p.w + ' W';
      case 'server': return fmt(p.cpuMH, 0) + ' MH/s CPU' + (p.gpuMH ? ' + ' + fmt(p.gpuMH, 0) + ' MH/s GPU' : '') + ' · ' + p.w + ' W · ' + p.slots + ' rack slots';
      case 'miner': return fmtHash(p.th) + ' · ' + p.w + ' W · ' + fmt(p.w / (p.th) , 0) + ' J/TH';
    } return '';
  }
  function cartTotal() { let t = 0; for (const k in cart) t += Sim.PART[k].price * cart[k]; return t; }
  WINS.shop = {
    title: 'Parts shop · next-day delivery', render() {
      const S = S0(); const t = S.t; const items = Sim.PARTS.filter(p => p.cat === shopTab && !(p.free));
      let h = '<div class="tabs">' + SHOP_TABS.map(([k, n]) => `<button class="btn ${k === shopTab ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('') + '</div>';
      if (shopTab === 'soon') {
        const CN = { cpu: 'CPU', mobo: 'Board', ram: 'RAM', hdd: 'Storage', psu: 'PSU', case: 'Case', cooler: 'Cooler', os: 'OS', gpu: 'GPU', miner: 'Miner' };
        const up = Sim.PARTS.filter(p => !p.free && !p.hide && p.rel > t && p.rel - t <= 1440 * 365 * 3).sort((a, b) => a.rel - b.rel);
        h += '<div class="hint" style="margin:6px 0">Planned releases for the next 3 years, soonest first. Prices drop as models age; buying the previous generation right before a launch is cheapest.</div><table class="t" style="font-size:11px"><tr><th>Part</th><th class="r">Price</th><th class="r">Out</th></tr>';
        up.slice(0, 60).forEach(p => { const d = Math.round((p.rel - t) / 1440); h += `<tr><td style="white-space:nowrap"><span class="dim">${CN[p.cat] || p.cat}</span> ${esc(p.name)}</td><td class="price r">${usd(p.price)}</td><td class="r num dim" style="white-space:nowrap">${Sim.fmtDate(p.rel).slice(0, 7)} · ${d < 60 ? d + 'd' : Math.round(d / 30) + 'mo'}</td></tr>`; });
        if (!up.length) h += '<tr><td colspan="4" class="dim">No further releases are scheduled in this timeline yet.</td></tr>';
        body().innerHTML = h + '</table>'; body().querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { shopTab = b.dataset.tab; WINS.shop.render(); }); return;
      }
      h += '<table class="t"><tr><th>Item</th><th>Specs</th><th class="r">Price</th><th></th></tr>';
      let shown = 0;
      items.forEach(p => {
        const out = p.rel > t; if (out && p.rel - t > 1440 * 150) return; shown++;
        const q = cart[p.id] || 0;
        h += `<tr style="${out ? 'opacity:.4' : ''}"><td>${esc(p.name)}</td><td class="dim" style="font-size:11px">${esc(specOf(p))}</td><td class="price r">${p.price ? usd(p.price) : 'free'}${p.p0 && p.price < p.p0 ? `<div class="dim" style="font-size:10px"><s>${usd(p.p0)}</s> ${Math.round((1 - p.price / p.p0) * 100)}% off</div>` : ''}</td><td class="r">` +
          (out ? `<span class="dim" style="font-size:10px">${Sim.fmtDate(p.rel).slice(0, 7)}</span>` : `<span class="qty"><button class="btn" data-q="${p.id}" data-d="-1">-</button><input type="number" min="0" max="9999" value="${q}" data-qi="${p.id}" style="width:52px;text-align:center" title="Type a quantity"><button class="btn" data-q="${p.id}" data-d="1">+</button></span>`) + '</td></tr>';
      });
      if (!shown) h += '<tr><td colspan="4" class="dim">Nothing released in this category yet.</td></tr>';
      h += '</table>';
      const tot = cartTotal(); const lines = Object.keys(cart).map(k => `${cart[k]} x ${Sim.PART[k].name}`).join('<br>');
      h += `<div class="card" style="margin-top:10px"><h3>Cart</h3><div style="font-size:12px">${lines || '<span class="dim">empty</span>'}</div><div style="display:flex;justify-content:space-between;margin-top:8px;align-items:center"><div class="mono">Total <b class="amber">${usd(tot)}</b> &nbsp; Cash after <b class="${S.cash - tot < 0 ? 'bad' : 'ok'}">${usd(S.cash - tot)}</b></div><button class="btn go" id="doOrder" ${tot <= 0 || tot > S.cash ? 'disabled' : ''}>Order · arrives tomorrow</button></div></div>`;
      if (S.orders.length) h += '<div class="card"><h3>In transit</h3>' + S.orders.map(o => `<div style="font-size:12px">#${o.id} · ${usd(o.total)} · arrives ${Sim.fmtDate(o.at)} 09:00</div>`).join('') + '</div>';
      h += '<div class="hint">Brands are fictional versions of the real ones. Specs follow the research doc; prices fall as models age and new ones launch. No shipping delays, no used market.</div>';
      body().innerHTML = h;
      body().querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { shopTab = b.dataset.tab; WINS.shop.render(); });
      body().querySelectorAll('[data-qi]').forEach(i => { i.onchange = () => { const v = Math.max(0, Math.min(9999, Math.floor(+i.value || 0))); if (v) cart[i.dataset.qi] = v; else delete cart[i.dataset.qi]; WINS.shop.render(); }; i.onkeydown = e => e.stopPropagation(); });
      body().querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const id = b.dataset.q; cart[id] = Math.max(0, (cart[id] || 0) + (+b.dataset.d)); if (!cart[id]) delete cart[id]; WINS.shop.render(); });
      const bo = $('#doOrder'); if (bo) bo.onclick = () => { const r = Sim.order(Object.assign({}, cart)); if (r.ok) { for (const k in cart) delete cart[k]; tone([660, 880], .1, 'triangle'); } else toast(r.err, 'bad'); WINS.shop.render(); hud(); };
    }
  };

  // ---------- WORKBENCH (stash + PC build) ----------
  const wb = { cpu: '', mobo: '', ram: '', hdd: '', psu: '', case: '', cooler: '', os: '', gpus: [] };
  const SLOTS = [['case', 'Case'], ['mobo', 'Motherboard'], ['cpu', 'CPU'], ['cooler', 'CPU cooler'], ['ram', 'RAM'], ['hdd', 'Storage'], ['psu', 'Power supply'], ['os', 'Operating system']];
  function stashOf(cat) { const S = S0(); return Sim.PARTS.filter(p => p.cat === cat && (S.inv[p.id] || 0) > 0); }
  // ---------- UNBOXING (box by box) ----------
  const UNBOX_SEC = 3; let unboxing = null; const PLN = { cat: 'gpu', uopen: {} };
  function boxCard(S) {
    if (!S.boxes.length) return '';
    const counts = {}; S.boxes.forEach(id => { counts[id] = (counts[id] || 0) + 1; });
    return '<div class="card"><h3>Delivery · ' + S.boxes.length + ' box' + (S.boxes.length > 1 ? 'es' : '') + ' at the door</h3><div style="font-size:12px;margin-bottom:6px">' + Object.keys(counts).map(id => '📦 ' + esc(Sim.PART[id].name) + (counts[id] > 1 ? ' x' + counts[id] : '')).join('<br>') + '</div><button class="btn go" id="unboxAll">Unbox and move to stash</button></div>';
  }
  function bindUnbox() {
    const ub = $('#unboxAll'); if (ub) ub.onclick = () => { const n = Sim.unboxAll(); tone([300, 450, 600], .08, 'triangle'); toast('Moved ' + n + ' item' + (n > 1 ? 's' : '') + ' to the stash', 'ok'); benchRefresh(); hud(); };
  }
  let editKey = 'main', editSel = null;
  let BM = 'bench', RK = 0;
  const BM_SECS = { bench: ['box', 'rig', 'bulk', 'stash', 'plan', 'pre', 'asm', 'ws', 'rack'], mail: ['box', 'stash'], rack: ['rackx', 'dev'] };
  const mk = n => '\u0001' + n + '\u0002';
  function benchRefresh() { benchBody(); }
  function rackTopCards(S) {
    const t = Sim.rackType(RK), free = Sim.rackFree(RK); let h = '';
    const next = Sim.RACK_TYPES[Sim.RACK_TYPES.indexOf(t) + 1];
    h += `<div class="card"><h3>${esc(t.name)} · ${Sim.rackCount(RK)}/${t.slots} machines</h3>`;
    if (next) { const m = Sim.rackUpgradeMissing(RK, next.id); h += `<div style="font-size:12px">Upgrade to <b>${esc(next.name)}</b>: ${next.slots} machines in the same space. Costs $${next.cost} + ${Object.keys(next.mats).map(k => next.mats[k] + ' x ' + esc(Sim.HW[k] ? Sim.HW[k].name : k)).join(', ')}. Needs workshop level ${next.wl}.</div><div style="margin-top:4px"><button class="btn go" id="rkUp" data-rkup="${next.id}" ${m.length ? 'disabled' : ''}>Upgrade this rack</button> ${m.length ? '<span class="dim" style="font-size:11px">Missing: ' + esc(m.join(', ')) + '</span>' : ''}</div>`; }
    else h += '<div class="dim" style="font-size:12px">Largest rack type.</div>';
    h += '</div>';
    { const k = Sim.rackKpi(RK), cell = (a, b, c) => `<div style="background:rgba(255,255,255,.04);padding:5px 7px"><div class="dim" style="font-size:10px">${a}</div><div style="font-size:14px"><b${c ? ' class="' + c + '"' : ''}>${b}</b></div></div>`;
      h += `<div class="card"><h3>Rack ${RK + 1} stats</h3><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px">${cell('Machines', k.n + '/' + k.slots)}${cell('Hashrate', k.mh >= 1e6 ? fmt(k.mh / 1e6, 2) + ' TH/s' : fmt(k.mh, 0) + ' MH/s')}${cell('Power', fmt(k.w / 1000, 2) + ' kW')}${cell('Efficiency', fmt(k.hpw, 1) + ' MH/W')}${cell('Running', k.run, 'ok')}${cell('Down', k.down, k.down ? 'bad' : '')}${cell('Crashes (total)', k.crashes)}${cell('Worst part wear', Math.round(k.wmax * 100) + '%', k.wmax > .7 ? 'bad' : '')}${cell('Avg / max temp', fmt(k.Tavg, 0) + ' / ' + fmt(k.Tmax, 0) + ' °C', k.Tmax > 85 ? 'bad' : '')}${cell('Revenue / day', usd(k.rev))}${cell('Electricity / day', usd(k.el))}${cell('Profit / day', usd(k.net), k.net >= 0 ? 'ok' : 'bad')}</div><div class="hint" style="margin-top:4px;text-transform:none;letter-spacing:0">Cooler add-on removes ${k.coolPct}% of the heat (${fmt(k.heatOut / 1000, 2)} kW). Master: ${esc(Sim.RACK_HEAD[k.head].name)}${k.head ? ' · overclock +' + Math.round(Sim.rackOC(RK) * 100) + '%' : ''}.</div></div>`; }
    { const lv = Sim.rackCoolLvl(RK), cr = Sim.RACK_COOL[lv]; h += `<details class="card"><summary style="cursor:pointer"><b>Rack cooler add-on</b> · ${esc(cr.name)} (${Math.round(cr.frac * 100)}% of heat removed)</summary>`;
      Sim.RACK_COOL.forEach((t, i) => { if (i === 0) return; const avail = Sim.relT(t.rel) <= S.t, c = Sim.rackCoolCost(RK, i); h += `<div style="display:flex;justify-content:space-between;gap:6px;font-size:12px;margin:3px 0"><span ${i <= lv ? 'class="ok"' : ''}><b>${esc(t.name)}</b> <span class="dim">${Math.round(t.frac * 100)}% heat out · ${Math.round(t.w * Math.pow(Math.max(9, Sim.rackSlots(RK)) / 9, .8))} W · ${esc(t.desc)}</span></span>${i <= lv ? '<span class="ok">fitted</span>' : avail ? `<span><button class="btn" data-rcb="${i}">${usd(c)}</button> <button class="btn" data-rcall="${i}">All racks</button></span>` : `<span class="dim">${esc(t.rel)}</span>`}</div>`; });
      h += '</details>'; }
    { const lv = Sim.rackHeadLvl(RK); h += `<div class="card"><h3>Rack master · ${esc(Sim.RACK_HEAD[lv].name)}</h3>${lv ? `<div style="display:flex;align-items:center;gap:8px;font-size:12px;margin:4px 0"><span>Rack overclock</span><input type="range" id="rkOC" min="0" max="30" step="1" value="${Math.round(Sim.rackOC(RK) * 100)}" style="flex:1"><b id="rkOCv">+${Math.round(Sim.rackOC(RK) * 100)}%</b><button class="btn" id="rkTune">Auto tune</button><button class="btn" id="rkSwap">Swap worn parts (60%+)</button></div><div class="hint" style="margin:0 0 4px;text-transform:none;letter-spacing:0">Applies to the custom PCs in this rack (servers cannot be overclocked). More hash and heat; crash risk rises with the dial.</div>` : ''}`; Sim.RACK_HEAD.forEach((t, i) => { if (!i) return; const avail = Sim.relT(t.rel) <= S.t; h += `<div style="display:flex;justify-content:space-between;gap:6px;font-size:12px;margin:3px 0"><span ${i <= lv ? 'class="ok"' : ''}><b>${esc(t.name)}</b> <span class="dim">${esc(t.desc)}</span></span>${i <= lv ? '<span class="ok">fitted</span>' : avail ? `<span><button class="btn" data-rhb="${i}">${usd(Sim.rackHeadCost(RK, i))}</button> <button class="btn" data-rhall="${i}">All racks</button></span>` : `<span class="dim">${esc(t.rel)}</span>`}</div>`; }); h += '</div>'; }
    const pbl = Sim.prebuiltList().filter(x => x.avail);
    h += `<div class="card"><h3>Buy a PC for this rack</h3>` + (pbl.length ? '<table class="t">' + pbl.map(x => `<tr><td><b>${esc(x.t.name)}</b><div class="hint" style="margin:0;text-transform:none;letter-spacing:0">${x.t.sel.gpus.length ? x.t.sel.gpus.length + ' GPU' + (x.t.sel.gpus.length > 1 ? 's' : '') : 'CPU only'} · ${fmt(x.mh, 0)} MH/s</div></td><td class="price r">${usd(x.price)}</td><td class="r"><button class="btn go" data-pb="${x.t.id}" ${free > 0 ? '' : 'disabled'}>Buy</button></td></tr>`).join('') + '</table>' : '<div class="dim">None on sale.</div>') + (free > 0 ? '' : '<div class="hint">This rack is full. Upgrade it or use another rack.</div>') + '</div>';
    return h;
  }
  function rackOfKey(k) { const S = S0(); if (k === 'main') return 0; if (k[0] === 'x') { const e = S.extras.find(x => 'x' + x.id === k); return e && e.rack != null ? e.rack : 0; } if (k[0] === 'd') { const d = S.devices[+k.slice(1)]; return d && d.rack != null ? d.rack : 0; } return 0; }
  function adjustHtml(u, S) {
    const PT = Sim.PART, pr = u.parts, mb = PT[pr.mobo], cs = PT[pr.case], N = Math.min(mb.pcie || 0, cs.gpuMax || 0), cur = (pr.gpus || []).slice();
    const stashG = Object.keys(S.inv).filter(k => S.inv[k] > 0 && PT[k] && PT[k].cat === 'gpu');
    const forSale = Sim.PARTS.filter(q => q.cat === 'gpu' && q.rel <= S.t && !q.hide && q.mh > 0);
    const best = forSale.slice().sort((a, b) => b.mh - a.mh).find(q => Sim.checkBuild(Object.assign({}, pr, { gpus: Array(Math.max(1, cur.length)).fill(q.id) })).ok) || null;
    let h = '';
    for (let i = 0; i < N; i++) {
      const id = cur[i], g = id ? PT[id] : null, up = best && (!g || (best.mh > g.mh * 1.1 && best.id !== id));
      const opts = stashG.filter(k => k !== id).map(k => `<option value="${k}">${esc(PT[k].name)} · ${PT[k].mh} MH/s (x${S.inv[k]})</option>`).join('');
      h += `<div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;font-size:12px;margin:3px 0"><b style="min-width:46px">GPU ${i + 1}</b><span style="flex:1;min-width:120px">${g ? esc(g.name) + ' · ' + g.mh + ' MH/s' : '<span class="dim">empty</span>'}</span>` + (opts ? `<select data-gsel="${u.key}:${i}">${opts}</select><button class="btn" data-ginst="${u.key}:${i}">Install</button>` : '') + (g ? `<button class="btn" data-grm="${u.key}:${i}">Remove</button>` : '') + (up ? `<button class="btn go" data-gord="${best.id}">Order ${esc(best.name)} ${usd(best.price)}</button>` : '') + '</div>';
    }
    if (N > 0) h += `<div style="margin:3px 0"><button class="btn" data-gauto="${u.key}">Auto: best GPUs from stash</button></div>`;
    [['cpu', 'CPU'], ['ram', 'RAM'], ['hdd', 'Drive'], ['psu', 'PSU'], ['cooler', 'Cooler']].forEach(([c, lab]) => {
      const curId = c === 'cooler' ? (pr.cooler || 'cool_stock') : pr[c];
      const cand = Object.keys(S.inv).filter(k => S.inv[k] > 0 && PT[k] && PT[k].cat === c && k !== curId && Sim.checkBuild(Object.assign({}, pr, { [c]: k })).ok);
      const sale = Sim.PARTS.filter(q => q.cat === c && q.rel <= S.t && !q.hide && !q.free && q.id !== curId && !cand.includes(q.id) && Sim.checkBuild(Object.assign({}, pr, { [c]: q.id })).ok && (c === 'cpu' ? q.mh > PT[curId].mh * 1.05 : c === 'psu' ? q.watts > PT[curId].watts : c === 'ram' ? q.gb > PT[curId].gb : c === 'cooler' ? q.rth < PT[curId].rth * .95 : false)).sort((a, b) => (c === 'cpu' ? b.mh - a.mh : c === 'psu' ? b.watts - a.watts : c === 'ram' ? b.gb - a.gb : a.rth - b.rth))[0];
      h += `<div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;font-size:12px;margin:3px 0"><b style="min-width:46px">${lab}</b><span style="flex:1;min-width:120px">${esc(PT[curId].name)}</span>` + (cand.length ? `<select data-swsel="${u.key}:${c}">${cand.map(k => `<option value="${k}">${esc(PT[k].name)} (x${S.inv[k]})</option>`).join('')}</select><button class="btn" data-swgo="${u.key}:${c}">Install</button>` : '') + (sale ? `<button class="btn go" data-gord="${sale.id}">Order ${esc(sale.name)} ${usd(sale.price)}</button>` : '') + '</div>';
    });
    return h;
  }
  function rackPcCard(u, S) {
    const e = Sim.evalSel(u.parts), ex = u.main ? null : S.extras.find(x => 'x' + x.id === u.key), ei = ex ? S.extras.indexOf(ex) : -1, st = u.main ? S.rig.status : ex.status;
    const ctl = u.main ? '<button class="btn" id="goConsole">Console</button>' : `${ex.status === 'crashed' ? `<button class="btn" data-xrb="${ei}">Reboot</button> ` : ''}<button class="btn ${ex.on ? 'on' : ''}" data-xon="${ei}">${ex.on ? 'ON' : 'OFF'}</button> <button class="btn" data-xrm="${ei}">Remove</button>`;
    const hu = (Sim.stats().units || []).find(x => x.key === u.key), worn = hu && hu.comps ? hu.comps.filter(c => c.w >= 0.25 || c.c === (hu.fail || '')) : [];
    const wear = worn.length ? '<div style="font-size:12px;margin-top:4px">' + worn.map(c => `<span class="${c.w >= 0.9 || hu.fail === c.c ? 'bad' : 'dim'}">${esc(Sim.COMP_NAME[c.c] || c.c)} ${Math.round(c.w * 100)}%${hu.fail === c.c ? ' FAILED' : ''}</span> <button class="btn" data-fix="${u.key}|${c.c}">Swap</button>`).join(' · ') + '</div>' : '';
    return `<div class="card" style="padding:6px 8px"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px"><span><b>${esc(u.name)}</b> · ${esc(Sim.PART[u.parts.cpu].name.replace(/^Intellix /, ''))}${(u.parts.gpus || []).length ? ' · ' + u.parts.gpus.length + ' GPU' + (u.parts.gpus.length > 1 ? 's' : '') : ''} · ${fmt(e.mh, 0)} MH/s <b class="${st === 'crashed' ? 'bad' : 'ok'}">${(u.main || ex.on) ? st : 'off'}</b></span><span style="white-space:nowrap">${ctl}</span></div>${wear}<details data-uk="${u.key}" ${PLN.uopen && PLN.uopen[u.key] ? 'open' : ''}><summary style="cursor:pointer;font-size:12px;margin-top:4px">Adjust parts</summary>${adjustHtml(u, S)}</details></div>`;
  }

  WINS.bench = { title: 'Workbench · build and upgrade PCs', render() { BM = 'bench'; Sim.setBuyRack(null); benchBody(); } };
  // ---------- DATA CENTER TERMINAL (its own computer, unlocked with the data center) ----------
  WINS.dcdesk = {
    title: 'Data center terminal', render() {
      const S = S0(), A = Sim.annex(), st = Sim.stats(); const us = st.units.filter(x => rackOfKey(x.key) >= 12);
      const nRack = Math.max(0, S.racks - 12), halls = 1 + (A.dcw1.st === 'done' ? 1 : 0) + (A.dcw2.st === 'done' ? 1 : 0), cap = halls * 18;
      const th = us.reduce((a2, x) => a2 + x.th, 0), w = us.reduce((a2, x) => a2 + (x.w || 0), 0), run = us.filter(x => x.status === 'running').length;
      let h = `<div class="card"><h3>Data center · ${halls} hall${halls > 1 ? 's' : ''}</h3><div style="font-size:12px;display:flex;flex-wrap:wrap;gap:4px 16px"><span>Cabinets <b>${nRack}/${cap}</b></span><span>Machines <b>${us.length}</b> (${run} running)</span><span>Hash <b>${fmtHash(th)}</b></span><span>Draw <b>${fmt(w / 1000, 1)} kW</b></span><span>Ventilation <b>+${Sim.ANNEX.filter(q => /^dc/.test(q.id) && A[q.id].st === 'done').reduce((a2, q) => a2 + q.kw, 0)} W/K</b></span></div>${(() => { const D = S.dc || {}; const thr = D.thr == null ? 1 : D.thr; return `<div style="font-size:12px;display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:6px"><span>IT load <b>${fmt(D.itKW || 0, 0)} kW</b></span><span>Power supply <b>${fmt(D.capKW || 0, 0)} kW</b></span><span>Cooling <b>${fmt(D.coolKW || 0, 0)} kW</b></span><span>PUE <b>${(D.pue || 1).toFixed(2)}</b></span><span>Output <b class="${thr < .95 ? 'bad' : 'ok'}">${Math.round(thr * 100)}%</b></span>${D.outage ? '<span class="bad"><b>GRID OUTAGE</b></span>' : ''}</div>`; })()}</div>`;
      const miss = Sim.rackMissing(), full = S.racks >= Sim.rackMax();
      h += `<div class="card"><h3>Server cabinets</h3><div style="font-size:12px" class="dim">42U cabinet, 36 machines each. $3,200 plus 4 frame kits, 4 shelf sets, 4 bolt packs and 2 power strips.</div><div style="margin-top:6px"><button class="btn go" id="dcCab" ${S.racks < 12 || miss.length ? 'disabled' : ''}>Build a cabinet</button> ${S.racks < 12 ? '<span class="dim">Build all 12 garage-complex racks first.</span>' : full ? '<span class="dim">Hall is full. Expand west below.</span>' : miss.length ? '<span class="dim">Missing: ' + esc(miss.join(', ')) + '</span>' : ''}</div>`;
      if (nRack) { h += '<div style="margin-top:8px;font-size:12px">'; for (let r = 12; r < S.racks; r++) { const c = Sim.rackCount(r), sl = Sim.rackSlots(r); h += `<div style="display:flex;justify-content:space-between;margin:2px 0"><span>Cabinet ${r - 11} · ${c}/${sl} machines</span><button class="btn" data-dcr="${r}">Open</button></div>`; } h += '</div>'; }
      h += '</div>';
      h += '<div class="card"><h3>Expand west</h3><table class="t">' + Sim.ANNEX.filter(q => q.id === 'dcw1' || q.id === 'dcw2').map(a2 => { const x = A[a2.id]; const stt = x.st === 'done' ? '<span class="ok">built</span>' : x.st === 'building' ? '<span class="dim">ready ' + Sim.fmtDate(x.at) + '</span>' : A[a2.req].st !== 'done' ? '<span class="dim">needs ' + Sim.ANNEX.find(q => q.id === a2.req).name + '</span>' : `<button class="btn" data-dcan="${a2.id}">Build ${usd(a2.cost)}</button>`; return `<tr><td>${esc(a2.name)}<br><span class="dim">${esc(a2.desc)} · ${a2.days} days</span></td><td style="text-align:right">${stt}</td></tr>`; }).join('') + '</table></div>';
      { const U = Sim.util(), D = S.dc || {}; const KN2 = { grid: 'Grid feed', cool: 'Cooling', gen: 'Backup power' };
        h += `<details class="card" id="utilDet" ${CS2.utilOpen ? 'open' : ''}><summary style="cursor:pointer"><b>Utilities</b> <span class="dim">supply ${fmt(D.capKW || 0, 0)} kW · cooling ${fmt(D.coolKW || 0, 0)} kW · PUE ${(D.pue || 1).toFixed(2)} · outages ${U.outages}</span></summary><div class="hint" style="margin:6px 0">Your machines throttle when the hall draws more than the grid, backup and solar supply, or more heat than the cooling removes. Cooling also sets PUE: the extra power it burns on top of the machines.</div>`;
        for (const kind of ['grid', 'cool', 'gen']) h += `<div class="hint" style="margin:6px 0 2px">${KN2[kind]}</div><table class="t" style="font-size:11px">` + Sim.UTIL[kind].map((n, i) => { const out = Sim.relT(n.rel) > S.t, own = U[kind] === i, past = U[kind] > i; const st = own ? '<span class="ok">installed</span>' : past ? '<span class="dim">replaced</span>' : out ? `<span class="dim">out ${n.rel}</span>` : `<button class="btn" data-ub="${kind}|${i}">Buy ${usd(n.cost)}</button>`; return `<tr style="${out ? 'opacity:.5' : ''}"><td><b>${esc(n.name)}</b> <span class="dim">${esc(n.desc)}</span></td><td style="text-align:right;white-space:nowrap">${st}</td></tr>`; }).join('') + '</table>';
        h += '</details>'; }
      { const V = Sim.solar(), T = Sim.SOLAR_TREE, cap = Sim.solarCapKW(), now = Sim.solarNowKW(S.t), bc = Sim.solarBattKWh();
        h += `<details class="card" id="solDet" ${CS2.solOpen ? 'open' : ''}><summary style="cursor:pointer"><b>Solar power</b> <span class="dim">${V.lic ? fmt(now, 0) + ' kW now · ' + V.slots + '/' + Sim.SOLAR_SLOTS + ' arrays · saved ' + usd(V.savedUsd) : 'not licensed'}</span></summary>`;
        if (!V.lic) h += `<div style="font-size:12px" class="dim">A solar field fits on the green lot west of the shed and warehouse wings: 24 array blocks. Needs a permit and grid interconnect, then you buy arrays and upgrades. The tech tree improves as new technology is released.</div><div style="margin-top:6px"><button class="btn go" id="solLic">Buy solar permit ${usd(Sim.SOLAR_LICENSE)}</button></div>`;
        else {
          h += `<div style="font-size:12px;display:flex;flex-wrap:wrap;gap:4px 16px"><span>Now <b>${fmt(now, 0)} kW</b></span><span>Peak <b>${fmt(cap, 0)} kW</b></span><span>Arrays <b>${V.slots}/${Sim.SOLAR_SLOTS}</b></span><span>Battery <b>${bc ? fmt(V.chg, 0) + '/' + fmt(bc, 0) + ' kWh' : 'none'}</b></span><span>Today <b>${fmt(V.todayKwh, 0)} kWh</b></span><span>Saved <b class="ok">${usd(V.savedUsd)}</b></span></div>`;
          h += `<div style="margin:6px 0"><button class="btn go" id="solSlot" ${V.slots >= Sim.SOLAR_SLOTS ? 'disabled' : ''}>Build array ${usd(Sim.solarSlotCost())}</button> <button class="btn" id="solSlot5" ${V.slots >= Sim.SOLAR_SLOTS ? 'disabled' : ''}>Build 5</button> <span class="dim" style="font-size:11px">${fmt(Sim.solarSlotKW(), 0)} kW peak each, about $${fmt(Sim.solarSlotCost() / (Sim.solarSlotKW() * 1000) , 2)}/W installed${Sim.solarItc() < 1 ? ' after the 30% US tax credit (through 2027)' : ''}. Real market: US utility solar about $1.3/W, commercial about $2.1/W (DOE 2026). Prices fall as each panel generation ages. Or walk to an empty plot in the field and press E.</span></div>`;
          const KN = { panel: 'Panels', track: 'Mounting', wire: 'Wiring', opt: 'Optimizers', batt: 'Storage', inv: 'Inverters' };
          for (const kind of ['panel', 'track', 'wire', 'opt', 'batt', 'inv']) {
            h += `<div class="hint" style="margin:6px 0 2px">${KN[kind]}</div><table class="t" style="font-size:11px">` + T[kind].map((n, i) => { const rel = Sim.relT(n.rel), out = rel > S.t, own = V[kind] === i, past = V[kind] > i; const st = own ? '<span class="ok">installed</span>' : past ? '<span class="dim">replaced</span>' : out ? `<span class="dim">out ${n.rel}</span>` : `<button class="btn" data-sb="${kind}|${i}">Buy ${usd(Sim.solarCost(kind, i))}</button>`; return `<tr style="${out ? 'opacity:.5' : ''}"><td><b>${esc(n.name)}</b> <span class="dim">${esc(n.desc)}</span></td><td style="text-align:right;white-space:nowrap">${st}</td></tr>`; }).join('') + '</table>';
          }
        }
        h += '</details>'; }
      h += '<div class="hint">Everything for the data center runs from this terminal. Utilities and solar are here; more business options are coming.</div>';
      body().innerHTML = h;
      body().querySelectorAll('[data-ub]').forEach(b => b.onclick = () => { const [k, i] = b.dataset.ub.split('|'); const r = Sim.utilBuy(k, +i); if (!r.ok) toast(r.err, 'bad'); else toast('Installed', 'ok'); WINS.dcdesk.render(); hud(); });
      { const sl = $('#solLic'); if (sl) sl.onclick = () => { const r = Sim.solarBuy('lic'); if (!r.ok) toast(r.err, 'bad'); else toast('Solar permit bought', 'ok'); WINS.dcdesk.render(); hud(); }; const s1 = $('#solSlot'), s5 = $('#solSlot5'); if (s1) s1.onclick = () => { const r = Sim.solarBuy('slot'); if (!r.ok) toast(r.err, 'bad'); WINS.dcdesk.render(); hud(); }; if (s5) s5.onclick = () => { let n = 0, r; for (let i = 0; i < 5; i++) { r = Sim.solarBuy('slot'); if (!r.ok) break; n++; } if (!n) toast(r.err, 'bad'); WINS.dcdesk.render(); hud(); }; body().querySelectorAll('[data-sb]').forEach(b => b.onclick = () => { const [k, i] = b.dataset.sb.split('|'); const r = Sim.solarBuy(k, +i); if (!r.ok) toast(r.err, 'bad'); else toast('Installed', 'ok'); WINS.dcdesk.render(); hud(); }); }
      const cb = $('#dcCab'); if (cb) cb.onclick = () => { const r = Sim.buildRack(); if (!r.ok) toast(r.err, 'bad'); else toast('Cabinet built', 'ok'); WINS.dcdesk.render(); hud(); };
      body().querySelectorAll('[data-dcan]').forEach(b => b.onclick = () => { const r = Sim.annexOrder(b.dataset.dcan); if (!r.ok) toast(r.err, 'bad'); else toast('Contractor hired', 'ok'); WINS.dcdesk.render(); hud(); });
      body().querySelectorAll('[data-dcr]').forEach(b => b.onclick = () => { const o = ISO.byId('arack' + b.dataset.dcr); if (o) { GAME.ctx = o; openWindow('rackwin'); WINS.rackwin.render(); } });
    }
  };
  WINS.mail = { title: 'Mailbox · deliveries and stash', render() { BM = 'mail'; Sim.setBuyRack(null); benchBody(); } };
  WINS.rackwin = { title: 'Mining rack', render() { BM = 'rack'; RK = (window.GAME && GAME.ctx && GAME.ctx.rackIdx) || 0; Sim.setBuyRack(RK); benchBody(); const t = $('#dockTitle'); if (t) t.textContent = 'Mining rack ' + (RK + 1) + ' · machines and devices'; } };
  function benchBody() {
    {
      const S = S0(); S.packagesAtDoor = 0; { const pc0 = $('#planCard'); if (pc0) PLN.open = pc0.open; const pc1 = $('#pcsCard'); if (pc1) PLN.pcsOpen = pc1.open; const pc3 = $('#mlCard'); if (pc3) PLN.mlOpen = pc3.open; const pc2 = $('#bulkCard'); if (pc2) PLN.bulkOpen = pc2.open; document.querySelectorAll('details[data-uk]').forEach(d => { PLN.uopen[d.dataset.uk] = d.open; }); }
      let h = mk('box') + boxCard(S);
      const invItems = Object.keys(S.inv).filter(k => S.inv[k] > 0);
      h += mk('stash');
      { const outd = invItems.filter(k => Sim.isOutdated(k)); const outV = outd.reduce((t, k) => t + Sim.recycleValue(k) * S.inv[k], 0);
        { const om = Sim.oldMiners(), omV = om.reduce((t, q) => t + q.usd, 0), nS = outd.reduce((t, k) => t + S.inv[k], 0);
          h += `<div class="card"><h3>Recycle center</h3><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><button class="btn go" id="recAll" ${outd.length ? '' : 'disabled'}>Recycle outdated parts · ${nS} · +${usd(outV)}</button><button class="btn go" id="recMiners" ${om.length ? '' : 'disabled'}>Recycle old miners in racks · ${om.length} · +${usd(omV)}</button></div><div class="hint">Parts pay about 25% of their current price, miners 20%. Old miners are 1+ year old with a model 3x faster on sale. Old whole PCs: use "Replace outdated rigs" under Your PCs.</div></div>`; }
        h += '<div class="card"><h3>Stash</h3>' + (invItems.length ? '<div style="font-size:12px">' + invItems.map(k => { const v = Sim.recycleValue(k), od = Sim.isOutdated(k); return `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin:2px 0"><span>${S.inv[k]} x ${esc(Sim.PART[k].name)}${od ? ' <span class="bad" style="font-size:10px">OUTDATED</span>' : ''}</span>${v ? `<span style="white-space:nowrap"><button class="btn" data-rec="${k}" title="Recycle one">Recycle +${usd(v)}</button>${S.inv[k] > 1 ? ` <button class="btn" data-reca="${k}" title="Recycle all ${S.inv[k]}">Recycle all ${S.inv[k]} +${usd(v * S.inv[k])}</button>` : ''}</span>` : ''}</div>`; }).join('') + '</div>' + '' + '<div class="hint">Recycling pays about a quarter of the part\'s current price. Parts count as outdated when much faster models exist (CPU, GPU) or when they are 4+ years old.</div>' : '<span class="dim">Empty. Order parts in the shop. They arrive the next morning.</span>') + '</div>'; }
      h += mk('rig');
      if (S.pc) {
        { const sts = Sim.stats().units || [], stMap = new Map(sts.map(x => [x.key, x])), rows = Sim.unitList().filter(u => u.kind === 'pc').map(u => { const e = Sim.evalSel(u.parts), su = stMap.get(u.key), cr = u.main ? S.rig.crashes : (u.o.crashes || 0), wc = su && su.comps ? su.comps.reduce((a, b) => b.w > a.w ? b : a, su.comps[0]) : null; let why = ''; const wn = wc ? (Sim.COMP_NAME[wc.c] || wc.c) : ''; if (su && su.fail) why = (Sim.COMP_NAME[su.fail] || su.fail) + ' failed: swap it'; else if (su && su.status === 'crashed') why = 'down' + (wc && wc.w >= .4 ? ', ' + wn + ' ' + Math.round(wc.w * 100) + '% worn: swap it' : ': reboot'); else if (cr >= 2 && wc) why = wc.w >= .4 ? wn + ' ' + Math.round(wc.w * 100) + '% worn: swap it' : 'no worn part: add cooling or lower OC'; else if (wc && wc.w >= .6) why = wn + ' ' + Math.round(wc.w * 100) + '% worn: swap soon'; return { u, e, cr, why, score: (su && su.fail ? 100 : 0) + cr * 3 + (wc ? wc.w * 10 : 0) }; }).sort((a, b) => b.cr - a.cr || b.score - a.score), nb = rows.filter(r => r.why).length;
  h += '<details class="card" id="pcsCard" ' + (PLN.pcsOpen ? 'open' : '') + '><summary style="cursor:pointer"><b>Your PCs</b> <span class="dim">' + rows.length + ' PCs</span>' + (nb ? ' <span class="bad">' + nb + ' need attention</span>' : '') + '</summary><div style="font-size:12px;margin-top:6px">' + rows.slice(0, PLN.pcsAll ? rows.length : 30).map(r => { const u = r.u; return `<div style="display:flex;justify-content:space-between;gap:8px;margin:2px 0"><span>${esc(u.name)} · ${esc(Sim.PART[u.parts.cpu].name.replace(/^Intellix /, ''))}${(u.parts.gpus || []).length ? ' · ' + u.parts.gpus.length + 'G' : ''}${r.cr ? ' · ' + r.cr + ' restart' + (r.cr > 1 ? 's' : '') : ''}${r.why ? ' <span class="bad">' + esc(r.why) + '</span>' : ''}${(() => { const od = ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'cooler'].filter(c => u.parts[c] && Sim.isOutdated(u.parts[c])).map(c => c.toUpperCase()).concat((u.parts.gpus || []).some(q => q && Sim.isOutdated(q)) ? ['GPU'] : []); return od.length ? ' <span class="bad" title="Outdated: ' + od.join(', ') + '. Better parts are out, see the upgrade list below." style="font-size:11px">⏳ outdated (' + od.join(', ') + ')</span>' : ''; })()}</span><span class="dim" style="white-space:nowrap">${fmt(r.e.mh, 0)} MH/s</span></div>`; }).join('') + (rows.length > 30 ? `<div style="margin-top:4px"><button class="btn" id="pcsAllBtn">${PLN.pcsAll ? 'Show worst 30 only' : 'Show all ' + rows.length}</button> <span class="dim">${PLN.pcsAll ? '' : 'Worst first. ' + (rows.length - 30) + ' more hidden.'}</span></div>` : '') + '</div>' + (() => { const wp = Sim.wornPlan(.6), od = Sim.outdatedRigs(); const net = od.reduce((a, r) => a + r.net, 0); return '<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn go" id="swapWorn" ' + (wp.n ? '' : 'disabled') + '>Swap all worn parts (60%+): ' + wp.n + (wp.n ? ' · ' + usd(wp.cost) + (wp.spare ? ', ' + wp.spare + ' from spares' : '') : '') + '</button><button class="btn go" id="repOld" ' + (od.length ? '' : 'disabled') + '>Replace ' + od.length + ' outdated rig' + (od.length === 1 ? '' : 's') + (od.length ? ' · ' + usd(net) + ' after recycling' : '') + '</button></div>' + (od.length ? '<div class="hint" style="margin:4px 0 0;text-transform:none;letter-spacing:0">' + od.slice(0, 4).map(r => esc(r.name) + ' (' + fmt(r.mh, 0) + ' MH/s) → ' + esc(r.toName) + ' (' + fmt(r.toMh, 0) + ')').join(' · ') + (od.length > 4 ? ' …' : '') + '. Old parts are recycled; the new build goes in the same rack.</div>' : ''); })() + '<div style="margin-top:8px;display:flex;gap:6px"><button class="btn" id="goConsole">Open miner console</button><button class="btn danger" id="strip" ' + (S.rig.status === 'running' ? 'disabled' : '') + '>Strip main rig</button></div></details>'; }
      }
      h += mk('pre');
      {
        const pbl0 = Sim.prebuiltList(), pbn = pbl0.findIndex(x => !x.avail), pbl = pbl0.filter((x, i) => x.avail || i === pbn); h += '<div class="card"><h3>Prebuilt PCs · arrive fully assembled</h3><div class="hint" style="margin:0 0 4px">Skip the assembly. Parts price plus a 15% and $40 assembly fee. ' + (S.pc ? ' It joins your mining as an extra PC.' : ' It becomes your main rig.') + '</div><table class="t">' + pbl.map(x => `<tr style="${x.avail ? '' : 'opacity:.45'}"><td><b>${esc(x.t.name)}</b><div class="hint" style="margin:0;text-transform:none;letter-spacing:0">${esc(x.t.blurb)} ${x.t.sel.gpus.length ? x.t.sel.gpus.length + ' GPU' + (x.t.sel.gpus.length > 1 ? 's' : '') + '.' : ''}${x.avail ? ' <b>' + fmt(x.mh, 0) + ' MH/s</b>' : ' Coming later (parts not out yet)'}</div></td><td class="price r">${usd(x.price)}</td><td class="r"><button class="btn go" data-pb="${x.t.id}" ${x.avail ? '' : 'disabled'}>Buy</button></td></tr>`).join('') + '</table></div>';
      }
      h += mk('asm');
      {
        h += '<details class="card" id="asmCard" ' + ((PLN.asmOpen == null ? !S.pc : PLN.asmOpen) ? 'open' : '') + '><summary style="cursor:pointer"><b>' + (S.pc ? 'Build your supercomputer (main rig)' : 'Assemble a PC') + '</b> <span class="dim">' + (S.pc ? 'multi-socket boards, ECC RAM, big PSUs, 32 GPUs: unlocks from 2023' : 'drag parts onto the board') + '</span></summary><canvas id="bbCv" width="440" height="400" style="width:100%;display:block;background:#0a0b0c;border:1px solid #000;touch-action:none"></canvas><div id="bbTray" style="display:flex;flex-wrap:wrap;gap:4px;margin-top:8px"></div><div class="hint" style="margin-top:4px">Drop a part on its slot. Click a filled slot to pull the part back out. Place the case and board first.</div><div id="bbInfo" style="margin-top:6px"></div>';
        h += `<div style="margin-top:8px;display:flex;gap:6px"><button class="btn" id="clrBoard">Clear board</button><button class="btn go" id="doBuild">${S.pc ? 'Rebuild main rig' : 'Assemble'}</button></div></details>`;
      }
      h += mk('ws');
      // workshop levels and PC editor
      if (S.pc) {
        const lvl = Sim.shopLvl(), nx = Sim.shopStatus(lvl + 1);
        h += `<div class="card"><h3>Workshop · level ${lvl} of 4${lvl ? ' · ' + esc(Sim.WORKSHOP[lvl - 1].name) : ''}</h3>`;
        if (nx) { h += `<div class="hint" style="margin:0 0 4px">Next: <b>${esc(nx.w.name)}</b> · ${esc(nx.w.unlocks)}</div><div style="font-size:12px">` + nx.tools.map(x => `<div class="${x.ok ? 'ok' : 'dim'}">${x.ok ? '✓' : '○'} Tool: ${esc(x.name)}</div>`).join('') + nx.mats.map(x => `<div class="${x.ok ? 'ok' : 'dim'}">${x.ok ? '✓' : '○'} ${esc(x.name)} ${x.have}/${x.need}</div>`).join('') + `<div class="${nx.cashOk ? 'ok' : 'dim'}">${nx.cashOk ? '✓' : '○'} Cash ${usd(nx.w.cash)}</div></div><div style="margin-top:6px"><button class="btn go" id="wsUp" ${nx.ready ? '' : 'disabled'}>Upgrade workshop</button></div><div class="hint">Tools you keep. Materials and cash are spent. Buy them at Ironwood Hardware, carry them home and unload at the shelves.</div>`; }
        else h += '<div class="hint">Fully upgraded.</div>';
        h += '</div>';
      }
      h += mk('bulk');
      // bulk upgrade: best CPU, GPUs, PSU, RAM and cooler for every PC
      {
        const cur = Sim.bulkPlan(false), full = Sim.bulkPlan(true), partN = k => ({ cpu: 'CPU', gpu: 'GPUs', psu: 'PSU', ram: 'RAM', cooler: 'Cooler' })[k] || k;
        const nm = id => { const m = /^(\d+)x (.+)$/.exec(id); return m ? m[1] + 'x ' + esc((Sim.PART[m[2]] || { name: m[2] }).name) : (Sim.PART[id] ? esc(Sim.PART[id].name) : esc(id)); };
        if (full.plans.length) {
          h += '<details class="card" id="bulkCard" ' + (PLN.bulkOpen ? 'open' : '') + '><summary style="cursor:pointer"><b>Recommended upgrades</b></summary>';
          full.plans.forEach(pl => { h += `<div style="font-size:12px;margin:3px 0;display:flex;justify-content:space-between;gap:8px"><span>${esc(pl.name)}: ${pl.ch.map(c => partN(c.part)).join(', ')}</span><span class="ok">${fmt(pl.before, 0)} → ${fmt(pl.after, 0)} MH/s</span></div>`; });
          const nbuy = Object.keys(full.buy).length;
          h += `<div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn go" id="bulkNow" ${cur.plans.length ? '' : 'disabled'}>Upgrade all now (${cur.plans.reduce((a, p) => a + p.ch.length, 0)})</button><button class="btn" id="bulkBuy" ${nbuy ? '' : 'disabled'}>Order missing · ${usd(full.cost)}</button><button class="btn go" id="upAllNow">Buy and install everything now · ${usd(Math.round(full.cost * 1.12))}</button></div></details>`;
        } else h += '<div class="card"><h3>Recommended upgrades</h3><div class="dim">None right now. Every PC has the best it can take.</div></div>';
      }
      h += mk('plan');
      // main rig upgrade list: every part that could go in, with the benefits and the cost
      if (S.pc) {
        const ML = Sim.mainUpgradeList(), sg2 = (v, d) => (v >= 0 ? '+' : '-') + fmt(Math.abs(v), d == null ? 0 : d), catN = { cpu: 'CPU', gpu: 'GPU', ram: 'RAM', psu: 'PSU', cooler: 'Cooler', case: 'Case', hdd: 'Drive', os: 'OS' };
        h += `<details class="card" id="mlCard" ${PLN.mlOpen ? 'open' : ''}><summary style="cursor:pointer"><b>Main rig upgrade list</b> <span class="dim">${ML.rows.length} available · crash risk now ${fmt(ML.cur.risk, 2)}/day · chip ${fmt(ML.cur.T, 0)} °C</span></summary>`;
        if (!ML.rows.length) h += '<div class="dim">Nothing better is on sale for this rig. New parts show up here as they release.</div>';
        else { h += '<table class="t" style="font-size:11px"><tr><th>Part</th><th>Hash</th><th>Temp</th><th>Power</th><th>Crash/day</th><th>Cost</th><th></th></tr>';
          ML.rows.slice(0, 40).forEach(r => { h += `<tr><td><b>${catN[r.cat]}</b> ${esc(r.name)}</td><td class="${r.dMH > 0 ? 'ok' : ''}">${sg2(r.dMH, 1)}</td><td class="${r.dT < 0 ? 'ok' : r.dT > 0.5 ? 'bad' : ''}">${sg2(r.dT, 1)}°</td><td class="${r.dW < 0 ? 'ok' : ''}">${sg2(r.dW, 0)} W</td><td class="${r.dRisk < 0 ? 'ok' : r.dRisk > 0.005 ? 'bad' : ''}">${sg2(r.dRisk, 2)}</td><td>${r.inStash ? 'in stash' : usd(r.cost)}${r.credit ? ' <span class="dim">(−' + usd(r.credit) + ')</span>' : ''}</td><td>${r.inStash ? `<button class="btn go" data-mu="${r.cat}:${r.id}:i">Install</button>` : `<button class="btn" data-mu="${r.cat}:${r.id}:o">Order</button>`}</td></tr>`; });
          h += '</table>'; }
        h += '</details>';
      }
      // upgrade planner: one part across every PC, with the cost-benefit
      {
        const cat = PLN.cat, rows = Sim.upgradeStudy(cat).slice(0, 8), sg = (v, d) => (v >= 0 ? '+' : '-') + fmt(Math.abs(v), d == null ? 0 : d);
        h += '<details class="card" id="planCard" ' + (PLN.open ? 'open' : '') + '><summary style="cursor:pointer"><b>Compare one part across every PC</b></summary><div style="display:flex;gap:6px;margin:6px 0">' + [['cpu', 'CPU'], ['gpu', 'GPU'], ['psu', 'Power supply'], ['cooler', 'Cooler'], ['ram', 'RAM'], ['case', 'Case']].map(x => `<button class="btn ${cat === x[0] ? 'on' : ''}" data-pc="${x[0]}">${x[1]}</button>`).join('') + '</div>';
        if (!rows.length) h += '<div class="dim">No compatible model on sale for your PCs.</div>';
        else {
          rows.forEach(r => { const col = r.verdict === 'great' || r.verdict === 'ok' || r.verdict === 'cool' ? 'ok' : r.verdict === 'slow' ? 'dim' : 'bad', lab = r.verdict === 'cool' ? 'Runs cooler, saves power (no extra hash)' : r.verdict === 'great' || r.verdict === 'ok' ? 'Worth it' : r.verdict === 'slow' ? 'Slow payback' : 'Not worth it';
            h += `<div style="font-size:12px;margin:5px 0;padding:5px;background:rgba(255,255,255,.04)"><div style="display:flex;justify-content:space-between;gap:6px"><b>${esc(r.name)}</b><span class="${col}"><b>${lab}</b></span></div>`
              + `<div class="dim">${r.n} PC${r.n > 1 ? 's' : ''}${r.limited ? ' (power limits ' + r.limited + ')' : ''} · ${r.have} in stash, ${r.buy} to buy</div>`
              + `<div>Cost ${usd(r.cost)}${r.credit ? ' − recycle ' + usd(r.credit) : ''} = <b>${usd(Math.max(0, r.cost - r.credit))}</b> · Hash <b>${sg(r.dMH)} MH/s</b> · Power <b>${sg(r.dW)} W</b> · Temp <b>${sg(r.dT, 1)} °C</b></div>`
              + `<div>Revenue ${sg(r.dRev, 2)}/day · electricity ${sg(-r.dEl, 2)}/day · <b>profit ${sg(r.dNet, 2)}/day</b> · payback <b>${isFinite(r.payback) ? (r.payback < 1 ? 'instant' : fmt(r.payback, 0) + ' days') : 'never'}</b></div>`
              + `<div style="margin-top:4px">${r.buy > 0 ? `<button class="btn go" data-plo="${cat}:${r.id}">Order ${r.buy} · ${usd(r.cost)}</button>` : `<button class="btn go" data-pla="${cat}:${r.id}">Upgrade all ${r.n} PC${r.n > 1 ? 's' : ''} now</button>`}</div></div>`; });
        }
        h += '</details>';
      }
      h += mk('gpu');
      // graphics card upgrades per slot, per PC
      {
        const PT = Sim.PART, gp = id => PT[id], stashG = Object.keys(S.inv).filter(k => S.inv[k] > 0 && PT[k] && PT[k].cat === 'gpu');
        const forSale = Sim.PARTS.filter(q => q.cat === 'gpu' && q.rel <= S.t && !q.hide);
        const unitsG = Sim.unitList().filter(u => u.kind === 'pc');
        if (unitsG.length) {
          h += '<details class="card" id="gpuCard"' + (PLN.gopen ? ' open' : '') + '><summary style="cursor:pointer"><b>Graphics card slots</b></summary>';
          unitsG.forEach(u => {
            const pr = u.parts, mb = PT[pr.mobo], cs = PT[pr.case], N = Math.min(mb.pcie || 0, cs.gpuMax || 0), cur = (pr.gpus || []).slice();
            const fits = id => { const g2 = cur.slice(); return Sim.checkBuild(Object.assign({}, pr, { gpus: g2.concat([id]).slice(0, Math.max(1, g2.length)) })).ok; };
            const best = forSale.filter(q => q.mh > 0).sort((a, b) => b.mh - a.mh).find(q => q.price <= Math.max(S.cash, 0) * 1.0 + 1e9 && Sim.checkBuild(Object.assign({}, pr, { gpus: Array(Math.max(1, cur.length)).fill(q.id) })).ok) || null;
            let rows = '', weak = 0;
            for (let i = 0; i < N; i++) {
              const id = cur[i], g = id ? gp(id) : null, up = best && (!g || best.mh > g.mh * 1.1) && (!g || best.id !== id); if (up) weak++;
              const opts = stashG.filter(k => k !== id).map(k => `<option value="${k}">${esc(gp(k).name)} · ${gp(k).mh} MH/s (stash ${S.inv[k]})</option>`).join('');
              rows += `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;margin:4px 0;padding:4px;background:rgba(255,255,255,.04)"><b style="min-width:54px">Slot ${i + 1}</b><span style="flex:1;min-width:150px">${g ? esc(g.name) + ' · ' + g.mh + ' MH/s · ' + g.w + ' W' : '<span class="dim">empty</span>'}</span>`
                + (opts ? `<select data-gsel="${u.key}:${i}">${opts}</select><button class="btn" data-ginst="${u.key}:${i}">Install</button>` : '')
                + (g ? `<button class="btn" data-grm="${u.key}:${i}">Remove</button>` : '')
                + (up ? `<button class="btn go" data-gord="${best.id}">Order ${esc(best.name)} · ${usd(best.price)}</button>` : '') + '</div>';
            }
            h += `<div style="margin:8px 0 4px"><b>${esc(u.name)}</b> · ${cur.length}/${N} slots${N === 0 ? ' · this board or case has no GPU slot' : ''}</div>` + rows;
            if (N > 0) h += `<div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-gauto="${u.key}">Auto: best cards from stash</button>${best && weak ? `<button class="btn go" data-gall="${u.key}:${best.id}:${weak}">Order ${weak} x ${esc(best.name)} (${usd(best.price * weak)}) for weaker/empty slots</button>` : ''}</div>`;
          });
          h += '</details>';
        }
      }
      h += mk('rack');
      // racks + extra computers
      if (S.pc) {
        const miss = Sim.rackMissing();
        h += `<div class="card"><h3>Racks · ${Sim.rackUsed()}/${Sim.rackCap()} slots used</h3><div class="bar"><i style="width:${Math.min(100, Sim.rackUsed() / Sim.rackCap() * 100)}%"></i></div><div class="hint" style="margin-top:6px">You have ${S.racks} rack${S.racks > 1 ? 's' : ''}. A rack needs 3 tools and 4 materials (hardware store or laptop Supplies tab). The garage holds 2; more racks need a wing (laptop Farm tab).</div><div style="margin-top:6px"><button class="btn go" id="buildRack" ${miss.length ? 'disabled' : ''}>Assemble a rack</button> ${miss.length ? '<span class="dim" style="font-size:11px">Missing: ' + esc(miss.join(', ')) + '</span>' : ''}</div></div>`;
        h += mk('rackx');
        const srvInv = Sim.PARTS.filter(p => p.cat === 'server' && (S.inv[p.id] || 0) > 0);
        if (srvInv.length) h += '<div class="card"><h3>Servers in stash</h3>' + srvInv.map(p => `<div style="display:flex;justify-content:space-between;font-size:12px;margin:3px 0"><span>${S.inv[p.id]} x ${esc(p.name)}</span><span><button class="btn" data-srv="${p.id}">Rack 1</button> <button class="btn" data-srvn="${p.id}" data-n="10">x10</button> <button class="btn" data-srvn="${p.id}" data-n="9999">All</button></span></div>`).join('') + '</div>';
        if (BM === 'rack') { const us = Sim.unitList().filter(u => (u.main ? 0 : u.o.rack) === RK); h += rackTopCards(S) + '<div class="card"><h3>Rack ' + (RK + 1) + ' · ' + Sim.rackCount(RK) + '/' + Sim.rackSlots(RK) + ' machines</h3>' + (us.length ? '' : '<div class="dim">Empty. Buy a PC above or rack a server from your stash.</div>') + '</div>' + us.map(u => u.kind === 'srv' ? `<div class="card" style="padding:6px 8px;font-size:12px"><b>${esc(u.name)}</b> · ${u.st.on ? u.st.status : 'off'}<span style="float:right"><button class="btn ${u.st.on ? 'on' : ''}" data-xon="${S.extras.indexOf(u.o)}">${u.st.on ? 'ON' : 'OFF'}</button> <button class="btn" data-xrm="${S.extras.indexOf(u.o)}">Remove</button></span></div>` : rackPcCard(u, S)).join(''); }
      }
      h += mk('dev');
      // devices
      const miners = Sim.PARTS.filter(p => p.cat === 'miner');
      const have = miners.filter(m => (S.inv[m.id] || 0) > 0);
      if (have.length || S.devices.length) {
        h += '<div class="card"><h3>Bench miners (need the PC running the client)</h3>';
        have.forEach(m => h += `<div style="display:flex;justify-content:space-between;font-size:12px;margin:3px 0"><span>${S.inv[m.id]} x ${esc(m.name)}</span><button class="btn" data-place="${m.id}">Place on bench</button></div>`);
        S.devices.forEach((d, i) => { if (BM === 'rack' && d.rack !== RK) return; h += `<div style="display:flex;justify-content:space-between;font-size:12px;margin:3px 0"><span>${esc(Sim.PART[d.id].name)}</span><span><button class="btn ${d.on ? 'on' : ''}" data-dev="${i}">${d.on ? 'ON' : 'OFF'}</button> <button class="btn" data-rm="${i}">Remove</button></span></div>`; });
        h += '</div>';
      }
      { const parts = {}; h.split('\u0001').forEach(seg => { const k = seg.indexOf('\u0002'); if (k >= 0) parts[seg.slice(0, k)] = seg.slice(k + 1); }); h = BM_SECS[BM].map(n => parts[n] || '').join(''); }
      body().innerHTML = h;
      const b = body();
      bindBoard(); bindUnbox();
      { const wu = $('#wsUp'); if (wu) wu.onclick = () => { const r = Sim.upgradeShop(); if (!r.ok) toast(r.err, 'bad'); else { tone([440, 660, 880], .1, 'triangle'); toast('Workshop upgraded', 'ok'); } benchRefresh(); hud(); }; }
      const cb = $('#clrBoard'); if (cb) cb.onclick = () => { for (const k in wb) wb[k] = k === 'gpus' ? [] : ''; benchRefresh(); };
            const db = $('#doBuild'); if (db) db.disabled = !boardCheck().ok; if (db) db.onclick = () => { const extra = !!S.pc; const r = extra ? Sim.modifyUnit('main', boardSel()) : Sim.buildPC(boardSel()); if (!r.ok) toast(r.err, 'bad'); else { for (const k in wb) wb[k] = k === 'gpus' ? [] : ''; tone([440, 660, 880], .1, 'triangle'); toast(extra ? 'Main rig rebuilt. Old parts went back to your stash.' : 'PC assembled. Walk to the mining rig to power it on.', 'ok'); } benchRefresh(); hud(); };
      const gc = $('#goConsole'); if (gc) gc.onclick = () => { openWin = null; openWindow('console'); };
      const sp = $('#strip'); if (sp) sp.onclick = () => { Sim.disassemble(); benchRefresh(); };
      { const bn = $('#bulkNow'); if (bn) bn.onclick = () => { const r = Sim.bulkApply(); if (!r.ok) toast(r.errs[0] || 'Nothing to upgrade from the stash', 'bad'); else { tone([440, 660, 880], .1, 'triangle'); toast(r.n + ' parts upgraded' + (r.errs.length ? ' (' + r.errs.length + ' PCs skipped)' : ''), 'ok'); } benchRefresh(); hud(); }; const bb = $('#bulkBuy'); if (bb) bb.onclick = () => { const r = Sim.bulkOrder(); if (!r.ok) toast(r.err, 'bad'); else toast('Ordered for ' + usd(r.cost) + '. Arrives tomorrow morning.', 'ok'); benchRefresh(); hud(); }; }
      b.querySelectorAll('[data-reca]').forEach(x => x.onclick = () => { const r = Sim.recycle(x.dataset.reca, S0().inv[x.dataset.reca]); if (r.ok) toast('Recycled for ' + usd(r.usd), 'ok'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-rec]').forEach(x => x.onclick = () => { const r = Sim.recycle(x.dataset.rec, 1); if (r.ok) toast('Recycled for ' + usd(r.usd), 'ok'); benchRefresh(); hud(); });
      { const ua = $('#upAllNow'); if (ua) ua.onclick = () => { const r = Sim.upgradeAllNow(); if (!r.ok) toast(r.err || (r.errs && r.errs[0]) || 'Nothing upgraded', 'bad'); else { tone([440, 660, 880], .1, 'triangle'); toast(r.n + ' parts upgraded' + (r.cost ? ' for ' + usd(r.cost) : ''), 'ok'); } benchRefresh(); hud(); }; }
      { const sw = $('#swapWorn'); if (sw) sw.onclick = () => { const r = Sim.replaceWorn(.6); toast(r.n ? 'Swapped ' + r.n + ' part' + (r.n > 1 ? 's' : '') + ' for ' + usd(r.cost) + (r.skipped ? ' (' + r.skipped + ' skipped, not enough cash)' : '') : 'Nothing worn enough', r.n ? 'ok' : 'bad'); if (r.n) tone([440, 660, 880], .1, 'triangle'); benchRefresh(); hud(); }; const ro = $('#repOld'); if (ro) ro.onclick = () => { const r = Sim.replaceOutdatedRigs(); toast(r.ok ? 'Replaced ' + r.n + ' outdated rig' + (r.n > 1 ? 's' : '') + (r.skipped ? ' (' + r.skipped + ' skipped, not enough cash)' : '') : 'Could not replace any (cash?)', r.ok ? 'ok' : 'bad'); if (r.ok) tone([440, 660, 880], .1, 'triangle'); benchRefresh(); hud(); }; }
      { const pa = $('#pcsAllBtn'); if (pa) pa.onclick = () => { PLN.pcsAll = !PLN.pcsAll; PLN.pcsOpen = true; benchRefresh(); }; }
      { const rm = $('#recMiners'); if (rm) rm.onclick = () => { const r = Sim.recycleOldMiners(); toast(r.ok ? 'Recycled ' + r.n + ' old miners for ' + usd(r.usd) : 'No old miners', r.ok ? 'ok' : ''); benchRefresh(); hud(); }; }
      { const ra = $('#recAll'); if (ra) ra.onclick = () => { const r = Sim.recycleOutdated(); toast(r.ok ? 'Recycled ' + r.n + ' parts for ' + usd(r.usd) : 'Nothing outdated', r.ok ? 'ok' : ''); benchRefresh(); hud(); }; }
      b.querySelectorAll('[data-pc]').forEach(x => x.onclick = () => { PLN.cat = x.dataset.pc; benchRefresh(); });
      b.querySelectorAll('[data-plo]').forEach(x => x.onclick = () => { const [c, id] = x.dataset.plo.split(':'); const r = Sim.upgradeOrder(c, id); if (!r.ok) toast(r.err, 'bad'); else toast('Ordered ' + r.n + ' for ' + usd(r.cost) + '. Arrives tomorrow morning.', 'ok'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-pla]').forEach(x => x.onclick = () => { const [c, id] = x.dataset.pla.split(':'); const r = Sim.upgradeApply(c, id); if (!r.ok) toast(r.errs[0] || 'Nothing upgraded', 'bad'); else { tone([440, 660, 880], .1, 'triangle'); toast(r.n + ' PC' + (r.n > 1 ? 's' : '') + ' upgraded', 'ok'); } benchRefresh(); hud(); });
      b.querySelectorAll('[data-swgo]').forEach(x => x.onclick = () => { const [k, c] = x.dataset.swgo.split(':'), u = Sim.unitList().find(q => q.key === k), sel = b.querySelector(`[data-swsel="${k}:${c}"]`); if (!u || !sel) return; const r = Sim.modifyUnit(k, Object.assign({}, u.parts, { [c]: sel.value })); if (!r.ok) toast(r.err, 'bad'); else { tone([520, 780], .1, 'triangle'); toast('Installed', 'ok'); } benchRefresh(); hud(); });
      b.querySelectorAll('[data-fix]').forEach(x => x.onclick = () => { const [k, c] = x.dataset.fix.split('|'); const r = Sim.replaceComp(k, c); if (!r.ok) toast(r.err, 'bad'); else { tone([520, 780], .08, 'triangle'); toast(r.spare ? 'Swapped from your spares' : 'Replaced for ' + usd(r.cost), 'ok'); } benchRefresh(); hud(); });
      { const o = $('#rkOC'); if (o) { o.oninput = () => { Sim.setRackOC(RK, +o.value / 100); $('#rkOCv').textContent = '+' + o.value + '%'; }; $('#rkTune').onclick = () => { const r = Sim.rackAutoTune(RK); if (!r.ok) toast(r.err, 'bad'); else { toast('Rack overclock set to +' + Math.round(r.oc * 100) + '%', 'ok'); } benchRefresh(); }; $('#rkSwap').onclick = () => { const r = Sim.replaceWornRack(RK, .6); toast(r.n ? 'Swapped ' + r.n + ' part' + (r.n > 1 ? 's' : '') + ' for ' + usd(r.cost) : 'Nothing worn enough in this rack', r.n ? 'ok' : 'bad'); benchRefresh(); hud(); }; } }
      b.querySelectorAll('[data-rhb]').forEach(x => x.onclick = () => { const r = Sim.rackHeadBuy(RK, +x.dataset.rhb); if (!r.ok) toast(r.err, 'bad'); else tone([440, 660, 880], .1, 'triangle'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-rhall]').forEach(x => x.onclick = () => { const r = Sim.rackHeadBuyAll(+x.dataset.rhall); if (!r.ok) toast(r.err || 'Nothing to fit', 'bad'); else toast('Fitted to ' + r.n + ' racks' + (r.err ? ' (stopped: ' + r.err + ')' : ''), 'ok'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-rcb]').forEach(x => x.onclick = () => { const r = Sim.rackCoolBuy(RK, +x.dataset.rcb); if (!r.ok) toast(r.err, 'bad'); else tone([440, 660, 880], .1, 'triangle'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-rcall]').forEach(x => x.onclick = () => { const r = Sim.rackCoolBuyAll(+x.dataset.rcall); if (!r.ok) toast(r.err || 'Nothing to fit', 'bad'); else toast('Fitted to ' + r.n + ' racks' + (r.err ? ' (stopped: ' + r.err + ')' : ''), 'ok'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-mu]').forEach(x => x.onclick = () => { const [c, id, a] = x.dataset.mu.split(':'); const r = a === 'o' ? Sim.mainUpgradeOrder(c, id) : Sim.mainUpgradeApply(c, id); if (!r.ok) toast(r.err || (r.errs && r.errs[0]) || 'Failed', 'bad'); else { tone([440, 660, 880], .1, 'triangle'); toast(a === 'o' ? 'Ordered. Arrives tomorrow morning.' : 'Installed in the main rig', 'ok'); } benchRefresh(); hud(); });
      { const ru = $('#rkUp'); if (ru) ru.onclick = () => { const r = Sim.upgradeRack(RK, ru.dataset.rkup); if (!r.ok) toast(r.err, 'bad'); else { tone([440, 660, 880], .1, 'triangle'); toast('Rack upgraded', 'ok'); } benchRefresh(); hud(); }; }
      b.querySelectorAll('[data-ginst]').forEach(x => x.onclick = () => { const [k, i] = x.dataset.ginst.split(':'), u = Sim.unitList().find(q => q.key === k), sel = b.querySelector(`[data-gsel="${k}:${i}"]`); if (!u || !sel) return; const g = (u.parts.gpus || []).slice(); g[+i] = sel.value; const r = Sim.modifyUnit(k, Object.assign({}, u.parts, { gpus: g.filter(Boolean) })); if (!r.ok) toast(r.err, 'bad'); else { tone([520, 780], .1, 'triangle'); toast('Card installed', 'ok'); } benchRefresh(); hud(); });
      b.querySelectorAll('[data-grm]').forEach(x => x.onclick = () => { const [k, i] = x.dataset.grm.split(':'), u = Sim.unitList().find(q => q.key === k); if (!u) return; const g = (u.parts.gpus || []).slice(); g.splice(+i, 1); const r = Sim.modifyUnit(k, Object.assign({}, u.parts, { gpus: g })); if (!r.ok) toast(r.err, 'bad'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-gord]').forEach(x => x.onclick = () => { const r = Sim.order({ [x.dataset.gord]: 1 }); if (!r.ok) toast(r.err, 'bad'); else toast('Ordered. Arrives tomorrow morning.', 'ok'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-gall]').forEach(x => x.onclick = () => { const [k, id, n] = x.dataset.gall.split(':'); const r = Sim.order({ [id]: +n }); if (!r.ok) toast(r.err, 'bad'); else toast('Ordered ' + n + '. Arrives tomorrow morning.', 'ok'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-gauto]').forEach(x => x.onclick = () => { const k = x.dataset.gauto, u = Sim.unitList().find(q => q.key === k); if (!u) return; const pr = u.parts, N = Math.min(Sim.PART[pr.mobo].pcie, Sim.PART[pr.case].gpuMax); const pool = (pr.gpus || []).slice(); for (const id in S.inv) if (S.inv[id] > 0 && Sim.PART[id] && Sim.PART[id].cat === 'gpu') for (let j = 0; j < S.inv[id]; j++) pool.push(id); pool.sort((a, c) => Sim.PART[c].mh - Sim.PART[a].mh); let take = pool.slice(0, N); while (take.length) { const r = Sim.checkBuild(Object.assign({}, pr, { gpus: take })); if (r.ok) break; take.pop(); } const r = Sim.modifyUnit(k, Object.assign({}, pr, { gpus: take })); if (!r.ok) toast(r.err === 'Nothing changed' ? 'Already the best cards you own' : r.err, r.err === 'Nothing changed' ? '' : 'bad'); else toast('Best cards installed', 'ok'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-place]').forEach(x => x.onclick = () => { const r = Sim.placeDevice(x.dataset.place); if (r && !r.ok) toast(r.err, 'bad'); benchRefresh(); });
      const br = $('#buildRack'); if (br) br.onclick = () => { const r = Sim.buildRack(); if (!r.ok) toast(r.err, 'bad'); else { toast('New rack built', 'ok'); tone([440, 660, 880], .1, 'triangle'); } benchRefresh(); hud(); };
      b.querySelectorAll('[data-srvn]').forEach(x => x.onclick = () => { const r = Sim.installServer(x.dataset.srvn, +x.dataset.n); if (!r.ok) toast(r.err, 'bad'); else { toast('Racked ' + r.n + ' servers', 'good'); tone([520, 780], .1, 'triangle'); } benchRefresh(); hud(); });
      b.querySelectorAll('[data-srv]').forEach(x => x.onclick = () => { const r = Sim.installServer(x.dataset.srv); if (!r.ok) toast(r.err, 'bad'); else tone([520, 780], .1, 'triangle'); benchRefresh(); hud(); });
      b.querySelectorAll('[data-pb]').forEach(x => x.onclick = () => { const r = Sim.buyPrebuilt(x.dataset.pb); if (!r.ok) toast(r.err, 'bad'); else { toast('Prebuilt installed for ' + usd(r.price) + '. Open the miner console to power it on.', 'ok'); tone([440, 660, 880], .07, 'triangle'); } benchRefresh(); hud(); });
      b.querySelectorAll('[data-xrb]').forEach(x => x.onclick = () => { Sim.rebootExtra(+x.dataset.xrb); benchRefresh(); });
      b.querySelectorAll('[data-xon]').forEach(x => x.onclick = () => { Sim.toggleExtra(+x.dataset.xon); benchRefresh(); });
      b.querySelectorAll('[data-xrm]').forEach(x => x.onclick = () => { Sim.removeExtra(+x.dataset.xrm); benchRefresh(); });
      b.querySelectorAll('[data-dev]').forEach(x => x.onclick = () => { const d = S.devices[+x.dataset.dev]; d.on = !d.on; benchRefresh(); });
      b.querySelectorAll('[data-rm]').forEach(x => x.onclick = () => { Sim.removeDevice(+x.dataset.rm); benchRefresh(); });
    }
  }


  // ---------- BOARD VIEW (drag and drop build) ----------
  const BB = { drag: null, hover: null, flash: null };
  const CATCOL = { case: '#8b939b', mobo: '#43d17a', cpu: '#52d1ff', cooler: '#52d1ff', ram: '#b58cff', hdd: '#c9a066', psu: '#ffcc00', os: '#ff8a5b', gpu: '#ff4d3d' };
  function bbMobo() { return wb.mobo ? Sim.PART[wb.mobo] : null; }
  function bbZones() {
    const mb = bbMobo(), cs = wb.case ? Sim.PART[wb.case] : null; const n = Math.max(1, Math.min(mb ? mb.pcie : 3, cs ? cs.gpuMax : 3));
    const z = [{ cat: 'mobo', x: 24, y: 24, w: 270, h: 216, label: 'MOTHERBOARD (ATX)' }, { cat: 'cpu', x: 66, y: 52, w: 50, h: 50, label: 'CPU' }, { cat: 'cooler', x: 126, y: 52, w: 60, h: 50, label: 'COOLER' }, { cat: 'ram', x: 204, y: 44, w: 76, h: 100, label: 'RAM' }];
    for (let i = 0; i < n; i++) z.push({ cat: 'gpu', i, x: 36, y: 126 + i * 28, w: 150, h: 22, label: 'PCIe x16 #' + (i + 1) });
    z.push({ cat: 'psu', x: 308, y: 24, w: 108, h: 84, label: 'POWER SUPPLY' }, { cat: 'hdd', x: 308, y: 118, w: 108, h: 56, label: 'STORAGE' }, { cat: 'os', x: 308, y: 184, w: 108, h: 56, label: 'OS DISC' });
    return z;
  }
  function zoneVal(z) { return z.cat === 'gpu' ? wb.gpus[z.i] || '' : wb[z.cat]; }
  function zoneSet(z, v) { if (z.cat === 'gpu') { wb.gpus[z.i] = v; } else wb[z.cat] = v; }
  function bbUsed(id) { let n = 0; for (const k of ['case', 'mobo', 'cpu', 'cooler', 'ram', 'hdd', 'psu', 'os']) if (wb[k] === id) n++; wb.gpus.forEach(g => { if (g === id) n++; }); return n; }
  function boardSel() { const mb = bbMobo(), cs = wb.case ? Sim.PART[wb.case] : null; const n = Math.max(0, Math.min(mb ? mb.pcie : 0, cs ? cs.gpuMax : 0)); return Object.assign({}, wb, { gpus: wb.gpus.slice(0, n).filter(Boolean) }); }
  function boardCheck() { return Sim.checkBuild(boardSel()); }
  function drawBoard() {
    const c = $('#bbCv'); if (!c) return; const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, c.width, c.height);
    // case frame
    const cs = wb.case ? Sim.PART[wb.case] : null; g.lineWidth = 3; g.strokeStyle = cs ? '#8b939b' : '#444'; g.setLineDash(cs ? [] : [6, 5]); g.strokeRect(10, 10, 420, 380); g.setLineDash([]);
    g.font = '10px Consolas,monospace'; g.fillStyle = cs ? '#8b939b' : '#555'; g.textAlign = 'left'; g.fillText(cs ? 'CASE: ' + cs.name.toUpperCase() + ' · airflow ' + cs.cool : 'CASE: drop a case anywhere on the frame', 18, 380);
    const zones = bbZones();
    // grid
    g.strokeStyle = 'rgba(255,255,255,.035)'; g.lineWidth = 1; for (let x = 10; x < 430; x += 20) { g.beginPath(); g.moveTo(x, 10); g.lineTo(x, 390); g.stroke(); } for (let y = 10; y < 390; y += 20) { g.beginPath(); g.moveTo(10, y); g.lineTo(430, y); g.stroke(); }
    zones.forEach(z => {
      const v = zoneVal(z); const part = v ? Sim.PART[v] : null; const col = CATCOL[z.cat]; const hot = BB.drag && BB.drag.cat === z.cat && BB.hover === z;
      const mbOk = z.cat === 'mobo' || z.cat === 'psu' || z.cat === 'hdd' || z.cat === 'os' || wb.mobo;
      g.globalAlpha = mbOk ? 1 : 0.4; g.save(); g.beginPath(); g.rect(z.x, z.y, z.w + (z.cat === 'gpu' ? 60 : 0), z.h); g.clip();
      if (z.cat === 'mobo') { g.fillStyle = part ? '#12301f' : 'rgba(67,209,122,.06)'; g.fillRect(z.x, z.y, z.w, z.h); }
      else if (part) { g.fillStyle = col + '33'; g.fillRect(z.x, z.y, z.w, z.h); }
      else { g.fillStyle = 'rgba(255,255,255,.02)'; g.fillRect(z.x, z.y, z.w, z.h); }
      g.setLineDash(part ? [] : [4, 3]); g.lineWidth = hot ? 3 : 1.5; g.strokeStyle = hot ? '#fff' : (BB.drag && BB.drag.cat === z.cat ? col : part ? col : col + '88'); g.strokeRect(z.x, z.y, z.w, z.h); g.setLineDash([]);
      g.textAlign = 'left'; g.font = '9px Consolas,monospace'; g.fillStyle = col; if (z.cat !== 'mobo' || !part) g.fillText(z.label, z.x + 4, z.y + 11);
      if (part) { g.fillStyle = '#e8ecf0'; g.font = '10px Consolas,monospace'; const nm = part.name.replace(/\(.*\)/, '').slice(0, z.w > 100 ? 18 : 10); if (z.cat === 'mobo') { g.fillStyle = col; g.fillText(part.name.slice(0, 32), z.x + 6, z.y + z.h - 8); g.fillText(part.socket + ' · ' + part.ram + ' · ' + part.pcie + ' PCIe', z.x + 6, z.y + z.h - 20); } else g.fillText(nm, z.x + 4, z.y + z.h - 6); }
      if (part && z.cat === 'cpu') { g.fillStyle = '#c9ced4'; g.fillRect(z.x + 8, z.y + 12, 34, 28); g.fillStyle = '#000'; g.font = '8px monospace'; g.fillText(part.socket, z.x + 9, z.y + 29); }
      if (part && z.cat === 'ram') { for (let i = 0; i < (part.gb >= 6 ? 3 : 2); i++) { g.fillStyle = '#b58cff'; g.fillRect(z.x + 8 + i * 14, z.y + 16, 8, 70); } }
      if (part && z.cat === 'gpu') { g.fillStyle = '#2b1a1a'; g.fillRect(z.x, z.y, z.w + 60, z.h); g.strokeStyle = col; g.strokeRect(z.x, z.y, z.w + 60, z.h); g.fillStyle = '#ffd9d3'; g.fillText(part.name.replace('Radion ', ''), z.x + 6, z.y + 14); }
      g.restore(); g.globalAlpha = 1;
      if (BB.flash && BB.flash.z === z && performance.now() - BB.flash.t < 700) { g.fillStyle = 'rgba(255,77,61,.35)'; g.fillRect(z.x, z.y, z.w, z.h); }
    });
    if (BB.flash && performance.now() - BB.flash.t < 700) requestAnimationFrame(drawBoard);
  }
  function renderTray() {
    const S = S0(); const tr = $('#bbTray'); if (!tr) return; const items = Sim.PARTS.filter(p => (S.inv[p.id] || 0) - bbUsed(p.id) > 0 && p.cat !== 'miner');
    tr.innerHTML = items.length ? items.map(p => `<div class="chip" data-id="${p.id}" style="border-left:4px solid ${CATCOL[p.cat]}">${esc(p.name.replace(/\(.*\)/, ''))} <b>x${S.inv[p.id] - bbUsed(p.id)}</b></div>`).join('') : '<span class="dim" style="font-size:12px">Tray empty. Everything in your stash is on the board, or you have not ordered parts yet.</span>';
    tr.querySelectorAll('.chip').forEach(ch => ch.onpointerdown = e => startDrag(e, ch.dataset.id));
  }
  function renderBoardInfo() {
    const chk = boardCheck(); const psu = wb.psu ? Sim.PART[wb.psu] : null; const el = $('#bbInfo'); if (!el) return;
    el.innerHTML = `<div class="grid3"><div class="kv"><small>Peak DC load</small><b>${Math.round(chk.dc.peak)} W</b></div><div class="kv"><small>PSU</small><b class="${psu && chk.dc.peak > psu.watts ? 'r' : ''}">${psu ? psu.watts + ' W' : '—'}</b></div><div class="kv"><small>Wall draw @ load</small><b>${psu ? Math.round(chk.dc.dc / psu.eff) : '—'} W</b></div></div><div style="margin-top:6px">` + (chk.errs.length ? chk.errs.map(e => `<div class="err">✖ ${esc(e)}</div>`).join('') : '<div class="ok">✔ Compatible, ready to assemble</div>') + chk.warn.map(e => `<div class="wr">⚠ ${esc(e)}</div>`).join('') + '</div>';
    const db = $('#doBuild'); if (db) db.disabled = !chk.ok;
  }
  function zoneAt(mx, my, cat) { const zs = bbZones(); for (let i = zs.length - 1; i >= 0; i--) { const z = zs[i]; if (mx >= z.x && mx <= z.x + z.w && my >= z.y && my <= z.y + z.h && (!cat || z.cat === cat)) return z; } return null; }
  function startDrag(e, id) {
    e.preventDefault(); const p = Sim.PART[id]; const ghost = document.createElement('div'); ghost.className = 'chip'; ghost.style.cssText = 'position:fixed;z-index:50;pointer-events:none;border:1px solid #fff;background:#000'; ghost.textContent = p.name; document.body.appendChild(ghost); BB.drag = { id, cat: p.cat, ghost };
    const mv = ev => { ghost.style.left = ev.clientX + 8 + 'px'; ghost.style.top = ev.clientY + 8 + 'px'; const c = $('#bbCv'); if (!c) return; const r = c.getBoundingClientRect(); const mx = (ev.clientX - r.left) * c.width / r.width, my = (ev.clientY - r.top) * c.height / r.height; const z = (p.cat === 'case') ? (mx > 10 && mx < 430 && my > 10 && my < 390 ? { cat: 'case' } : null) : zoneAt(mx, my, p.cat); BB.hover = z; drawBoard(); };
    const up = ev => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); ghost.remove(); const c = $('#bbCv'); if (c) { const r = c.getBoundingClientRect(); const mx = (ev.clientX - r.left) * c.width / r.width, my = (ev.clientY - r.top) * c.height / r.height; const inside = mx >= 0 && my >= 0 && mx <= c.width && my <= c.height;
      if (inside) { if (p.cat === 'case') { if (mx > 10 && mx < 430 && my > 10 && my < 390 && !zoneAt(mx, my)) wb.case = id; else if (mx > 10 && mx < 430 && my > 10 && my < 390 && zoneAt(mx, my)) wb.case = id; } else { const z = zoneAt(mx, my, p.cat); if (z) { if (z.cat === 'gpu' || true) zoneSet(z, id); tone([500], .05, 'triangle'); } else { const any = zoneAt(mx, my); BB.flash = { z: any || { cat: '' }, t: performance.now() }; if (any) toast(p.name + ' does not go in the ' + any.label.toLowerCase() + ' slot', 'bad'); } } } }
      BB.drag = null; BB.hover = null; drawBoard(); renderTray(); renderBoardInfo(); };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); mv(e);
  }
  function bindBoard() {
    const c = $('#bbCv'); if (!c) return; drawBoard(); renderTray(); renderBoardInfo();
    c.onclick = e => { const r = c.getBoundingClientRect(); const mx = (e.clientX - r.left) * c.width / r.width, my = (e.clientY - r.top) * c.height / r.height; const z = zoneAt(mx, my); if (z && zoneVal(z)) { zoneSet(z, ''); } else if (!z && wb.case) { wb.case = ''; } drawBoard(); renderTray(); renderBoardInfo(); };
  }

  // ---------- UPGRADES / CIRCUIT PANEL ----------
  WINS.upg = {
    title: 'Garage · panel and upgrades', render() {
      const S = S0(); const st = Sim.stats(); const c = Sim.circuit();
      const pct = Math.min(100, st.wallG / c.cap * 100);
      let h = `<div class="card"><h3>Breaker panel · ${c.name}</h3><div class="grid3"><div class="kv"><small>Load</small><b class="${st.wallG > c.cap ? 'r' : ''}">${Math.round(st.wallG)} W</b></div><div class="kv"><small>Continuous cap</small><b class="d">${c.cap} W</b></div><div class="kv"><small>Breaker</small><b class="${S.breaker.tripped ? 'r' : 'g'}">${S.breaker.tripped ? 'TRIPPED' : 'OK'}</b></div></div><div class="bar" style="margin-top:8px"><i style="width:${pct}%;background:${pct > 100 ? PAL.hot : pct > 80 ? PAL.hazard : PAL.ok}"></i></div><div class="hint" style="margin-top:4px">The 80% rule: a breaker holds its rating for short bursts but trips if you stay above the continuous cap. Instant trip at ${c.hard} W.</div>${S.breaker.tripped ? '<button class="btn danger" id="resetBr" style="margin-top:6px">Reset breaker</button>' : ''}</div>`;
      h += '<div class="hint">The data center has its own electrical service and its own breaker. Only the garage load counts against this panel.</div>';
      { const sh = S.shed || { off: [], events: 0, resets: 0 }, on = S.settings.loadShed !== false; h += `<div class="card"><h3>Load manager</h3><div class="grid3"><div class="kv"><small>Status</small><b class="${on ? 'ok' : 'bad'}">${on ? 'On' : 'Off'}</b></div><div class="kv"><small>Paused now</small><b>${sh.off.length}</b></div><div class="kv"><small>Saves / resets</small><b>${sh.events} / ${sh.resets}</b></div></div><div class="hint">Free and automatic. When the garage load nears the circuit limit it pauses the least efficient machines instead of letting the breaker trip, switches them back on when there is room, and resets a tripped breaker after 15 minutes. Turn it off in the Test panel.</div></div>`; }
      const cats = ['Electrical', 'Cooling', 'Software'];
      cats.forEach(cat => {
        h += `<div class="card"><h3>${cat}</h3>`;
        Sim.UPGRADES.filter(u => u.cat === cat).forEach(u => {
          const own = S.upg[u.id]; const lock = !own && ((u.req && !S.upg[u.req]) || u.rel > S.t);
          h += `<div style="display:flex;gap:8px;align-items:center;margin:6px 0;opacity:${lock ? .45 : 1}"><div style="flex:1"><b>${esc(u.name)}</b><div class="hint">${esc(u.desc)}</div></div>` + (own ? '<span class="ok">installed' + (S.circQ[u.id] ? ' · ' + S.circQ[u.id].score + '/100' : '') + '</span>' : Sim.CIRCUITS[u.id] ? (S.install && S.install.pro && S.install.id === u.id ? `<span class="warn">electrician booked ${Sim.fmtDate(S.install.at)}</span>` : `<div style="display:flex;flex-direction:column;gap:4px">${u.pro ? '' : `<button class="btn go" data-inst="${u.id}" ${lock || (!(S.install && S.install.id === u.id) && u.cost > S.cash) ? 'disabled' : ''}>${S.install && S.install.id === u.id ? 'Resume DIY' : 'DIY · ' + usd(u.cost)}</button>`}<button class="btn" data-pro="${u.id}" ${lock || u.cost + Sim.LABOR[u.id] > S.cash + (S.install && S.install.id === u.id ? u.cost : 0) ? 'disabled' : ''} title="Auto build: a pro does it tomorrow, power off about 4 hours, 95/100 workmanship">Auto build · ${usd(u.cost + Sim.LABOR[u.id])}</button></div>`) : `<button class="btn go" data-buy="${u.id}" ${lock || u.cost > S.cash ? 'disabled' : ''}>${u.cost ? usd(u.cost) : 'Install'}</button>`) + '</div>';
        });
        h += '</div>';
      });
      h += `<div class="card"><h3>Climate</h3><div class="grid3"><div class="kv"><small>Garage air</small><b>${S.garageT.toFixed(1)} C</b></div><div class="kv"><small>Outside</small><b class="d">${Sim.ambientAt(S.t).toFixed(1)} C</b></div><div class="kv"><small>Heat loss</small><b class="d">${Sim.kLoss()} W/K</b></div></div><div class="hint" style="margin-top:6px">Cooling: ${Sim.acTier() ? 'AC up to ' + (Sim.acTier().cap / 1000) + ' kW' : 'no AC'} · fans ${Sim.fanK()} W/K · heat from your rigs ${Math.round(st.wall)} W. Bigger farms need bigger cooling.</div><div style="display:flex;gap:6px;margin-top:6px"><button class="btn ${S.fansOn ? 'on' : ''}" id="fansT">Fans ${S.fansOn ? 'ON' : 'OFF'}</button>${Sim.acTier() ? `<button class="btn ${S.acOn ? 'on' : ''}" id="acT">AC ${S.acOn ? 'ON' : 'OFF'}</button>` : ''}</div></div>`;
      body().innerHTML = h;
      body().querySelectorAll('[data-buy]').forEach(b => b.onclick = () => { const r = Sim.buyUpgrade(b.dataset.buy); if (!r.ok) toast(r.err, 'bad'); else tone([520, 780], .09, 'triangle'); WINS.upg.render(); hud(); });
      body().querySelectorAll('[data-inst]').forEach(b => b.onclick = () => { const r = Sim.startInstall(b.dataset.inst); if (!r.ok) { toast(r.err, 'bad'); return; } openInstall(b.dataset.inst); hud(); });
      body().querySelectorAll('[data-pro]').forEach(b => b.onclick = () => { const r = Sim.hireElectrician(b.dataset.pro); if (!r.ok) toast(r.err, 'bad'); else { toast('Electrician booked for tomorrow 10:00', 'ok'); tone([520, 780], .09, 'triangle'); } WINS.upg.render(); hud(); });
      const rb = $('#resetBr'); if (rb) rb.onclick = () => { Sim.resetBreaker(); WINS.upg.render(); };
      const f = $('#fansT'); if (f) f.onclick = () => { S.fansOn = !S.fansOn; WINS.upg.render(); };
      const a = $('#acT'); if (a) a.onclick = () => { S.acOn = !S.acOn; WINS.upg.render(); };
    }
  };

  // ---------- task-manager graph history ----------
  const GH = { cpu: [], hash: [], temp: [], pow: [] };
  function pushHist() { const S = S0(); const st = Sim.stats(); const run = S.rig.status === 'running'; const add = (a, v) => { a.push(v); if (a.length > 100) a.shift(); }; add(GH.cpu, !S.pc || !S.pc.booted ? 0 : run ? 100 : S.rig.status === 'idle' ? 4 : 0); add(GH.hash, st.hashTH * 1e12); add(GH.temp, S.rig.temp); add(GH.pow, st.wall); }
  function drawGraph(sel, arr, fixedMax, unit) {
    const c = $(sel); if (!c) return; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#0a4a0a'; g.lineWidth = 1;
    for (let x = 0; x < c.width; x += 20) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, c.height); g.stroke(); } for (let y = 0; y < c.height; y += 14) { g.beginPath(); g.moveTo(0, y); g.lineTo(c.width, y); g.stroke(); }
    const mx = fixedMax || Math.max(1e-9, ...arr) * 1.15; g.strokeStyle = '#3f3'; g.lineWidth = 1.5; g.beginPath(); arr.forEach((v, i) => { const x = i / 99 * c.width, y = c.height - 3 - Math.min(1, v / mx) * (c.height - 8); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
    const v = arr.length ? arr[arr.length - 1] : 0; g.fillStyle = '#3f3'; g.font = '10px monospace'; g.fillText(sel === '#hashCv' ? fmtHash(v / 1e12) : Math.round(v) + unit, 4, 11);
  }

  // ---------- MINIGAME: install a new circuit ----------
  const MG_NEED = { circ20: { awg: 12, amp: 20, v: 120, title: '20 A / 120 V circuit', terms: [['HOT', 'black'], ['NEUTRAL', 'white'], ['GROUND', 'green']], note: 'Standard 120 V circuit with a single-pole breaker.' }, circ30: { awg: 10, amp: 30, v: 240, title: '30 A / 240 V circuit (dryer class)', terms: [['HOT 1', 'black'], ['HOT 2', 'red'], ['GROUND', 'green']], note: '240 V uses a double-pole breaker. Two hot legs and a ground, no neutral.' } };
  const AWG_RATING = { 14: 15, 12: 20, 10: 30, 8: 40 };
  const COLORS = { black: '#222', white: '#eee', red: '#d33', green: '#3a3' };
  let MG = null;
  function mgBox() { return $('#mgBox'); }
  function closeMG() { $('#mg').classList.remove('open'); if (MG && MG.raf) cancelAnimationFrame(MG.raf); MG = null; refreshWin(); hud(); }
  function openInstall(id) {
    if (speed > 1) setSpeed(1);
    MG = { id, need: MG_NEED[id], step: 'spec', awg: 12, brk: 20, flaws: [], capMult: 1, t: 0, scores: [], ti: 0, phase: 'color', colorOk: true };
    $('#mg').classList.add('open'); mgSpec();
  }
  function mgSpec() {
    const n = MG.need; MG.step = 'spec';
    mgBox().innerHTML = `<h2>Install: ${n.title}</h2><p class="hint">${n.note} A bad job trips breakers or starts fires, so read the chart.</p>
    <table class="t" style="margin:6px 0"><tr><th>Wire (copper)</th><th>Max amps</th></tr>${Object.keys(AWG_RATING).map(k => `<tr><td>${k} AWG</td><td class="mono">${AWG_RATING[k]} A</td></tr>`).join('')}</table>
    <div class="sw"><label>Wire gauge</label><select id="mgAwg">${Object.keys(AWG_RATING).map(k => `<option value="${k}" ${k == MG.awg ? 'selected' : ''}>${k} AWG</option>`).join('')}</select></div>
    <div class="sw"><label>Breaker</label><select id="mgBrk">${[15, 20, 30, 40].map(k => `<option value="${k}" ${k == MG.brk ? 'selected' : ''}>${k} A ${k >= 30 ? '(2-pole)' : ''}</option>`).join('')}</select></div>
    <div class="hint">Target: ${n.amp} A circuit. The main breaker goes OFF while you wire, so the rig loses power until you finish.</div>
    <div style="margin-top:10px;display:flex;gap:6px"><button class="btn go" id="mgGo">Kill the main and start wiring</button><button class="btn" id="mgCancel">Not now (keep materials)</button></div>`;
    $('#mgAwg').onchange = e => MG.awg = +e.target.value; $('#mgBrk').onchange = e => MG.brk = +e.target.value;
    $('#mgCancel').onclick = closeMG;
    $('#mgGo').onclick = () => {
      const n = MG.need; const rating = AWG_RATING[MG.awg]; MG.flaws = []; MG.capMult = 1;
      if (rating < n.amp) MG.flaws.push('undersized'); if (MG.brk > rating) MG.flaws.push('oversize_breaker'); if (MG.brk < n.amp) { MG.capMult = MG.brk / n.amp; MG.flaws.push('small_breaker'); }
      Sim.cutPower(true); MG.ti = 0; MG.scores = []; mgTerm('color');
    };
  }
  function mgHead() { const n = MG.need; const t = n.terms[MG.ti]; return `<h2>${n.title} · terminal ${MG.ti + 1} of 3: ${t[0]}</h2><div style="display:flex;gap:4px;margin-bottom:8px">${n.terms.map((x, i) => `<div style="flex:1;height:8px;background:${i < MG.ti ? PAL.ok : i === MG.ti ? PAL.amber : '#333'}"></div>`).join('')}</div>`; }
  function mgTerm(phase) {
    MG.phase = phase; const n = MG.need, t = n.terms[MG.ti]; const wire = (c) => `<span style="display:inline-block;width:46px;height:10px;background:${COLORS[c]};border:1px solid #000;vertical-align:middle"></span>`;
    if (phase === 'color') {
      mgBox().innerHTML = mgHead() + `<p>Pick the wire for the <b>${t[0]}</b> terminal.</p><div style="display:flex;gap:8px;flex-wrap:wrap">${['black', 'white', 'red', 'green'].map(c => `<button class="btn" data-c="${c}" style="padding:10px 14px">${wire(c)} ${c === 'green' ? 'green (ground)' : c}</button>`).join('')}</div><div class="hint" style="margin-top:8px">Black and red are hot, white is neutral, green or bare is ground.</div>`;
      mgBox().querySelectorAll('[data-c]').forEach(b => b.onclick = () => { MG.colorOk = b.dataset.c === t[1]; if (!MG.colorOk) { MG.flaws.push('miswired'); toast('Wrong wire color on ' + t[0] + '. The inspector will notice.', 'bad'); } MG.stripPos = 0; mgTerm('strip'); });
    } else if (phase === 'strip') {
      MG.zone = 0.25 + Math.random() * 0.5; MG.t0 = performance.now();
      mgBox().innerHTML = mgHead() + `<p>Strip the insulation. Hit <b>Strip!</b> when the marker is in the green zone.</p><canvas id="mgCv" width="420" height="44" style="width:100%;background:#0a0b0c;border:1px solid #000"></canvas><div style="margin-top:8px"><button class="btn go" id="mgStrip">Strip!</button></div>`;
      const cv2 = $('#mgCv'), g = cv2.getContext('2d'); const spd = 0.0022 + MG.ti * 0.0006;
      const tick = () => { if (!MG || MG.phase !== 'strip') return; const pos = 0.5 + 0.5 * Math.sin((performance.now() - MG.t0) * spd * 6.2831); MG.stripPos = pos; g.clearRect(0, 0, 420, 44); g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, 420, 44); g.fillStyle = '#1d4d2a'; g.fillRect((MG.zone - 0.09) * 420, 4, 0.18 * 420, 36); g.fillStyle = PAL.amber; g.fillRect(pos * 420 - 3, 0, 6, 44); MG.raf = requestAnimationFrame(tick); };
      MG.raf = requestAnimationFrame(tick);
      $('#mgStrip').onclick = () => { const d = Math.abs(MG.stripPos - MG.zone); MG.stripScore = d < 0.09 ? 100 : d < 0.18 ? 60 : 25; if (MG.stripScore < 50) { MG.flaws.push('bad_strip'); toast('Nicked the copper or left too much exposed.', 'bad'); } else tone([600], .05, 'triangle'); cancelAnimationFrame(MG.raf); mgTerm('torque'); };
    } else if (phase === 'torque') {
      MG.val = 0;
      mgBox().innerHTML = mgHead() + `<p>Tighten the terminal screw. <b>Hold</b> the button, release in the green band. Too loose arcs, too tight strips the screw.</p><div class="bar" style="height:22px;position:relative"><div style="position:absolute;left:60%;width:20%;top:0;bottom:0;background:#1d4d2a"></div><i id="mgTq" style="background:${PAL.amber};width:0%"></i></div><div style="margin-top:8px"><button class="btn go" id="mgHold" style="padding:12px 24px">Hold to tighten</button></div>`;
      let holding = false, last = performance.now();
      const tick = () => { if (!MG || MG.phase !== 'torque') return; const now = performance.now(); if (holding) { MG.val = Math.min(1, MG.val + (now - last) / 1700); $('#mgTq').style.width = MG.val * 100 + '%'; if (MG.val % 0.1 < 0.02) tone([200 + MG.val * 400], .02, 'square', .015); } last = now; MG.raf = requestAnimationFrame(tick); };
      MG.raf = requestAnimationFrame(tick);
      const hb = $('#mgHold'); hb.onpointerdown = e => { holding = true; last = performance.now(); };
      const rel = () => { if (!holding) return; holding = false; if (MG.val < 0.05) return; const v = MG.val; const sc = v >= 0.6 && v <= 0.8 ? 100 : (v >= 0.45 && v < 0.6) || (v > 0.8 && v <= 0.9) ? 60 : 25; if (sc < 50) { MG.flaws.push(v < 0.5 ? 'loose' : 'stripped_screw'); toast(v < 0.5 ? 'Screw is too loose.' : 'Over-torqued, screw head stripped.', 'bad'); } else tone([800], .05, 'triangle'); cancelAnimationFrame(MG.raf);
        MG.scores.push((MG.colorOk ? 20 : 0) + 0.4 * MG.stripScore + 0.4 * sc); MG.colorOk = true; MG.ti++; if (MG.ti >= 3) mgDone(); else mgTerm('color'); };
      window.addEventListener('pointerup', rel, { once: true }); hb.onpointerup = rel;
    }
  }
  function mgDone() {
    const avg = MG.scores.reduce((a, b) => a + b, 0) / MG.scores.length; let score = Math.max(0, Math.min(100, avg - (MG.flaws.includes('miswired') ? 10 : 0))); MG.final = score;
    const f = MG.flaws; const notes = []; if (f.includes('undersized')) notes.push('Wire gauge too thin for this load: fire risk when run hard.'); if (f.includes('oversize_breaker')) notes.push('Breaker bigger than the wire can carry: it will not protect the wire.'); if (f.includes('small_breaker')) notes.push('Breaker smaller than planned: capacity cut to ' + Math.round(MG.capMult * 100) + '%.'); if (f.includes('miswired')) notes.push('A wire is on the wrong terminal.'); if (f.includes('bad_strip')) notes.push('Poor strip on at least one wire.'); if (f.includes('loose')) notes.push('A terminal is loose: it will arc and trip under load.'); if (f.includes('stripped_screw')) notes.push('A screw head is stripped.');
    mgBox().innerHTML = `<h2>Inspection</h2><div class="kv" style="display:inline-block"><small>Workmanship</small><b class="${score >= 85 ? 'g' : score >= 60 ? 'w' : 'r'}" style="font-size:26px">${Math.round(score)} / 100</b></div>${notes.length ? notes.map(x => `<div class="err" style="margin-top:6px">✖ ${x}</div>`).join('') : '<div class="ok" style="margin-top:6px">✔ Clean install. No flaws.</div>'}<div class="hint" style="margin-top:8px">${score < 85 ? 'Under 85: expect random nuisance trips under load. ' : ''}${f.includes('undersized') || f.includes('oversize_breaker') ? 'Fire risk is live once the load passes 85% of the cap.' : ''}</div><div style="margin-top:10px"><button class="btn go" id="mgFin">Flip the main back on</button></div>`;
    $('#mgFin').onclick = () => { const fin = MG.final; Sim.finishInstall(MG.id, { score: fin, flaws: MG.flaws, capMult: MG.capMult }); Sim.cutPower(false); tone([523, 659, 784], .1, 'triangle'); closeMG(); toast('Circuit installed: ' + Math.round(fin || 0) + '/100', 'ok'); };
  }

  // ---------- MINER CONSOLE (retro desktop client, static DOM, live update) ----------
  WINS.console = {
    title: 'Miner console · rig desktop', render() {
      body().innerHTML = `<div class="desktop">
      <div class="rw"><div class="rt"><span>Bitcoin</span><span class="rx">_ □ ×</span></div><div class="rm">File &nbsp; Settings &nbsp; Options &nbsp; Help</div><div class="rb">
        <div style="display:flex;justify-content:space-between;align-items:center"><div>Status: <b><span id="cStatus"></span></b></div><div>Balance: <b id="kBal">0.00</b> BTC</div></div>
        <div id="cSetup" style="margin:6px 0"></div><div style="display:flex;gap:6px;flex-wrap:wrap" id="cBtns"></div>
        <div class="bar" id="cSyncBar" style="margin-top:6px;display:none"><i></i></div>
        <div class="grid3" style="margin-top:8px"><div class="kv"><small>Hashrate</small><b id="kHash">-</b></div><div class="kv"><small>Power at wall</small><b id="kW">-</b></div><div class="kv"><small>Rig temp</small><b id="kT">-</b></div>
        <div class="kv"><small>Uptime</small><b class="d" id="kUp">-</b></div><div class="kv"><small>Blocks found</small><b id="kBl">-</b></div><div class="kv"><small>Garage air</small><b class="d" id="kG">-</b></div></div>
        <div class="bar" style="margin-top:6px"><i id="tBar"></i></div></div><div class="rs" id="kConn">-</div></div>
      <div class="rw"><div class="rt"><span>Block odds · ${'solo'} calculator</span><span class="rx">_ □ ×</span></div><div class="rb"><div class="grid2">
        <div class="kv"><small>Expected time to next block</small><b id="kMTB">-</b></div><div class="kv"><small>Median (50% chance by)</small><b class="d" id="kMed">-</b></div>
        <div class="kv"><small>Chance of a block in 24 h</small><b id="kP24">-</b></div><div class="kv"><small>Your share of network</small><b class="d" id="kShare">-</b></div>
        <div class="kv"><small>Network hashrate</small><b class="d" id="kNet">-</b></div><div class="kv"><small>Effective difficulty</small><b class="d" id="kDiff">-</b></div>
        <div class="kv"><small>Block reward</small><b class="d" id="kRw">-</b></div><div class="kv"><small>Expected / day</small><b id="kExp">-</b></div></div>
        <div class="hint" id="oddsNote" style="margin-top:4px">Each block is a random draw. Your chance per block is your share of all hashing. Luck is lumpy: a block can take 3x the average or come in minutes.</div></div></div>
      <div class="rw"><div class="rt"><span>Miner settings</span><span class="rx">_ □ ×</span></div><div class="rb">
        <b>Tuning dial · overclock</b>
        <div style="display:flex;gap:10px;align-items:center;margin-top:4px"><canvas id="knob" width="150" height="150" style="width:150px;height:150px;touch-action:none;cursor:grab"></canvas>
        <div class="grid2" style="flex:1"><div class="kv"><small>Hash gain</small><b id="tGain">-</b></div><div class="kv"><small>Power at wall</small><b id="tW">-</b></div><div class="kv"><small>Steady temp</small><b id="tT">-</b></div><div class="kv"><small>Crashes / day</small><b id="tC">-</b></div></div></div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px"><span class="mono" id="ocV">+0%</span><span><button class="btn" id="ocStock">Stock</button> <button class="btn" id="ocAuto">Auto tune</button></span></div>
        <div class="hint">Turn the knob (drag around it). Green arc is safe, amber risky, red will crash often. Crashes mean lost mining until you reboot. Auto tune picks a conservative safe setting; finding the real sweet spot by hand gets more hash.</div>
        <div style="margin-top:6px"><b>Mode</b> &nbsp; <button class="btn" id="mSolo">Solo</button> <button class="btn" id="mPool">Pool (2% fee)</button></div><div class="hint" id="mNote"></div>
        <div class="grid3" style="margin-top:6px"><div class="kv"><small>Power cost / day</small><b id="eCost">-</b></div><div class="kv"><small>Rate / kWh</small><b class="d" id="eRate">-</b></div><div class="kv"><small>Revenue / day</small><b id="eRev">-</b></div></div></div></div>
      <div class="rw"><div class="rt"><span>Windows Task Manager</span><span class="rx">_ □ ×</span></div><div class="rb"><div class="grid2"><div>CPU usage<canvas class="tm" id="cpuCv" width="200" height="70"></canvas></div><div>Hashrate<canvas class="tm" id="hashCv" width="200" height="70"></canvas></div><div>Rig temperature<canvas class="tm" id="tmpCv" width="200" height="70"></canvas></div><div>Power (W)<canvas class="tm" id="powCv" width="200" height="70"></canvas></div></div></div></div>
      <div class="rw"><div class="rt"><span>C:\\&gt; miner.log</span><span class="rx">_ □ ×</span></div><div id="cmdBox" class="cmd"></div></div>
      <div class="taskbar"><span class="start">start</span><span class="tbi">Bitcoin</span><span class="tbi">Task Manager</span><span class="spacer"></span><span id="kClock" class="mono">-</span></div></div>`;
      const S = S0();
      const kn = $('#knob'); let kd = false; const setFromEvent = e => { const r = kn.getBoundingClientRect(); const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); let a = Math.atan2(dx, -dy) * 180 / Math.PI; a = Math.max(-135, Math.min(135, a)); Sim.setOC(Math.round((a + 135) / 270 * 40) / 100); };
      kn.onpointerdown = e => { kd = true; kn.setPointerCapture(e.pointerId); setFromEvent(e); }; kn.onpointermove = e => { if (kd) setFromEvent(e); }; kn.onpointerup = () => { kd = false; };
      $('#ocStock').onclick = () => Sim.setOC(0); $('#ocAuto').onclick = () => { if (Sim.autoTune() === null) toast('Build and boot a PC first', 'bad'); };
      $('#mSolo').onclick = () => Sim.setMode('solo'); $('#mPool').onclick = () => { if (!Sim.setMode('pool')) toast('Pools do not exist yet. They open Dec 2010 and need the pool client.', 'bad'); };
      WINS.console.update(true);
    },
    update(force) {
      if (!$('#cStatus')) return; const S = S0(); const st = Sim.stats(); const s = S.rig.status;
      const led = S.breaker.tripped ? 'r' : s === 'running' ? 'g' : s === 'crashed' ? 'r' : 'a';
      $('#cStatus').innerHTML = `<span class="led ${led}"></span><b>${S.breaker.tripped ? 'POWER LOST' : !S.pc ? 'NO PC' : !S.pc.booted ? 'POWERED OFF' : s.toUpperCase()}</b>`;
      // setup
      let info = '', btns = '';
      if (!S.pc) { info = 'No PC yet. Order parts, then assemble at the workbench.'; btns = '<button class="btn" data-go="shop">Open shop</button><button class="btn" data-go="bench">Workbench</button>'; }
      else if (!S.pc.booted) { info = 'Assembled and ready. First boot?'; btns = '<button class="btn go" id="bPower">Power on</button>'; }
      else if (!S.clientInstalled) { info = 'Desktop. Download the Bitcoin client (v0.1).'; btns = '<button class="btn go" id="bInstall">Download + install Bitcoin client</button>'; }
      else if (!S.clientSynced) { info = 'Syncing block chain: ' + Math.round(S.sync.done / S.sync.need * 100) + '% (' + (S.sync.sizeMB || 0).toFixed(1) + ' MB)'; }
      else {
        info = 'Bitcoin client running. ' + (Sim.swState().gpu ? 'GPU miner' : Sim.swState().opt ? 'Optimized CPU miner' : 'Stock client (CPU only, slow)');
        btns = `<button class="btn ${S.generate ? 'on' : 'go'}" id="bGen">${S.generate ? 'Generating coins · click to stop' : 'Tick "Generate coins"'}</button>`;
        if (s === 'crashed' || s === 'down') btns += '<button class="btn danger" id="bReboot">Reboot</button>';
      }
      if (S.pc && S.pc.booted && (s === 'crashed' || s === 'down') && !$('#bReboot') && S.clientSynced === false) btns += '<button class="btn danger" id="bReboot">Reboot</button>';
      const key = info + btns; if (force || WINS.console._key !== key) {
        WINS.console._key = key; $('#cSetup').innerHTML = info; $('#cBtns').innerHTML = btns;
        const q = id => document.getElementById(id);
        if (q('bPower')) q('bPower').onclick = () => { const r = Sim.powerOn(); if (!r.ok) toast(r.err, 'bad'); WINS.console.update(true); };
        if (q('bInstall')) q('bInstall').onclick = () => { Sim.installClient(); WINS.console.update(true); };
        if (q('bGen')) q('bGen').onclick = () => { Sim.setGenerate(!S.generate); WINS.console.update(true); };
        if (q('bReboot')) q('bReboot').onclick = () => { Sim.reboot(); WINS.console.update(true); };
        $('#cBtns').querySelectorAll('[data-go]').forEach(b => b.onclick = () => { openWin = null; openWindow(b.dataset.go); });
      }
      const sb = $('#cSyncBar'); sb.style.display = S.clientInstalled && !S.clientSynced ? 'block' : 'none'; sb.firstChild.style.width = (S.sync.need ? S.sync.done / S.sync.need * 100 : 0) + '%';
      $('#kHash').textContent = fmtHash(st.hashTH); $('#kW').textContent = Math.round(st.wall) + ' W';
      const T = S.rig.temp; const kt = $('#kT'); kt.textContent = T.toFixed(0) + ' C'; kt.className = T > 92 ? 'r' : T > 76 ? 'w' : '';
      $('#tBar').style.width = Math.min(100, Math.max(0, (T - 15) / 90 * 100)) + '%'; $('#tBar').style.background = T > 92 ? PAL.hot : T > 76 ? PAL.hazard : PAL.ok;
      $('#kUp').textContent = fmtDur(S.rig.uptimeMin); $('#kBl').textContent = S.blocksFound; $('#kG').textContent = S.garageT.toFixed(1) + ' C';
      const solo = S.mode === 'solo'; $('#kMTB').textContent = st.lam > 0 ? fmtDur(st.minToBlock) : 'not hashing'; $('#kMed').textContent = st.lam > 0 ? fmtDur(st.median) : '-';
      $('#kP24').textContent = st.lam > 0 ? fmt((1 - Math.exp(-st.lam * 1440)) * 100, 1) + '%' : '-';
      $('#kShare').textContent = st.share > 0 ? (st.share * 100 >= 0.01 ? fmt(st.share * 100, 3) + '%' : st.share.toExponential(1)) : '-';
      $('#kNet').textContent = fmtHash(st.netTH); $('#kDiff').textContent = st.diff >= 1e12 ? fmt(st.diff / 1e12, 2) + ' T' : st.diff >= 1e9 ? fmt(st.diff / 1e9, 2) + ' G' : st.diff >= 1e6 ? fmt(st.diff / 1e6, 2) + ' M' : fmt(st.diff, 2);
      $('#kRw').textContent = fmt(st.rw, 3) + ' BTC'; $('#kExp').textContent = fmt(st.btcPerDay, st.btcPerDay < 0.1 ? 5 : 2) + ' BTC';
      $('#ocV').textContent = '+' + Math.round(S.rig.oc * 100) + '%'; drawKnob(S);
      $('#mSolo').classList.toggle('on', S.mode === 'solo'); $('#mPool').classList.toggle('on', S.mode === 'pool'); $('#mPool').disabled = !Sim.swState().pool;
      $('#mNote').textContent = Sim.swState().pool ? (S.mode === 'pool' ? 'Pool: steady small payouts at 0.05 BTC. Balance ' + fmt(S.poolBal, 4) + ' BTC.' : 'Solo: whole blocks, lumpy luck.') : 'Solo only until the first pools open (Dec 2010).';
      $('#kBal').textContent = fmtBTC(S.btc); $('#kConn').textContent = (S.clientSynced ? '8 connections' : S.clientInstalled ? 'connecting...' : 'not running') + '   |   ' + (144 * Sim.rawIdx(S.t)).toLocaleString() + ' blocks   |   ' + (S.rig.status === 'running' ? 'Generating ' + fmtHash(st.hashTH) : 'Not generating'); $('#kClock').textContent = Sim.fmtTime(S.t);
      const cmd = $('#cmdBox'); const lastL = S.log.length ? S.log[S.log.length - 1] : null; const ck = S.log.length + '|' + (lastL ? lastL.t : 0); if (cmd._k !== ck) { cmd._k = ck; cmd.innerHTML = S.log.slice(-14).map(l => `<div class="k-${l.kind}">&gt; ${Sim.fmtDate(l.t).slice(5)} ${Sim.fmtTime(l.t)} ${esc(l.msg)}</div>`).join(''); cmd.scrollTop = cmd.scrollHeight; }
      drawGraph('#cpuCv', GH.cpu, 100, '%'); drawGraph('#hashCv', GH.hash, 0, ''); drawGraph('#tmpCv', GH.temp, 0, ' C'); drawGraph('#powCv', GH.pow, 0, ' W');
      $('#eCost').textContent = usd(st.costPerDay); $('#eRate').textContent = '$' + fmt(st.tariff, 3); $('#eRev').textContent = st.price > 0 ? usd(st.usdPerDay) : 'no market';
    }
  };

  // ---------- MINER CONSOLE v2: fleet view (styles A table, B rack view, C dashboard) ----------
  const CONS_CLASSIC = WINS.console;
  const UNIT_COL = ['#ffb000', '#52d1ff', '#43d17a', '#ff7a59', '#b48cff', '#ffd36b', '#6fe0c0', '#ff9ec4', '#9aa7b4'];
  const consStyle = () => ISO.cfg.consoleStyle === 'classic' ? 'classic' : 'A';
  const CSEL = { key: 'main' };
  const stCls = s => s === 'running' ? 'g' : s === 'crashed' || s === 'failed' ? 'r' : s === 'off' ? '' : 'a';
  function blockProg() {
    const S = S0(), st = Sim.stats(); const hashing = S.rig.status === 'running' && st.hashTH > 0;
    if (S.mode === 'pool' && Sim.swState().pool) return { mode: 'pool', hashing, p: Math.min(1, S.poolBal / 0.05), text: fmt(S.poolBal, 4) + ' / 0.05 BTC to payout', st };
    const H = S.bcH || 0, p = 1 - Math.exp(-H);
    return { mode: 'solo', hashing, H, p, st, text: hashing ? 'Odds so far ' + Math.round(p * 100) + '% · ' + fmt(H, 2) + 'x the average wait' : 'Not hashing' };
  }
  function ctlHtml() { return `<div class="card" style="padding:6px 8px"><div style="display:flex;justify-content:space-between;align-items:center"><div>Status: <b><span id="cStatus"></span></b></div><div>Wallet <b id="kBal">0</b> BTC</div></div><div id="cSetup" class="hint" style="margin:4px 0"></div><div style="display:flex;gap:6px;flex-wrap:wrap" id="cBtns"></div><div class="bar" id="cSyncBar" style="margin-top:6px;display:none"><i></i></div></div>`; }
  function ctlUpdate(force) {
    const S = S0(), s = S.rig.status;
    const led = S.breaker.tripped ? 'r' : s === 'running' ? 'g' : s === 'crashed' ? 'r' : 'a';
    $('#cStatus').innerHTML = `<span class="led ${led}"></span><b>${S.breaker.tripped ? 'POWER LOST' : !S.pc ? 'NO PC' : !S.pc.booted ? 'POWERED OFF' : s.toUpperCase()}</b>`;
    let info = '', btns = '';
    if (!S.pc) { info = 'No PC yet. Order parts online or shop downtown, then assemble at the workbench.'; }
    else if (!S.pc.booted) { info = 'Assembled and ready. First boot?'; btns = '<button class="btn go" id="bPower">Power on</button>'; }
    else if (!S.clientInstalled) { info = 'Download the Bitcoin client (v0.1).'; btns = '<button class="btn go" id="bInstall">Download + install Bitcoin client</button>'; }
    else if (!S.clientSynced) { info = 'Syncing block chain: ' + Math.round(S.sync.done / S.sync.need * 100) + '% (' + (S.sync.sizeMB || 0).toFixed(1) + ' MB)'; }
    else { info = 'Client running · ' + (Sim.swState().gpu ? 'GPU miner' : Sim.swState().opt ? 'optimized CPU miner' : 'stock client (CPU only, slow)'); btns = `<button class="btn ${S.generate ? 'on' : 'go'}" id="bGen">${S.generate ? 'Generating · click to stop' : 'Tick "Generate coins"'}</button>`; if (s === 'crashed' || s === 'down') btns += '<button class="btn danger" id="bReboot">Reboot main rig</button>'; if (s === 'failed') { info = 'HARDWARE FAILURE: the main rig is down, and every machine on it with it. Replace the dead part.'; btns = fixBtn(Sim.stats().units[0]); } }
    { const dr = Sim.downReport(); if (dr.n) info += '  ·  Last 7 days: ' + dr.n + ' crash' + (dr.n > 1 ? 'es' : '') + ' (' + Object.keys(dr.cat).filter(k => dr.cat[k]).map(k => dr.cat[k] + ' ' + ({ oc: 'overclock', heat: 'heat', psu: 'PSU load', wear: 'worn part', random: 'random' }[k])).join(', ') + '). ' + dr.tip; }
    const key = info + btns;
    if (force || CS2._key !== key) {
      CS2._key = key; $('#cSetup').innerHTML = esc(info); $('#cBtns').innerHTML = btns; const q = id => document.getElementById(id);
      if (q('bPower')) q('bPower').onclick = () => { const r = Sim.powerOn(); if (!r.ok) toast(r.err, 'bad'); WINS.console.update(true); };
      if (q('bInstall')) q('bInstall').onclick = () => { Sim.installClient(); WINS.console.update(true); };
      if (q('bGen')) q('bGen').onclick = () => { Sim.setGenerate(!S.generate); WINS.console.update(true); };
      if (q('bReboot')) q('bReboot').onclick = () => { Sim.reboot(); WINS.console.update(true); };
      bindUnitActs($('#cBtns'));
    }
    const sb = $('#cSyncBar'); sb.style.display = S.clientInstalled && !S.clientSynced ? 'block' : 'none'; sb.firstChild.style.width = (S.sync.need ? S.sync.done / S.sync.need * 100 : 0) + '%';
    $('#kBal').textContent = fmtBTC(S.btc);
  }
  function tuneHtml() { return `<div class="card"><h3>Tuning · main rig</h3><div style="display:flex;gap:10px;align-items:center"><canvas id="knob" width="150" height="150" style="width:104px;height:104px;touch-action:none;cursor:grab"></canvas><div class="grid2" style="flex:1"><div class="kv"><small>Hash gain</small><b id="tGain">-</b></div><div class="kv"><small>Power at wall</small><b id="tW">-</b></div><div class="kv"><small>Steady temp</small><b id="tT">-</b></div><div class="kv"><small>Crashes / day</small><b id="tC">-</b></div></div></div><div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;gap:6px;flex-wrap:wrap"><span class="mono" id="ocV">+0%</span><span><button class="btn" id="ocStock">Stock</button> <button class="btn" id="ocAuto">Auto tune</button> <button class="btn" id="mSolo">Solo</button> <button class="btn" id="mPool">Pool</button></span></div><div class="hint" id="mNote"></div></div>`; }
  function tuneBind() {
    const kn = $('#knob'); let kd = false; const setFromEvent = e => { const r = kn.getBoundingClientRect(); const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); let a = Math.atan2(dx, -dy) * 180 / Math.PI; a = Math.max(-135, Math.min(135, a)); Sim.setOC(Math.round((a + 135) / 270 * 40) / 100); };
    kn.onpointerdown = e => { kd = true; kn.setPointerCapture(e.pointerId); setFromEvent(e); }; kn.onpointermove = e => { if (kd) setFromEvent(e); }; kn.onpointerup = () => { kd = false; };
    $('#ocStock').onclick = () => Sim.setOC(0); $('#ocAuto').onclick = () => { if (Sim.autoTune() === null) toast('Build and boot a PC first', 'bad'); };
    $('#mSolo').onclick = () => Sim.setMode('solo'); $('#mPool').onclick = () => { if (!Sim.setMode('pool')) toast('Pools do not exist yet. They open Dec 2010 and need the pool client.', 'bad'); };
  }
  function tuneUpdate() {
    const S = S0(); $('#ocV').textContent = '+' + Math.round(S.rig.oc * 100) + '%'; drawKnob(S);
    $('#mSolo').classList.toggle('on', S.mode === 'solo'); $('#mPool').classList.toggle('on', S.mode === 'pool'); $('#mPool').disabled = !Sim.swState().pool;
    $('#mNote').textContent = Sim.swState().pool ? (S.mode === 'pool' ? 'Pool: steady payouts at 0.05 BTC. Balance ' + fmt(S.poolBal, 4) + ' BTC.' : 'Solo: whole blocks, lumpy luck.') : 'Solo only until the first pools open (Dec 2010). The dial tunes the main rig only.';
  }
  function econHtml() { return `<div class="card"><h3>Odds and money</h3><div class="grid3"><div class="kv"><small>Avg time / block</small><b id="kMTB">-</b></div><div class="kv"><small>Block in 24 h</small><b id="kP24">-</b></div><div class="kv"><small>Network share</small><b class="d" id="kShare">-</b></div><div class="kv"><small>Power / day</small><b id="eCost">-</b></div><div class="kv"><small>Revenue / day</small><b id="eRev">-</b></div><div class="kv"><small>BTC / day</small><b id="kExp">-</b></div></div><div class="hint" style="margin-top:4px">Blocks are random draws. The meter shows how likely it is that one should have arrived by now.</div></div>`; }
  function econUpdate() {
    const st = Sim.stats();
    $('#kMTB').textContent = st.lam > 0 ? fmtDur(st.minToBlock) : 'not hashing'; $('#kP24').textContent = st.lam > 0 ? fmt((1 - Math.exp(-st.lam * 1440)) * 100, 1) + '%' : '-';
    $('#kShare').textContent = st.share > 0 ? (st.share * 100 >= 0.01 ? fmt(st.share * 100, 3) + '%' : st.share.toExponential(1)) : '-';
    $('#eCost').textContent = usd(st.costPerDay); $('#eRev').textContent = st.price > 0 ? usd(st.usdPerDay) : 'no market'; $('#kExp').textContent = fmt(st.btcPerDay, st.btcPerDay < 0.1 ? 5 : 2) + ' BTC';
  }
  const logHtml = () => `<div class="card"><h3>Log</h3><div id="cmdBox" class="cmd" style="max-height:86px"></div></div>`;
  function logUpdate() { const S = S0(), cmd = $('#cmdBox'); if (!cmd) return; const lastL = S.log.length ? S.log[S.log.length - 1] : null; const ck = S.log.length + '|' + (lastL ? lastL.t : 0); if (cmd._k !== ck) { cmd._k = ck; cmd.innerHTML = S.log.slice(-5).map(l => `<div class="k-${l.kind}">&gt; ${Sim.fmtDate(l.t).slice(5)} ${Sim.fmtTime(l.t)} ${esc(l.msg)}</div>`).join(''); cmd.scrollTop = cmd.scrollHeight; } }
  function styleBar() { const s = consStyle(); return '<div class="tabs" style="margin-bottom:6px">' + [['A', 'Fleet console'], ['classic', 'Classic desktop']].map(([k, n]) => `<button class="btn ${k === s ? 'on' : ''}" data-cstyle="${k}">${n}</button>`).join('') + '<button class="btn" style="margin-left:auto" data-rack0="1">Rack 1 · adjust parts</button></div>'; }
  function fixBtn(u) { const ul = Sim.unitList().find(x => x.key === u.key); if (!ul || !u.fail) return ''; const rc = Sim.replaceCost(ul, u.fail); return `<button class="btn danger" data-fix="${u.key}|${u.fail}">Replace ${Sim.COMP_NAME[u.fail].toLowerCase()} ${rc.spare ? '(spare)' : usd(rc.cost)}</button> `; }
  function unitAct(u) {
    if (u.status === 'failed') return fixBtn(u);
    if (u.kind === 'main') return '';
    let h = ''; if (u.status === 'crashed') h += `<button class="btn danger" data-uact="reboot" data-ui="${u.idx}">Reboot</button> `; if (u.kind === 'pc') h += `<button class="btn" data-uact="main" data-ui="${u.idx}" title="Make this the main rig">Make main</button> `;
    h += `<button class="btn ${u.on ? 'on' : ''}" data-uact="${u.kind === 'dev' ? 'dev' : 'toggle'}" data-ui="${u.idx}">${u.on ? 'ON' : 'OFF'}</button>`; return h;
  }
  function bindUnitActs(root) {
    root.querySelectorAll('[data-fix]').forEach(b => b.onclick = e => { e.stopPropagation(); const [k, c] = b.dataset.fix.split('|'); const r = Sim.replaceComp(k, c); if (!r.ok) toast(r.err, 'bad'); else tone([520, 780], .08, 'triangle'); CS2._fk = null; CS2._hk = null; WINS.console.update(true); hud(); });
    root.querySelectorAll('[data-uact]').forEach(b => b.onclick = e => { e.stopPropagation(); const i = +b.dataset.ui, a = b.dataset.uact; if (a === 'main') { const r = Sim.swapMain(i); if (!r.ok) toast(r.err, 'bad'); else { toast('Now the main rig', 'ok'); tone([520, 780], .08, 'triangle'); } } else if (a === 'reboot') Sim.rebootExtra(i); else if (a === 'toggle') Sim.toggleExtra(i); else { const d = S0().devices[i]; if (d) d.on = !d.on; } CS2._fk = null; WINS.console.update(true); });
  }
  const uShare = (u, tot) => tot > 0 ? u.th / tot : 0;
  // --- drawing helpers
  function drawRing(id, p, col, big, small) {
    const c = $(id); if (!c) return; const g = c.getContext('2d'), W = c.width, H = c.height; g.clearRect(0, 0, W, H); const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 8;
    g.lineWidth = 9; g.strokeStyle = '#0a0b0c'; g.beginPath(); g.arc(cx, cy, R, 0, 6.2832); g.stroke();
    g.strokeStyle = col; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + 6.2832 * Math.max(0.005, p)); g.stroke(); g.lineCap = 'butt';
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832 - Math.PI / 2; g.strokeStyle = '#3b4148'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx + Math.cos(a) * (R + 7), cy + Math.sin(a) * (R + 7)); g.lineTo(cx + Math.cos(a) * (R + 10), cy + Math.sin(a) * (R + 10)); g.stroke(); }
    g.fillStyle = PAL.amber; g.font = 'bold ' + Math.round(R * .42) + 'px Consolas,monospace'; g.textAlign = 'center'; g.fillText(big, cx, cy + 2); g.fillStyle = '#7d858e'; g.font = Math.round(R * .2) + 'px Consolas,monospace'; g.fillText(small, cx, cy + R * .38);
  }
  function drawSpark(id, arr, col) {
    const c = $(id); if (!c) return; const g = c.getContext('2d'), W = c.width, H = c.height; g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, W, H);
    if (arr.length < 2) return; const mx = Math.max(1e-12, ...arr) * 1.1; g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); arr.forEach((v, i) => { const x = i / (arr.length - 1) * W, y = H - 4 - v / mx * (H - 8); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
    g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.globalAlpha = .18; g.fillStyle = col; g.fill(); g.globalAlpha = 1;
  }
  function cubePath(g, x, y, s) { g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y - s / 2); g.lineTo(x + s, y + s / 2); g.lineTo(x, y + s); g.lineTo(x - s, y + s / 2); g.lineTo(x - s, y - s / 2); g.closePath(); }
  function drawCubes(c, n, p, compact) {
    const g = c.getContext('2d'), W = c.width, H = c.height; g.clearRect(0, 0, W, H); const S = S0(); const log = (S.blockLog || []).slice(-(n - 1)); const s = Math.min(H / 2 - 2, W / n / 2 - 2), step = W / n;
    for (let i = 0; i < n; i++) { const x = step * (i + .5), y = H / 2; const idx = i - (n - 1 - log.length); const isNext = i === n - 1;
      cubePath(g, x, y, s); if (isNext) { g.fillStyle = '#14171a'; g.fill(); g.save(); g.clip(); g.fillStyle = PAL.amber; g.globalAlpha = .85; g.fillRect(x - s, y + s - 2 * s * p, 2 * s, 2 * s * p); g.restore(); g.globalAlpha = 1; cubePath(g, x, y, s); g.strokeStyle = PAL.amber; g.lineWidth = 2; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]); }
      else if (idx >= 0 && log[idx]) { g.fillStyle = '#c88600'; g.fill(); g.strokeStyle = '#ffd36b'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = '#ffe9a8'; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y - s / 2); g.lineTo(x, y); g.lineTo(x - s, y - s / 2); g.closePath(); g.fill(); }
      else { g.fillStyle = '#16191c'; g.fill(); g.strokeStyle = '#2b3035'; g.lineWidth = 1; g.stroke(); } }
  }
  // --- HUD meter (always visible)
  function drawBlockHud() {
    const c = $('#hBlock'); if (!c) return; const g = c.getContext('2d'), W = c.width, H = c.height; g.clearRect(0, 0, W, H); const bp = blockProg(); const sty = consStyle() === 'classic' ? 'A' : consStyle();
    const col = !bp.hashing && bp.mode === 'solo' ? '#59616a' : bp.p < .5 ? PAL.ok : bp.p < .85 ? PAL.amber : PAL.hot; const txt = !bp.hashing && bp.mode === 'solo' ? 'idle' : Math.round(bp.p * 100) + '%';
    if (sty === 'A') { g.fillStyle = '#0a0b0c'; g.fillRect(0, 8, W - 44, 12); g.fillStyle = col; g.fillRect(0, 8, (W - 44) * Math.min(1, bp.p), 12); g.strokeStyle = '#3b4148'; g.strokeRect(.5, 8.5, W - 45, 11); g.fillStyle = '#c9ced4'; g.fillRect((W - 44) * .5, 5, 1, 18); g.fillStyle = col; g.font = 'bold 13px Consolas,monospace'; g.textAlign = 'right'; g.fillText(txt, W - 2, 19); g.fillStyle = '#7d858e'; g.font = '9px Consolas,monospace'; g.textAlign = 'left'; g.fillText(bp.mode === 'pool' ? 'payout' : 'luck', 0, 6 + 20); }
    else if (sty === 'B') { const cx = 15, cy = H / 2, R = 11; g.lineWidth = 4; g.strokeStyle = '#0a0b0c'; g.beginPath(); g.arc(cx, cy, R, 0, 6.2832); g.stroke(); g.strokeStyle = col; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + 6.2832 * Math.max(.01, Math.min(1, bp.p))); g.stroke(); g.fillStyle = col; g.font = 'bold 15px Consolas,monospace'; g.textAlign = 'left'; g.fillText(txt, 34, 16); g.fillStyle = '#7d858e'; g.font = '9px Consolas,monospace'; g.fillText(bp.mode === 'pool' ? 'to payout' : 'odds so far', 34, 26); }
    else { const tmp = document.createElement('canvas'); tmp.width = W - 40; tmp.height = H; drawCubes(tmp, 6, Math.min(1, bp.p)); g.drawImage(tmp, 0, 0); g.fillStyle = col; g.font = 'bold 13px Consolas,monospace'; g.textAlign = 'right'; g.fillText(txt, W - 2, 19); }
    c.title = bp.text;
  }
  // --- layouts
  const CS2 = { _key: '', _fk: null };
  document.addEventListener('toggle', e => { if (e.target && e.target.classList && e.target.classList.contains('rkd')) { const r = e.target.dataset.rk === 'x' ? 'x' : +e.target.dataset.rk; CS2.rkOpen[r] = e.target.open; if (e.target.open) { const b = e.target.querySelector('.rkBody'); const us = (CS2._units || []).filter(x => x.kind !== 'main' && (x.rack != null && x.rack >= 0 ? x.rack : 'x') === r); if (b) { b.innerHTML = unitTable(us, us.reduce((a, x) => a + x.th, 0) || 1); bindUnitActs(b); } CS2._fk = null; } } if (e.target && e.target.id === 'fleetDet') CS2.fleetOpen = e.target.open; if (e.target && e.target.id === 'asmCard') PLN.asmOpen = e.target.open; if (e.target && e.target.id === 'utilDet') CS2.utilOpen = e.target.open; if (e.target && e.target.id === 'hostDet') CS2.hostOpen = e.target.open; if (e.target && e.target.id === 'solDet') CS2.solOpen = e.target.open; }, true);
  CS2.rkOpen = CS2.rkOpen || {};
  function rackGroups(units) { const map = new Map(); let main = null; units.forEach(u => { if (u.kind === 'main') { main = u; return; } const r = u.rack != null && u.rack >= 0 ? u.rack : 'x'; if (!map.has(r)) map.set(r, []); map.get(r).push(u); }); const keys = [...map.keys()].sort((a, b) => (a === 'x' ? 1e9 : a) - (b === 'x' ? 1e9 : b)); return { main, map, keys }; }
  function rackSum(g) { let th = 0, w = 0, bad = 0, off = 0; for (const u of g) { th += u.th; w += u.w || 0; if (u.status === 'crashed' || u.status === 'failed') bad++; else if (u.status === 'off') off++; } return g.length + ' machines · ' + fmtHash(th) + ' · ' + Math.round(w) + ' W' + (bad ? ' · <span class="bad">' + bad + ' down</span>' : '') + (off ? ' · ' + off + ' off' : ''); }
  function unitTable(list, tot) { return '<div class="ut" style="font-size:11px">' + list.map(u => `<div style="display:flex;align-items:center;gap:5px;padding:1px 0;min-width:0"><span class="led ${stCls(u.status)}" style="flex:none"></span><span title="${esc((u.name || '') + ' · ' + (u.sub || ''))}" style="flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc((u.name || '').replace('RackWorks ', '').replace('Custom PC ', 'PC '))}</span><span class="num" id="um_${u.key}" style="flex:none;width:62px;text-align:right">-</span><span class="num dim" id="uw_${u.key}" style="flex:none;width:44px;text-align:right">-</span><span style="flex:none;white-space:nowrap;transform-origin:right;font-size:10px">${unitAct(u)}</span></div>`).join('') + '</div>'; }
  function fleetSig(units) { if (consStyle() === 'A' || consStyle() === 'classic') { const G = rackGroups(units); return (G.main ? G.main.key + G.main.status : '') + '|' + G.keys.map(r => { const g = G.map.get(r); return r + ':' + g.length + (CS2.rkOpen[r] ? g.map(u => u.key + u.status + u.on).join('') : g.filter(u => u.status === 'crashed' || u.status === 'failed').length); }).join('|'); } return units.map(u => u.key + u.status + u.on).join('|') + '|' + consStyle() + CSEL.key; }
  function fleetHtml(units, sty) {
    const tot = units.reduce((a, u) => a + u.th, 0);
    if (sty === 'A') {
      const G = rackGroups(units); let h = '';
      if (G.main) h += unitTable([G.main], tot);
      G.keys.forEach(r => { const g = G.map.get(r), isOpen = !!CS2.rkOpen[r]; h += `<details class="rkd" data-rk="${r}" ${isOpen ? 'open' : ''} style="border-top:1px solid #2a3139;padding:3px 0"><summary style="cursor:pointer;font-size:12px"><b>${r === 'x' ? 'Not in a rack' : 'Rack ' + (r + 1)}</b> <span class="dim" id="rkS_${r}">${rackSum(g)}</span></summary><div class="rkBody" data-rk="${r}" style="margin-top:4px">${isOpen ? unitTable(g, tot) : ''}</div></details>`; });
      return h || '<span class="dim">No machines yet.</span>';
    }
    if (sty === 'B') {
      const racks = Math.max(1, S0().racks); let h = '<div class="racks">'; let k = 0;
      for (let r = 0; r < racks; r++) { h += `<div class="rack"><div class="rh">Rack ${r + 1}</div><div class="slots">`; for (let s = 0; s < 9; s++, k++) { const u = units[k]; h += u ? `<div class="tile ${stCls(u.status)} ${u.key === CSEL.key ? 'sel' : ''}" data-tile="${u.key}" title="${esc(u.name)}" style="--c:${UNIT_COL[k % 9]}"><span class="ic">${u.kind === 'srv' ? '▤' : u.kind === 'dev' ? '▣' : '▭'}</span><span class="tv" id="um_${u.key}">-</span></div>` : '<div class="tile empty"></div>'; } h += '</div></div>'; }
      return h + '</div><div class="card" id="unitDetail" style="margin-top:8px"></div>';
    }
    // C
    return '<div class="stack" id="stackBar">' + units.map((u, i) => `<i id="us_${u.key}" style="width:${uShare(u, tot) * 100}%;background:${UNIT_COL[i % 9]}"></i>`).join('') + '</div><div class="legend">' + units.map((u, i) => `<div class="chip"><span class="swt" style="background:${UNIT_COL[i % 9]}"></span><span class="led ${stCls(u.status)}"></span>${esc(u.name.replace('RackWorks ', ''))} <b id="um_${u.key}">-</b> <span class="r">${unitAct(u)}</span></div>`).join('') + '</div>';
  }
  function fleetUpdate(units, sty) {
    const tot = units.reduce((a, u) => a + u.th, 0);
    if (sty === 'A') { const G = rackGroups(units); G.keys.forEach(r => { const sp = $('#rkS_' + r); if (sp) sp.innerHTML = rackSum(G.map.get(r)); }); units = units.filter(u => u.kind === 'main' || CS2.rkOpen[u.rack != null && u.rack >= 0 ? u.rack : 'x']); }
    units.forEach(u => { const m = $('#um_' + u.key); if (m) m.textContent = sty === 'B' ? fmtHash(u.th).replace(/ ?[A-Za-z]+\/s/, '') : fmtHash(u.th); const w = $('#uw_' + u.key); if (w) w.textContent = Math.round(u.w) + ' W'; const b = $('#ub_' + u.key) || $('#us_' + u.key); if (b) b.style.width = (uShare(u, tot) * 100) + '%'; });
    if (sty === 'B') { const u = units.find(x => x.key === CSEL.key) || units[0]; const d = $('#unitDetail'); if (u && d) { const k = u.key + u.status + u.on; if (d._k !== k) { d._k = k; d.innerHTML = `<h3>${esc(u.name)}</h3><div class="grid3"><div class="kv"><small>Status</small><b class="${stCls(u.status) === 'g' ? 'g' : stCls(u.status) === 'r' ? 'r' : 'w'}">${u.status.toUpperCase()}</b></div><div class="kv"><small>Hash</small><b id="udH">-</b></div><div class="kv"><small>Share of fleet</small><b id="udS">-</b></div><div class="kv"><small>Power</small><b id="udW">-</b></div><div class="kv"><small>Efficiency</small><b id="udE">-</b></div><div class="kv"><small>Type</small><b class="d" style="font-size:11px">${esc(u.sub || u.kind)}</b></div></div><div style="margin-top:6px">${unitAct(u)}</div>`; bindUnitActs(d); } $('#udH').textContent = fmtHash(u.th); $('#udS').textContent = fmt(uShare(u, tot) * 100, 0) + '%'; $('#udW').textContent = Math.round(u.w) + ' W'; $('#udE').textContent = u.th > 0 ? fmt(u.w / (u.th * 1e6), 1) + ' W per MH/s' : '-'; } }
  }

  // ---------- RigWatch controller panel ----------
  const wcol = w => w >= .85 ? PAL.hot : w >= .6 ? PAL.hazard : PAL.ok;
  function healthSig(units) { const S = S0(); return (S.ctrl || 0) + '|' + (S.ctrlLog || []).length + '|' + units.map(u => u.key + u.status + (u.comps ? u.comps.map(c => Math.round(c.w * 50)).join('') : '')).join('|') + '|' + S.cash.toFixed(0); }
  function healthHtml(units) {
    const S = S0(), tier = S.ctrl || 0; const hu = units.filter(u => u.comps);
    const ul0 = Sim.unitList();
    const wearRows = () => '<table class="t" style="font-size:11px">' + hu.map(u => { const un = ul0.find(x => x.key === u.key); return `<tr><td style="white-space:nowrap">${esc(u.name.replace('RackWorks ', ''))}</td><td>` + u.comps.map(c => { const hot = c.w >= .25; const rc = un && hot ? Sim.replaceCost(un, c.c) : null; return `<span class="chip" style="margin:1px 3px 1px 0;border-color:${wcol(c.w)}">${c.c === 'psu' ? 'PSU' : c.c === 'fan' ? 'Fan' : c.c === 'hdd' ? 'HDD' : 'GPU'} ${Math.round(c.w * 100)}%${rc ? ` <a href="#" data-fix="${u.key}|${c.c}" style="color:${PAL.amber}">swap ${rc.spare ? '(spare)' : usd(rc.cost)}</a>` : ''}</span>`; }).join('') + '</td></tr>'; }).join('') + '</table><div style="margin-top:6px"><button class="btn" data-fixall="1">Swap everything over 50% worn</button></div>';
    if (!tier) return `<div class="card"><h3>Part wear · swap before it fails</h3><div class="hint" style="margin:0 0 6px">Swap a part any time once it is 25% worn (a spare from your stash is used first, otherwise it is bought). A RigWatch controller from ByteBarn also restarts crashes and warns you.</div>${wearRows()}</div>`;
    const racks = Math.max(1, S.racks); let h = `<div class="card"><h3>RigWatch ${tier >= 2 ? 'Pro' : 'controller'} · ${S.ctrlRestarts || 0} auto-restarts</h3>`;
    h += '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin-bottom:6px">';
    for (let r = 0; r < racks; r++) { const ru = hu.filter(x => rackOfKey(x.key) === r); if (!ru.length) continue; const worst = ru.reduce((a, b) => b.health < a.health ? b : a); const down = ru.filter(x => x.status === 'failed' || x.status === 'crashed').length; h += `<div class="chip" style="padding:4px 8px"><b>Rack ${r + 1}</b> · ${ru.length} machine${ru.length > 1 ? 's' : ''} · health <b style="color:${wcol(1 - worst.health)}">${Math.round(worst.health * 100)}%</b>${down ? ` · <span style="color:${PAL.hot}">${down} down</span>` : ''}</div>`; }
    h += '</div><table class="t" style="font-size:11px">';
    const ul = Sim.unitList();
    hu.forEach(u => { const un = ul.find(x => x.key === u.key); h += `<tr><td style="white-space:nowrap">${esc(u.name.replace('RackWorks ', ''))}</td><td>` + u.comps.map(c => { const hot = c.w >= .25; const rc = un && hot ? Sim.replaceCost(un, c.c) : null; const eta = tier >= 2 && c.eta != null && c.w > .3 ? ' · ' + (c.eta >= 48 ? Math.round(c.eta / 24) + ' d' : Math.round(c.eta) + ' h') : ''; return `<span class="chip" style="margin:1px 3px 1px 0;border-color:${wcol(c.w)}">${c.c === 'psu' ? 'PSU' : c.c === 'fan' ? 'Fan' : c.c === 'hdd' ? 'HDD' : 'GPU'} ${Math.round(c.w * 100)}%${eta}${rc ? ` <a href="#" data-fix="${u.key}|${c.c}" style="color:${PAL.amber}">swap ${rc.spare ? '(spare)' : usd(rc.cost)}</a>` : ''}</span>`; }).join('') + '</td></tr>'; });
    h += '</table>';
    const lg = (S.ctrlLog || []).slice(0, 5); if (lg.length) h += '<div class="hint" style="margin-top:6px;text-transform:none;letter-spacing:0">' + lg.map(l => `<div style="color:${l.lvl === 'bad' ? PAL.hot : l.lvl === 'warn' ? PAL.hazard : 'inherit'}">${Sim.fmtDate(l.t).slice(5)} ${Sim.fmtTime(l.t)} · ${esc(l.msg)}</div>`).join('') + '</div>';
    h += `<div class="hint" style="margin-top:4px">Wear is part use over time and heat. Worn parts crash more often. ${tier >= 2 ? 'Pro swaps worn parts from your stash spares and rush-orders dead ones (+15%).' : 'Basic only warns you and restarts crashes; Pro also replaces parts.'}</div></div>`;
    return h;
  }
  function diagHtml() {
    const d = Sim.mainDiag(); if (!d) return '<div class="dim">Boot the main rig first.</div>'; const sg = v => (v >= 0 ? '' : '-') + fmt(Math.abs(v), 2);
    let h = `<div style="font-size:12px">Expected crashes: <b>${fmt(d.perWeek, 2)}/week</b> (${fmt(d.perDay, 3)}/day). Chip ${fmt(d.T, 0)} C · overclock +${Math.round(d.oc * 100)}% · PSU ${Math.round(d.pl * 100)}% · base rate x${fmt(d.rel, 2)}${d.sc ? ' (supercomputer parts)' : ''}${d.trips ? ' · breaker has tripped ' + d.trips + ' times' : ''}</div>`;
    if (!d.rows.length) h += '<div class="ok" style="font-size:12px;margin-top:4px">Nothing is hurting stability. What is left is the unavoidable random crash rate.</div>';
    else h += '<table class="t" style="font-size:11px;margin-top:4px"><tr><th>Cause</th><th>Multiplies by</th><th>Fixing saves</th><th>Fix</th></tr>' + d.rows.map(r => `<tr><td>${esc(r.k)}</td><td>x${fmt(r.x, 2)}</td><td>${sg(r.save * 7)}/week</td><td>${esc(r.fix)}</td></tr>`).join('') + '</table>';
    return h + '<div class="hint" style="text-transform:none;letter-spacing:0;margin-top:4px">Breaker trips and grid outages also take the rig down; they are not in the numbers above.</div>';
  }
  function compareHtml(units) {
    const S = S0(), t = S.t, nt = Math.max(1e-12, Sim.netTH(t)), rew = Sim.blockReward(t), pr = Math.max(0, Sim.priceAt(t)), tar = Sim.tariff(t), ul = Sim.unitList();
    const rows = units.map(u => { const ul0 = ul.find(x => x.key === u.key), cr = u.key === 'main' ? S.rig.crashes : (ul0 && ul0.o ? ul0.o.crashes || 0 : 0), run = u.status === 'running', rev = run ? 144 * rew * u.th / nt * pr : 0, cost = (u.w || 0) / 1000 * 24 * tar * (run ? 1 : .3);
      return { name: u.name, rack: u.rack != null ? u.rack + 1 : '-', th: run ? u.th : 0, w: u.w || 0, jth: run && u.th > 0 && u.w > 0 ? u.th / u.w : 0, rev, cost, net: rev - cost, cr, hp: u.health != null ? Math.round(u.health * 100) : null, st: u.status }; });
    const key = CS2.cmp || 'net', dir = key === 'name' || key === 'cost' || key === 'cr' ? 1 : -1; rows.sort((a, b) => key === 'name' ? a.name.localeCompare(b.name) : dir * ((a[key] || 0) - (b[key] || 0)) || b.net - a.net);
    const th = (k, n, r) => `<th class="${r ? 'r' : ''}" data-cmp="${k}" style="cursor:pointer${key === k ? ';color:#ffb000' : ''}">${n}${key === k ? ' ▾' : ''}</th>`, jf = v => v <= 0 ? '-' : v >= 1e6 ? fmt(v / 1e6, 1) + 'M' : v >= 1e3 ? fmt(v / 1e3, 1) + 'k' : fmt(v, 0);
    const tot = rows.reduce((a, r) => ({ th: a.th + r.th, w: a.w + r.w, rev: a.rev + r.rev, cost: a.cost + r.cost, net: a.net + r.net, cr: a.cr + r.cr }), { th: 0, w: 0, rev: 0, cost: 0, net: 0, cr: 0 });
    return '<div style="overflow:auto;max-height:240px"><table class="t" style="font-size:11px;white-space:nowrap"><tr>' + th('name', 'Rig') + '<th>Rack</th>' + th('th', 'Hash', 1) + th('w', 'Watts', 1) + th('jth', 'Hash/W', 1) + th('rev', 'Rev', 1) + th('cost', 'Power', 1) + th('net', 'Net', 1) + th('cr', 'Rst', 1) + th('hp', 'HP', 1) + '</tr>' +
      rows.map(r => `<tr style="${r.st === 'running' ? '' : 'opacity:.55'}"><td>${esc(r.name)}</td><td>${r.rack}</td><td class="r">${fmtHash(r.th)}</td><td class="r">${Math.round(r.w)}</td><td class="r">${r.jth > 0 ? fmtHash(r.jth) : '-'}</td><td class="r">${usd(r.rev)}</td><td class="r">${usd(r.cost)}</td><td class="r ${r.net >= 0 ? 'ok' : 'bad'}">${usd(r.net)}</td><td class="r">${r.cr}</td><td class="r ${r.hp != null && r.hp < 30 ? 'bad' : ''}">${r.hp == null ? '-' : r.hp + '%'}</td></tr>`).join('') +
      `<tr style="border-top:1px solid #444"><td><b>Total</b></td><td></td><td class="r"><b>${fmtHash(tot.th)}</b></td><td class="r"><b>${Math.round(tot.w)}</b></td><td></td><td class="r"><b>${usd(tot.rev)}</b></td><td class="r"><b>${usd(tot.cost)}</b></td><td class="r ${tot.net >= 0 ? 'ok' : 'bad'}"><b>${usd(tot.net)}</b></td><td class="r"><b>${tot.cr}</b></td><td></td></tr></table></div><div class="hint">Per day, at today's price, difficulty and power rate. Hash/W = hash per watt (higher is better), Rst = restarts, HP = worst part health. Click a header to sort.</div>`;
  }
  const CONS_NEW = {
    render() {
      const sty = consStyle(), st = Sim.stats();
      let h = styleBar() + ctlHtml();
      if (sty === 'A') h += `<div class="card"><h3>Machines · <span id="fTot">-</span></h3><div id="fleetBox"></div></div><details class="card" id="cmpDet" ${CS2.cmpOpen ? 'open' : ''}><summary style="cursor:pointer"> <b>Main rig: why it crashes</b> <span class="dim">causes ranked, with the fix</span></summary><div id="cmpBox" style="margin-top:6px"></div></details><div class="card"><div class="bar" style="height:16px"><i id="bpBar"></i></div><div class="hint" id="bpTxt" style="margin-top:3px"></div></div>`;
      else if (sty === 'B') h += `<div class="card"><h3>Racks · <span id="fTot">-</span></h3><div style="display:flex;gap:10px;align-items:center"><canvas id="ring" width="130" height="130" style="width:104px;height:104px;flex:none"></canvas><div style="flex:1"><div class="hint" id="bpTxt" style="margin:0 0 6px"></div><div id="fleetBox"></div></div></div></div>`;
      else h += `<div class="card"><h3>Dashboard · <span id="fTot">-</span></h3><div id="fleetBox"></div><canvas id="spark" width="440" height="54" style="width:100%;height:54px;margin-top:8px"></canvas><div class="grid2" style="margin-top:8px"><div><div class="hint" style="margin:0">Power vs circuit <b id="pwTxt"></b></div><div class="bar" style="margin-top:3px"><i id="pwBar"></i></div></div><div><div class="hint" style="margin:0">Rig temp <b id="tpTxt"></b></div><div class="bar" style="margin-top:3px"><i id="tpBar"></i></div></div></div><div style="margin-top:8px;display:flex;align-items:center;gap:8px"><canvas id="cubes" width="300" height="46" style="width:300px;height:46px"></canvas><div class="hint" id="bpTxt" style="margin:0;flex:1"></div></div></div>`;
      h += tuneHtml() + econHtml() + logHtml();
      body().innerHTML = h; CS2._fk = null; CS2._key = ''; CS2._hk = null;
      body().querySelectorAll('[data-cstyle]').forEach(b => b.onclick = () => { ISO.cfg.consoleStyle = b.dataset.cstyle; ISO.saveCfg(); WINS.console.render(); });
      tuneBind(); this.update(true);
    },
    update(force) {
      if (!$('#cStatus')) return; const sty = consStyle(), st = Sim.stats(), units = st.units, S = S0();
      ctlUpdate(force);
      CS2._units = units; const sig = fleetSig(units); const box = $('#fleetBox');
      if (box && (force || CS2._fk !== sig)) { CS2._fk = sig; box.innerHTML = fleetHtml(units, sty); bindUnitActs(box); box.querySelectorAll('[data-tile]').forEach(t => t.onclick = () => { CSEL.key = t.dataset.tile; CS2._fk = null; const d = $('#unitDetail'); if (d) d._k = null; WINS.console.update(true); }); }
      { const cd = $('#cmpDet'), cb = $('#cmpBox'); if (cd && cb) { CS2.cmpOpen = cd.open; if (cd.open) { const ck = units.map(u => u.key + u.status + Math.round(u.th * 1e4)).join() + (CS2.cmp || '') + Math.floor(S.t / 60); if (force || CS2._ck !== ck) { CS2._ck = ck; cb.innerHTML = diagHtml(); cb.querySelectorAll('[data-cmp]').forEach(h => h.onclick = () => { CS2.cmp = h.dataset.cmp; CS2._ck = null; WINS.console.update(true); }); } } } }
      const tot = units.reduce((a, u) => a + u.th, 0), n = units.filter(u => u.status === 'running').length;
      $('#fTot').textContent = fmtHash(tot) + ' · ' + n + '/' + units.length + ' running · ' + Math.round(st.wall) + ' W';
      fleetUpdate(units, sty);
      const bp = blockProg(), col = !bp.hashing && bp.mode === 'solo' ? '#59636e' : bp.p < .5 ? PAL.ok : bp.p < .85 ? PAL.amber : PAL.hot;
      if ($('#bpBar')) { $('#bpBar').style.width = (bp.p * 100) + '%'; $('#bpBar').style.background = col; }
      if ($('#bpTxt')) $('#bpTxt').textContent = (bp.mode === 'pool' ? 'Next payout: ' : 'Next block: ') + bp.text + (bp.mode === 'solo' && bp.hashing && st.lam > 0 ? ' · average ' + fmtDur(st.minToBlock) : '');
      if ($('#ring')) drawRing('#ring', bp.p, col, fmtHash(tot).replace(/ ?[A-Za-z]+\/s/, ''), fmtHash(tot).replace(/^[\d.,]+ ?/, ''));
      if ($('#spark')) { drawSpark('#spark', GH.hash, PAL.amber); const circ = Sim.circuit(), lp = Math.min(1.3, st.wallG / circ.cap); $('#pwTxt').textContent = Math.round(st.wallG) + ' / ' + Math.round(circ.cap) + ' W'; $('#pwBar').style.width = Math.min(100, lp * 100) + '%'; $('#pwBar').style.background = lp > 1 ? PAL.hot : lp > .8 ? PAL.hazard : PAL.ok; const T = S.rig.temp; $('#tpTxt').textContent = T.toFixed(0) + ' C'; $('#tpBar').style.width = Math.min(100, Math.max(0, (T - 15) / 90 * 100)) + '%'; $('#tpBar').style.background = T > 86 ? PAL.hot : T > 70 ? PAL.hazard : PAL.ok; drawCubes($('#cubes'), 6, Math.min(1, bp.p)); }
      tuneUpdate(); econUpdate(); logUpdate();
    }
  };
  WINS.console = {
    title: 'Miner console · all connected PCs',
    render() { if (consStyle() === 'classic') { WINS.console._cur = CONS_CLASSIC; body().innerHTML = styleBar() + '<div id="classicBox"></div>'; const keep = body(); body().querySelectorAll('[data-cstyle]').forEach(b => b.onclick = () => { ISO.cfg.consoleStyle = b.dataset.cstyle; ISO.saveCfg(); WINS.console.render(); }); const bar = body().firstChild; CONS_CLASSIC.render(); body().insertBefore(bar, body().firstChild); body().querySelectorAll('[data-cstyle]').forEach(b => b.onclick = () => { ISO.cfg.consoleStyle = b.dataset.cstyle; ISO.saveCfg(); WINS.console.render(); }); } else { WINS.console._cur = CONS_NEW; CONS_NEW.render(); } },
    update(f) { (WINS.console._cur || CONS_NEW).update(f); }
  };


  function drawKnob(S) {
    const c = $('#knob'); if (!c) return; const g = c.getContext('2d'); const W = c.width; g.clearRect(0, 0, W, W); const cx = W / 2, cy = W / 2, R = 62; const pr = Sim.predict(S.rig.oc);
    const a0 = Math.PI * 0.75, span = Math.PI * 1.5;
    for (let i = 0; i < 40; i++) { const o = i / 40; const p = Sim.predict(o); const risk = p ? Math.min(1, p.crashPerDay / 1.5 + Math.max(0, p.T - 75) / 20) : 0; g.strokeStyle = risk < 0.15 ? PAL.ok : risk < 0.5 ? PAL.hazard : PAL.hot; g.globalAlpha = o <= S.rig.oc + 0.001 ? 1 : 0.28; g.lineWidth = 9; g.beginPath(); g.arc(cx, cy, R, a0 + span * o, a0 + span * (o + 1 / 40) + 0.01); g.stroke(); }
    g.globalAlpha = 1; const ang = a0 + span * (S.rig.oc / 0.4); g.fillStyle = '#22262b'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 46, 0, 6.3); g.fill(); g.stroke();
    g.strokeStyle = PAL.amber; g.lineWidth = 4; g.beginPath(); g.moveTo(cx + Math.cos(ang) * 14, cy + Math.sin(ang) * 14); g.lineTo(cx + Math.cos(ang) * 40, cy + Math.sin(ang) * 40); g.stroke();
    g.fillStyle = '#c9ced4'; g.font = 'bold 15px Consolas,monospace'; g.textAlign = 'center'; g.fillText('+' + Math.round(S.rig.oc * 100) + '%', cx, cy + 6);
    const base = Sim.predict(0);
    if (pr && base) { $('#tGain').textContent = (g => (g >= 0 ? '+' : '') + g + '%')(Math.round((pr.hashMH / Math.max(1e-9, base.hashMH) - 1) * 100)); $('#tW').textContent = Math.round(pr.wall) + ' W'; const tt = $('#tT'); tt.textContent = pr.T.toFixed(0) + ' C'; tt.className = pr.T > 86 ? 'r' : pr.T > 75 ? 'w' : ''; const tc = $('#tC'); tc.textContent = pr.crashPerDay < 0.01 ? '<0.01' : fmt(pr.crashPerDay, 2); tc.className = pr.crashPerDay > 0.6 ? 'r' : pr.crashPerDay > 0.15 ? 'w' : 'g'; }
    else { ['tGain', 'tW', 'tT', 'tC'].forEach(i => $('#' + i).textContent = '-'); }
  }


  // ---------- GIGS (side hustles: PC repair, custom builds, tutoring) ----------
  WINS.gigs = {
    title: 'Gigs · side hustles', render() {
      const S = S0(); const offers = Sim.gigOffers(); const hrs = Sim.dayHours(S.t);
      let h = `<div class="card"><h3>Your time and reputation</h3><div class="grid3"><div class="kv"><small>Free hours today</small><b>${S.hoursLeft.toFixed(1)} / ${hrs}</b></div><div class="kv"><small>Reputation (pay x${(1 + S.rep / 50).toFixed(2)})</small><b>${Math.round(S.rep)}</b></div><div class="kv"><small>Gig income</small><b class="g">${usd(S.gigIncome)}</b></div></div><div class="hint" style="margin-top:4px">Class eats most weekdays (4 free hours); weekends give 9. The rig keeps mining while you work. Higher reputation raises pay and unlocks bigger jobs.</div>`;
      if (S.job) { const j = S.job; const f = Math.min(1, (S.t - j.start) / (j.end - j.start)); h += `<div style="margin-top:8px"><b>Working: ${esc(j.title)}</b> · pays ${usd(j.pay)}<div class="bar" style="margin-top:4px"><i id="gigBar" style="width:${f * 100}%;background:${PAL.amber}"></i></div></div>`; }
      h += '</div>';
      offers.forEach((o, i) => {
        const dis = o.done || S.job; const lbl = o.type === 'repair' ? 'Diagnose' : o.type === 'build' ? 'Spec the build' : 'Teach';
        h += `<div class="card" style="opacity:${o.done ? .45 : 1}"><div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(o.title)}</b><span class="price mono">${usd(o.pay)}</span></div><div class="hint">${o.type === 'repair' ? esc(o.sym) : o.type === 'build' ? 'Customer wants ≥ ' + o.arch.ram + ' GB RAM' + (o.arch.mh ? ', CPU ≥ ' + o.arch.mh + ' MH/s class' : '') + (o.arch.gpu && Sim.PART.gpu_5850.rel <= S.t ? ', a graphics card' : '') + ', licensed Winders. They pay ' + usd(o.pay) + '; you buy the parts.' : 'A steady session. No puzzle, just time.'}</div><div style="margin-top:6px;display:flex;gap:6px;align-items:center"><span class="dim" style="font-size:11px">${o.hours} h</span>`;
        if (o.type === 'tutor') h += `<button class="btn go" data-gig="${i}" data-m="do" ${dis ? 'disabled' : ''}>Teach</button>`;
        else h += `<button class="btn go" data-gig="${i}" data-m="play" ${dis ? 'disabled' : ''}>${lbl}</button><button class="btn" data-gig="${i}" data-m="auto" ${dis ? 'disabled' : ''} title="${o.type === 'repair' ? 'Auto: 70% pay, takes 1.5x the time' : 'Auto build: cheapest compliant parts, 85% pay, 1.5x the time'}">Auto</button>`;
        h += '</div></div>';
      });
      h += '<div class="hint">Auto options skip the puzzle for less pay and more time.</div>';
      body().innerHTML = h;
      body().querySelectorAll('[data-gig]').forEach(b => b.onclick = () => gigAction(+b.dataset.gig, b.dataset.m));
    }
  };
  let gigKey = '';
  function gigsRefresh() { const S = S0(); const off = Sim.gigOffers(); const key = JSON.stringify([S.job && S.job.end, S.hoursLeft, S.offersDay, off.map(o => !!o.done), Math.floor(S.rep)]); if (key !== gigKey) { gigKey = key; WINS.gigs.render(); } else if (S.job) { const b = $('#gigBar'); if (b) b.style.width = Math.min(100, (S.t - S.job.start) / (S.job.end - S.job.start) * 100) + '%'; } }
  function gigAction(i, m) {
    const S = S0(); const o = Sim.gigOffers()[i]; if (!o || o.done) return;
    if (o.type === 'tutor') { const r = Sim.startJob(o, { pay: o.pay, rep: 1 }); if (!r.ok) toast(r.err, 'bad'); else tone([520, 660], .08, 'triangle'); WINS.gigs.render(); hud(); return; }
    if (m === 'auto') {
      if (o.type === 'repair') { const hrs = Math.ceil(o.hours * 1.5 * 2) / 2; const r = Sim.startJob(o, { pay: o.pay * 0.7, hours: hrs, rep: 0 }); if (!r.ok) toast(r.err, 'bad'); else toast('Working through it the slow way', 'ok'); }
      else { const a = Sim.autoSpec(o.arch); if (!a) { toast('No compliant parts available yet', 'bad'); return; } const r = Sim.startJob(o, { pay: o.pay * 0.85, hours: 4.5, cost: a.cost, rep: 0 }); if (!r.ok) toast(r.err, 'bad'); else toast('Auto build: parts bought for ' + usd(a.cost) + ', pays ' + usd(o.pay * 0.85), 'ok'); }
      WINS.gigs.render(); hud(); return;
    }
    if (o.type === 'repair') openRepair(o); else openBuild(o);
  }
  function openRepair(o) {
    const S = S0(); if (speed > 1) setSpeed(1); let removed = null; let tested = false; $('#mg').classList.add('open'); MG = { id: 'gig' };
    const draw = () => {
      mgBox().innerHTML = `<h2>${esc(o.title)}</h2><p><b>Symptom:</b> ${esc(o.sym)}</p><p class="hint">What is wrong with it? A wrong call earns less and costs reputation.</p><div style="display:flex;flex-direction:column;gap:6px">${o.options.map(c => `<button class="btn" data-pick="${c}" style="text-align:left;padding:8px 10px;${c === removed ? 'opacity:.3;text-decoration:line-through' : ''}" ${c === removed ? 'disabled' : ''}>${esc(Sim.CAUSES[c])}</button>`).join('')}</div><div style="margin-top:10px;display:flex;gap:6px"><button class="btn" id="rpTest" ${tested || S.hoursLeft < o.hours + 0.5 ? 'disabled' : ''}>Run a quick test (30 min) · rules out one</button><button class="btn" id="rpCancel">Cancel</button></div>`;
      mgBox().querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { const ok = b.dataset.pick === o.cause; const extra = tested ? 0.5 : 0; const r = Sim.startJob(o, { pay: ok ? o.pay : o.pay * 0.4, rep: ok ? 2 : -3, hours: o.hours + extra }); if (!r.ok) { toast(r.err, 'bad'); return; } toast(ok ? 'Correct: ' + Sim.CAUSES[o.cause] + '. Fixed it.' : 'Wrong call. It was: ' + Sim.CAUSES[o.cause], ok ? 'ok' : 'bad'); tone(ok ? [520, 780] : [200, 150], .1, ok ? 'triangle' : 'sawtooth'); closeMG(); WINS.gigs.render && openWin === 'gigs' && WINS.gigs.render(); });
      const t = $('#rpTest'); if (t) t.onclick = () => { if (!Sim.spendHours(0.5)) return; tested = true; const wrong = o.options.filter(c => c !== o.cause); removed = wrong[Math.floor(Math.random() * wrong.length)]; draw(); };
      $('#rpCancel').onclick = closeMG;
    };
    draw();
  }
  function openBuild(o) {
    const S = S0(); if (speed > 1) setSpeed(1); $('#mg').classList.add('open'); MG = { id: 'gig' }; const a = o.arch; const sel = { cpu: '', mobo: '', ram: '', hdd: '', psu: '', case: '', os: 'os_win', cooler: 'cool_stock', gpus: [] };
    const gpuReq = a.gpu && Sim.PART.gpu_5850.rel <= S.t; const avail = c => Sim.PARTS.filter(p => p.cat === c && p.rel <= S.t && !p.free && (c !== 'os' || p.id === 'os_win'));
    const slots = [['case', 'Case'], ['mobo', 'Motherboard'], ['cpu', 'CPU'], ['ram', 'RAM'], ['hdd', 'Storage'], ['psu', 'PSU']]; if (gpuReq) slots.push(['gpu', 'Graphics card']);
    const draw = () => {
      const cost = ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case'].reduce((t, k) => t + (sel[k] ? Sim.PART[sel[k]].price : 0), 0) + 110 + sel.gpus.reduce((t, g) => t + Sim.PART[g].price, 0);
      const full = ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case'].every(k => sel[k]); const chk = full ? Sim.checkBuild(sel) : { ok: false, errs: ['Pick every part'] };
      const cpu = sel.cpu ? Sim.PART[sel.cpu] : null, ram = sel.ram ? Sim.PART[sel.ram] : null; const reqs = [['RAM ≥ ' + a.ram + ' GB', ram && ram.gb >= a.ram]]; if (a.mh) reqs.push(['CPU ≥ ' + a.mh + ' MH/s class', cpu && cpu.mh >= a.mh]); reqs.push(['Licensed Winders (included, $110)', true]); if (gpuReq) reqs.push(['Graphics card', sel.gpus.length > 0]);
      const met = reqs.every(r => r[1]); const pay = met ? o.pay : Math.round(o.pay * 0.6); const margin = pay - cost;
      mgBox().innerHTML = `<h2>${esc(o.title)}</h2><div class="hint">Customer pays ${usd(o.pay)} if the spec is met (60% if not). You buy the parts now.</div>` + slots.map(([k, n]) => k === 'gpu' ? `<div class="sw"><label>${n}</label><select data-s="gpu"><option value="">none</option>${avail('gpu').map(p => `<option value="${p.id}" ${sel.gpus[0] === p.id ? 'selected' : ''}>${esc(p.name)} · ${usd(p.price)}</option>`).join('')}</select></div>` : `<div class="sw"><label>${n}</label><select data-s="${k}"><option value="">pick</option>${avail(k).map(p => `<option value="${p.id}" ${sel[k] === p.id ? 'selected' : ''}>${esc(p.name)} · ${usd(p.price)}</option>`).join('')}</select></div>`).join('')
        + `<div style="margin-top:6px">${reqs.map(r => `<div class="${r[1] ? 'ok' : 'err'}">${r[1] ? '✔' : '✖'} ${esc(r[0])}</div>`).join('')}${chk.errs.map(e => `<div class="err">✖ ${esc(e)}</div>`).join('')}</div><div class="grid3" style="margin-top:8px"><div class="kv"><small>Parts cost</small><b>${usd(cost)}</b></div><div class="kv"><small>You are paid</small><b>${usd(pay)}</b></div><div class="kv"><small>Margin</small><b class="${margin >= 0 ? 'g' : 'r'}">${usd(margin)}</b></div></div><div style="margin-top:10px;display:flex;gap:6px"><button class="btn go" id="bdGo" ${chk.ok && cost <= S.cash ? '' : 'disabled'}>Buy parts and build (3 h)</button><button class="btn" id="bdCancel">Cancel</button></div>`;
      mgBox().querySelectorAll('[data-s]').forEach(s => s.onchange = () => { if (s.dataset.s === 'gpu') sel.gpus = s.value ? [s.value] : []; else sel[s.dataset.s] = s.value; draw(); });
      $('#bdCancel').onclick = closeMG;
      $('#bdGo').onclick = () => { const r = Sim.startJob(o, { pay, cost, rep: met ? 3 : 0 }); if (!r.ok) { toast(r.err, 'bad'); return; } toast('Parts ordered and building. Margin ' + usd(margin), 'ok'); closeMG(); if (openWin === 'gigs') WINS.gigs.render(); };
    };
    draw();
  }

  function stakeUI() {
    const el = $('#wStk'); if (!el) return; const S = S0(), st = Sim.stk();
    if (!el.dataset.init) {
      el.dataset.init = 1;
      el.innerHTML = `<div class="hint" style="margin:0 0 6px">Locked coins can't be sold, but they earn a yearly rate paid in BTC, added daily. Longer locks pay more. Flexible can be withdrawn any time. Withdrawing a lock early returns your coins but forfeits the interest.</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><select id="stkPlan" class="btn">${Sim.STAKE.map(t => `<option value="${t.id}">${t.name} · ${(Sim.stakeApr(t) * 100).toFixed(1)}%/yr</option>`).join('')}</select><input id="stkAmt" type="number" min="0" step="0.01" placeholder="BTC amount" style="width:110px;background:#0a0b0c;color:var(--amber);border:1px solid var(--edge);padding:5px"><button class="btn" data-sf="0.25">25%</button><button class="btn" data-sf="0.5">50%</button><button class="btn" data-sf="1">All</button><button class="btn go" id="stkGo">Stake</button></div><div class="hint" id="stkInfo"></div><div id="wStkPos"></div>`;
      el.querySelectorAll('[data-sf]').forEach(b => b.onclick = () => { $('#stkAmt').value = (S0().btc * +b.dataset.sf).toFixed(6); });
      $('#stkGo').onclick = () => { const r = Sim.stakeStart($('#stkPlan').value, +$('#stkAmt').value || 0); if (!r.ok) toast(r.err, 'bad'); else { toast('Staked', 'ok'); tone([440, 660], .07, 'triangle'); $('#stkAmt').value = ''; } el._sig = ''; stakeUI(); hud(); };
    }
    $('#stkInfo').textContent = 'Wallet ' + fmtBTC(S.btc) + ' BTC · staked ' + fmtBTC(Sim.stakeBtc()) + ' BTC · lifetime interest paid ' + fmtBTC(st.earned) + ' BTC';
    const sig = st.pos.map(q => q.id + ':' + Math.floor((q.end ? q.end - S.t : 0) / 1440) + ':' + q.acc.toFixed(6)).join('|');
    if (sig === el._sig) return; el._sig = sig; const box = $('#wStkPos');
    box.innerHTML = st.pos.length ? '<table class="t" style="margin-top:6px">' + st.pos.map(q => { const t = Sim.STAKE.find(x => x.id === q.tid), left = q.end ? Math.max(0, Math.ceil((q.end - S.t) / 1440)) : 0, tot = t.days || 1, pc = q.end ? 100 - left / tot * 100 : 0; return `<tr><td>${fmtBTC(q.amt)} BTC <span class="dim">· ${t.name} · ${(q.apr * 100).toFixed(1)}%</span><div class="bar" style="margin-top:3px"><i style="width:${q.end ? pc : 100}%;background:var(--amber)"></i></div></td><td class="dim" style="font-size:11px">${q.end ? left + ' d left' : 'flexible'}<br>+${fmtBTC(q.acc)} earned</td><td class="r"><button class="btn" data-sw="${q.id}">${q.end && S.t < q.end ? 'Withdraw early' : 'Withdraw'}</button></td></tr>`; }).join('') + '</table>' : '<div class="dim" style="margin-top:6px">Nothing staked.</div>';
    box.querySelectorAll('[data-sw]').forEach(b => b.onclick = () => { const r = Sim.stakeWithdraw(+b.dataset.sw); if (r.ok) toast(r.locked ? 'Withdrew early, interest forfeited' : 'Paid out ' + fmtBTC(r.back) + ' BTC', r.locked ? '' : 'ok'); el._sig = ''; stakeUI(); hud(); });
  }
  // ---------- WALLET ----------
  WINS.wallet = {
    title: 'Wallet · exchange', render() {
      body().innerHTML = `<div class="card"><h3>Balances</h3><div class="grid3"><div class="kv"><small>Cash</small><b id="wCash">-</b></div><div class="kv"><small>BTC</small><b id="wBtc">-</b></div><div class="kv"><small>BTC value</small><b id="wVal">-</b></div></div></div>
      <div class="card"><h3>Price · last 120 days + today</h3><canvas class="cv" id="pCv" width="440" height="110"></canvas><div class="grid3" style="margin-top:6px"><div class="kv"><small>Price now</small><b id="wP">-</b></div><div class="kv"><small>Lifetime mined</small><b class="d" id="wLife">-</b></div><div class="kv"><small>Power bills paid</small><b class="d" id="wBills">-</b></div></div></div>
      <div class="card"><h3>Exchange</h3><div id="wEx"></div></div>
      <div class="card"><h3>Staking · lock BTC, earn interest in BTC</h3><div id="wStk"></div></div>
      <div class="card"><h3>Pool</h3><div class="hint" id="wPool"></div></div>`;
      WINS.wallet.update();
    },
    update() {
      if (!$('#wCash')) return; const S = S0(); const p = Sim.priceAt(S.t);
      $('#wCash').textContent = usd(S.cash); $('#wBtc').textContent = fmtBTC(S.btc); $('#wVal').textContent = p > 0 ? usd(S.btc * p) : 'no market';
      $('#wP').textContent = fmtPrice(p); $('#wLife').textContent = fmtBTC(S.btcLife) + ' BTC'; $('#wBills').textContent = usd(S.powerBill);
      const open = Sim.exchangeOpen(S.t);
      if (!WINS.wallet._ex || WINS.wallet._exOpen !== open) { WINS.wallet._exOpen = open; WINS.wallet._ex = 1; $('#wEx').innerHTML = open ? '<div class="hint" style="margin:0 0 4px">SELL BTC for cash</div><div style="display:flex;gap:6px"><button class="btn" data-s="0.25">Sell 25%</button><button class="btn" data-s="0.5">Sell 50%</button><button class="btn" data-s="1">Sell all</button></div><div class="hint" style="margin:10px 0 4px">BUY BTC with cash</div><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-b="100">Buy $100</button><button class="btn" data-b="500">Buy $500</button><button class="btn" data-b="1000">Buy $1,000</button><button class="btn" data-b="all">Buy with all cash</button></div><div class="hint">0.5% fee both ways. Position caps and trading come later.</div>' : '<div class="dim">No exchange yet. Coins have no market price until mid-2010 (the first rate was 1,309 BTC per dollar, in Oct 2009, between hobbyists). Keep mining.</div>'; $('#wEx').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const r = Sim.sell(S0().btc * +b.dataset.s); if (!r.ok) toast(r.err, 'bad'); else toast('+' + usd(r.usd), 'ok'); hud(); }); $('#wEx').querySelectorAll('[data-b]').forEach(b => b.onclick = () => { const amt = b.dataset.b === 'all' ? S0().cash : +b.dataset.b; const r = Sim.buyBtc(amt); if (!r.ok) toast(r.err, 'bad'); else toast('Bought ' + fmtBTC(r.btc) + ' BTC for ' + usd(amt), 'ok'); hud(); }); }
      stakeUI();
      $('#wPool').textContent = Sim.swState().pool ? 'Pool balance ' + fmt(S.poolBal, 4) + ' BTC · paid out ' + fmt(S.poolPaid, 3) + ' BTC' : 'Pools unlock Dec 2010.';
      // chart
      const c = $('#pCv'); if (!c) return; const g = c.getContext('2d'); g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, c.width, c.height);
      const i = Sim.rawIdx(S.t); const n = 120; const arr = []; for (let k = Math.max(0, i - n); k < i && k <= Sim.LAST_IDX; k++) arr.push(DATA.close[k]); arr.push(p);
      const mx = Math.max(...arr, 1e-9), mn = Math.min(...arr); g.strokeStyle = PAL.amber; g.lineWidth = 1.5; g.beginPath();
      arr.forEach((v, k) => { const x = k / (arr.length - 1 || 1) * (c.width - 10) + 5, y = c.height - 8 - (mx > mn ? (v - mn) / (mx - mn) : 0.5) * (c.height - 16); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
      g.fillStyle = PAL.dim; g.font = '10px monospace'; g.fillText(fmtPrice(mx), 4, 11); g.fillText(fmtPrice(mn), 4, c.height - 2);
    }
  };

  // ---------- LOG ----------
  WINS.log = { title: 'Event log', render() { const S = S0(); body().innerHTML = '<div class="mono" style="font-size:12px">' + S.log.slice().reverse().map(l => `<div class="k-${l.kind}">${Sim.fmtDate(l.t)} ${Sim.fmtTime(l.t)}  ${esc(l.msg)}</div>`).join('') + '</div>'; } };



  // ---------- CITY: backpack, stash, stores ----------
  const STORE_HOURS = { hw: [8, 18], cs: [9, 19], courier: [7, 21] };
  function hourNow() { const d = Sim.dateOf(S0().t); return d.getUTCHours() + d.getUTCMinutes() / 60; }
  function storeIsOpen(win) { const hrs = STORE_HOURS[win]; if (!hrs || ISO.cfg.storesOpen) return true; const h = hourNow(); return h >= hrs[0] && h < hrs[1]; }
  function packCard() {
    const S = S0(), used = Sim.packUsed(), cap = Sim.packCap(); const ids = Object.keys(S.pack.items);
    const nm = id => Sim.HW[id] ? Sim.HW[id].name : Sim.PART[id].name;
    return `<div class="card"><h3>Backpack · ${used}/${cap} slots</h3><div class="bar"><i style="width:${Math.min(100, used / cap * 100)}%;background:${used >= cap ? 'var(--bad)' : 'var(--ok)'}"></i></div><div style="font-size:12px;margin-top:6px">${ids.length ? ids.map(k => `${S.pack.items[k]} x ${esc(nm(k))} <span class="dim">(${Sim.slotsOf(k) * S.pack.items[k]} slots)</span>`).join('<br>') : '<span class="dim">Empty.</span>'}</div></div>`;
  }
  WINS.stash = {
    title: 'Stash shelves', render() {
      const S = S0(); let h = packCard();
      h += `<div style="margin-bottom:8px"><button class="btn go" id="unload" ${Sim.packUsed() ? '' : 'disabled'}>Unload backpack into the stash</button></div>`;
      const inv = Object.keys(S.inv).filter(k => S.inv[k] > 0), mats = Object.keys(S.hw.mats).filter(k => S.hw.mats[k] > 0), tools = Object.keys(S.hw.tools);
      h += '<div class="card"><h3>Parts</h3><div style="font-size:12px">' + (inv.length ? inv.map(k => { const v = Sim.recycleValue(k); return `<div style="display:flex;justify-content:space-between;gap:6px;align-items:center;margin:2px 0"><span>${S.inv[k]} x ${esc(Sim.PART[k].name)}</span><span style="white-space:nowrap"><button class="btn" data-r1="${k}">Recycle 1 +${usd(v)}</button> <button class="btn" data-ra="${k}">All +${usd(v * S.inv[k])}</button></span></div>`; }).join('') : '<span class="dim">Empty</span>') + '</div></div>';
      h += '<div class="card"><h3>Workshop</h3><div style="font-size:12px"><b>Tools:</b> ' + (tools.length ? tools.map(k => esc(Sim.HW[k].name)).join(', ') : '<span class="dim">none yet</span>') + '<br><b>Materials:</b> ' + (mats.length ? mats.map(k => `${S.hw.mats[k]} x ${esc(Sim.HW[k].name)} <button class="btn" data-hm="${k}" title="Sell all for 30% of price">Sell +${usd(Math.max(1, Math.round(Sim.HW[k].price * .3)) * S.hw.mats[k])}</button>`).join('<br>') : '<span class="dim">none yet</span>') + '<div class="hint">Tools can be sold too (30% of price), but you need them for racks and workshop upgrades: ' + (tools.length ? tools.map(k => `<button class="btn" data-ht="${k}">Sell ${esc(Sim.HW[k].name)} +${usd(Math.round(Sim.HW[k].price * .3))}</button>`).join(' ') : '') + '</div></div></div>';
      h += '<div class="hint">Backpack space is limited, so big parts need several trips.</div>';
      body().innerHTML = h;
      const rr = (f) => { const r = f(); if (r.ok) toast('Recycled for ' + usd(r.usd), 'ok'); WINS.stash.render(); hud(); };
      body().querySelectorAll('[data-r1]').forEach(x => x.onclick = () => rr(() => Sim.recycle(x.dataset.r1, 1)));
      body().querySelectorAll('[data-ra]').forEach(x => x.onclick = () => rr(() => Sim.recycle(x.dataset.ra, S.inv[x.dataset.ra])));
      body().querySelectorAll('[data-hm]').forEach(x => x.onclick = () => rr(() => Sim.recycleHw(x.dataset.hm, 999)));
      body().querySelectorAll('[data-ht]').forEach(x => x.onclick = () => rr(() => Sim.recycleHw(x.dataset.ht, 1)));
      const ub = $('#unload'); if (ub) ub.onclick = () => { const n = Sim.unloadPack(); toast('Unloaded ' + n + ' items', 'ok'); tone([520, 780], .08, 'triangle'); WINS.stash.render(); hud(); };
    }
  };
  let csTab = 'server';
  function storeRow(id, name, desc, price, slots, owned, out) {
    return `<tr style="${out ? 'opacity:.4' : ''}"><td>${esc(name)}<div class="hint" style="margin:0;text-transform:none;letter-spacing:0">${esc(desc)}</div></td><td class="dim" style="font-size:11px">${slots ? slots + ' slot' + (slots > 1 ? 's' : '') : 'no slots'}</td><td class="price r">${usd(price)}</td><td class="r">${owned ? '<span class="ok" style="font-size:11px">Owned</span>' : out ? '<span class="dim" style="font-size:10px">' + out + '</span>' : `${slots === 0 && false ? '' : `<input type="number" min="1" max="999" value="1" data-sbq="${id}" style="width:44px;text-align:center" title="How many"> `}<button class="btn" data-sb="${id}">Buy</button>`}</td></tr>`;
  }
  function bindStore(win) {
    body().querySelectorAll('[data-sbq]').forEach(i => i.onkeydown = e => e.stopPropagation());
    body().querySelectorAll('[data-sb]').forEach(b => b.onclick = () => { const qi = body().querySelector('[data-sbq="' + b.dataset.sb + '"]'), n = Math.max(1, Math.min(999, Math.floor(+(qi && qi.value) || 1))); let r = Sim.storeBuy(b.dataset.sb, win), got = r.ok ? 1 : 0; while (r.ok && got < n) { const r2 = Sim.storeBuy(b.dataset.sb, win); if (!r2.ok) { r = Object.assign({}, r, { warn: r2.err }); break; } got++; } if (r.warn) toast('Bought ' + got + ' of ' + n + ': ' + r.warn, 'bad'); if (!r.ok) toast(r.err, 'bad'); else { tone([660, 880], .08, 'triangle'); toast('+ ' + (Sim.HW[b.dataset.sb] ? Sim.HW[b.dataset.sb].name : Sim.PART[b.dataset.sb].name) + ' (' + Sim.packUsed() + '/' + Sim.packCap() + ' slots)', 'ok'); } hud(); WINS[win].render(); });
    const ub = $('#storeUnload'); if (ub) ub.onclick = () => { };
  }
  WINS.hw = {
    title: 'Ironwood Hardware · open 8:00 to 18:00', render() {
      const S = S0(); let h = packCard();
      const group = (title, kind) => { let t = `<div class="card"><h3>${title}</h3><table class="t">`; Object.keys(Sim.HW).filter(k => Sim.HW[k].kind === kind).forEach(k => { const it = Sim.HW[k]; const owned = kind === 'tool' ? !!(S.hw.tools[k] || S.pack.items[k]) : k === 'wagon' ? S.wagon : false; t += storeRow(k, it.name, it.desc, it.price, it.slots, owned); }); return t + '</table></div>'; };
      h += group('Tools (buy once)', 'tool') + group('Rack materials', 'mat') + group('Gear', 'gear');
      h += '<div class="hint">Everything you buy goes in your backpack. Walk home and unload it at the stash shelves. A rack needs 3 tools + frame kit, boards, bolts and a power strip.</div>';
      body().innerHTML = h; bindStore('hw');
    }
  };
  WINS.cs = {
    title: 'ByteBarn Computers · open 9:00 to 19:00', render() {
      const S = S0(), t = S.t; const tabs = [['server', 'Servers']].concat(SHOP_TABS);
      let h = packCard() + '<div class="tabs">' + tabs.map(([k, n]) => `<button class="btn ${k === csTab ? 'on' : ''}" data-ctab="${k}">${n}</button>`).join('') + '</div>';
      if (csTab === 'ctrl') {
        h += '<table class="t">' + Object.keys(Sim.HW).filter(k => Sim.HW[k].kind === 'ctrl').map(k => { const it = Sim.HW[k]; return storeRow(k, it.name, it.desc, it.price, 0, (S.ctrl || 0) >= it.tier); }).join('') + '</table><div class="hint">Installed on the spot by the shop. You need at least two machines on your network. It watches every machine on every rack.</div>';
        body().innerHTML = h; bindStore('cs'); body().querySelectorAll('[data-ctab]').forEach(b => b.onclick = () => { csTab = b.dataset.ctab; WINS.cs.render(); }); return;
      }
      h += '<table class="t">';
      const items = Sim.PARTS.filter(p => p.cat === csTab && !p.free); let shown = 0;
      items.forEach(p => { const out = p.rel > t; if (out && p.rel - t > 1440 * 150) return; shown++; h += storeRow(p.id, p.name, specOf(p), Math.round(p.price * 1.08), Sim.slotsOf(p.id), false, out ? Sim.fmtDate(p.rel).slice(0, 7) : ''); });
      if (!shown) h += '<tr><td class="dim">Nothing released in this category yet.</td></tr>';
      h += '</table><div class="hint">Walk-in prices are 8% over the online shop, but you take it home today. Server gear is only sold here.</div>';
      body().innerHTML = h; bindStore('cs'); body().querySelectorAll('[data-ctab]').forEach(b => b.onclick = () => { csTab = b.dataset.ctab; WINS.cs.render(); });
    }
  };


  // ---------- COURIER RUNS
  function cDue(p) { const left = p.due - S0().t; return left <= 0 ? '<span class="bad">late</span>' : Math.floor(left / 60) + 'h ' + Math.round(left % 60) + 'm'; }
  WINS.courier = {
    title: 'Swift Courier Depot', render() {
      const remote = openWin === 'courierhq'; const S = S0(), c = Sim.cst(), offers = remote ? [] : Sim.courierOffers(), used = Sim.courierUsed(), cap = Sim.courierCap();
      let h = `<div class="card"><h3>Courier rank · ${c.rep} on-time · ${c.done} delivered · ${usd(c.earned)} earned</h3><div class="hint" style="margin:0">Pick parcels, load them into your ride, then walk (or ride) to each drop-off. The cyan marker and the compass at the top point the way. Pay grows with distance and parcel size, and late parcels pay half.</div></div>`;
      h = h.replace(/<\/div>$/, '') + (() => { const o = Sim.courierNext()[0]; return o ? `<div style="margin-top:6px;font-size:12px">Next unlock: ${esc(o.label)} <span class="dim">${o.have} / ${o.need} XP</span><div class="bar"><i style="width:${Math.min(100, o.have / o.need * 100)}%"></i></div></div>` : ''; })() + '</div>';
      const i1 = h.length;
      // vehicles
      h += '<div class="card"><h3>Your ride</h3><table class="t">';
      Sim.VEH_ORDER.forEach(k => {
        const v = Sim.VEH[k], own = c.own[k], cur = c.veh === k, up = c.up[k] || 0, why = v.req && !c.own[v.req] ? 'needs ' + Sim.VEH[v.req].name : (v.rep && c.rep < v.rep ? 'needs ' + v.rep + ' on-time' : '');
        h += `<tr style="${own ? '' : 'opacity:.75'}"><td><b>${esc(v.name)}</b>${cur ? ' <span class="ok">· in use</span>' : ''}<div class="hint" style="margin:0;text-transform:none;letter-spacing:0">Carries ${Sim.vehCap(k)} units · ${v.spd}x speed · upgrade level ${up}/3</div></td><td class="r">${own ? (cur ? '' : `<button class="btn" data-use="${k}">Use</button> `) + (up < 3 ? `<button class="btn" data-up="${k}">${esc(v.up)} ${usd(Sim.vehUpCost(k))}</button>` : '<span class="dim">maxed</span>') : why ? `<span class="dim" style="font-size:11px">${esc(why)}</span> <button class="btn" disabled>${usd(v.price)}</button>` : `<button class="btn go" data-buyv="${k}">Buy ${usd(v.price)}</button>`}</td></tr>`;
      });
      h += '</table></div>';
      const i2 = h.length;
      // fleet
      const maxed = c.drivers.length >= Sim.drvMax() && Sim.drvMax() >= 12; const hdr = `Hired drivers · ${c.drivers.length}/${Sim.drvMax()}${c.fleetLast != null ? ' · last day ' + (c.fleetLast >= 0 ? '+' : '-') + usd(Math.abs(c.fleetLast)) : ''}`;
      h += maxed ? `<details class="card"><summary style="cursor:pointer"><b>${hdr}</b> <span class="dim">maxed</span></summary>` : `<div class="card"><h3>${hdr}</h3>`; h += `<div class="hint" style="margin:0 0 4px">Drivers run routes on their own every game day and you keep the profit after wages. Fleet slots grow with your on-time rank. Breakdowns happen about 1 day in 25.</div><table class="t">`;
      c.drivers.forEach(dr => { const d = Sim.DRV[dr.tier]; h += `<tr><td><b>${esc(dr.name)}</b> <span class="dim">${esc(d.name)} · ${d.cap} units x ${d.trips} trip${d.trips > 1 ? 's' : ''}</span></td><td class="dim" style="font-size:11px">${dr.days} days · ${usd(dr.earned)} net${dr.idle ? ' · idle ' + dr.idle + ' (unpaid)' : ''}</td><td class="r"><button class="btn" data-fire="${dr.id}">Fire</button></td></tr>`; });
      Sim.DRV_ORDER.forEach(k => { const d = Sim.DRV[k]; h += `<tr style="opacity:.92"><td>Hire a <b>${esc(d.name)}</b><div class="hint" style="margin:0;text-transform:none;letter-spacing:0">Wage ${usd(d.wage)}/day · about ${usd(Sim.drvNet(k))}/day net</div></td><td></td><td class="r"><button class="btn go" data-hire="${k}">${usd(d.hire)}</button></td></tr>`; });
      h += maxed ? '</table></details>' : '</table></div>';
      const i3 = h.length;
      // load
      h += `<div class="card"><h3>Loaded · ${used}/${cap} units</h3><div class="bar"><i style="width:${Math.min(100, used / cap * 100)}%;background:${used >= cap ? 'var(--bad)' : 'var(--ok)'}"></i></div>`;
      if (c.load.length) {
        const plan = Sim.courierAutoPlan(c.load);
        h += '<table class="t" style="margin-top:6px">' + c.load.map(p => `<tr><td>${esc(p.kname)} (${p.size}) to <b>${esc(p.dest)}</b><div class="hint" style="margin:0;text-transform:none;letter-spacing:0">${esc(p.zone)} · ${p.dist} tiles</div></td><td class="price r">${usd(p.pay)}</td><td class="dim" style="font-size:11px">${cDue(p)}</td><td class="r"><button class="btn" data-drop="${p.id}">Drop</button></td></tr>`).join('') + '</table>';
        h += `<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn go" id="cStart">Start route (auto-drive, watch)</button><button class="btn" id="cGo">Go deliver myself (close)</button><button class="btn" id="cAuto">Auto: send a runner, ${usd(plan.pay)} (55% pay, ${Math.round(plan.mins / 60 * 10) / 10} h)</button></div>`;
      } else h += '<div class="dim" style="margin-top:6px">Nothing loaded.</div>';
      h += '</div>';
      // board
      h += '<div class="card"><h3>Today\'s parcels</h3><table class="t">' + (offers.length ? offers.map(o => `<tr><td>${esc(o.kname)} <span class="dim">(${o.size} unit${o.size > 1 ? 's' : ''})</span> to <b>${esc(o.dest)}</b><div class="hint" style="margin:0;text-transform:none;letter-spacing:0">${esc(o.zone)} · ${o.dist} tiles · due in ${o.hrs} h</div></td><td class="price r">${usd(o.pay)}</td><td class="r"><button class="btn" data-ld="${o.id}" ${used + o.size > cap ? 'disabled' : ''}>Load</button></td></tr>`).join('') : '<tr><td class="dim">No parcels today.</td></tr>') + '</table><div class="hint">New parcels every game day. A bigger ride carries more units per trip, so each trip pays more.</div></div>';
      if (remote) h = h.slice(0, i1) + h.slice(i2, i3) + '<div class="hint">Picking up parcels and switching rides happens at the depot. Hiring and firing drivers works from home.</div>';
      body().innerHTML = h; const b = body();
      b.querySelectorAll('[data-ld]').forEach(x => x.onclick = () => { const r = Sim.courierLoad(x.dataset.ld); if (!r.ok) toast(r.err, 'bad'); else tone([520, 700], .06, 'triangle'); refreshWin(); });
      b.querySelectorAll('[data-drop]').forEach(x => x.onclick = () => { Sim.courierUnload(x.dataset.drop); refreshWin(); });
      b.querySelectorAll('[data-use]').forEach(x => x.onclick = () => { const r = Sim.courierUse(x.dataset.use); if (!r.ok && r.err) toast(r.err, 'bad'); refreshWin(); hud(); });
      b.querySelectorAll('[data-up]').forEach(x => x.onclick = () => { const r = Sim.courierUp(x.dataset.up); if (!r.ok) toast(r.err, 'bad'); else { toast('Upgraded', 'ok'); tone([440, 660, 880], .07, 'triangle'); } refreshWin(); hud(); });
      b.querySelectorAll('[data-buyv]').forEach(x => x.onclick = () => { const r = Sim.courierBuy(x.dataset.buyv); if (!r.ok) toast(r.err, 'bad'); else { toast('Bought', 'ok'); tone([440, 660, 880], .07, 'triangle'); } refreshWin(); hud(); });
      const st = $('#cStart'); if (st) st.onclick = () => { closeWindow(); ISO.startRoute(); };
      b.querySelectorAll('[data-hire]').forEach(x => x.onclick = () => { const r = Sim.drvHire(x.dataset.hire); if (!r.ok) toast(r.err, 'bad'); else { toast('Hired', 'ok'); tone([440, 660, 880], .07, 'triangle'); } refreshWin(); hud(); });
      b.querySelectorAll('[data-fire]').forEach(x => x.onclick = () => { Sim.drvFire(+x.dataset.fire); refreshWin(); });
      const go = $('#cGo'); if (go) go.onclick = () => closeWindow();
      const au = $('#cAuto'); if (au) au.onclick = () => {
        const r = Sim.courierAutoLoaded(); if (!r.ok) return; closeWindow(); toast('A runner took the load (' + Math.round(r.plan.mins / 60 * 10) / 10 + ' h)', 'ok');
        for (let m = 0; m < r.plan.mins; m += 5) Sim.step(Math.min(5, r.plan.mins - m)); Sim.courierAutoDone(r.list, r.plan); toast('Runner done: +' + usd(r.plan.pay), 'ok'); tone([520, 780], .08, 'triangle'); hud();
      };
    }
  };
  WINS.asst = {
    title: 'Assistant (laptop)', render() {
      const S = S0(), A = Sim.asst(); let h = '';
      if (!A.hired) h += `<div class="card"><h3>Hire an assistant</h3><div class="dim" style="font-size:12px">Gives you hands. Pick jobs from a board: replace worn parts rack by rack, or buy materials and build or upgrade racks for you. $1,500 to hire, $${A.wage} a day. Parts and materials they buy carry a small buying fee.</div><div style="margin-top:8px"><button class="btn go" id="asHire" ${S.cash >= 1500 ? '' : 'disabled'}>Hire for ${usd(1500)}</button></div></div>`;
      else {
        const R = A.repl, B = A.build, ti = Sim.RACK_TYPES;
        h += `<div class="card"><h3>Your assistant</h3><div class="grid3">${bzKv('Wage', usd(A.wage) + '/day')}${bzKv('Parts replaced', A.st.swapped)}${bzKv('Racks built / upgraded', A.st.built + ' / ' + A.st.upgraded)}${bzKv('Spent on jobs', usd(A.st.spent))}${bzKv('Days worked', A.st.days)}${bzKv('Status', A.stuck ? 'waiting' : 'working', A.stuck ? 'bad' : 'ok')}</div>${A.stuck ? `<div class="bad" style="font-size:12px;margin-top:4px">${esc(A.stuck)}</div>` : ''}<div style="margin-top:6px"><button class="btn danger" id="asFire">Let go</button></div></div>`;
        h += `<div class="card"><h3>Job: part replacement</h3><div class="dim" style="font-size:12px">Each day the assistant walks every rack, swaps parts at or above the wear limit (spares first, otherwise buys at +8%) and starts with the most worn.</div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px;font-size:12px"><button class="btn ${R.on ? 'on' : ''}" id="asRon">${R.on ? 'On' : 'Off'}</button> wear limit <input type="range" id="asRth" min="40" max="95" step="5" value="${Math.round(R.th * 100)}"><b id="asRthv">${Math.round(R.th * 100)}%</b> · daily budget <select id="asRb">${[1000, 3000, 10000, 50000, 250000, 1e6].map(v => `<option value="${v}" ${R.budget === v ? 'selected' : ''}>${usd(v)}</option>`).join('')}</select></div></div>`;
        { const U = A.upg; h += `<div class="card"><h3>Job: upgrade parts</h3><div class="dim" style="font-size:12px">Each day the assistant buys better parts (+8% fee) and installs them in your PCs. He does the hash rate upgrades first (CPUs and GPUs, best gain per dollar), and only when none are left moves on to power supplies, RAM and coolers. Result: more hash, less power per hash, lower temps and fewer crashes. Whole-PC swaps stay under Replace outdated rigs.</div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px;font-size:12px"><button class="btn ${U.on ? 'on' : ''}" id="asUon">${U.on ? 'On' : 'Off'}</button> daily budget $<input type="number" id="asUb" min="0" step="500" value="${U.budget}" style="width:90px"> PCs per day <input type="number" id="asUn" min="1" max="100" value="${U.perDay}" style="width:56px"> <span class="dim">Upgraded so far: ${A.st.upgParts || 0} parts</span></div></div>`; }
        h += `<div class="card"><h3>Job: build and upgrade racks</h3><div class="dim" style="font-size:12px">The assistant buys the tools and materials (+10% fee) and does one rack a day until the order is done. Needs the workshop level and room for the rack.</div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px;font-size:12px"><button class="btn ${B.on ? 'on' : ''}" id="asBon">${B.on ? 'On' : 'Off'}</button><select id="asBk"><option value="build" ${B.kind === 'build' ? 'selected' : ''}>Build new racks</option><option value="upgrade" ${B.kind === 'upgrade' ? 'selected' : ''}>Upgrade racks to</option></select>${B.kind === 'upgrade' ? `<select id="asBt">${ti.slice(1).map(t => `<option value="${t.id}" ${B.type === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : ''} how many <input type="number" id="asBn" min="0" max="99" value="${B.n}" style="width:56px"> · budget per rack <select id="asBb">${[3000, 10000, 30000, 100000, 500000, 2e6, 1e7].map(v => `<option value="${v}" ${B.budget === v ? 'selected' : ''}>${usd(v)}</option>`).join('')}</select></div></div>`;
        h += '<div class="card"><h3>Activity</h3>' + (A.log.length ? A.log.map(l => `<div style="font-size:12px" class="${l.k === 'ok' ? 'ok' : l.k === 'warn' ? 'bad' : 'dim'}">${esc(Sim.fmtDate(l.t))} · ${esc(l.msg)}</div>`).join('') : '<div class="dim" style="font-size:12px">Nothing yet. Jobs run once a day.</div>') + '</div>';
      }
      body().innerHTML = h; const q = id => document.getElementById(id), re = () => { WINS.asst.render(); hud(); };
      if (q('asHire')) q('asHire').onclick = () => { const r = Sim.asstHire(); if (!r.ok) toast(r.err, 'bad'); else toast('Assistant hired', 'ok'); re(); };
      if (q('asFire')) q('asFire').onclick = () => { Sim.asstFire(); re(); };
      if (q('asRon')) { q('asRon').onclick = () => { A.repl.on = !A.repl.on; re(); }; q('asRth').oninput = e => { A.repl.th = +e.target.value / 100; q('asRthv').textContent = e.target.value + '%'; }; q('asRb').onchange = e => { A.repl.budget = +e.target.value; }; }
      if (q('asUon')) { q('asUon').onclick = () => { A.upg.on = !A.upg.on; re(); }; q('asUb').onchange = e => { A.upg.budget = Math.max(0, +e.target.value || 0); }; q('asUn').onchange = e => { A.upg.perDay = Math.max(1, Math.min(100, +e.target.value | 0)); }; }
      if (q('asBon')) { q('asBon').onclick = () => { A.build.on = !A.build.on; re(); }; q('asBk').onchange = e => { A.build.kind = e.target.value; re(); }; if (q('asBt')) q('asBt').onchange = e => { A.build.type = e.target.value; }; q('asBn').onchange = e => { A.build.n = Math.max(0, +e.target.value | 0); }; q('asBb').onchange = e => { A.build.budget = +e.target.value; }; }
    }
  };
  WINS.courierhq = { title: 'Courier HQ (laptop)', render() { WINS.courier.render(); } };


  // ---------- LEDGER: costs, revenue, holdings, hash KPIs, power, courier XP ----------
  const fmtKwh = n => n >= 1000 ? (n / 1000).toFixed(1) + ' MWh' : n.toFixed(0) + ' kWh';
  WINS.ledger = {
    title: 'Ledger (laptop)',
    render() {
      const S = S0(), L = Sim.led(), c = Sim.cst(), st = Sim.stats(), nw = Sim.netWorthOf(), days = Math.max(1, (S.t - Sim.START_T) / 1440);
      const stk = Sim.stk(), p = Math.max(0, st.price || 0), circ = Sim.circuit(), ac = Sim.acTier(), wt = Sim.wcTier();
      const fleet = c.fleetEarned || 0, gNet = (L.gambledBack || 0) - (L.gambled || 0);
      const rev = [['Mined BTC', L.minedUsd, '#ffb000'], ['BTC sold', L.soldUsd, '#c98a1a'], ['Gigs', S.gigIncome || 0, '#5bd17f'], ['Courier (you)', c.earned || 0, '#52d1ff'], ['Courier fleet', fleet, '#3a9ad9'], ['Staking', (stk.earned || 0) * p, '#b58cff'], ['Roulette', Math.max(0, gNet), '#e5484d'], ['Trading', Math.max(0, L.tradeNet || 0), '#e08a3a'], ['Power export', Sim.biz().power.earned || 0, '#f0d24a'], ['Pool fees', (Sim.biz().pool.earned || 0), '#7fd1b9'], ['Consulting', Sim.biz().cons.earned || 0, '#9ad06b'], ['Trading firm', Math.max(0, Sim.biz().trade.earned || 0), '#d98adf']].filter(r => r[1] > 0);
      const cost = [['Electricity', S.powerBill || 0, '#e5484d'], ['Equipment and buildings', Math.max(0, S.spent - (L.wages || 0)), '#c98a1a'], ['Driver wages', L.wages || 0, '#3a9ad9'], ['BTC bought', L.boughtUsd, '#b58cff'], ['Roulette losses', Math.max(0, -gNet), '#e08a3a'], ['Trading losses', Math.max(0, -(L.tradeNet || 0)), '#8a949e']].filter(r => r[1] > 0);
      const sum = a => a.reduce((x, r) => x + r[1], 0), tin = sum(rev) - fleet * 0, tout = sum(cost), net = tin - tout, kv = (k, v, cls) => `<div class="kv"><small>${k}</small><b class="${cls || ''}">${v}</b></div>`;
      const bars = (a, tot) => a.length ? a.sort((x, y) => y[1] - x[1]).map(r => `<div style="display:flex;align-items:center;gap:6px;font-size:11px;margin:2px 0"><span style="width:118px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r[0])}</span><div class="bar" style="flex:1;height:8px"><i style="width:${Math.max(1.5, r[1] / tot * 100)}%;background:${r[2]}"></i></div><span class="num" style="width:78px;text-align:right">${usd(r[1])}</span></div>`).join('') : '<div class="dim" style="font-size:11px">Nothing yet.</div>';
      const lp = st.wallG / circ.cap, hrs = Math.max(1 / 60, S.rig.uptimeMin / 60), nx = Sim.courierNext(), rk = c.rep || 0;
      let h = '<div class="grid3" style="margin-bottom:6px">' + kv('Net worth', usd(nw.total)) + kv('Cash', usd(nw.cash)) + kv('Profit per day', usd(net / days), net >= 0 ? 'ok' : 'bad') + '</div>';
      h += '<div class="card" style="padding:8px"><div style="display:flex;justify-content:space-between;font-size:12px"><b>Money in ' + usd(tin) + '</b><b>Money out ' + usd(tout) + '</b></div><div class="bar" style="height:10px;margin:4px 0"><i style="width:' + (tin + tout ? tin / (tin + tout) * 100 : 50) + '%;background:#5bd17f"></i></div><div class="hint" style="margin:0">Net since start <b class="' + (net >= 0 ? 'ok' : 'bad') + '">' + usd(net) + '</b> over ' + days.toFixed(0) + ' days. Buying and selling BTC only moves value between cash and BTC.</div></div>';
      h += '<div class="card" style="padding:8px"><h3>Where the money comes from</h3>' + bars(rev, Math.max(1, sum(rev))) + '</div>';
      h += '<div class="card" style="padding:8px"><h3>Where it goes</h3>' + bars(cost, Math.max(1, tout)) + '</div>';
      h += '<div class="card" style="padding:8px"><h3>Holdings</h3><div class="grid3">' + kv('BTC wallet', usd(nw.btcUsd)) + kv('BTC staked', usd(nw.stakeUsd)) + kv('Stash (half price)', usd(nw.stash)) + '</div></div>';
      h += '<div class="card" style="padding:8px"><h3>Mining</h3><div class="grid3">' + kv('Hashrate', fmtHash(st.hashTH)) + kv('Blocks found', S.blocksFound) + kv('BTC mined', fmtBTC(S.btcLife)) + kv('BTC per day', fmtBTC(st.btcPerDay || 0)) + kv('Hash per kW', st.wall > 0 ? fmtHash(st.hashTH / st.wall * 1000).replace(/\/s$/, '') : '-') + kv('Uptime', hrs >= 48 ? (hrs / 24).toFixed(1) + ' d' : hrs.toFixed(1) + ' h') + '</div></div>';
      h += '<div class="card" style="padding:8px"><h3>Power and capacity</h3><div class="grid3">' + kv('Draw', Math.round(st.wallG) + ' W') + kv('Circuit', Math.round(circ.cap) + ' W') + kv('Load', Math.round(lp * 100) + '%', lp > .9 ? 'bad' : '') + kv('Racks', Sim.rackUsed() + ' / ' + Sim.rackCap() + ' slots') + kv('Ports', Sim.rackUsed() + ' / ' + Sim.portsCap()) + kv('Garage temp', S.garageT.toFixed(0) + ' C') + kv('Fans / AC / water', Sim.fanK() + ' W/K · ' + (ac ? (ac.cap / 1000) + ' kW' : 'no AC') + ' · ' + (wt ? (wt.cap / 1000) + ' kW' : 'no water')) + kv('Power price', '$' + Sim.tariff(S.t).toFixed(3) + '/kWh') + kv('Bill so far', usd(S.billAccrued || 0)) + '</div><div class="bar" style="margin-top:6px;height:8px"><i style="width:' + Math.min(100, lp * 100) + '%;background:' + (lp > .9 ? PAL.hot : lp > .75 ? PAL.hazard : PAL.ok) + '"></i></div></div>';
      h += `<div class="card" style="padding:8px"><h3>Courier XP · rank ${rk}</h3><div class="hint" style="margin:0">${c.done || 0} on time, ${c.late || 0} late · drivers ${c.drivers.length}/${Sim.drvMax()}</div>` + (nx.length ? nx.slice(0, 2).map(o => `<div style="margin:4px 0;font-size:11px">${esc(o.label)} <span class="dim">${o.have}/${o.need}</span><div class="bar" style="height:6px"><i style="width:${Math.min(100, o.have / o.need * 100)}%"></i></div></div>`).join('') : '<div class="ok" style="font-size:12px">All courier unlocks done.</div>') + '</div>';
      body().innerHTML = h;
    },
    update() { }
  };

  // ---------- NEW BUSINESSES (laptop > My businesses) ----------
  function bizGate(id, title, blurb) {
    const B = Sim.biz(), ok = Sim.bizReady(), S = S0(); if (B[id].own) return '';
    return `<div class="card"><h3>${title}</h3><div style="font-size:12px" class="dim">${blurb}</div><div style="margin-top:8px"><button class="btn go" id="bzUnlock" ${ok && S.cash >= Sim.BIZ_COST ? '' : 'disabled'}>Open for ${usd(Sim.BIZ_COST)}</button> <span class="dim" style="font-size:11px">${ok ? (S.cash >= Sim.BIZ_COST ? '' : 'Needs $500,000 cash.') : 'Unlocks after you max out the courier business (12 drivers).'}</span></div></div>`;
  }
  function bizBind(id, rerender) { const b = $('#bzUnlock'); if (b) b.onclick = () => { const r = Sim.bizUnlock(id); if (!r.ok) toast(r.err, 'bad'); else toast('Business opened', 'ok'); rerender(); hud(); }; }
  const bzKv = (k, v, c) => `<div class="kv"><small>${k}</small><b class="${c || ''}">${v}</b></div>`;
  WINS.power = {
    title: 'Power export and curtailment (laptop)', render() {
      const S = S0(), P = Sim.biz().power; let h = bizGate('power', 'Power export and curtailment', 'Sell surplus solar to the grid at 55% of the power price, and get paid to pause mining when the grid price spikes. Works best with a solar field and batteries.');
      if (P.own) {
        const sp = Sim.powerSpike(S.t); h += '<div class="grid3">' + bzKv('Earned', usd(P.earned), 'ok') + bzKv('Exported', fmt(P.exportKwh, 0) + ' kWh') + bzKv('Curtailed', fmt(P.curtKwh, 0) + ' kWh') + bzKv('Spikes seen', P.spikes) + bzKv('Now', sp ? 'SPIKE ' + P.mult + 'x' : 'normal', sp ? 'bad' : '') + bzKv('Solar', Sim.solar().lic ? fmt(Sim.solarNowKW(S.t), 0) + ' kW' : 'no field') + '</div>';
        h += `<div class="card"><h3>Policy</h3><button class="btn ${P.curtail ? 'on' : ''}" id="pwCurt">Pause mining during price spikes: ${P.curtail ? 'ON' : 'OFF'}</button><div class="hint">Spikes hit about 1 day in 8 for 2 to 5 hours. While paused you earn 70% of the spike price on the power you would have burned, and you lose that mining time. With solar surplus, exports pay on top.</div></div>`;
      }
      if (P.own) {
        const U = Sim.POWER_UP, fc = Sim.powerForecast();
        h += '<div class="card"><h3>Grid operations upgrades</h3>' + Object.keys(U).map(k => { const d = U[k], L = P.up[k], nx = L < 3 ? d.tiers[L + 1] : null; return `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span><b>${d.name}</b> <span class="dim">L${L}/3 · ${esc(d.tiers[L][0])}</span></span>${nx ? `<button class="btn" data-pwu="${k}" ${S.cash >= nx[1] ? '' : 'disabled'}>${esc(nx[0])} ${usd(nx[1])}</button>` : '<span class="ok">maxed</span>'}</div><div class="hint" style="margin:0">${d.desc} Now: ${k === 'contract' ? 'pays ' + Math.round(d.fac[L] * 100) + '% of spike price' + (d.capd[L] ? ', $' + d.capd[L] + '/kW/day capacity' : '') : k === 'inter' ? 'exports at ' + Math.round(d.fac[L] * 100) + '% of price' : k === 'batt' ? (d.kwh[L] ? fmt(P.chg, 0) + ' / ' + fmt(d.kwh[L], 0) + ' kWh stored' : 'no storage') : (d.days[L] ? 'looking ' + d.days[L] + ' day(s) ahead' : 'no forecast')}</div></div>`; }).join('') + '</div>';
        if (P.up.fcst > 0) h += '<div class="card"><h3>Price spike forecast</h3>' + (fc.length ? fc.map(sp => `<div style="font-size:12px">${Sim.fmtDate(sp.start)} ${Sim.fmtTime(sp.start)} to ${Sim.fmtTime(sp.until)}: <b>${sp.mult}x</b></div>`).join('') : '<div class="dim" style="font-size:12px">No spikes expected in the forecast window.</div>') + '</div>';
        h += `<div class="hint">Capacity payments so far: ${usd(P.capPaid || 0)}.</div>`;
      }
      body().innerHTML = h; bizBind('power', () => WINS.power.render());
      body().querySelectorAll('[data-pwu]').forEach(b => b.onclick = () => { const r = Sim.powerBuy(b.dataset.pwu); if (!r.ok) toast(r.err, 'bad'); WINS.power.render(); hud(); }); const c = $('#pwCurt'); if (c) c.onclick = () => { P.curtail = !P.curtail; WINS.power.render(); };
    }, update() { }
  };
  WINS.pool = {
    title: 'Mining pool operator (laptop)', render() {
      const S = S0(), P = Sim.biz().pool, T = Sim.POOL_TIERS; let h = bizGate('pool', 'Mining pool operator', 'Run your own pool. Other miners join, and you keep a fee on everything they find. Members follow your reputation, which grows while your farm stays online. Bigger server tiers raise how much of the network you can host.');
      if (P.own) {
        const t = T[P.tier], net = Sim.PART ? null : null; h += '<div class="grid3">' + bzKv('Members hash', fmtHash(P.th)) + bzKv('Reputation', Math.round(P.rep) + '/100', P.rep < 40 ? 'bad' : '') + bzKv('Fee', (t.fee * 100).toFixed(1) + '%') + bzKv('Fees earned', fmtBTC(P.feeBtc)) + bzKv('Worth', usd(P.earned), 'ok') + bzKv('Running cost', usd(t.run + Sim.POOL_MKT[P.mkt][2]) + '/day') + bzKv('Pool level', Sim.poolLevel() + '/5', '') + bzKv('Status', Sim.poolElite() ? 'ELITE' : 'reputation ' + Math.round(P.rep) + '/100', Sim.poolElite() ? 'ok' : '') + '</div>' + (Sim.poolElite() ? '<div class="ok" style="font-size:12px;margin:4px 0">Elite pool (100/100): every pool upgrade costs 15% less and 8% more miners join.</div>' : '<div class="dim" style="font-size:12px;margin:4px 0">Reach 100/100 reputation for Elite status: upgrades cost 15% less and more miners join. Pool level rises with days of operation and unlocks bigger tiers and upgrades.</div>');
        h += '<div class="card"><h3>Servers</h3><table class="t" style="font-size:11px">' + T.map((n, i) => { const out = Sim.relT(n.rel) > S.t, own = P.tier === i, past = P.tier > i; const st = own ? '<span class="ok">online</span>' : past ? '<span class="dim">replaced</span>' : out ? `<span class="dim">out ${n.rel}</span>` : (Sim.poolLevel() < Math.max(0, i - 1) ? `<span class="dim">needs pool level ${i - 1}</span>` : `<button class="btn" data-pt="${i}">Buy ${usd(Math.round(n.cost * Sim.poolDisc() / 1000) * 1000)}</button>`); return `<tr><td><b>${esc(n.name)}</b> <span class="dim">hosts up to ${(n.cap * 100).toFixed(2)}% of the network · fee ${(n.fee * 100).toFixed(1)}%</span></td><td style="text-align:right">${st}</td></tr>`; }).join('') + '</table></div>';
        h += '<div class="card"><h3>Pool upgrades</h3>' + Object.keys(Sim.POOL_UP).map(k => { const d = Sim.POOL_UP[k], L = Sim.poolUpL(k), nx = d.tiers[L + 1]; const c = nx ? Math.round(nx[1] * Sim.poolDisc() / 1000) * 1000 : 0; return `<div style="margin:6px 0;display:flex;justify-content:space-between;gap:8px;align-items:center"><span><b>${d.name}</b> <span class="dim">L${L}/3 · ${esc(d.tiers[L][0])}. ${d.desc}</span></span>${nx ? (Sim.poolLevel() < nx[2] ? `<span class="dim">needs pool level ${nx[2]}</span>` : `<button class="btn" data-pu="${k}" ${S.cash >= c ? '' : 'disabled'}>${esc(nx[0])} ${usd(c)}</button>`) : '<span class="ok">maxed</span>'}</div>`; }).join('') + '</div>';
        h += '<div class="card"><h3>Marketing</h3><div style="display:flex;gap:6px;flex-wrap:wrap">' + Sim.POOL_MKT.map(m => `<button class="btn ${P.mkt === m[0] ? 'on' : ''}" data-pm="${m[0]}">${m[1]} ${m[2] ? usd(m[2]) + '/day' : ''}</button>`).join('') + '</div><div class="hint">Marketing multiplies how many miners join. Fees are paid in BTC every day.</div></div>';
      }
      body().innerHTML = h; bizBind('pool', () => WINS.pool.render());
      body().querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { const r = Sim.poolBuy(+b.dataset.pt); if (!r.ok) toast(r.err, 'bad'); WINS.pool.render(); hud(); });
      body().querySelectorAll('[data-pu]').forEach(b => b.onclick = () => { const r = Sim.poolUpBuy(b.dataset.pu); if (!r.ok) toast(r.err, 'bad'); WINS.pool.render(); hud(); });
      body().querySelectorAll('[data-pm]').forEach(b => b.onclick = () => { P.mkt = +b.dataset.pm; WINS.pool.render(); });
    }, update() { }
  };
  WINS.cons = {
    title: 'Analytics consultancy (laptop)', render() {
      const S = S0(), C = Sim.biz().cons; let h = bizGate('cons', 'Analytics consultancy', 'Your own profession as a company. Hire analysts, take client projects and get paid when the crew delivers. Reputation brings bigger contracts and more desks.');
      if (C.own) {
        const free = C.staff.filter(m => !m.busy).reduce((a, m) => a + Sim.consSkill(m), 0), wages = C.staff.reduce((a, m) => a + Sim.CONS_ROLES.find(x => x.id === m.role).wage, 0);
        h += '<div class="grid3">' + bzKv('Earned', usd(C.earned), 'ok') + bzKv('Projects done', C.done) + bzKv('Reputation', Math.round(C.rep) + '/100') + bzKv('Staff', C.staff.length + '/' + Sim.consStaffMax()) + bzKv('Free skill', free.toFixed(1) + ' of ' + Sim.consTeamSkill().toFixed(1)) + bzKv('Wages', usd(wages) + '/day') + '</div>';
        h += '<div class="card"><h3>Hire</h3><div style="display:flex;gap:6px;flex-wrap:wrap">' + Sim.CONS_ROLES.map(r => `<button class="btn" data-ch="${r.id}">${r.name} · ${usd(r.hire)} · ${usd(r.wage)}/day · skill ${r.skill}</button>`).join('') + '</div></div>';
        if (C.staff.length) h += '<div class="card"><h3>Team</h3><div style="font-size:12px">' + C.staff.map(m => { const r = Sim.CONS_ROLES.find(x => x.id === m.role); const lv = Sim.consLvl(m), nxX = Sim.CONS_XP[lv + 1]; return `<div style="display:flex;justify-content:space-between;margin:2px 0"><span>${r.name} #${m.id} <span class="dim">level ${lv} · skill ${Sim.consSkill(m).toFixed(1)} · ${m.done | 0} jobs${nxX ? ' (next level at ' + nxX + ')' : ' (max)'} · ${m.busy ? 'busy ' + m.busy + ' d' : 'free'}</span></span>${m.busy ? '' : `${r.id !== 'ld' ? `<button class="btn" data-cpro="${m.id}">Promote ${usd(Math.round(Sim.CONS_ROLES[Sim.CONS_ROLES.findIndex(x => x.id === m.role) + 1].hire * .5))}</button> ` : ''}<button class="btn danger" data-cf="${m.id}">Let go</button>`}</div>`; }).join('') + `</div><div class="hint">Senior and lead analysts raise what every project pays: bonus now <b>+${Math.round(Sim.consSyn() * 100)}%</b>.</div></div>`;
        if (C.jobs.length) h += '<div class="card"><h3>In progress</h3><div style="font-size:12px">' + C.jobs.map(j => `<div style="display:flex;justify-content:space-between;margin:2px 0"><span>${esc(j.title)} <span class="dim">for ${esc(j.client)} · ${j.left} days left</span></span><span class="num ok">${usd(j.pay)}</span></div>`).join('') + '</div></div>';
        h += `<div class="card"><h3>Open contracts</h3><div class="hint" style="margin:0 0 4px;text-transform:none;letter-spacing:0">Every finished job gives its crew experience: each level adds 6% skill. A stronger team is offered bigger contracts, which pay more.</div><button class="btn ${C.auto ? 'on' : ''}" id="csAuto" style="margin-bottom:6px">Auto-accept best contracts: ${C.auto ? 'ON' : 'OFF'}</button><table class="t" style="font-size:11px">` + Sim.consOffers().map(o => `<tr><td><b>${esc(o.title)}</b> <span class="dim">for ${esc(o.client)} · skill ${o.need} · ${o.days} days</span></td><td class="r num">${usd(o.pay)}</td><td class="r"><button class="btn go" data-ca="${o.id}">Take</button></td></tr>`).join('') + '</table></div>';
      }
      body().innerHTML = h; bizBind('cons', () => WINS.cons.render());
      body().querySelectorAll('[data-ch]').forEach(b => b.onclick = () => { const r = Sim.consHire(b.dataset.ch); if (!r.ok) toast(r.err, 'bad'); WINS.cons.render(); hud(); });
      body().querySelectorAll('[data-cpro]').forEach(b => b.onclick = () => { const r = Sim.consPromote(+b.dataset.cpro); if (!r.ok) toast(r.err, 'bad'); WINS.cons.render(); hud(); });
      body().querySelectorAll('[data-cf]').forEach(b => b.onclick = () => { const r = Sim.consFire(+b.dataset.cf); if (!r.ok) toast(r.err, 'bad'); WINS.cons.render(); });
      body().querySelectorAll('[data-ca]').forEach(b => b.onclick = () => { const r = Sim.consAccept(b.dataset.ca); if (!r.ok) toast(r.err, 'bad'); else toast('Project started', 'ok'); WINS.cons.render(); hud(); });
      const au = $('#csAuto'); if (au) au.onclick = () => { C.auto = !C.auto; WINS.cons.render(); };
    }, update() { }
  };
  WINS.trade = {
    title: 'Crypto trading firm (laptop)', render() {
      { const tl = $('#trList'); if (tl) PLN.trOpen = tl.open; }
      const S = S0(), T = Sim.biz().trade; let h = bizGate('trade', 'Crypto trading firm', 'Hire a trading team and give it your cash to manage. Pick a strategy, add traders to raise how much capital the desk can run, upgrade the desk over time to unlock better strategies, and fund research for extra edge. Returns come every day and can go negative.');
      if (T.own) {
        const cap = Sim.tradeCap(), pnl = T.nav - T.dep, st = Sim.TRADE_STRAT[T.strat];
        h += '<div class="grid3">' + bzKv('Fund value', usd(T.nav)) + bzKv('Profit vs deposits', usd(pnl), pnl >= 0 ? 'ok' : 'bad') + bzKv('Capacity', usd(cap)) + bzKv('Traders', Sim.tradeRoster().length) + bzKv('Net after wages', usd(T.earned), T.earned >= 0 ? 'ok' : 'bad') + bzKv('Shocks', T.shocks) + '</div>';
        if (T.hist.length > 1) { const lo = Math.min(...T.hist), hi = Math.max(...T.hist), pts = T.hist.map((v, i) => (i / (T.hist.length - 1) * 300).toFixed(0) + ',' + (40 - (v - lo) / Math.max(1, hi - lo) * 36).toFixed(0)).join(' '); h += `<svg viewBox="0 0 300 44" style="width:100%;height:44px;background:#0a0b0c;margin:6px 0"><polyline fill="none" stroke="${pnl >= 0 ? '#5bd17f' : '#e85d4a'}" stroke-width="1.5" points="${pts}"/></svg>`; }
        { const al = T.alloc || [1, 1, 1], cnt = [0, 0, 0]; Sim.tradeRoster().forEach(t => cnt[t.lvl | 0]++);
          h += '<div class="card"><h3>Capital per trader</h3><div style="display:flex;gap:10px;flex-wrap:wrap;font-size:12px">' + ['Trader', 'Senior', 'Head'].map((nm, l) => `<label>${nm} (${cnt[l]}) <select data-alloc="${l}">${Sim.ALLOC_OPT[l].map(w => `<option value="${w}" ${al[l] === w ? 'selected' : ''}>x${w}</option>`).join('')}</select></label>`).join('') + '</div><div class="hint">Each trader runs a share of the fund in proportion to this multiplier. Senior and head traders can take bigger books: more profit when they are good, bigger losses when they are not. Desk capacity grows with the multiplier, but not one for one.</div></div>'; }
        h += `<div class="card"><h3>Fund</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-tf="10000">+ $10k</button><button class="btn" data-tf="100000">+ $100k</button><button class="btn" data-tf="1000000">+ $1M</button><button class="btn go" data-tf="all">All cash</button><button class="btn danger" data-tf="-all">Withdraw all (0.5% fee)</button></div><div class="hint">Profits stay in the fund until you withdraw. Wages are paid from your cash each day: ${usd(Sim.tradeWages() + Sim.TRADE_RESEARCH[T.research][2])}/day.</div></div>`;
        h += '<div class="card"><h3>Strategy</h3><table class="t" style="font-size:11px">' + Object.keys(Sim.TRADE_STRAT).map(k => { const x = Sim.TRADE_STRAT[k], lock = x.desk > T.desk; return `<tr style="${lock ? 'opacity:.5' : ''}"><td><b>${esc(x.name)}</b> <span class="dim">${esc(x.desc)}</span></td><td style="text-align:right">${T.strat === k ? '<span class="ok">active</span>' : lock ? '<span class="dim">needs ' + Sim.TRADE_DESK[x.desk].name + '</span>' : `<button class="btn" data-ts="${k}">Use</button>`}</td></tr>`; }).join('') + '</table></div>';
        const R = Sim.tradeRoster(), cands = Sim.tradeCands(), sorted = R.slice().sort((a, b) => b.pnl - a.pnl), now = S.t, stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);
        const avg = t => t.cd > 0 ? t.pnl / (t.cd / Math.max(1, t.days)) : 0, rs = R.filter(t => t.days >= 15).map(t => t.pnl / Math.max(1, t.cd)).sort((a, b) => a - b);
        const tag = t => { if (t.days < 15) return '<span class="dim">new</span>'; const v = t.pnl / Math.max(1, t.cd), q = rs.indexOf(v) / Math.max(1, rs.length - 1); return rs.length < 4 ? (t.pnl >= 0 ? '<span class="ok">ok</span>' : '<span class="bad">weak</span>') : q >= .75 ? '<span class="ok">star</span>' : q <= .25 ? '<span class="bad">weak</span>' : 'solid'; };
        h += `<div class="card"><h3>Applicants today <span class="dim" style="font-weight:400">(stars are a noisy guess, real skill shows in the record)</span></h3><table class="t" style="font-size:11px">` + (cands.length ? cands.map((c, i) => `<tr><td><b>${esc(c.name)}</b></td><td style="color:#ffb000">${stars(c.stars)}</td><td style="text-align:right"><button class="btn" data-th="${i}" ${R.length >= 40 ? 'disabled' : ''}>Hire $3,000</button></td></tr>`).join('') : '<tr><td class="dim">No more applicants today.</td></tr>') + `</table><div class="hint">Each trader manages an equal share of the fund and adds ${usd(250000 * (1 + T.desk * .8))} of capacity. Wage ${usd(150)}/day. Good traders improve with tenure and quit less. Promote proven people (30+ days): they earn more, add capacity, rarely leave, and every senior on the floor lifts everyone's daily return and speeds up new hires. Team bonus now: <b>+${(Sim.tradeSyn() * 10000).toFixed(0)} bp/day</b> for all (${Sim.tradeSeniors()} senior or head traders).</div></div>`;
        { const usdK = v => (v >= 0 ? '+' : '-') + '$' + (Math.abs(v) >= 1000 ? (Math.abs(v) / 1000).toFixed(1) + 'k' : Math.round(Math.abs(v)));
          const rowH = t => `<div style="display:flex;align-items:center;gap:6px;font-size:11px;white-space:nowrap;margin:1px 0"><span style="width:92px;overflow:hidden;text-overflow:ellipsis"><b>${esc(t.name)}</b></span><span class="dim" style="width:46px">${['Trd', 'Sr', 'Head'][t.lvl | 0]} ${t.days}d</span><span class="${t.pnl >= 0 ? 'ok' : 'bad'}" style="width:52px;text-align:right">${usdK(t.pnl)}</span><span style="width:40px;text-align:right">${t.cd > 0 && t.days ? (t.pnl / (t.cd / t.days) * 100).toFixed(0) + '%' : '-'}</span><span class="dim" style="width:34px">${t.win}:${t.loss}</span><span style="width:38px">${tag(t)}</span><span style="margin-left:auto">${(t.lvl | 0) < 2 ? `<button class="btn" data-tpro="${t.id}" title="Promote for ${usd(Sim.T_LVL[(t.lvl | 0) + 1][3])}">▲</button> ` : ''}<button class="btn danger" data-tfire="${t.id}" title="Fire">✕</button></span></div>`;
          const best = sorted[0], worst = sorted[sorted.length - 1];
          h += `<details class="card" id="trList" ${PLN.trOpen ? 'open' : ''}><summary style="cursor:pointer"><b>Your traders (${R.length}/40)</b> <span class="dim">best and worst shown · click for all</span>` + (R.length ? `<div>${rowH(best)}</div>` + (R.length > 1 ? `<div>${rowH(worst)}</div>` : '') : '<div class="dim" style="font-size:12px">No traders yet. Hire from the applicants above.</div>') + '</summary>' + (R.length > 2 ? '<div style="max-height:190px;overflow:auto;margin-top:4px">' + sorted.slice(1, -1).map(rowH).join('') + '</div>' : '') + (T.alum && T.alum.length ? '<div class="hint" style="margin-top:6px">Left the desk: ' + T.alum.map(a => esc(a.name) + ' (' + a.why + ', ' + usdK(a.pnl) + ')').join(' · ') + '</div>' : '') + '</details>'; }
        h += `<div class="card"><h3>Desk and research</h3><table class="t" style="font-size:11px">` + Sim.TRADE_DESK.map((d, i) => { const out = Sim.relT(d.rel) > S.t, own = T.desk === i, past = T.desk > i; return `<tr><td><b>${esc(d.name)}</b></td><td style="text-align:right">${own ? '<span class="ok">current</span>' : past ? '<span class="dim">replaced</span>' : out ? `<span class="dim">out ${d.rel}</span>` : `<button class="btn" data-td="${i}">Upgrade ${usd(d.cost)}</button>`}</td></tr>`; }).join('') + '</table><div class="hint" style="margin-top:6px">Research</div><div style="display:flex;gap:6px;flex-wrap:wrap">' + Sim.TRADE_RESEARCH.map(r => `<button class="btn ${T.research === r[0] ? 'on' : ''}" data-tr="${r[0]}">${r[1]} ${r[2] ? usd(r[2]) + '/day' : ''}</button>`).join('') + '</div>' + (() => { const D = { 0: 'No extra research.', 1: 'Data feeds: live order books and news for the desk. Every trader earns a little more each day (+0.015%).', 2: 'Research team: analysts brief your traders each morning. A bigger edge for everyone (+0.03% a day).', 3: 'ML lab: models flag setups for every trader. The biggest edge (+0.05% a day).' }; return Sim.TRADE_RESEARCH.map(r => `<div class="hint" style="margin:3px 0;text-transform:none;letter-spacing:0"><b>${esc(r[1])}</b>: ${esc(D[r[0]])}</div>`).join(''); })() + '</div>';
      }
      body().innerHTML = h; bizBind('trade', () => WINS.trade.render());
      body().querySelectorAll('[data-tf]').forEach(b => b.onclick = () => { const v = b.dataset.tf; const r = Sim.tradeFund(v === 'all' ? S.cash : v === '-all' ? -T.nav : +v); if (!r.ok) toast(r.err, 'bad'); WINS.trade.render(); hud(); });
      body().querySelectorAll('[data-ts]').forEach(b => b.onclick = () => { const r = Sim.tradeStrat(b.dataset.ts); if (!r.ok) toast(r.err, 'bad'); WINS.trade.render(); });
      body().querySelectorAll('[data-td]').forEach(b => b.onclick = () => { const r = Sim.tradeDesk(+b.dataset.td); if (!r.ok) toast(r.err, 'bad'); WINS.trade.render(); hud(); });
      body().querySelectorAll('[data-tr]').forEach(b => b.onclick = () => { T.research = +b.dataset.tr; WINS.trade.render(); });
      body().querySelectorAll('[data-th]').forEach(b => b.onclick = () => { const r = Sim.tradeHire(+b.dataset.th); if (!r.ok) toast(r.err, 'bad'); else toast(r.name + ' joined the desk', 'ok'); WINS.trade.render(); hud(); });
      body().querySelectorAll('[data-alloc]').forEach(x => x.onchange = () => { const r = Sim.tradeAlloc(+x.dataset.alloc, +x.value); if (!r.ok) toast(r.err, 'bad'); WINS.trade.render(); });
      body().querySelectorAll('[data-tpro]').forEach(b => b.onclick = e => { e.preventDefault();  const r = Sim.tradePromote(+b.dataset.tpro); if (!r.ok) toast(r.err, 'bad'); WINS.trade.render(); hud(); });
      body().querySelectorAll('[data-tfire]').forEach(b => b.onclick = e => { e.preventDefault();  Sim.tradeFire(+b.dataset.tfire); WINS.trade.render(); });
    }, update() { }
  };

  // ---------- ONLINE ROULETTE (laptop 'Casino' tab): in-game money, real layouts, real payouts ----------
  const RB = { bets: {}, order: [], chip: 5, sel: new Set(), group: false, last: null, spin: null, auto: 0, msg: '' };
  const rcol = n => n === 0 || n === 37 ? 'g' : Sim.ROU_RED.includes(n) ? 'r' : 'b';
  const rname = n => n === 37 ? '00' : String(n);
  const ROU_OUT = [
    { k: 'c3', t: '2:1', nums: Array.from({ length: 12 }, (_, i) => i * 3 + 3), l: 'Top column' }, { k: 'c2', t: '2:1', nums: Array.from({ length: 12 }, (_, i) => i * 3 + 2), l: 'Middle column' }, { k: 'c1', t: '2:1', nums: Array.from({ length: 12 }, (_, i) => i * 3 + 1), l: 'Bottom column' },
    { k: 'd1', t: '1st 12', nums: Array.from({ length: 12 }, (_, i) => i + 1) }, { k: 'd2', t: '2nd 12', nums: Array.from({ length: 12 }, (_, i) => i + 13) }, { k: 'd3', t: '3rd 12', nums: Array.from({ length: 12 }, (_, i) => i + 25) },
    { k: 'lo', t: '1-18', nums: Array.from({ length: 18 }, (_, i) => i + 1) }, { k: 'ev', t: 'EVEN', nums: Array.from({ length: 18 }, (_, i) => i * 2 + 2) }, { k: 'rd', t: 'RED', nums: Sim.ROU_RED, cls: 'r' }, { k: 'bk', t: 'BLACK', nums: Array.from({ length: 36 }, (_, i) => i + 1).filter(n => !Sim.ROU_RED.includes(n)), cls: 'b' }, { k: 'od', t: 'ODD', nums: Array.from({ length: 18 }, (_, i) => i * 2 + 1) }, { k: 'hi', t: '19-36', nums: Array.from({ length: 18 }, (_, i) => i + 19) },
  ];
  const rTotal = () => Object.values(RB.bets).reduce((a, b) => a + b.amt, 0);
  const rLabel = nums => nums.length === 1 ? 'Straight ' + rname(nums[0]) + ' (35:1)' : nums.length === 2 ? 'Split ' + nums.map(rname).join('/') + ' (17:1)' : nums.length === 3 ? 'Street ' + nums.map(rname).join('/') + ' (11:1)' : nums.length === 4 ? 'Corner ' + nums.map(rname).join('/') + ' (8:1)' : nums.length === 6 ? 'Six line (5:1)' : nums.length === 12 ? '12 numbers (2:1)' : '18 numbers (1:1)';
  function rAdd(key, nums) {
    const R = Sim.rou(); if (R.pending) return; const b = RB.bets[key]; const amt = (b ? b.amt : 0) + RB.chip;
    if (rTotal() + RB.chip > Sim.rouMax()) { toast('Table limit: $' + Sim.rouMax() + ' total per spin', 'bad'); return; }
    if (rTotal() + RB.chip > S0().cash) { toast('Not enough cash', 'bad'); return; }
    RB.bets[key] = { nums, amt }; if (!b) RB.order.push(key); tone([700], .03, 'square');
  }
  function rouRender() { WINS.roulette.render(); }
  function rouBuild() {
    const S = S0(), R = Sim.rou(), us = R.table === 'us', max = Sim.rouMax();
    const cell = (n, span) => { const b = RB.bets['n' + n]; return `<div class="rc ${rcol(n)} ${RB.sel.has(n) ? 'sel' : ''}" data-rn="${n}" style="${span || ''}">${rname(n)}${b ? `<i class="chipb">${b.amt}</i>` : ''}</div>`; };
    let grid = '<div class="rtab"><div class="rzero">' + (us ? cell(0, 'grid-row:1') + cell(37, 'grid-row:3') : cell(0, 'grid-row:1/4')) + '</div><div class="rnums">';
    for (let row = 0; row < 3; row++) for (let c = 0; c < 12; c++) grid += cell(c * 3 + (3 - row));
    grid += '</div><div class="rcols">' + ROU_OUT.slice(0, 3).map(o => { const b = RB.bets[o.k]; return `<div class="rc o" data-ro="${o.k}">${o.t}${b ? `<i class="chipb">${b.amt}</i>` : ''}</div>`; }).join('') + '</div></div>';
    grid += '<div class="rout">' + ROU_OUT.slice(3).map(o => { const b = RB.bets[o.k]; return `<div class="rc o ${o.cls || ''}" data-ro="${o.k}">${o.t}${b ? `<i class="chipb">${b.amt}</i>` : ''}</div>`; }).join('') + '</div>';
    const edge = us ? '5.26%' : '2.70%'; const net = R.returned - R.wagered;
    const hist = R.hist.slice(0, 18).map(n => `<span class="rh ${rcol(n)}">${rname(n)}</span>`).join('') || '<span class="dim">No spins yet</span>';
    const sel = [...RB.sel]; const gOk = sel.length > 1 && Sim.rouGroupOk(sel);
    let h = `<div class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><canvas id="rouCv" width="190" height="190" style="flex:none"></canvas><div style="flex:1;min-width:170px"><div class="kv"><small>Cash</small><b>${usd(S.cash)}</b></div><div class="kv" style="margin-top:4px"><small>On the table</small><b>${usd(rTotal())} <span class="dim">of ${usd(max)} limit</span></b></div><div id="rouMsg" class="hint" style="margin-top:6px;text-transform:none;letter-spacing:0;min-height:30px">${RB.msg || (us ? 'American wheel: 0 and 00, house edge ' + edge : 'European wheel: single zero, house edge ' + edge)}</div></div></div><div style="margin-top:6px">${hist}</div></div>`;
    h += `<div class="card"><h3>Table <span class="dim">${us ? 'American (0, 00)' : 'European (0)'}</span></h3><div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px"><button class="btn ${!us ? 'on' : ''}" data-rt="eu">European</button><button class="btn ${us ? 'on' : ''}" data-rt="us">American</button> ${[1, 5, 25, 100].map(c => `<button class="btn ${RB.chip === c ? 'on' : ''}" data-rchip="${c}">$${c}</button>`).join('')}</div>${grid}<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px"><button class="btn go" id="rSpin"${R.pending ? ' disabled' : ''}>Spin</button><button class="btn" id="rUndo">Undo</button><button class="btn" id="rClr">Clear</button><button class="btn" id="rRe">Repeat last bet</button><button class="btn" id="rAuto">Auto: repeat x10</button><button class="btn ${RB.group ? 'on' : ''}" id="rGrp">Split/corner/street mode</button>${RB.group ? `<button class="btn" id="rPlace"${gOk ? '' : ' disabled'}>Bet $${RB.chip} on ${sel.length ? sel.map(rname).join('/') : 'selected'}</button>` : ''}</div>${RB.group ? '<div class="hint">Tap neighbouring numbers: 2 = split (17:1), 3 in a row = street (11:1), 4 in a square = corner (8:1), 6 = six line (5:1). Then place the bet.</div>' : '<div class="hint">Tap a number or an outside box to add a chip of the selected size. Straight 35:1, dozens and columns 2:1, red/black/odd/even/low/high 1:1.</div>'}</div>`;
    h += `<div class="card"><h3>Your session</h3><div class="grid3"><div class="kv"><small>Spins</small><b>${R.spins}</b></div><div class="kv"><small>Wagered</small><b>${usd(R.wagered)}</b></div><div class="kv"><small>Returned</small><b>${usd(R.returned)}</b></div><div class="kv"><small>Net</small><b class="${net >= 0 ? 'ok' : 'bad'}">${usd(net)}</b></div><div class="kv"><small>Return to player</small><b>${R.wagered ? (R.returned / R.wagered * 100).toFixed(1) + '%' : '-'}</b></div><div class="kv"><small>Biggest win</small><b>${usd(R.best)}</b></div></div><div class="hint">Every spin is random and independent: past numbers do not change the odds. The house edge is built in, so over time the casino wins ${edge} of what is wagered. This is play money inside the game, but it comes out of your real in-game cash.</div></div>`;
    body().innerHTML = h; const b = body();
    b.querySelectorAll('[data-rn]').forEach(x => x.onclick = () => { const n = +x.dataset.rn; if (RB.group) { RB.sel.has(n) ? RB.sel.delete(n) : RB.sel.add(n); rouRender(); } else { rAdd('n' + n, [n]); rouRender(); } });
    b.querySelectorAll('[data-ro]').forEach(x => x.onclick = () => { const o = ROU_OUT.find(q => q.k === x.dataset.ro); rAdd(o.k, o.nums.slice()); rouRender(); });
    b.querySelectorAll('[data-rt]').forEach(x => x.onclick = () => { if (R.pending) return; Sim.rouTable(x.dataset.rt); RB.bets = {}; RB.order = []; RB.sel.clear(); rouRender(); });
    b.querySelectorAll('[data-rchip]').forEach(x => x.onclick = () => { RB.chip = +x.dataset.rchip; rouRender(); });
    $('#rUndo').onclick = () => { const k = RB.order.pop(); if (k) { const bt = RB.bets[k]; bt.amt -= RB.chip; if (bt.amt <= 0) delete RB.bets[k]; else RB.order.push(k); } rouRender(); };
    $('#rClr').onclick = () => { RB.bets = {}; RB.order = []; RB.sel.clear(); rouRender(); };
    $('#rRe').onclick = () => { if (!RB.last) return toast('No previous bet', 'bad'); RB.bets = {}; RB.order = []; RB.last.forEach((bt, i) => { RB.bets['r' + i] = { nums: bt.nums.slice(), amt: bt.amt }; RB.order.push('r' + i); }); rouRender(); };
    $('#rGrp').onclick = () => { RB.group = !RB.group; RB.sel.clear(); rouRender(); };
    const pl = $('#rPlace'); if (pl) pl.onclick = () => { const nums = [...RB.sel].sort((x, y) => x - y); rAdd('g' + nums.join('-'), nums); RB.sel.clear(); rouRender(); };
    $('#rSpin').onclick = () => { RB.auto = 0; rouSpin(); };
    $('#rAuto').onclick = () => { RB.auto = 10; rouSpin(); };
    rouDraw();
  }
  function rouSpin() {
    const R = Sim.rou(); if (R.pending) return;
    if (!RB.order.length && RB.last) { RB.bets = {}; RB.order = []; RB.last.forEach((bt, i) => { RB.bets['r' + i] = { nums: bt.nums.slice(), amt: bt.amt }; RB.order.push('r' + i); }); }
    const list = RB.order.map(k => RB.bets[k]); const r = Sim.rouStart(list); if (!r.ok) { toast(r.err, 'bad'); RB.auto = 0; rouRender(); return; }
    RB.last = list.map(b => ({ nums: b.nums.slice(), amt: b.amt })); RB.bets = {}; RB.order = []; RB.sel.clear();
    const us = R.table === 'us', ord = us ? Sim.ROU_US : Sim.ROU_EU; RB.spin = { t0: performance.now(), dur: 3600, idx: ord.indexOf(r.out), out: r.out, done: false, extra: 5 + Math.random() * 2 };
    const btn = $('#rSpin'); if (btn) btn.disabled = true; hud();
  }
  function rouDraw() {
    const cv = $('#rouCv'); if (!cv || openWin !== 'roulette') return; const g = cv.getContext('2d'), R = Sim.rou(), us = R.table === 'us', ord = us ? Sim.ROU_US : Sim.ROU_EU, N = ord.length, cx = 95, cy = 95;
    const now = performance.now(), sp = RB.spin; const A = now / 1000 * 0.9; let t = sp ? (now - sp.t0) / sp.dur : 1; const e = t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
    g.clearRect(0, 0, 190, 190); g.fillStyle = '#2a1d10'; g.beginPath(); g.arc(cx, cy, 92, 0, 7); g.fill();
    for (let i = 0; i < N; i++) { const a0 = A + i / N * 6.2832 - 1.5708 - .5 / N * 6.2832, a1 = a0 + 6.2832 / N, c = rcol(ord[i]); g.fillStyle = c === 'g' ? '#1f8f4a' : c === 'r' ? '#b8282c' : '#16181c'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 84, a0, a1); g.closePath(); g.fill(); g.strokeStyle = '#d8c690'; g.lineWidth = .6; g.stroke(); }
    g.fillStyle = '#3a2a18'; g.beginPath(); g.arc(cx, cy, 52, 0, 7); g.fill(); g.fillStyle = '#d4a82c'; g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = '8px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < N; i++) { const a = A + i / N * 6.2832 - 1.5708; g.save(); g.translate(cx + Math.cos(a) * 68, cy + Math.sin(a) * 68); g.rotate(a + 1.5708); g.fillText(rname(ord[i]), 0, 0); g.restore(); }
    let ba, br;
    if (sp) { const pa = A + sp.idx / N * 6.2832 - 1.5708; ba = pa + (1 - e) * -6.2832 * sp.extra; br = 62 + (1 - Math.min(1, e * 1.1)) * 26; } else { const lst = R.hist[0]; if (lst != null) { const i = ord.indexOf(lst); ba = A + i / N * 6.2832 - 1.5708; br = 62; } }
    if (ba != null) { g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1; g.beginPath(); g.arc(cx + Math.cos(ba) * br, cy + Math.sin(ba) * br, 4, 0, 7); g.fill(); g.stroke(); }
    if (sp && t >= 1 && !sp.done) {
      sp.done = true; const res = Sim.rouFinish(); const net = res.ret - res.total; const c = rcol(res.out);
      RB.msg = `Ball landed on ${rname(res.out)} ${c === 'g' ? 'green' : c === 'r' ? 'red' : 'black'}. You bet ${usd(res.total)} and ${res.ret > 0 ? 'got back ' + usd(res.ret) + ' (' + (net >= 0 ? '+' : '') + usd(net) + ')' : 'lost it'}.`;
      tone(net > 0 ? [523, 659, 784] : [220], .1, 'triangle'); hud();
      setTimeout(() => { RB.spin = null; if (openWin !== 'roulette') return; if (RB.auto > 1 && S0().cash >= RB.last.reduce((a, b) => a + b.amt, 0)) { RB.auto--; RB.bets = {}; RB.order = []; RB.last.forEach((bt, i) => { RB.bets['r' + i] = { nums: bt.nums.slice(), amt: bt.amt }; RB.order.push('r' + i); }); rouSpin(); rouRender(); } else { RB.auto = 0; rouRender(); } }, 1400);
    }
    if (openWin === 'roulette' && $('#rouCv') === cv) requestAnimationFrame(rouDraw);
  }
  // ---------- laptop Exchange tab: venues, order book, limit orders, leveraged trading ----------
  const EXC = { tf: 'D', key: '', hov: -1 };
  const EXC_TF = { H: ['1H', 72], D: ['1D', 90], W: ['1W', 104], M: ['1M', 120] };
  function exDrawChart(force) {
    const c = $('#exCv'); if (!c) return; const S = S0(), E = Sim.ex(); const key = EXC.tf + ':' + Math.floor(S.t / (EXC.tf === 'H' ? 10 : 60)) + ':' + EXC.hov + ':' + E.orders.length + ':' + E.pos.length + ':' + E.shock.toFixed(3); if (!force && key === EXC.key) return; EXC.key = key;
    const g = c.getContext('2d'), W = c.width, H = c.height, PR = 56, VH = 34, ch = H - VH - 14; g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, W, H);
    const cs = Sim.priceCandles(EXC.tf, EXC_TF[EXC.tf][1]); if (!cs.length) { g.fillStyle = '#9aa'; g.font = '12px monospace'; g.fillText('No price history yet', 12, 30); return; }
    if (E.shock) { const l = cs[cs.length - 1]; l.c *= 1 + E.shock; l.h = Math.max(l.h, l.c); l.l = Math.min(l.l, l.c); }
    const extra = E.orders.map(o => o.price).concat(E.pos.map(p => p.entry)); let hi = Math.max(...cs.map(x => x.h)), lo = Math.min(...cs.map(x => x.l)); const lg = hi / Math.max(lo, 1e-9) > 8; const T = v => lg ? Math.log(Math.max(v, 1e-9)) : v; let th = T(hi), tl = T(lo); const pad = (th - tl) * 0.06 || 1; th += pad; tl -= pad;
    const Y = v => 8 + (th - T(v)) / (th - tl) * (ch - 8), n = cs.length, bw = (W - PR - 6) / n, X = i => 4 + (i + 0.5) * bw;
    g.font = '10px monospace'; g.fillStyle = '#8a9096'; g.strokeStyle = 'rgba(255,255,255,.07)';
    for (let i = 0; i <= 4; i++) { const tv = tl + (th - tl) * i / 4, v = lg ? Math.exp(tv) : tv, y = Y(v); g.beginPath(); g.moveTo(0, y); g.lineTo(W - PR, y); g.stroke(); g.fillText(fmtPrice(v), W - PR + 4, y + 3); }
    let vmax = 0; const vol = cs.map(x => { const r = Math.abs(x.c - x.o) / x.o + (x.h - x.l) / x.o * 0.5; vmax = Math.max(vmax, r); return r; });
    cs.forEach((x, i) => { const up = x.c >= x.o, col = up ? '#5bd17f' : '#e85d4a'; g.fillStyle = col; g.strokeStyle = col; const xx = X(i); g.beginPath(); g.moveTo(xx, Y(x.h)); g.lineTo(xx, Y(x.l)); g.stroke(); const y1 = Y(x.o), y2 = Y(x.c); g.fillRect(xx - Math.max(1, bw * 0.34), Math.min(y1, y2), Math.max(2, bw * 0.68), Math.max(1, Math.abs(y2 - y1))); g.globalAlpha = .35; const vh = vol[i] / (vmax || 1) * (VH - 4); g.fillRect(xx - Math.max(1, bw * 0.34), H - 12 - vh, Math.max(2, bw * 0.68), vh); g.globalAlpha = 1; });
    const per = 20; if (n > per) { g.strokeStyle = '#ffd34d'; g.lineWidth = 1.3; g.beginPath(); let st = false; for (let i = per - 1; i < n; i++) { let sm = 0; for (let k = i - per + 1; k <= i; k++) sm += cs[k].c; const y = Y(sm / per); st ? g.lineTo(X(i), y) : g.moveTo(X(i), y); st = true; } g.stroke(); g.lineWidth = 1; }
    const lineAt = (v, col, lab) => { if (!(v > 0) || T(v) < tl || T(v) > th) return; g.strokeStyle = col; g.setLineDash([4, 3]); const y = Y(v); g.beginPath(); g.moveTo(0, y); g.lineTo(W - PR, y); g.stroke(); g.setLineDash([]); g.fillStyle = col; g.fillText(lab, 4, y - 2); };
    E.orders.forEach(o => lineAt(o.price, o.side === 'buy' ? '#5bd17f' : '#e85d4a', (o.side === 'buy' ? 'BUY ' : 'SELL ') + 'limit')); E.pos.forEach(p => lineAt(p.entry, '#ffb02e', p.lev + 'x ' + p.dir));
    const last = cs[cs.length - 1]; const yl = Y(last.c); g.fillStyle = last.c >= last.o ? '#5bd17f' : '#e85d4a'; g.fillRect(W - PR, yl - 7, PR, 14); g.fillStyle = '#000'; g.fillText(fmtPrice(last.c), W - PR + 3, yl + 3);
    const dt = t => EXC.tf === 'H' ? Sim.fmtDate(t).slice(5) + ' ' + Sim.fmtTime(t) : Sim.fmtDate(t);
    g.fillStyle = '#8a9096'; for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 4))) g.fillText(dt(cs[i].t), X(i) - 20, H - 1);
    if (EXC.hov >= 0 && EXC.hov < n) { const x = cs[EXC.hov], xx = X(EXC.hov); g.strokeStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(xx, 0); g.lineTo(xx, ch); g.stroke(); g.fillStyle = 'rgba(0,0,0,.8)'; g.fillRect(6, 4, 270, 14); g.fillStyle = '#fff'; g.fillText(dt(x.t) + '  O ' + fmtPrice(x.o) + ' H ' + fmtPrice(x.h) + ' L ' + fmtPrice(x.l) + ' C ' + fmtPrice(x.c), 9, 14); }
  }
  const EXU = { tab: 'mkt', side: 'buy', dir: 'long', lev: 2, win: 60, sig: '' };
  WINS.exchange = {
    title: 'Exchange (laptop)',
    render() {
      const S = S0(); const open = Sim.exVenues();
      if (!open.length) { body().innerHTML = '<div class="card"><h3>Exchange</h3><div class="dim">No exchange yet. The first one, BitBazaar, opens on 18 July 2010. Until then coins only trade between hobbyists. Keep mining.</div></div>'; return; }
      const v = Sim.exVenue(), E = Sim.ex();
      body().innerHTML = `<div class="card"><h3>Venue</h3><div style="display:flex;gap:6px;flex-wrap:wrap" id="exV">${Sim.EX_VENUES.map(x => { const o = open.includes(x); return `<button class="btn ${x.id === v.id ? 'on' : ''}" ${o ? '' : 'disabled'} data-v="${x.id}">${x.name}${o ? '' : ' (' + x.open[0] + ')'}</button>`; }).join('')}</div><div class="hint">${v.note} Book depth about ${usd(v.depth)} per 1% of price.</div></div>
      <div class="card"><h3>Market · <span id="exP">-</span></h3><div style="display:flex;gap:6px;margin-bottom:4px">${Object.keys(EXC_TF).map(k => `<button class="btn ${EXC.tf === k ? 'on' : ''}" data-tf="${k}">${EXC_TF[k][0]}</button>`).join('')}<span class="hint" style="margin:0 0 0 6px;align-self:center">candles · yellow line = 20-period average</span></div><canvas class="cv" id="exCv" width="520" height="230" style="width:100%"></canvas>
        <div class="grid2" style="margin-top:6px"><div><div class="hint" style="margin:0">ASKS (sellers)</div><div id="exAsk" style="font-family:monospace;font-size:11px"></div></div><div><div class="hint" style="margin:0">BIDS (buyers)</div><div id="exBid" style="font-family:monospace;font-size:11px"></div></div></div></div>
      <div class="card"><h3>Trade</h3>
        <div style="display:flex;gap:6px;margin-bottom:6px"><button class="btn ${EXU.tab === 'mkt' ? 'on' : ''}" data-t="mkt">Market</button><button class="btn ${EXU.tab === 'lim' ? 'on' : ''}" data-t="lim">Limit</button><span style="flex:1"></span><button class="btn ${EXU.side === 'buy' ? 'on' : ''}" data-sd="buy">Buy BTC</button><button class="btn ${EXU.side === 'sell' ? 'on' : ''}" data-sd="sell">Sell BTC</button></div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><label class="hint" style="margin:0">${EXU.side === 'buy' ? 'Spend $' : 'Sell BTC'}</label><input id="exAmt" type="number" min="0" step="any" style="width:110px" value="${EXU.side === 'buy' ? Math.min(100, Math.floor(S.cash)) : ''}">
        ${[25, 50, 100].map(q => `<button class="btn" data-q="${q}">${q}%</button>`).join('')}
        ${EXU.tab === 'lim' ? `<label class="hint" style="margin:0">Limit price $</label><input id="exPx" type="number" step="any" style="width:110px">` : ''}</div>
        <div class="hint" id="exPrev"></div><button class="btn primary" id="exGo">${EXU.tab === 'mkt' ? 'Place market order' : 'Place limit order'}</button></div>
      <div class="card"><h3>Open limit orders</h3><div id="exOrd"></div></div>
      <div class="card"><h3>Leveraged trading</h3><div id="exLev"></div></div>
      <div class="card"><h3>Your trading record</h3><div id="exStat" class="hint"></div></div>`;
      const b = body();
      b.querySelectorAll('[data-v]').forEach(x => x.onclick = () => { Sim.exSetVenue(x.dataset.v); WINS.exchange.render(); });
      b.querySelectorAll('[data-t]').forEach(x => x.onclick = () => { EXU.tab = x.dataset.t; WINS.exchange.render(); });
      b.querySelectorAll('[data-sd]').forEach(x => x.onclick = () => { EXU.side = x.dataset.sd; WINS.exchange.render(); });
      b.querySelectorAll('[data-q]').forEach(x => x.onclick = () => { const q = +x.dataset.q / 100, S1 = S0(); $('#exAmt').value = EXU.side === 'buy' ? Math.floor(S1.cash * q * 100) / 100 : (Math.floor(S1.btc * q * 1e6) / 1e6); WINS.exchange.update(); });
      b.querySelectorAll('[data-tf]').forEach(x => x.onclick = () => { EXC.tf = x.dataset.tf; EXC.hov = -1; WINS.exchange.render(); });
      const cv = $('#exCv'); cv.onmousemove = e => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * cv.width, nn = Sim.priceCandles(EXC.tf, EXC_TF[EXC.tf][1]).length, k = Math.floor((x - 4) / ((cv.width - 56 - 6) / Math.max(1, nn))); EXC.hov = k >= 0 && k < nn ? k : -1; exDrawChart(); }; cv.onmouseleave = () => { EXC.hov = -1; exDrawChart(); };
      const px = $('#exPx'); if (px) px.value = (Sim.exMid() * (EXU.side === 'buy' ? 0.97 : 1.03)).toFixed(2);
      $('#exAmt').oninput = () => WINS.exchange.update(); if (px) px.oninput = () => WINS.exchange.update();
      $('#exGo').onclick = () => {
        const amt = +$('#exAmt').value; if (!(amt > 0)) { toast('Enter an amount', 'bad'); return; }
        const r = EXU.tab === 'mkt' ? Sim.exMarket(EXU.side, amt) : Sim.exLimit(EXU.side, amt, +$('#exPx').value);
        if (!r.ok) toast(r.err, 'bad'); else toast(EXU.tab === 'mkt' ? (EXU.side === 'buy' ? 'Bought ' + fmtBTC(r.btc) + ' BTC' : 'Sold for ' + usd(r.usd)) : 'Limit order placed', 'ok'); hud(); EXU.sig = ''; WINS.exchange.update();
      };
      EXU.sig = ''; WINS.exchange.update();
    },
    update() {
      const S = S0(); if (!$('#exP')) return; const v = Sim.exVenue(), E = Sim.ex(), m = Sim.exMid(); if (!v) return;
      $('#exP').textContent = fmtPrice(m) + (E.shock ? '  (shock ' + (E.shock * 100).toFixed(1) + '%)' : '');
      exDrawChart(false);
      const bk = Sim.exBook(8); if (bk) { const mx = bk.asks[7].c; const row = (l, col) => `<div style="position:relative;display:flex;justify-content:space-between;padding:1px 3px"><i style="position:absolute;right:0;top:0;bottom:0;width:${(l.c / mx * 100).toFixed(0)}%;background:${col};opacity:.18"></i><span style="position:relative">${l.p.toFixed(2)}</span><span style="position:relative">${l.q.toFixed(2)}</span></div>`; $('#exAsk').innerHTML = bk.asks.slice().reverse().map(l => row(l, '#e85d4a')).join(''); $('#exBid').innerHTML = bk.bids.map(l => row(l, '#5bd17f')).join(''); }
      // ticket preview
      const amt = +($('#exAmt') || {}).value || 0, pv = $('#exPrev'); if (pv) { if (EXU.tab === 'mkt') { const usdN = EXU.side === 'buy' ? amt : amt * m, sl = Sim.exSlip(v, usdN); pv.textContent = amt > 0 ? (EXU.side === 'buy' ? 'About ' + fmtBTC(amt * (1 - v.fee) / (m * (1 + sl))) + ' BTC' : 'About ' + usd(amt * m * (1 - sl) * (1 - v.fee))) + ' · slippage ' + (sl * 100).toFixed(2) + '% · fee ' + (v.fee * 100).toFixed(1) + '%' : 'Enter an amount. Big orders move the price against you.'; } else { const lp = +($('#exPx') || {}).value || 0; pv.textContent = amt > 0 && lp > 0 ? 'Fills at ' + fmtPrice(lp) + ' or better when the market ' + (EXU.side === 'buy' ? 'drops to it' : 'rises to it') + '. ' + (EXU.side === 'buy' ? 'Cash is held now.' : 'BTC is held now.') + ' No slippage, fee ' + (v.fee * 100).toFixed(1) + '%.' : 'Set an amount and a limit price. Your cash or coins are held until it fills or you cancel.'; } }
      // lists rebuilt only when their structure changes
      const sig = E.orders.map(o => o.id).join(',') + '|' + E.pos.map(p => p.id).join(',') + '|' + E.hist.length + '|' + Sim.exMaxLev() + '|' + Sim.exLevel() + '|' + v.id;
      if (sig !== EXU.sig) {
        EXU.sig = sig;
        $('#exOrd').innerHTML = E.orders.length ? E.orders.map(o => `<div class="rw2" style="display:flex;justify-content:space-between;gap:6px;padding:2px 0"><span>${o.side === 'buy' ? 'BUY' : 'SELL'} ${o.side === 'buy' ? usd(o.usd) : fmtBTC(o.btc) + ' BTC'} @ ${fmtPrice(o.price)}</span><button class="btn" data-oc="${o.id}">Cancel</button></div>`).join('') : '<div class="dim">None. Limit orders wait for the price to come to you.</div>';
        $('#exOrd').querySelectorAll('[data-oc]').forEach(x => x.onclick = () => { Sim.exCancel(+x.dataset.oc); hud(); EXU.sig = ''; WINS.exchange.update(); });
        const L = Sim.exLevel(), ml = Sim.exMaxLev(), cap = Sim.exMarginCap(), nextXp = (L + 1) * 100;
        let h = `<div class="hint" style="margin:0 0 6px">Trader level <b>${L}</b> · XP ${Math.floor(E.xp)}/${nextXp} · max leverage here <b>${ml}x</b> · margin cap <b>${usd(cap)}</b> · short windows only, positions close themselves.</div>`;
        if (ml < 2) h += `<div class="dim">Locked. ${v.lev < 2 ? 'This venue has no margin. Switch to ArkEx (2013) or later.' : 'Earn XP by trading on the exchange: you need level 1 (100 XP). Each market or limit fill gives XP, bigger trades give more.'}</div>`;
        else h += `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><button class="btn ${EXU.dir === 'long' ? 'on' : ''}" data-dr="long">Long (bet up)</button><button class="btn ${EXU.dir === 'short' ? 'on' : ''}" data-dr="short">Short (bet down)</button><label class="hint" style="margin:0">Margin $</label><input id="exMg" type="number" min="10" step="10" style="width:90px" value="${Math.min(100, cap)}"><label class="hint" style="margin:0">Leverage</label><select id="exLv">${[2, 3, 5, 10].filter(x => x <= ml).map(x => `<option value="${x}" ${x === Math.min(EXU.lev, ml) ? 'selected' : ''}>${x}x</option>`).join('')}</select><label class="hint" style="margin:0">Window</label><select id="exWn">${Sim.EX_WINDOWS.map(w => `<option value="${w.m}" ${w.m === EXU.win ? 'selected' : ''}>${w.k}</option>`).join('')}</select><button class="btn primary" id="exOpenP">Open position</button></div><div class="hint" id="exLp"></div>`;
        h += '<div id="exPos" style="margin-top:6px">' + (E.pos.length ? E.pos.map(p => `<div style="display:flex;justify-content:space-between;gap:6px;align-items:center;padding:2px 0"><span>${p.lev}x ${p.dir.toUpperCase()} · margin ${usd(p.margin)} · in ${fmtPrice(p.entry)}</span><span id="pp${p.id}"></span><button class="btn" data-pc="${p.id}">Close</button></div>`).join('') : '<div class="dim">No open positions.</div>') + '</div>';
        h += E.hist.length ? '<div class="hint" style="margin:8px 0 2px">RECENT RESULTS</div>' + E.hist.slice(0, 6).map(r => `<div style="font-size:12px;color:${r.pnl >= 0 ? '#5bd17f' : '#e85d4a'}">${r.lev}x ${r.dir} ${r.why === 'liq' ? 'LIQUIDATED' : r.why} · ${r.pnl >= 0 ? '+' : '-'}${usd(Math.abs(r.pnl))}</div>`).join('') : '';
        $('#exLev').innerHTML = h;
        const q = $('#exLev');
        q.querySelectorAll('[data-dr]').forEach(x => x.onclick = () => { EXU.dir = x.dataset.dr; EXU.sig = ''; q.querySelectorAll('[data-dr]').forEach(y => y.classList.toggle('on', y === x)); WINS.exchange.update(); });
        const lv = $('#exLv'), wn = $('#exWn'), mg = $('#exMg'); if (lv) lv.onchange = () => { EXU.lev = +lv.value; WINS.exchange.update(); }; if (wn) wn.onchange = () => { EXU.win = +wn.value; }; if (mg) mg.oninput = () => WINS.exchange.update();
        const op = $('#exOpenP'); if (op) op.onclick = () => { const r = Sim.exOpen(EXU.dir, +mg.value, +lv.value, +wn.value); if (!r.ok) toast(r.err, 'bad'); else toast('Position opened', 'ok'); hud(); EXU.sig = ''; WINS.exchange.update(); };
        q.querySelectorAll('[data-pc]').forEach(x => x.onclick = () => { const r = Sim.exClose(+x.dataset.pc, 'closed'); if (r) toast((r.pnl >= 0 ? '+' : '-') + usd(Math.abs(r.pnl)), r.pnl >= 0 ? 'ok' : 'bad'); hud(); EXU.sig = ''; WINS.exchange.update(); });
      }
      const mg = $('#exMg'), lv = $('#exLv'), lp = $('#exLp'); if (mg && lp) { const M = +mg.value || 0, Lx = +lv.value || 2, not = M * Lx, liq = EXU.dir === 'long' ? m * (1 - 0.9 / Lx) : m * (1 + 0.9 / Lx); lp.textContent = 'Position size ' + usd(not) + ' · entry fee ' + usd(not * v.fee) + ' · liquidation near ' + fmtPrice(liq) + ' · each 1% move is ' + usd(not * 0.01) + '.'; }
      E.pos.forEach(p => { const el = $('#pp' + p.id); if (el) { const eq = Sim.exPosEquity(p, m), pnl = eq - p.margin; el.innerHTML = `<b style="color:${pnl >= 0 ? '#5bd17f' : '#e85d4a'}">${pnl >= 0 ? '+' : '-'}${usd(Math.abs(pnl))}</b> · ${fmtDur(p.exp - S.t)} left`; } });
      $('#exStat').innerHTML = 'Trades ' + E.trades + ' · volume ' + usd(E.vol) + ' · fees paid ' + usd(E.fees) + '<br>Leveraged results: ' + (E.pnl >= 0 ? '+' : '-') + usd(Math.abs(E.pnl)) + ' · wins ' + E.wins + ' / losses ' + E.losses + ' · liquidations ' + E.liqs + '<br>Most traders lose money on leverage. The fee and the spread are the house edge.';
    }
  };
  WINS.roulette = { title: 'Online roulette (laptop)', render() { Sim.rouFinish && Sim.rou().pending && !RB.spin && Sim.rouFinish(); rouBuild(); }, update() { } };
  // ---------- laptop Supplies tab: hardware-store gear and server hardware delivered to the stash ----------
  let supCart = {}, supTab = 'tool';
  WINS.supply = {
    title: 'Supplies (laptop)',
    render() {
      const S = S0(), t = S.t; const tabs = [['tool', 'Tools'], ['mat', 'Rack materials'], ['gear', 'Gear'], ['server', 'Servers']];
      let h = '<div class="hint">Online orders cost 10% more plus $15 delivery. They arrive at 09:00 straight into your stash (servers take 2 days). Walking to the stores is cheaper and instant.</div><div class="tabs">' + tabs.map(([k, n]) => `<button class="btn ${k === supTab ? 'on' : ''}" data-st="${k}">${n}</button>`).join('') + '</div><table class="t">';
      const list = supTab === 'server' ? Sim.PARTS.filter(p => p.cat === 'server') : Object.keys(Sim.HW).filter(k => Sim.HW[k].kind === supTab).map(k => Object.assign({ id: k }, Sim.HW[k]));
      list.forEach(it => { const id = it.id, own = Sim.HW[id] && Sim.HW[id].kind === 'tool' && S.hw.tools[id]; const out = Sim.PART[id] && Sim.PART[id].rel > t; const q = supCart[id] || 0;
        h += `<tr><td>${esc(it.name)}<br><span class="dim">${esc(it.desc || it.note || '')}</span></td><td>${usd(Sim.supplyPrice(id))}</td><td style="text-align:right">${own ? '<span class="ok">owned</span>' : out ? '<span class="dim">not out yet</span>' : `<button class="btn" data-sm="${id}">-</button> <b>${q}</b> <button class="btn" data-sp="${id}">+</button>`}</td></tr>`; });
      h += '</table>';
      const total = Object.keys(supCart).reduce((a, id) => a + Sim.supplyPrice(id) * supCart[id], 0);
      h += `<div class="card"><button class="btn go" id="supGo"${total ? '' : ' disabled'}>Order ${total ? usd(total + 15) : ''}</button> <button class="btn" id="supClr">Clear</button> <span class="dim">${(S.supply || []).length} order(s) on the way</span></div>`;
      body().innerHTML = h; const b = body();
      b.querySelectorAll('[data-st]').forEach(x => x.onclick = () => { supTab = x.dataset.st; WINS.supply.render(); });
      b.querySelectorAll('[data-sp]').forEach(x => x.onclick = () => { const id = x.dataset.sp; const tool = Sim.HW[id] && Sim.HW[id].kind === 'tool'; supCart[id] = tool ? 1 : (supCart[id] || 0) + 1; WINS.supply.render(); });
      b.querySelectorAll('[data-sm]').forEach(x => x.onclick = () => { const id = x.dataset.sm; supCart[id] = Math.max(0, (supCart[id] || 0) - 1); if (!supCart[id]) delete supCart[id]; WINS.supply.render(); });
      const go = $('#supGo'); if (go) go.onclick = () => { const r = Sim.supplyOrder(supCart); if (!r.ok) toast(r.err, 'bad'); else { supCart = {}; toast('Ordered', 'ok'); tone([440, 660], .07, 'triangle'); } WINS.supply.render(); hud(); };
      const cl = $('#supClr'); if (cl) cl.onclick = () => { supCart = {}; WINS.supply.render(); };
    },
    update() { }
  };
  // ---------- laptop Farm tab: order upgrade tiers, delivered next morning ----------
  WINS.farm = {
    title: 'Farm supplies (laptop)',
    render() {
      const S = S0(), F = Sim.farm(); const lvl = S.shop ? S.shop.lvl : 0; let h = '<div class="hint">Order here. Parts arrive at 09:00 on the delivery day and are fitted in the garage the same morning. Higher tiers need a better workshop (level shown).</div>';
      { const A = Sim.annex(); h += '<div class="card"><h3>Build on your lot <span class="dim">garage holds 2 racks · room for ' + Sim.rackMax() + ' now</span></h3><table class="t">' + Sim.ANNEX.filter(a => a.id !== 'dcw1' && a.id !== 'dcw2').map(a => { const x = A[a.id]; const stt = x.st === 'done' ? '<span class="ok">built</span>' : x.st === 'building' ? '<span class="dim">ready ' + Sim.fmtDate(x.at) + '</span>' : (a.req && A[a.req].st !== 'done') ? '<span class="dim">needs ' + Sim.ANNEX.find(q => q.id === a.req).name + '</span>' : `<button class="btn" data-an="${a.id}"${lvl < a.lvl ? ' disabled' : ''}>Build ${usd(a.cost)}</button>`; return `<tr><td>${esc(a.name)}<br><span class="dim">${esc(a.desc)} · workshop L${a.lvl} · ${a.days} days · +${a.kw} W/K ventilation</span></td><td style="text-align:right">${stt}</td></tr>`; }).join('') + '</table></div>'; }
      const groups = Object.keys(Sim.FG);
      h += groups.map(g => {
        const items = Sim.FARM.filter(f => f.g === g), cur = Sim.ftier(g);
        const nowTxt = g === 'sw' ? 'Ports: ' + Sim.portsCap() : g === 'net' ? 'Stale-share loss ' + (Sim.NET_LOSS[cur] * 100).toFixed(1) + '%' : g === 'pdu' ? 'Waste ' + (Sim.PDU_OVER[cur] * 100).toFixed(1) + '%' : g === 'sec' ? 'Break-in chance x' + Sim.SEC_MULT[cur] : g === 'ups' ? (cur ? Sim.upsInfo().name : 'None, outages stop the rig') : 'Backpack ' + Sim.packCap() + ' slots';
        return `<div class="card"><h3>${Sim.FG[g]} <span class="dim">tier ${cur}/5 · ${esc(nowTxt)}</span></h3><table class="t">` + items.map(f => {
          const own = cur >= f.n, ord = F.orders.find(o => o.id === f.id), next = !own && !ord && Sim.ftier(g) + F.orders.filter(o => o.id.startsWith(g + '_')).length === f.n - 1;
          const stt = own ? '<span class="ok">fitted</span>' : ord ? '<span class="dim">arrives ' + Sim.fmtDate(ord.at) + '</span>' : next ? `<button class="btn" data-fo="${f.id}"${lvl < f.lvl ? ' disabled' : ''}>Order ${usd(f.cost)}</button>` : '<span class="dim">locked</span>';
          return `<tr><td>T${f.n} ${esc(f.name)}<br><span class="dim">${esc(f.desc)}${f.lvl ? ' · workshop L' + f.lvl : ''} · ${f.days} day${f.days > 1 ? 's' : ''}</span></td><td style="text-align:right">${stt}</td></tr>`;
        }).join('') + '</table></div>';
      }).join('');
      h += `<div class="card"><h3>Grid and break-in log</h3><div class="dim">Outages: ${F.outages} (UPS covered ${F.covered}) · Break-ins: ${F.breakins} (parts lost ${F.lost})</div></div>`;
      body().innerHTML = h;
      body().querySelectorAll('[data-an]').forEach(b => b.onclick = () => { const r = Sim.annexOrder(b.dataset.an); if (!r.ok) toast(r.err, 'bad'); else { toast('Contractor hired', 'ok'); tone([440, 660, 880], .07, 'triangle'); } refreshWin(); hud(); });
      body().querySelectorAll('[data-fo]').forEach(b => b.onclick = () => { const r = Sim.farmOrder(b.dataset.fo); if (!r.ok) toast(r.err, 'bad'); else { toast('Ordered', 'ok'); tone([440, 660], .07, 'triangle'); } refreshWin(); hud(); });
    },
    update() { }
  };

  function deliverParcel(id) { const r = Sim.courierDeliver(id); if (r.ok) { toast('Delivered to ' + r.p.dest.split(',')[0] + ': +' + usd(r.pay) + (r.late ? ' (late)' : ''), r.late ? '' : 'ok'); tone([660, 880], .07, 'triangle'); hud(); if (openWin === 'courier') WINS.courier.render(); } }

  // ---------- BUS: ride to any stop you have discovered on foot
  const FARE = 2.5;
  WINS.bus = {
    title: 'Bus and trolley', render() {
      const S = S0(); if (!S.visited) S.visited = { stop_home: true }; const here = ISO.S.lastSt; const stops = ISO.CITY.STOPS;
      let h = `<div class="card"><h3>${here ? 'You are at: ' + esc(here.stopName || here.name) : 'Bus stop'} · fare ${usd(FARE)}</h3><div class="hint">You can only ride to stops you have walked up to at least once. Walking stays free, and the ride passes game time.</div><table class="t">`;
      stops.forEach(s => { const seen = !!S.visited[s.id], d = here ? Math.hypot(s.x - here.x, s.y - here.y) : 0, mins = Math.max(15, Math.round(d * .5)); h += `<tr style="${seen ? '' : 'opacity:.4'}"><td>${esc(s.stopName)}</td><td class="dim" style="font-size:11px">${seen ? (s === here ? 'you are here' : Math.round(d) + ' tiles · ' + mins + ' min') : 'not found yet'}</td><td class="r">${seen && s !== here ? `<button class="btn" data-ride="${s.id}">Ride</button>` : ''}</td></tr>`; });
      body().innerHTML = h + '</table></div>';
      body().querySelectorAll('[data-ride]').forEach(b => b.onclick = () => {
        const s = ISO.byId(b.dataset.ride), d = here ? Math.hypot(s.x - here.x, s.y - here.y) : 20, mins = Math.max(15, Math.round(d * .5));
        if (S.cash < FARE) { toast('Not enough cash for the fare', 'bad'); return; }
        S.cash -= FARE; S.spent += FARE; for (let m = 0; m < mins; m += 5) Sim.step(Math.min(5, mins - m));
        closeWindow(); ISO.teleportXY(s.x + .45, s.y + 1.4); toast('Arrived at ' + s.stopName + ' (' + mins + ' min)', 'ok'); tone([440, 660], .08, 'triangle'); hud();
      });
    }
  };

  // ---------- DECORATE (furniture models + colors) ----------
  function leaveDecor() { for (const k in COSM.preview) delete COSM.preview[k]; ISO.focus = null; }
  WINS.decor = {
    title: 'Decorate', slot: 'desk',
    render() {
      const S = S0(), D = WINS.decor, sl = COSM.SLOTS[D.slot], cur = COSM.cur(D.slot);
      ISO.focus = sl.obj || 'room';
      const stTxt = (s, kind, id) => { const t = COSM.status(s, kind, id); return t.k === 'owned' ? '<span class="ok">Owned</span>' : t.k === 'buy' ? '<span class="amber">$' + t.cost + '</span>' : t.k === 'premium' ? '<span class="warn">Premium $' + t.price.toFixed(2) + '</span>' : '<span class="dim">' + esc(t.text) + '</span>'; };
      const eq = COSM.st.eq[D.slot];
      let h = '<div class="tabs">' + Object.keys(COSM.SLOTS).map(k => `<button class="btn ${k === D.slot ? 'on' : ''}" data-slot="${k}">${COSM.SLOTS[k].label}</button>`).join('') + '</div>';
      h += '<div class="card"><h3>Models</h3><div style="display:flex;flex-direction:column;gap:5px">' + sl.models.map(m => `<button class="btn" data-m="${m.id}" style="text-align:left;padding:7px 9px;${m.id === cur.m ? 'box-shadow:0 0 0 2px var(--amber) inset' : ''}"><b>${esc(m.name)}</b>${m.id === eq.m ? ' <span class="ok">· equipped</span>' : ''}<span style="float:right">${stTxt(D.slot, 'm', m.id)}</span><div class="hint" style="text-transform:none;letter-spacing:0;margin:2px 0 0">${esc(m.blurb)}</div></button>`).join('') + '</div></div>';
      h += '<div class="card"><h3>Colors</h3><div style="display:flex;gap:6px;flex-wrap:wrap">' + sl.pal.map(c => { const t = COSM.status(D.slot, 'c', c.id); const own = t.k === 'owned'; return `<button class="btn" data-c="${c.id}" title="${esc(c.name)}" style="width:44px;height:44px;padding:0;position:relative;background:${c.hex};${c.id === cur.c ? 'box-shadow:0 0 0 3px var(--amber)' : ''}">${own ? '' : (t.k === 'premium' ? '<span style="position:absolute;right:1px;bottom:0;font-size:10px;color:#ffcc00;text-shadow:0 0 3px #000">★</span>' : '<span style="position:absolute;right:2px;bottom:0;font-size:10px;color:#fff;text-shadow:0 0 3px #000">' + (t.k === 'buy' ? '$' + t.cost : '🔒') + '</span>')}</button>`; }).join('') + '</div><div class="hint" id="dcName"></div></div>';
      // action area
      const mm = COSM.model(D.slot, cur.m), cc = COSM.color(D.slot, cur.c), tm = COSM.status(D.slot, 'm', cur.m), tc = COSM.status(D.slot, 'c', cur.c);
      let act = '';
      const need = [];
      if (tm.k === 'buy') need.push(`<button class="btn go" data-buy="m">Buy ${esc(mm.name)} · $${tm.cost}</button>`); else if (tm.k === 'locked') need.push(`<div class="dim">${esc(mm.name)}: ${esc(tm.text)}</div>`); else if (tm.k === 'premium') need.push(`<button class="btn" disabled>${esc(mm.name)} · Premium $${tm.price.toFixed(2)} · coming soon</button>`);
      if (tc.k === 'buy') need.push(`<button class="btn go" data-buy="c">Buy ${esc(cc.name)} · $${tc.cost}</button>`); else if (tc.k === 'locked') need.push(`<div class="dim">${esc(cc.name)}: ${esc(tc.text)}</div>`); else if (tc.k === 'premium') need.push(`<button class="btn" disabled>${esc(cc.name)} · Premium $${tc.price.toFixed(2)} · coming soon</button>`);
      if (!need.length) act = (eq.m === cur.m && eq.c === cur.c) ? '<div class="ok">Equipped.</div>' : '<button class="btn go" id="dcEquip">Equip this look</button>';
      else act = need.join('') + '<div class="hint">Previewing in the world. Buy what is missing to equip it.</div>';
      h += `<div class="card"><h3>Selected</h3><div style="display:flex;flex-direction:column;gap:6px">${act}${COSM.preview[D.slot] ? '<button class="btn" id="dcRevert">Revert preview</button>' : ''}</div></div>`;
      body().innerHTML = h;
      $('#dcName') && ($('#dcName').textContent = cc.name + (tc.k === 'owned' ? '' : ' (not owned)'));
      body().querySelectorAll('[data-slot]').forEach(b => b.onclick = () => { delete COSM.preview[D.slot]; D.slot = b.dataset.slot; D.render ? D.render() : WINS.decor.render(); });
      body().querySelectorAll('[data-m]').forEach(b => b.onclick = () => { COSM.preview[D.slot] = { m: b.dataset.m, c: cur.c }; WINS.decor.render(); });
      body().querySelectorAll('[data-c]').forEach(b => b.onclick = () => { COSM.preview[D.slot] = { m: cur.m, c: b.dataset.c }; WINS.decor.render(); });
      body().querySelectorAll('[data-buy]').forEach(b => b.onclick = () => { const k = b.dataset.buy; const r = COSM.buy(D.slot, k, k === 'm' ? cur.m : cur.c); if (!r.ok) { toast(r.err, 'bad'); return; } toast('Bought', 'ok'); tone([660, 880], .08, 'triangle'); hud(); WINS.decor.render(); });
      if ($('#dcEquip')) $('#dcEquip').onclick = () => { COSM.equip(D.slot, cur.m, cur.c); delete COSM.preview[D.slot]; toast('Equipped', 'ok'); WINS.decor.render(); };
      if ($('#dcRevert')) $('#dcRevert').onclick = () => { delete COSM.preview[D.slot]; WINS.decor.render(); };
    }
  };

  // ---------- TEST CONTROLS ----------
  WINS.test = {
    title: 'Test controls', render() {
      const S = S0(); const s = S.settings; const R = (k, label, min, max, step, fmtf) => `<div class="sw"><label>${label}</label><input type="range" data-set="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"><output id="o_${k}">${(fmtf || (v => v))(s[k])}</output></div>`;
      body().innerHTML = `<div class="card"><h3>Time scale</h3>${R('secPerDay', 'Real sec per game day (1x)', 2, 600, 1, v => v + ' s')}<div class="hint" id="tsH"></div></div>
      <div class="card"><h3>Balance dials</h3>${R('netFloorMH', 'Early network floor (MH/s)', 7, 5000, 1, v => v)}${R('crashMult', 'Crash rate multiplier', 0, 5, 0.1, v => v + 'x')}${R('elecMult', 'Electricity price multiplier', 0.2, 5, 0.1, v => v + 'x')}${R('priceVol', 'Intraday volatility (daily σ)', 0.005, 0.15, 0.005, v => v)}</div>
      <div class="card"><h3>Exchange and trading</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-xt="cash">+$10,000</button><button class="btn" data-xt="btc">+1 BTC</button><button class="btn" data-xt="xp">+100 XP</button><button class="btn" data-xt="xp5">Level 5 (500 XP)</button><button class="btn" data-xt="up">Shock +10%</button><button class="btn" data-xt="dn">Shock -10%</button><button class="btn" data-xt="crash">Shock -30%</button><button class="btn" data-xt="v3">Jump to 2018 (all venues)</button><button class="btn" data-xt="tick">Run 1 hour</button><button class="btn danger" data-xt="reset">Reset trader</button><button class="btn" data-xt="open">Open exchange</button></div><div class="hint" id="xtInfo">Shocks move the exchange price only and fade over a few game hours.</div></div>
      <div class="card"><h3>Roulette</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-rt2="cash">+$10,000</button><button class="btn" data-rt2="eu">European wheel</button><button class="btn" data-rt2="us">American wheel</button><button class="btn" data-rt2="max50">Limit $50</button><button class="btn" data-rt2="max500">Limit $500</button><button class="btn" data-rt2="max5000">Limit $5,000</button><button class="btn" data-rt2="f0">Next spin: 0</button><button class="btn" data-rt2="f17">Next spin: 17</button><button class="btn" data-rt2="f37">Next spin: 00 (US)</button><button class="btn" data-rt2="sim">Odds check: 50,000 spins</button><button class="btn danger" data-rt2="reset">Reset roulette stats</button><button class="btn" data-rt2="open">Open casino</button></div><div class="hint" id="rtInfo"></div></div>
      <div class="card"><h3>Tech timeline (next releases)</h3>${(() => { const t = S0().t; const up = Sim.PARTS.filter(p => p.rel > t && !p.free && p.cat !== 'os').sort((x, y) => x.rel - y.rel).slice(0, 8); return up.map(p => `<div style="display:flex;justify-content:space-between;gap:6px;font-size:12px;margin:2px 0"><span>${esc(p.name)} <span class="dim">${p.cat}</span></span><span class="dim">${Sim.fmtDate(p.rel)} <button class="btn" data-skipto="${p.rel}">Go</button></span></div>`).join('') || '<span class="dim">Nothing newer.</span>'; })()}<div class="hint">New parts also show in the log as NEW ON SALE and appear in the shop and ByteBarn tabs on release day. Old parts fall in price.</div></div>
      <div class="card"><h3>Skip ahead</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-skip="1">+1 day</button><button class="btn" data-skip="30">+30 days</button><button class="btn" data-skip="365">+1 year</button></div><div class="sw"><label>Auto-reboot / reset breaker</label><button class="btn ${autoFix ? 'on' : ''}" id="autoFix">${autoFix ? 'ON' : 'OFF'}</button></div><div class="hint">Skipping runs the full sim (blocks, bills, crashes) in big steps.</div></div>
      <div class="card"><h3>Cheats</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" id="cCash">+$10,000</button><button class="btn" id="cBtc">+100 BTC</button></div></div>
      <div class="card"><h3>Save</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" id="svNow">Save now</button><button class="btn" id="svExp">Export JSON</button><button class="btn" id="svImp">Import JSON</button><button class="btn danger" id="svNew">New game</button></div><div class="hint">Autosave every 15 s, 3 rolling backups every 3 min and whenever the tab is hidden. If the main save is ever corrupt, the newest backup loads.</div><div id="svBk">${Sim.listBackups().map(b => `<div style="margin-top:4px"><button class="btn" data-bk="${b.n}">Restore</button> <span class="dim">${new Date(b.at).toLocaleTimeString()} · ${Sim.fmtDate(b.t)} · $${b.cash}</span></div>`).join('') || '<span class="dim">No backups yet</span>'}</div><div class="hint" id="svInfo"></div><textarea id="svTxt" style="display:none;width:100%;height:80px;margin-top:6px;background:#0a0b0c;color:var(--amber);font:11px monospace"></textarea></div>
      <div class="card"><h3>Live status</h3><div class="mono" id="tLive" style="font-size:12px;line-height:1.5"></div></div>
      <div class="card"><h3>World (walking)</h3>
        <div class="sw"><label>Light follows</label><div style="display:flex;gap:6px"><button class="btn ${ISO.cfg.todMode === 'game' ? 'on' : ''}" id="todG">Game clock</button><button class="btn ${ISO.cfg.todMode === 'lock' ? 'on' : ''}" id="todL">Locked hour</button></div></div>
        <div class="sw"><label>Locked hour</label><input type="range" id="todH" min="0" max="23.5" step="0.5" value="${ISO.cfg.todLock}"><output id="o_todH">${ISO.cfg.todLock}:00</output></div>
        <div class="sw"><label>Walk speed (tiles/s)</label><input type="range" id="wSp" min="1" max="10" step="0.1" value="${ISO.cfg.speed}"><output id="o_wSp">${ISO.cfg.speed}</output></div>
        <div class="sw"><label>Camera zoom</label><input type="range" id="wZm" min="0.6" max="1.9" step="0.05" value="${ISO.cfg.zoom}"><output id="o_wZm">${ISO.cfg.zoom.toFixed(2)}</output></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0"><button class="btn ${ISO.cfg.shadows ? 'on' : ''}" id="wSh">Shadows</button><button class="btn ${ISO.cfg.labels ? 'on' : ''}" id="wLb">Labels</button><button class="btn ${tipsOn ? 'on' : ''}" id="wTp">Tips</button></div>
        <div class="hint">Teleport to a station</div><div style="display:flex;gap:6px;flex-wrap:wrap">${ISO.OBJ.filter(o => !o.decor).map(o => `<button class="btn" data-tp="${o.id}">${esc(o.name)}</button>`).join('')}</div></div>
      <div class="card"><h3>City and gear</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn ${ISO.cfg.storesOpen ? 'on' : ''}" id="ctOpen">Stores always open</button><button class="btn ${ISO.cfg.npcs ? 'on' : ''}" id="ctNpc">Pedestrians</button><button class="btn ${ISO.cfg.cars ? 'on' : ''}" id="ctCar">Cars</button></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn" id="ctTools">Give all tools</button><button class="btn" id="ctMats">+1 rack kit materials</button><button class="btn" id="ctRack">+1 rack</button><button class="btn" id="ctClear">Empty backpack</button><button class="btn" id="ctSrv">+1U server in stash</button></div>
        <div class="sw"><label>Backpack base slots</label><input type="range" id="ctCap" min="4" max="40" step="1" value="${S0().pack.cap}"><output id="o_ctCap">${S0().pack.cap}</output></div></div>
      <div class="card"><h3>City map (zip 92103)</h3><div class="hint" style="margin:0 0 4px">Teleport to a neighborhood</div><div style="display:flex;gap:6px;flex-wrap:wrap">${ISO.CITY.HOODS.map((hd, i) => `<button class="btn" data-hood="${i}">${esc(hd.name)}</button>`).join('')}</div>
        <div class="sw" style="margin-top:6px"><label>Population density</label><input type="range" id="cityDen" min="0" max="3" step="0.25" value="${ISO.cfg.density}"><output id="o_cityDen">${ISO.cfg.density}x</output></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn" id="cityMM">Toggle minimap (M)</button><button class="btn" id="cityVis">Discover all bus stops</button><button class="btn danger" id="cityVis0">Forget bus stops</button></div><div class="hint" id="cityInfo"></div></div>
      <div class="card"><h3>Staking</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-sk="give">Give 10 BTC</button><button class="btn" data-sk="d30">Skip 30 days</button><button class="btn" data-sk="d365">Skip 1 year</button><button class="btn" data-sk="mature">Mature all locks</button><button class="btn danger" data-sk="clear">Clear stakes</button></div><div class="sw" style="margin-top:6px"><label>Staking rate multiplier</label><input type="range" data-set="stakeMult" min="0.5" max="10" step="0.5" value="${S.settings.stakeMult}"><output id="o_stakeMult">${S.settings.stakeMult}x</output></div><div class="hint">New stakes use the rate at the moment you stake.</div></div>
      <div class="card"><h3>Performance</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn ${ISO.cfg.showFps ? 'on' : ''}" data-pf="fps">Show fps</button><button class="btn ${ISO.cfg.autoPerf ? 'on' : ''}" data-pf="auto">Auto reduce quality</button><button class="btn ${ISO.cfg.fpsCap === 30 ? 'on' : ''}" data-pf="cap30">Cap 30 fps</button><button class="btn ${!ISO.cfg.fpsCap ? 'on' : ''}" data-pf="cap0">No cap</button><button class="btn" data-pf="low">Low quality now</button><button class="btn" data-pf="high">Full quality</button></div><div class="hint">If the game freezes, turn on Show fps and tell me the number and where you were.</div></div>
      <div class="card"><h3>Garage layout</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-gl="edit">Toggle Arrange mode (G)</button><button class="btn danger" data-gl="reset">Reset layout</button></div><div class="hint">Move the desk, workbench, rigs, shelves, fan, water heater and boxes. The breaker panel and house door are fixed to the wall.</div></div>
      <div class="card"><h3>Farm essentials (internet, UPS, PDU, security, switches, bags)</h3><div style="display:flex;gap:6px;flex-wrap:wrap">${Object.keys(Sim.FG).map(g => `<span class="dim">${Sim.FG[g]}</span> ` + [0, 1, 2, 3, 4, 5].map(n => `<button class="btn" data-fg="${g}:${n}">${n}</button>`).join('')).join('<br>')}</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn" data-fgx="all">All tier 5</button><button class="btn danger" data-fgx="none">Reset all</button><button class="btn" data-fgx="skip">Deliver orders now</button><button class="btn" data-fgx="out1">Outage 1 h</button><button class="btn" data-fgx="out6">Outage 6 h</button><button class="btn" data-fgx="brk">Force break-in</button><button class="btn" data-fgx="lvl">Workshop L4</button><button class="btn" data-fgx="xp10">Courier +10 XP</button><button class="btn" data-fgx="xp50">Courier +50 XP</button><button class="btn" data-fgx="main">Swap main with extra #1</button><button class="btn" data-fgx="ledr">Open Ledger</button><button class="btn" data-fgx="an1">Build shed now</button><button class="btn" data-fgx="an3">Build all annexes now</button><button class="btn danger" data-fgx="an0">Remove annexes</button><button class="btn" data-fgx="racks">Fill racks (set rack count)</button></div><div class="hint" id="fgInfo"></div></div>
      <div class="card"><h3>Cooling and power</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-cp="cool">Unlock all cooling</button><button class="btn" data-cp="circ">Unlock all circuits</button><button class="btn danger" data-cp="reset">Reset cooling and circuits</button><button class="btn" data-cp="hot">Garage +20 C</button><button class="btn" data-cp="cold">Garage 15 C</button></div><div class="hint" id="cpInfo"></div></div>
      <div class="card"><h3>Businesses ($500k each)</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-bz="gate">Max couriers (gate open)</button><button class="btn" data-bz="cash">+$1M cash</button><button class="btn" data-bz="all">Open all four</button><button class="btn" data-bz="spike">Force power spike</button><button class="btn" data-bz="day">Run 1 day</button><button class="btn" data-bz="d30">Run 30 days</button><button class="btn" data-bz="rep">+30 pool/consult rep</button><button class="btn" data-bz="staff">Hire 3 consultants + 3 traders</button><button class="btn" data-bz="fund">Fund desk $100k</button><button class="btn" data-bz="auto">Auto-accept jobs</button><button class="btn" data-bz="pwup">Max power upgrades</button><button class="btn" data-bz="pool100">Pool rep 100 + 300 days</button><button class="btn" data-bz="jobs10">+10 jobs for consultants</button><button class="btn" data-bz="couch">Sit on couch / stand</button><button class="btn" data-bz="office">Teleport to office</button><button class="btn" data-bz="hire6">Hire 6 traders</button><button class="btn" data-bz="fireworst">Fire worst trader</button></div><div class="hint" id="bzInfo"></div></div>
      <div class="card"><h3>Courier runs</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-cr="depot">Teleport to depot</button><button class="btn" data-cr="own">Own all vehicles</button><button class="btn" data-cr="veh">Cycle vehicle</button><button class="btn" data-cr="rep">+10 rank</button><button class="btn" data-cr="new">New parcels</button><button class="btn" data-cr="fill">Load a full ride</button><button class="btn" data-cr="clear">Clear load</button><button class="btn" data-cr="done">Deliver everything now</button><button class="btn" data-cr="hire">Hire 3 drivers (free)</button><button class="btn" data-cr="fday">Run a fleet day</button><button class="btn" data-cr="dl">Deadlines ${S.settings.courierDeadlines ? 'ON' : 'OFF'}</button></div>
        <div class="sw" style="margin-top:6px"><label>Courier pay multiplier</label><input type="range" data-set="courierPay" min="0.5" max="5" step="0.5" value="${S.settings.courierPay}"><output id="o_courierPay">${S.settings.courierPay}x</output></div><div class="hint" id="crInfo"></div></div>
      <div class="card"><h3>Workshop, parts and racks</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-wk="up">Workshop +1 level</button><button class="btn" data-wk="max">Max workshop</button><button class="btn" data-wk="zero">Workshop 0</button><button class="btn" data-wk="oldminers">Give 6 old miners (racked)</button><button class="btn" data-wk="stash">Give 2 of every part</button><button class="btn" data-wk="tools">Give all tools and mats</button></div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn" data-rs="auto">Rack look: follow workshop</button><button class="btn" data-rs="A">Rack look A · open shelving</button><button class="btn" data-rs="B">Rack look B · glass cabinet</button><button class="btn" data-rs="C">Rack look C · industrial bay</button></div><div class="hint">Rack looks are prototypes. Teleport to the rig in the World card to view.</div></div>
      <div class="card"><h3>Auto return</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn ${ISO.cfg.autoHome !== false ? 'on' : ''}" id="ahBtn">Return home after route: ${ISO.cfg.autoHome !== false ? 'ON' : 'OFF'}</button></div></div>
      <div class="card"><h3>Utilities</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-ut="best">Best utilities</button><button class="btn" data-ut="mid">Mid utilities</button><button class="btn danger" data-ut="out">Start 3 h grid outage</button><button class="btn" data-ut="clear">End outage</button><button class="btn" data-ut="cab">Build 4 cabinets</button></div></div>
      <div class="card"><h3>Solar</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-so="lic">Give permit + $5M</button><button class="btn" data-so="full">Fill field (24)</button><button class="btn" data-so="p">Best panels</button><button class="btn" data-so="tr">Best mounts</button><button class="btn" data-so="w">Best wiring + optimizers</button><button class="btn" data-so="b">Best battery</button><button class="btn" data-so="i">Best inverter</button><button class="btn" data-so="noon">Set time to noon</button><button class="btn" data-so="tp">Teleport to field</button><button class="btn danger" data-so="reset">Reset solar</button></div><div class="hint" id="soInfo"></div></div>
      <div class="card"><h3>Data center</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-dc="gate">Give 12 full racks (fake)</button><button class="btn" data-dc="cash">+$2M and workshop L4</button><button class="btn" data-dc="dc">Finish data center</button><button class="btn" data-dc="w1">Finish west 1</button><button class="btn" data-dc="w2">Finish west 2</button><button class="btn" data-dc="tp">Teleport to data center</button><button class="btn danger" data-dc="reset">Remove data center</button></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><span class="hint">Scale past 384:</span><button class="btn" data-dc="net8">Network tier 8 (24,576 ports)</button><button class="btn" data-dc="pods">All racks to pod type</button><button class="btn" data-dc="srv1k">+1000 servers to stash</button><button class="btn" data-dc="rack1k">Rack all stash servers</button><button class="btn" data-dc="util">Max cooling / power / backup</button><button class="btn" data-dc="rcool">Best rack coolers on all racks</button><button class="btn" data-dc="rhead">Pro rack master on all racks</button></div><div class="hint" id="dcInfo"></div></div>
      <div class="card"><h3>Racks and failover</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-rk="mats">Give rack materials + workshop L4</button><button class="btn" data-rk="dense">Rack 1 dense (18)</button><button class="btn" data-rk="cab">Rack 1 cabinet (36)</button><button class="btn" data-rk="fill">Fill rack 1 with prebuilts</button><button class="btn danger" data-rk="main">Crash main PC only</button><button class="btn" data-rk="ports">Switch tier 5 (ports)</button></div><div class="hint">Failover: with the main PC crashed, running extras keep mining as long as the client is synced.</div></div>
      <div class="card"><h3>Health and controller</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-hc="lshed">Load manager on/off</button><button class="btn" data-hc="aupg">Assistant: upgrade job ON ($50k/day)</button><button class="btn" data-hc="ahire">Hire assistant ($ free)</button><button class="btn" data-hc="aday">Run assistant day</button><button class="btn" data-hc="gov">Toggle OC governor (now ${S0().settings.ocGovernor === false ? 'off' : 'on'})</button><button class="btn" data-hc="wd">Toggle main watchdog (now ${S0().settings.mainWatchdog === false ? 'off' : 'on'})</button><button class="btn" data-hc="crash">Crash main rig now</button><button class="btn" data-hc="age">Age all parts +30%</button><button class="btn danger" data-hc="fail">Fail a part (main)</button><button class="btn danger" data-hc="failx">Fail a part (extra)</button><button class="btn danger" data-hc="crash">Crash everything</button><button class="btn" data-hc="gpu">Toggle GPUs from start</button></div>${R('wearMult', 'Part wear speed', 0, 50, 0.5, v => v + 'x')}<div class="hint" id="hcInfo"></div></div>
      <div class="card"><h3>Console style</h3><div style="display:flex;gap:6px;flex-wrap:wrap" id="csBtns"><button class="btn" data-cs="A">Fleet console</button><button class="btn" data-cs="classic">Classic desktop</button></div><div class="hint">Also switchable inside the console. The HUD block meter follows the style.</div></div>
      <div class="card"><h3>Cosmetics</h3><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" id="cmEarn">Unlock all earned</button><button class="btn" id="cmPrem">Unlock all incl. premium</button><button class="btn danger" id="cmReset">Reset cosmetics</button></div><div class="hint" id="cmInfo"></div></div>
      <div class="card"><h3>Look</h3><button class="btn ${muted ? 'on' : ''}" id="muteB">Sound ${muted ? 'OFF' : 'ON'}</button></div>`;
      const b = body(); const upd = () => { $('#tsH').textContent = '1x = ' + fmt(1440 / S.settings.secPerDay, 1) + ' game min per real sec. 2009 to 2026 ≈ ' + fmt(6554 * S.settings.secPerDay / 3600, 1) + ' hours at 1x, ' + fmt(6554 * S.settings.secPerDay / 3600 / 100, 1) + ' h at 100x.'; }; upd();
      b.querySelectorAll('[data-set]').forEach(r => r.oninput = () => { S.settings[r.dataset.set] = +r.value; $('#o_' + r.dataset.set).textContent = r.value + (r.dataset.set === 'secPerDay' ? ' s' : r.dataset.set.endsWith('Mult') ? 'x' : ''); upd(); });
      b.querySelectorAll('[data-skip]').forEach(x => x.onclick = () => skip(+x.dataset.skip));
      b.querySelectorAll('[data-skipto]').forEach(x => x.onclick = () => skip(Math.max(1, Math.ceil((+x.dataset.skipto - S.t) / 1440) + 0)));
      b.querySelectorAll('[data-bz]').forEach(x => x.onclick = () => { try {
        const k = x.dataset.bz, B = Sim.biz(), cs = Sim.cst(), inf = $('#bzInfo'); let m = '';
        if (k === 'gate') { cs.rep = Math.max(cs.rep, 120); S.cash += 5000; while (cs.drivers.length < 12 && Sim.drvHire('foot').ok); m = 'drivers ' + cs.drivers.length + ', gate ' + Sim.bizReady(); }
        else if (k === 'cash') S.cash += 1e6; else if (k === 'all') { cs.rep = Math.max(cs.rep, 120); S.cash += 5000; while (cs.drivers.length < 12 && Sim.drvHire('foot').ok); S.cash += 2e6; ['power', 'pool', 'cons', 'trade'].forEach(i => { const r = Sim.bizUnlock(i); m += i + ':' + (r.ok ? 'ok ' : r.err + ' '); }); }
        else if (k === 'spike') { B.power.start = S.t; B.power.until = S.t + 240; B.power.mult = 6; m = 'spike 4 h x6'; }
        else if (k === 'day' || k === 'd30') { const n = k === 'day' ? 1 : 30; skip(n); m = 'ran ' + n + ' day(s)'; }
        else if (k === 'pool100') { B.pool.rep = 100; B.pool.days = (B.pool.days || 0) + 300; m = 'pool level ' + Sim.poolLevel() + ', elite ' + Sim.poolElite(); }
        else if (k === 'jobs10') { B.cons.staff.forEach(s => { s.done = (s.done || 0) + 10; }); m = 'consultant levels ' + B.cons.staff.map(s => Sim.consLvl(s)).join(','); }
        else if (k === 'couch') { if (ISO.sitting) ISO.stand(); else { closeWindow(); ISO.sit(); } m = ISO.sitting ? 'seated' : 'standing'; }
        else if (k === 'rep') { B.pool.rep = Math.min(100, B.pool.rep + 30); B.cons.rep += 30; }
        else if (k === 'staff') { for (let i = 0; i < 3; i++) { Sim.consHire('jr'); Sim.tradeHire(); } m = 'staff ' + B.cons.staff.length + ', traders ' + B.trade.traders; }
        else if (k === 'fund') { const r = Sim.tradeFund(1e5); m = r.ok ? 'desk NAV ' + Math.round(B.trade.nav) : r.err; }
        else if (k === 'auto') { B.cons.auto = !B.cons.auto; m = 'auto ' + B.cons.auto; }
        else if (k === 'pwup') { S.cash += 1e7; Object.keys(Sim.POWER_UP).forEach(q => { while (B.power.up[q] < 3 && Sim.powerBuy(q).ok); }); m = 'power upgrades maxed'; }
        else if (k === 'office') { ISO.teleportXY(-3.5, 3.4); m = 'office desks: ' + Sim.officeSlots().join(', ') + (Sim.officeSlots().length ? '' : ' (open a business first)'); }
        else if (k === 'hire6') { S.cash += 20000; for (let i = 0; i < 6; i++) { B.trade.cDay = -1; B.trade.reroll = (B.trade.reroll | 0) + 1; Sim.tradeHire(0); } m = 'traders ' + Sim.tradeRoster().length; }
        else if (k === 'fireworst') { Sim.tradeFire(); m = 'traders ' + Sim.tradeRoster().length; }
        if (inf) inf.textContent = m; hud();
      } catch (e) { toast('Test error: ' + e.message, 'bad'); } });
      b.querySelectorAll('[data-cr]').forEach(x => x.onclick = () => {
        const c = Sim.cst(), k = x.dataset.cr;
        if (k === 'depot') ISO.teleport('depot'); else if (k === 'own') { Sim.VEH_ORDER.forEach(v => c.own[v] = true); } else if (k === 'veh') { const o = Sim.VEH_ORDER.filter(v => c.own[v]); c.veh = o[(o.indexOf(c.veh) + 1) % o.length]; c.load = c.load.filter(p => p); }
        else if (k === 'rep') c.rep += 10; else if (k === 'new') { c.day = -1; Sim.courierOffers(); } else if (k === 'fill') { Sim.courierOffers().slice().forEach(o => Sim.courierLoad(o.id)); } else if (k === 'clear') c.load = []; else if (k === 'done') c.load.slice().forEach(p => deliverParcel(p.id)); else if (k === 'hire') { ['foot', 'bike', 'truck'].forEach(t => { const cash = S.cash; S.cash += Sim.DRV[t].hire; c.rep = Math.max(c.rep, 24); Sim.drvHire(t); S.cash = cash; }); } else if (k === 'fday') Sim.driversDay(); else if (k === 'dl') S.settings.courierDeadlines = !S.settings.courierDeadlines;
        hud(); WINS.test.render();
      });
      { const ci = $('#crInfo'); if (ci) { const c = Sim.cst(); ci.textContent = 'Ride: ' + Sim.VEH[c.veh].name + ' · cap ' + Sim.courierCap() + ' · loaded ' + Sim.courierUsed() + ' · speed ' + Sim.vehSpd() + 'x · rank ' + c.rep; } }
      b.querySelectorAll('[data-sk]').forEach(x => x.onclick = () => { const k = x.dataset.sk; if (k === 'give') S.btc += 10; else if (k === 'd30') skip(30); else if (k === 'd365') skip(365); else if (k === 'mature') Sim.stk().pos.forEach(q => { if (q.end) q.end = S.t - 1; }); else if (k === 'clear') Sim.stk().pos = []; hud(); refreshWin(); });
      b.querySelectorAll('[data-pf]').forEach(x => x.onclick = () => { const k = x.dataset.pf, C = ISO.cfg; if (k === 'fps') C.showFps = !C.showFps; else if (k === 'auto') C.autoPerf = !C.autoPerf; else if (k === 'cap30') C.fpsCap = 30; else if (k === 'cap0') C.fpsCap = 0; else if (k === 'low') { C.renderScale = 'low'; window.__resize(); C.density = 0.25; C.shadows = false; C.labels = false; C.minimap = false; } else if (k === 'high') { C.renderScale = 'auto'; window.__resize(); C.density = 1; C.shadows = true; C.labels = true; C.minimap = true; C.fpsCap = 0; perfStage = 0; } ISO.saveCfg(); WINS.test.render(); });
      b.querySelectorAll('[data-gl]').forEach(x => x.onclick = () => { if (x.dataset.gl === 'edit') ISO.setEdit(); else ISO.resetLayout(); });
      b.querySelectorAll('[data-xt]').forEach(x => x.onclick = () => { const k = x.dataset.xt, E = Sim.ex(), inf = $('#xtInfo'); if (k === 'cash') S.cash += 10000; else if (k === 'btc') S.btc += 1; else if (k === 'xp') E.xp += 100; else if (k === 'xp5') E.xp = Math.max(E.xp, 500); else if (k === 'up') E.shock += 0.1; else if (k === 'dn') E.shock -= 0.1; else if (k === 'crash') E.shock -= 0.3; else if (k === 'v3') { S.t = Math.max(S.t, Sim.dateToT(2018, 1, 2)); inf.textContent = 'Date set to 2018-01-02 (all venues open).'; } else if (k === 'tick') { for (let i = 0; i < 60; i++) Sim.step(1); } else if (k === 'reset') { S.ex = null; Sim.ex(); } else if (k === 'open') { GAME.open('exchange'); return; } hud(); if (k !== 'v3') inf.textContent = 'Trader level ' + Sim.exLevel() + ', XP ' + Math.floor(Sim.ex().xp) + ', price ' + fmtPrice(Sim.exMid()); });
      b.querySelectorAll('[data-rt2]').forEach(x => x.onclick = () => { const k = x.dataset.rt2, R = Sim.rou(); const inf = $('#rtInfo');
        if (k === 'cash') { S.cash += 10000; hud(); } else if (k === 'eu' || k === 'us') { Sim.rouTable(k); inf.textContent = 'Wheel: ' + k; } else if (k.startsWith('max')) { S.settings.rouMax = +k.slice(3); inf.textContent = 'Table limit $' + S.settings.rouMax; } else if (k.startsWith('f')) { S.settings.rouForce = +k.slice(1); inf.textContent = 'Next spin forced to ' + k.slice(1); } else if (k === 'reset') { S.rou = null; Sim.rou(); inf.textContent = 'Reset'; } else if (k === 'open') openWindow('roulette');
        else if (k === 'sim') { const snap = JSON.stringify(Sim.rou()), cash0 = S.cash, lb = JSON.stringify(Sim.led()), mx = S.settings.rouMax; S.settings.rouMax = 1e9; S.cash = 1e12; let w = 0, rt = 0; const rs = Sim.rou(); for (let i = 0; i < 50000; i++) { const n = Math.floor(Math.random() * 36) + 1; const r = Sim.rouStart([{ nums: [n], amt: 1 }, { nums: Sim.ROU_RED, amt: 1 }]); if (!r.ok) { inf.textContent = r.err; break; } w += 2; const f = Sim.rouFinish(); rt += f.ret; } S.rou = JSON.parse(snap); S.cash = cash0; S.led = JSON.parse(lb); S.settings.rouMax = mx; inf.textContent = 'Wheel ' + Sim.rou().table + ': wagered $' + w + ', returned $' + rt.toFixed(0) + ' = ' + (rt / w * 100).toFixed(2) + '% (expected ' + (Sim.rou().table === 'us' ? '94.74' : '97.30') + '%). Stats restored.'; } });
      b.querySelectorAll('[data-fg]').forEach(x => x.onclick = () => { const [g, n] = x.dataset.fg.split(':'); Sim.farmGive(g, +n); hud(); $('#fgInfo').textContent = g + ' set to tier ' + n; });
      b.querySelectorAll('[data-fgx]').forEach(x => x.onclick = () => { const k = x.dataset.fgx; if (k === 'all') Object.keys(Sim.FG).forEach(g => Sim.farmGive(g, 5)); else if (k === 'none') Object.keys(Sim.FG).forEach(g => Sim.farmGive(g, 0)); else if (k === 'skip') Sim.farmSkip(); else if (k === 'out1') Sim.farmOutage(1); else if (k === 'out6') Sim.farmOutage(6); else if (k === 'brk') { const r = Sim.farmBreakin(true); $('#fgInfo').textContent = r ? 'Stolen ' + r.stolen + ', recovered ' + r.back + (r.cashLoss ? ', cash -$' + r.cashLoss : '') : ''; } else if (k === 'lvl') S.shop.lvl = 4; else if (k === 'xp10') Sim.cst().rep += 10; else if (k === 'xp50') Sim.cst().rep += 50; else if (k === 'main') { const r = Sim.swapMain(0); $('#fgInfo').textContent = r.ok ? 'Swapped' : r.err; } else if (k === 'ledr') openWindow('ledger'); else if (k === 'an1') Sim.annexGive('shed', true); else if (k === 'an3') ['shed', 'wh', 'dc'].forEach(i => Sim.annexGive(i, true)); else if (k === 'an0') ['shed', 'wh', 'dc'].forEach(i => Sim.annexGive(i, false)); else if (k === 'racks') S.racks = Sim.rackMax(); hud(); });
      b.querySelectorAll('[data-cp]').forEach(x => x.onclick = () => { const k = x.dataset.cp; const U = Sim.UPGRADES; if (k === 'cool') U.filter(u => u.cat === 'Cooling').forEach(u => S.upg[u.id] = true); else if (k === 'circ') U.filter(u => u.cat === 'Electrical').forEach(u => { S.upg[u.id] = true; if (!S.circQ[u.id]) S.circQ[u.id] = { score: 95, flaws: [], capMult: 1 }; }); else if (k === 'reset') U.filter(u => u.cat === 'Cooling' || u.cat === 'Electrical').forEach(u => { delete S.upg[u.id]; delete S.circQ[u.id]; }); else if (k === 'hot') S.garageT += 20; else if (k === 'cold') S.garageT = 15; hud(); refreshWin(); });
      { const ci = $('#cpInfo'); if (ci) { const at = Sim.acTier(), c = Sim.circuit(); const wt = Sim.wcTier(); ci.textContent = 'Water ' + (wt ? wt.id + ' (' + wt.cap / 1000 + ' kW)' : 'none') + ' · AC ' + (at ? at.id + ' (' + at.cap / 1000 + ' kW)' : 'none') + ' · fans ' + Sim.fanK() + ' W/K · circuit ' + c.name + ' (' + c.cap + ' W)'; } }
      $('#autoFix').onclick = () => { autoFix = !autoFix; WINS.test.render(); };
      $('#cCash').onclick = () => { S.cash += 10000; hud(); }; $('#cBtc').onclick = () => { S.btc += 100; hud(); };
      $('#svNow').onclick = () => { Sim.save(); Sim.saveBackup(); toast('Saved', 'ok'); WINS.test.render(); };
      b.querySelectorAll('[data-bk]').forEach(x => x.onclick = () => { if (confirm('Restore this backup? Progress since then is lost.')) { if (Sim.restoreBackup(+x.dataset.bk)) { refreshAll(); toast('Backup restored', 'ok'); } else toast('Could not read that backup', 'bad'); } });
      $('#svExp').onclick = () => { const t = $('#svTxt'); t.style.display = 'block'; t.value = JSON.stringify(S); t.select(); };
      $('#svImp').onclick = () => { const t = $('#svTxt'); if (t.style.display === 'none') { t.style.display = 'block'; t.value = ''; toast('Paste JSON then click Import again'); return; } try { const j = JSON.parse(t.value); j.events = []; Sim.setState(Object.assign(Sim.newState(j.seed), j)); toast('Imported', 'ok'); refreshAll(); } catch (e) { toast('Bad JSON', 'bad'); } };
      $('#svNew').onclick = () => { if (confirm('Start a new game? This wipes the current save.')) newGame(); };
      $('#muteB').onclick = () => { muted = !muted; WINS.test.render(); };
      const wk = (id, f) => { const e = $(id); e.oninput = () => { f(+e.value); ISO.saveCfg(); }; };
      $('#todG').onclick = () => { ISO.cfg.todMode = 'game'; ISO.saveCfg(); WINS.test.render(); }; $('#todL').onclick = () => { ISO.cfg.todMode = 'lock'; ISO.saveCfg(); WINS.test.render(); };
      wk('#todH', v => { ISO.cfg.todLock = v; ISO.cfg.todMode = 'lock'; $('#o_todH').textContent = Math.floor(v) + ':' + (v % 1 ? '30' : '00'); });
      wk('#wSp', v => { ISO.cfg.speed = v; $('#o_wSp').textContent = v; }); wk('#wZm', v => { ISO.cfg.zoom = v; $('#o_wZm').textContent = v.toFixed(2); });
      $('#wSh').onclick = () => { ISO.cfg.shadows = !ISO.cfg.shadows; ISO.saveCfg(); WINS.test.render(); }; $('#wLb').onclick = () => { ISO.cfg.labels = !ISO.cfg.labels; ISO.saveCfg(); WINS.test.render(); }; $('#wTp').onclick = () => { setTips(!tipsOn); WINS.test.render(); };
      b.querySelectorAll('[data-tp]').forEach(x => x.onclick = () => ISO.teleport(x.dataset.tp));
      b.querySelectorAll('[data-hood]').forEach(x => x.onclick = () => { const hd = ISO.CITY.HOODS[+x.dataset.hood]; ISO.teleportXY(hd.x, hd.y); });
      { const dn = $('#cityDen'); if (dn) dn.oninput = () => { ISO.cfg.density = +dn.value; $('#o_cityDen').textContent = dn.value + 'x'; ISO.saveCfg(); }; const mm = $('#cityMM'); if (mm) mm.onclick = () => { ISO.cfg.minimap = !ISO.cfg.minimap; ISO.saveCfg(); };
        const cv1 = $('#cityVis'); if (cv1) cv1.onclick = () => { const S = S0(); S.visited = {}; ISO.CITY.STOPS.forEach(s => S.visited[s.id] = true); toast('All bus stops discovered', 'ok'); };
        const cv0 = $('#cityVis0'); if (cv0) cv0.onclick = () => { S0().visited = { stop_home: true }; toast('Bus stops forgotten', 'ok'); }; }
      const sv = (id, f) => { $(id).onclick = () => { f(); hud(); WINS.test.render(); }; };
      const St = S0(); const tgl = (k) => { ISO.cfg[k] = !ISO.cfg[k]; ISO.saveCfg(); };
      sv('#ctOpen', () => tgl('storesOpen')); sv('#ctNpc', () => tgl('npcs')); sv('#ctCar', () => tgl('cars'));
      sv('#ctTools', () => { ['tool_drill', 'tool_wrench', 'tool_tape'].forEach(k => St.hw.tools[k] = 1); }); sv('#ctMats', () => { ['mat_frame', 'mat_boards', 'mat_bolts', 'mat_strip'].forEach(k => St.hw.mats[k] = (St.hw.mats[k] || 0) + 1); });
      sv('#ctRack', () => { St.racks = Math.min(Sim.rackMax(), St.racks + 1); }); sv('#ctClear', () => { St.pack.items = {}; }); sv('#ctSrv', () => { St.inv.srv_1u = (St.inv.srv_1u || 0) + 1; });
      $('#ctCap').oninput = e => { St.pack.cap = +e.target.value; $('#o_ctCap').textContent = St.pack.cap; hud(); };
      body().querySelectorAll('[data-rs]').forEach(b => b.onclick = () => { ISO.cfg.rackStyle = b.dataset.rs; ISO.saveCfg(); toast('Rack look ' + b.dataset.rs, 'ok'); });
      body().querySelectorAll('[data-wk]').forEach(b => b.onclick = () => { const S = S0(), a = b.dataset.wk;
        if (a === 'up') S.shop.lvl = Math.min(4, S.shop.lvl + 1); else if (a === 'max') S.shop.lvl = 4; else if (a === 'zero') S.shop.lvl = 0;
        else if (a === 'oldminers') { const ms = Sim.PARTS.filter(p => p.cat === 'miner'); const old = ms.filter(p => Sim.S.t - p.rel > 365 * 1440 && ms.some(q => q.rel <= Sim.S.t && q.th >= p.th * 3)); const pick = old[0] || ms[0]; for (let i = 0; i < 6; i++) Sim.S.devices.push({ id: pick.id, on: true, rack: 0 }); toast('Added 6 x ' + pick.name + (Sim.minerOld(pick) ? ' (outdated)' : ' (not outdated yet: jump the date)'), 'ok'); }
        else if (a === 'stash') Sim.PARTS.filter(p => p.cat !== 'miner' && !p.free && p.rel <= S.t).forEach(p => { S.inv[p.id] = (S.inv[p.id] || 0) + 2; });
        else if (a === 'tools') { Object.keys(Sim.HW).forEach(k => { const it = Sim.HW[k]; if (it.kind === 'tool') S.hw.tools[k] = 1; else if (it.kind === 'mat') S.hw.mats[k] = (S.hw.mats[k] || 0) + 10; }); }
        toast('Done', 'ok'); hud(); });
      { const ah = $('#ahBtn'); if (ah) ah.onclick = () => { ISO.cfg.autoHome = ISO.cfg.autoHome === false; ISO.saveCfg(); WINS.test.render(); }; }
      body().querySelectorAll('[data-ut]').forEach(b => b.onclick = () => { const S = S0(), U = Sim.util(), a = b.dataset.ut;
        if (a === 'best') { U.grid = 5; U.cool = 4; U.gen = 3; } else if (a === 'mid') { U.grid = 3; U.cool = 2; U.gen = 1; }
        else if (a === 'out') { U.outageUntil = S.t + 180; } else if (a === 'clear') { U.outageUntil = 0; }
        else if (a === 'cab') { S.cash += 100000; S.shop.lvl = 4; ['mat_frame', 'mat_boards', 'mat_bolts', 'mat_strip'].forEach(k => S.hw.mats[k] = (S.hw.mats[k] || 0) + 20); ['tool_drill', 'tool_wrench', 'tool_tape'].forEach(t => S.hw.tools[t] = 1); S.racks = Math.max(S.racks, 12); for (let i = 0; i < 4; i++) Sim.buildRack(); }
        WINS.test.update(); hud(); });
      body().querySelectorAll('[data-so]').forEach(b => b.onclick = () => { const S = S0(), V = Sim.solar(), a = b.dataset.so;
        if (a === 'lic') { V.lic = true; S.cash += 5000000; Sim.annexGive('shed', true); Sim.annexGive('wh', true); Sim.annexGive('dc', true); }
        else if (a === 'full') { V.lic = true; V.built = Array(Sim.SOLAR_SLOTS).fill(true); V.slots = Sim.SOLAR_SLOTS; }
        else if (a === 'p') V.panel = Sim.SOLAR_TREE.panel.length - 1; else if (a === 'w') { V.wire = 2; V.opt = 2; } else if (a === 'tr') V.track = Sim.SOLAR_TREE.track.length - 1; else if (a === 'b') V.batt = Sim.SOLAR_TREE.batt.length - 1; else if (a === 'i') V.inv = Sim.SOLAR_TREE.inv.length - 1;
        else if (a === 'noon') S.t = Math.floor(S.t / 1440) * 1440 + 12 * 60; else if (a === 'tp') ISO.teleportXY(-12, 23);
        else if (a === 'reset') { S.solar = null; }
        WINS.test.update(); hud(); });
      body().querySelectorAll('[data-dc]').forEach(b => b.onclick = () => { const S = S0(), a = b.dataset.dc;
        if (a === 'gate') { Sim.annexGive('shed', true); Sim.annexGive('wh', true); S.racks = Math.max(S.racks, 12); for (let r = 0; r < 12; r++) { let need = 9 - Sim.rackCount(r); if (need > 0 && r > 0) for (let i = 0; i < need; i++) S.extras.push({ id: 900 + r * 20 + i, kind: 'pc', on: false, status: 'off', crashes: 0, rack: r, parts: S.pc ? JSON.parse(JSON.stringify(S.pc.parts || S.pc)) : {} }); } toast('Gate filled with idle placeholders (' + Sim.dcGateCount() + ' racks)', 'ok'); }
        else if (a === 'cash') { S.cash += 2000000; S.shop.lvl = 4; }
        else if (a === 'dc') { Sim.annexGive('shed', true); Sim.annexGive('wh', true); Sim.annexGive('dc', true); }
        else if (a === 'w1') { Sim.annexGive('dc', true); Sim.annexGive('dcw1', true); }
        else if (a === 'w2') { Sim.annexGive('dc', true); Sim.annexGive('dcw1', true); Sim.annexGive('dcw2', true); }
        else if (a === 'tp') { ISO.teleportXY(6, 23); }
        else if (a === 'net8') Sim.farmGive('sw', 8);
        else if (a === 'pods') { S.rackT = S.rackT || []; for (let r = 0; r < Sim.rackMax(); r++) S.rackT[r] = Sim.RACK_TYPES.length - 1; S.racks = Math.max(S.racks, Sim.rackMax()); }
        else if (a === 'srv1k') { const id = Object.keys(Sim.PART).find(k => k.indexOf('srv_') === 0); S.inv[id] = (S.inv[id] || 0) + 1000; S.shop.lvl = 4; }
        else if (a === 'rack1k') { const r = []; Object.keys(Sim.PART).filter(k => k.indexOf('srv_') === 0 && S.inv[k] > 0).forEach(k => r.push(Sim.installServer(k, 99999))); toast('Racked ' + r.reduce((a, x) => a + (x.n || 0), 0), 'good'); }
        else if (a === 'rhead') { S.rackH = S.rackH || []; for (let r = 0; r < S.racks; r++) S.rackH[r] = 2; }
        else if (a === 'rcool') { S.rackC = S.rackC || []; for (let r = 0; r < S.racks; r++) S.rackC[r] = Sim.RACK_COOL.length - 1; }
        else if (a === 'util') { const U = Sim.util(); U.grid = Sim.UTIL.grid.length - 1; U.cool = Sim.UTIL.cool.length - 1; U.gen = Sim.UTIL.gen.length - 1; }
        else if (a === 'reset') { ['dc', 'dcw1', 'dcw2'].forEach(i => Sim.annexGive(i, false)); S.racks = Math.min(S.racks, 12); }
        WINS.test.update(); hud(); });
      body().querySelectorAll('[data-rk]').forEach(b => b.onclick = () => { const S = S0(), a = b.dataset.rk; let r = { ok: true };
        if (a === 'mats') { S.shop.lvl = 4; ['mat_frame', 'mat_boards', 'mat_bolts', 'mat_strip'].forEach(k => S.hw.mats[k] = (S.hw.mats[k] || 0) + 10); S.cash += 20000; }
        else if (a === 'dense' || a === 'cab') r = Sim.upgradeRack(0, a);
        else if (a === 'ports') Sim.farmGive('sw', 5);
        else if (a === 'main') { if (S.pc && S.rig.status === 'running') S.rig.status = 'crashed'; }
        else if (a === 'fill') { const p = Sim.prebuiltList().find(x => x.avail); Sim.setBuyRack(0); let n = 0; while (Sim.rackFree(0) > 0 && n < 40) { const q = Sim.buyPrebuilt(p.t.id); if (!q.ok) { r = q; break; } n++; } Sim.setBuyRack(null); toast('Bought ' + n, 'ok'); }
        if (r && !r.ok) toast(r.err, 'bad'); WINS.test.update(); hud(); });
      body().querySelectorAll('[data-hc]').forEach(b => b.onclick = () => { const S = S0(), a = b.dataset.hc, ul = Sim.unitList();
        if (a === 'lshed') { S.settings.loadShed = S.settings.loadShed === false; toast('Load manager ' + (S.settings.loadShed === false ? 'off' : 'on'), 'ok'); } else if (a === 'aupg') { const A = Sim.asst(); A.hired = true; A.upg.on = true; A.upg.budget = 50000; A.upg.perDay = 20; S.cash += 100000; toast('Upgrade job on', 'ok'); } else if (a === 'ahire') { const A = Sim.asst(); A.hired = true; S.cash += 100000; } else if (a === 'aday') { Sim.asstDay(); } else if (a === 'gov') S.settings.ocGovernor = S.settings.ocGovernor === false; else if (a === 'wd') S.settings.mainWatchdog = S.settings.mainWatchdog === false; else if (a === 'crash') { if (S.rig.status === 'running') { S.rig.status = 'crashed'; S.rig.crashes++; (S.crashLog = S.crashLog || []).push({ t: S.t, why: 'forced by test' }); } }
        else if (a === 'c0' || a === 'c1' || a === 'c2') S.ctrl = +a[1]; else if (a === 'age') ul.forEach(x => { const W = x.o.wear || {}; for (const c in W) W[c].w = Math.min(.98, W[c].w + .3); });
        else if (a === 'fail' || a === 'failx') { const x = a === 'fail' ? ul[0] : ul[1]; if (!x) { toast('No such machine', 'bad'); return; } const W = x.o.wear || {}; const c = Object.keys(W)[0]; if (c) { W[c].w = 1; toast('Part will fail on the next tick', 'ok'); } }
        else if (a === 'crash') { if (S.pc && S.rig.status === 'running') S.rig.status = 'crashed'; S.extras.forEach(e => { if (e.status === 'running') e.status = 'crashed'; }); }
        else if (a === 'gpu') { const on = S.settings.gpuFromStart === false; Sim.setGpuEarly(on); toast('GPUs from the start: ' + (on ? 'ON' : 'OFF'), 'ok'); }
        WINS.test.update(); hud(); });
      body().querySelectorAll('[data-cs]').forEach(b => b.onclick = () => { ISO.cfg.consoleStyle = b.dataset.cs; ISO.saveCfg(); if (WINS.console.render && document.querySelector('#win_console')) WINS.console.render(); toast('Console style ' + b.dataset.cs, 'ok'); });
      $('#cmEarn').onclick = () => { COSM.unlockAll(false); toast('Earned cosmetics unlocked', 'ok'); WINS.test.update(); }; $('#cmPrem').onclick = () => { COSM.unlockAll(true); toast('All cosmetics unlocked (test)', 'ok'); WINS.test.update(); }; $('#cmReset').onclick = () => { COSM.reset(); toast('Cosmetics reset', 'ok'); WINS.test.update(); };
      WINS.test.update();
    },
    update() { const S = S0(), el = $('#tLive'); if (!el) return; const st = Sim.stats(); const hh = ISO.tod; el.innerHTML = `Game: ${Sim.fmtDate(S.t)} ${Sim.fmtTime(S.t)} · speed ${speed}x<br>Light hour: ${Math.floor(hh)}:${String(Math.floor(hh % 1 * 60)).padStart(2, '0')} (${ISO.cfg.todMode})<br>Rig: ${S.pc ? S.rig.status : 'none'} · hash ${fmtHash(st.hashTH)} · garage ${fmt(S.garageT, 1)} C<br>Boxes at door: ${S.boxes.length} · devices: ${S.devices.length} · extra PCs: ${S.extras.length} · racks ${S.racks} (${Sim.rackUsed()}/${Sim.rackCap()})<br>Backpack ${Sim.packUsed()}/${Sim.packCap()} · stores ${storeIsOpen('hw') ? 'open' : 'closed'}<br>Player: ${ISO.S.px.toFixed(1)}, ${ISO.S.py.toFixed(1)}`; const ci = $('#cmInfo'); if (ci) ci.textContent = 'Owned extras: ' + Object.keys(COSM.st.own).length + ' · ' + Object.keys(COSM.st.eq).map(k => k + ':' + COSM.st.eq[k].m + '/' + COSM.st.eq[k].c).join('  '); document.querySelectorAll('[data-sp]').forEach(b => b.classList.toggle('on', +b.dataset.sp === speed)); }
  };
  function skip(days) {
    const S = S0(); const end = S.t + days * 1440; let n = 0;
    while (S.t < end && !S.bankrupt && !S.ended && n++ < 400000) { Sim.step(Math.min(30, end - S.t)); if (autoFix) { if (S.rig.status === 'crashed') Sim.reboot(); if (S.breaker.tripped) Sim.resetBreaker(); } }
    consumeEvents(true); refreshAll();
  }

  // ---------- missions ----------
  function missionHtml() {
    const S = S0(); const has = S.pc; const steps = [
      ['Open the Shop and order a PC (CPU, board, RAM, disk, PSU, case, OS). It arrives tomorrow 09:00.', S.orders.length || Object.keys(S.inv).some(k => S.inv[k]) || has],
      ['Let a day pass (press 1x) so the boxes show up at the door.', S.boxes.length || Object.keys(S.inv).some(k => S.inv[k]) || has],
      ['Open the Workbench, unbox every part (click each box), then drag them onto the board and assemble.', has],
      ['Power on, then install the Bitcoin client in the Console.', S.clientInstalled],
      ['Wait for sync, then tick Generate coins.', S.generate],
      ['Find your first block.', S.blocksFound > 0],
    ];
    let cur = steps.findIndex(s => !s[1]); if (cur < 0) return '';
    return '<h4>First steps</h4>' + steps.map((s, i) => `<div class="${s[1] ? 'done' : i === cur ? 'cur' : 'dim'}">${i + 1}. ${s[0]}</div>`).join('');
  }


  // laptop tabs: shop / gigs / wallet share one device
  const BIZ = [['courierhq', 'Couriers'], ['gigs', 'Gigs'], ['roulette', 'Casino'], ['power', 'Power'], ['pool', 'Pool'], ['cons', 'Consulting'], ['trade', 'Trading'], ['asst', 'Assistant'], ['ledger', 'Ledger']], BIZK = BIZ.map(x => x[0]);
  ['shop', 'gigs', 'wallet', 'ledger', 'exchange', 'roulette', 'courierhq', 'farm', 'supply', 'power', 'pool', 'cons', 'trade', 'asst'].forEach(n => { const o = WINS[n].render; WINS[n].render = function () { o.apply(this, arguments); const inBiz = BIZK.includes(n); const top = [['shop', 'Shop'], ['wallet', 'Wallet'], ['exchange', 'Exchange'], ['farm', 'Farm'], ['supply', 'Supplies'], ['courierhq', 'My businesses']]; const bar = document.createElement('div'); bar.className = 'tabs'; bar.innerHTML = top.map(x => `<button class="btn ${(x[0] === n || (x[0] === 'courierhq' && inBiz)) ? 'on' : ''}" data-lt="${x[0]}">${x[1]}</button>`).join(''); if (inBiz) { const sb = document.createElement('div'); sb.className = 'tabs'; sb.style.marginTop = '-2px'; sb.innerHTML = BIZ.map(x => `<button class="btn ${x[0] === n ? 'on' : ''}" data-lt="${x[0]}" style="font-size:11px;padding:3px 8px">${x[1]}</button>`).join(''); bar.appendChild(sb); } body().prepend(bar); bar.querySelectorAll('[data-lt]').forEach(b => b.onclick = () => { if (b.dataset.lt !== n) GAME.open(b.dataset.lt); }); }; });

  // ---------- GUIDED TIPS (step-by-step helper with on-screen highlight) ----------
  let tipsOn = true; try { const v = localStorage.getItem('btc_tips'); if (v === '0') tipsOn = false; } catch (e) { }
  const TUT_SHOP = ['cpu_i7_920', 'mb_x58', 'ram_d3_6', 'hdd_250', 'psu_650', 'case_game', 'os_linux', 'cool_tower'];
  const TUT_ASM = ['case', 'mobo', 'cpu', 'cooler', 'ram', 'psu', 'hdd', 'os'];
  const tipDone = {};
  function navEl(w) { const S = S0(); const m = { shop: 'laptop', gigs: 'laptop', wallet: 'laptop', console: 'rig', upg: 'panel' }; if (w === 'bench') return { station: S.boxes.length ? 'mail' : 'bench' }; if (m[w]) return { station: m[w] }; return document.querySelector('#nav [data-w=' + w + ']'); }
  function canvasRect(z) { const c = $('#bbCv'); if (!c) return null; const r = c.getBoundingClientRect(); const k = r.width / c.width; return { x: r.left + z.x * k, y: r.top + z.y * k, w: z.w * k, h: z.h * k }; }
  function tutorial() {
    const S = S0(); const P = Sim.PART; const T = (text, el, rect) => ({ text, el, rect });
    if (S.bankrupt || !tipsOn) return null;
    // problem helper: shows first whenever something goes wrong (tips can be turned off once learned)
    if (S.pc) {
      const T0 = S.rig.temp, fixEl = document.querySelector('#dock [data-fix]'), onCons = openWin === 'console';
      if (S.rig.status === 'failed') return onCons && fixEl ? T('A part died and the rig stopped. Click Replace on the red part. A spare from your stash is used first, otherwise it is bought for you.', fixEl) : T('A part died and the rig stopped. Walk to the MINING RIG, press E and click Replace on the red part.', navEl('console'));
      if (S.rig.status === 'running' && (S.rig.throttled || T0 > 86)) {
        const nextCool = () => Sim.UPGRADES.filter(u => u.cat === 'Cooling' && !S.upg[u.id] && (!u.req || S.upg[u.req]) && (!u.lvl || ((S.shop && S.shop.lvl) || 0) >= u.lvl)).sort((x, y) => x.cost - y.cost)[0];
        if (S.rig.oc > 0.05 && Sim.hasUpg('fan_box')) return onCons ? T('Still hot (' + Math.round(T0) + ' C). Lower the overclock: drag the tuning knob down, or press Auto tune.', document.querySelector('#tuneBox, #tuneKnob, #cStatus')) : T('Still hot (' + Math.round(T0) + ' C). Open the MINING RIG console and lower the overclock.', navEl('console'));
        const nc = nextCool();
        if (nc) return openWin === 'upg' && document.querySelector('[data-buy=' + nc.id + ']') ? T('Overheating (' + Math.round(T0) + ' C). Next cooling upgrade: ' + nc.name + ' for ' + usd(nc.cost) + '.', document.querySelector('[data-buy=' + nc.id + ']')) : T('Overheating (' + Math.round(T0) + ' C). Walk to the BREAKER PANEL and buy the next cooling upgrade: ' + nc.name + ' (' + usd(nc.cost) + ').', navEl('upg'));
        return T('Still hot (' + Math.round(T0) + ' C) with the best cooling. Try a better cooler or case (workbench, Swap parts), fewer GPUs, or a lower overclock.', navEl('console'));
      }
      const bad = Sim.unitList().find(u => !u.main && (u.st.status === 'crashed' || u.st.status === 'failed'));
      if (bad) return onCons ? T('Another PC stopped (' + bad.name + '). Use Reboot or Replace on its row in the fleet table. A rack master node does this for a whole rack.', document.querySelector('#fleetBox')) : T('Another PC stopped (' + bad.name + '). Walk to the MINING RIG, press E and use Reboot or Replace on its row.', navEl('console'));
      const worn = Sim.unitList().find(u => u.o && u.o.wear && Object.keys(u.o.wear).some(c => u.o.wear[c].w > .85));
      if (worn && !tipDone.wornSeen) return onCons ? T('A part in ' + worn.name + ' is almost worn out. Replace it from the health panel before it fails.', fixEl || document.querySelector('#hlthBox')) : T('A part is almost worn out. Open the MINING RIG console and replace it from the health panel.', navEl('console'));
    }
    if (S.cash < 20 && !S.orders.length && S.pc) return T('Cash is nearly gone. Make some at the COURIER DEPOT downtown, or PC gigs on the LAPTOP, before the power bill lands.', navEl('gigs'));
    // priority fixes
    if (S.pc && S.pc.booted) {
      if (S.breaker.tripped && !S.breaker.manual) return openWin === 'upg' && $('#resetBr') ? T('The breaker tripped because the load was too high. Click Reset breaker, then cut load or upgrade the circuit.', $('#resetBr')) : T('Breaker tripped. Walk to the BREAKER PANEL and press E to reset it.', navEl('upg'));
      if (S.rig.status === 'crashed') return openWin === 'console' && $('#bReboot') ? T('The rig crashed. Click Reboot to resume mining.', $('#bReboot')) : T('The rig crashed. Walk to the MINING RIG, press E and click Reboot.', navEl('console'));
    }
    if (!S.pc) {
      const have = Object.keys(S.inv).some(k => S.inv[k] > 0), boxes = S.boxes.length > 0;
      if (!have && !boxes && !S.orders.length) {
        if (openWin !== 'shop') return T('Step 1: walk to the laptop on the desk and press E to shop for the parts for your first mining PC.', navEl('shop'));
        for (const id of TUT_SHOP) { if (cart[id]) continue; const p = P[id]; if (shopTab !== p.cat) { const t = document.querySelector('[data-tab=' + p.cat + ']'); return T('Open the ' + (SHOP_TABS.find(x => x[0] === p.cat) || [0, p.cat])[1] + ' tab.', t); } const b = document.querySelector('[data-q="' + id + '"][data-d="1"]'); return T('Add ' + p.name + (p.price ? ' (' + usd(p.price) + ')' : ' (free)') + ': click the + button. These parts all fit together.', b); }
        return T('Cart ready. Click ORDER. Parts arrive tomorrow at 09:00.', $('#doOrder'));
      }
      if (S.orders.length && !boxes) return speed === 0 ? T('Step 2: time is paused. Press 1x (or 10x) so a day passes and the delivery arrives.', document.querySelector('[data-sp="10"]')) : T('Waiting for tomorrow 09:00 delivery. Higher speed makes it faster.', document.querySelector('[data-sp="10"]'));
      if (openWin !== 'bench' && !(boxes && openWin === 'mail')) return T('Step 3: your parts are here. Walk to the mailbox (boxes) or the PC workbench and press E.', navEl('bench'));
      if (boxes) return T('Press "Unbox and move to stash" to put all ' + S.boxes.length + ' boxes in your stash.', document.querySelector('#unboxAll'));
      // drag build
      const chk = (typeof boardCheck === 'function') ? boardCheck() : { ok: false };
      for (const cat of TUT_ASM) { const part = P[wb[cat]]; if (wb[cat]) continue; const id = (cat === 'cooler') ? 'cool_tower' : TUT_SHOP.find(x => P[x].cat === cat); const chip = document.querySelector('.chip[data-id="' + id + '"]'); if (!chip) continue; const zs = bbZones(); const z = cat === 'case' ? { x: 10, y: 250, w: 420, h: 140 } : zs.find(q => q.cat === cat); const tt = T('Drag "' + P[id].name + '" from the tray onto the highlighted ' + (cat === 'case' ? 'case frame' : P[id].cat + ' slot') + '. Case first, then board, CPU, cooler, RAM, PSU, storage, OS.', chip, z ? canvasRect(z) : null); tt.zone = tt.rect; tt.rect = null; return tt; }
      return T('All parts placed. Click ASSEMBLE.', $('#doBuild'));
    }
    if (!S.pc.booted) return openWin !== 'console' ? T('Rig built. Walk to the MINING RIG and press E to power it on.', navEl('console')) : T('Click Power on for the first boot.', $('#bPower'));
    if (!S.clientInstalled) return openWin !== 'console' ? T('Walk to the MINING RIG and press E.', navEl('console')) : T('Download and install the Bitcoin client.', $('#bInstall'));
    if (!S.clientSynced) return T('The client is syncing the block chain. Press 10x to skip the wait.', document.querySelector('[data-sp="10"]'));
    if (!S.generate) return openWin !== 'console' ? T('Walk to the MINING RIG and press E.', navEl('console')) : T('Tick Generate coins to start mining.', $('#bGen'));
    if (S.blocksFound === 0) return speed === 0 ? T('You are mining. Press 1x or 10x and wait for your first block. Odds are on the console.', document.querySelector('[data-sp="10"]')) : T('Mining. A block is a random draw, so it can take a while. Check the odds in the console.', openWin !== 'console' ? navEl('console') : null);
    if (!tipDone.tune && S.rig.oc === 0) return openWin !== 'console' ? T('First block! Next, tune for more hash. Walk to the MINING RIG and press E.', navEl('console')) : T('Drag the knob up to about +10% to +15%, watching temperature and crashes. Auto tune is a safe shortcut.', $('#knob'));
    tipDone.tune = true;
    if (!tipDone.fan && !Sim.hasUpg('fan_box') && S.garageT > 24) return openWin !== 'upg' ? T('The garage is heating up. Walk to the BREAKER PANEL for cooling upgrades.', navEl('upg')) : T('Buy the box fan to move heat out of the garage.', document.querySelector('[data-buy=fan_box]'));
    if (!tipDone.city && S.blocksFound > 0 && S.extras.length === 0 && Sim.rackUsed() <= 1 && Sim.packUsed() === 0) return T('More hashrate: add a second computer. Walk downtown (east along the road) to ByteBarn Computers, buy a server, carry it home and rack it at the workbench. Hardware store sells rack materials.', { station: 'cs' });
    if (S.extras.length > 0) tipDone.city = true;
    if (Sim.exchangeOpen(S.t) && S.btc > 0 && !tipDone.wallet) return openWin !== 'wallet' ? T('An exchange is open. You can sell coins for cash at the LAPTOP (Wallet tab). Keep some cash for power bills.', navEl('wallet')) : (tipDone.wallet = true, null);
    return T('Core loop learned: mine, tune, keep it cool, reinvest. Need cash? use the LAPTOP (My businesses, Gigs) for PC repair, custom builds and tutoring. Next steps: add GPUs after Sep 2010, upgrade the circuit before adding load. Click here to hide tips.', $('#tipsBtn'));
  }
  function tipTick() {
    const t = tutorial(); const m = $('#mission'); const hl = $('#hl'); const mgOpen = $('#mg').classList.contains('open') || $('#modal').classList.contains('open');
    const hl2 = $('#hl2'); ISO.tip = (t && t.el && t.el.station && !mgOpen) ? t.el.station : null; if (!t || mgOpen) { m.style.display = 'none'; hl.style.display = 'none'; hl2.style.display = 'none'; return; }
    if (t.zone) { hl2.style.display = 'block'; hl2.style.left = t.zone.x - 4 + 'px'; hl2.style.top = t.zone.y - 4 + 'px'; hl2.style.width = t.zone.w + 8 + 'px'; hl2.style.height = t.zone.h + 8 + 'px'; } else hl2.style.display = 'none';
    const h = '<h4>Guide</h4><div class="cur">' + esc(t.text) + '</div><div style="margin-top:6px"><button class="btn" id="tipHide">Hide tips</button></div>';
    if (m._h !== h) { m._h = h; m.innerHTML = h; $('#tipHide').onclick = () => setTips(false); } m.style.display = 'block';
    let r = t.rect; if (!r && t.el && t.el.getBoundingClientRect) { const b = t.el.getBoundingClientRect(); r = { x: b.left, y: b.top, w: b.width, h: b.height }; }
    if (r && r.w > 0) { hl.style.display = 'block'; hl.style.left = r.x - 4 + 'px'; hl.style.top = r.y - 4 + 'px'; hl.style.width = r.w + 8 + 'px'; hl.style.height = r.h + 8 + 'px'; } else hl.style.display = 'none';
  }
  function setTips(on) { tipsOn = on; try { localStorage.setItem('btc_tips', on ? '1' : '0'); } catch (e) { } const b = $('#tipsBtn'); if (b) b.classList.toggle('on', on); tipTick(); }

  // ---------- HUD ----------
  let lastCash = null, cashFx = 0;
  let tradeAcc = 0, tradeDay = null;
  function cashPop(delta, tag) {
    const el = $('#hCashW'); if (!el) return; const r = el.getBoundingClientRect(); const d = document.createElement('div'); d.className = 'cashpop'; d.textContent = '+' + usd(delta) + (tag || ''); d.style.left = (r.left + r.width / 2) + 'px'; d.style.top = (r.bottom - 4 + (cashFx++ % 3) * 6) + 'px'; document.body.appendChild(d); setTimeout(() => d.remove(), 1500);
    el.classList.remove('flashg'); void el.offsetWidth; el.classList.add('flashg');
  }
  // new part releases: tell the player what upgrading would give
  function checkNewParts() {
    const S = S0(); if (!S.pc) { S.seenRel = S.t; return; } if (S.seenRel == null || S.seenRel > S.t) { S.seenRel = S.t; return; } if (S.t - S.seenRel < 1440) return;
    const lo = S.seenRel; S.seenRel = S.t; const out = [];
    for (const cat of ['cpu', 'gpu', 'psu', 'ram', 'cooler', 'case']) {
      if (!Sim.PARTS.some(p => p.cat === cat && p.rel > lo && p.rel <= S.t && !p.hide)) continue;
      const fresh = new Set(Sim.PARTS.filter(p => p.cat === cat && p.rel > lo && p.rel <= S.t).map(p => p.id));
      Sim.upgradeStudy(cat).filter(r => fresh.has(r.id) && r.dMH > 0.5 && r.payback !== Infinity).forEach(r => out.push(r));
    }
    out.sort((a, b) => b.dMH - a.dMH).slice(0, 2).forEach(r => { const msg = 'New part: ' + r.name + '. Upgrading ' + r.n + ' PC' + (r.n > 1 ? 's' : '') + ': +' + fmt(r.dMH, 0) + ' MH/s, ' + (r.dW >= 0 ? '+' : '-') + fmt(Math.abs(r.dW), 0) + ' W, ' + (r.payback === Infinity ? 'no payback' : 'pays back in ' + Math.round(r.payback) + ' days') + '. Workbench > Compare one part.'; toast(msg, 'ok'); Sim.log(msg, 'info'); });
  }
  let candSig = '', candTf = (function () { try { return localStorage.getItem('btc_candtf') === 'D' ? 'D' : 'H'; } catch (e) { return 'H'; } })();
  document.addEventListener('click', e => { if (e.target && e.target.id === 'hCandT') { candTf = candTf === 'H' ? 'D' : 'H'; try { localStorage.setItem('btc_candtf', candTf); } catch (er) { } candSig = ''; drawCandHud(); } });
  function drawCandHud() {
    const c = $('#hCand'); if (!c) return; const S = S0(); const cs = Sim.priceCandles(candTf, 24); const tl = $('#hCandT'); if (tl) tl.textContent = 'BTC 1' + candTf; const g = c.getContext('2d'), W = c.width, H = c.height;
    const sig = cs.length + ':' + (cs.length ? cs[cs.length - 1].t + ':' + Math.round(cs[cs.length - 1].c * 1000) : ''); if (sig === candSig) return; candSig = sig; g.clearRect(0, 0, W, H);
    if (cs.length < 2) { g.fillStyle = '#6a7078'; g.font = '10px sans-serif'; g.fillText('no market yet', 8, 17); return; }
    let lo = 1e18, hi = 0; cs.forEach(x => { lo = Math.min(lo, x.l); hi = Math.max(hi, x.h); }); const pad = (hi - lo) * .08 || 1; lo -= pad; hi += pad; const Y = v => H - 2 - (v - lo) / (hi - lo) * (H - 4), bw = W / cs.length;
    cs.forEach((x, i) => { const up = x.c >= x.o; g.fillStyle = g.strokeStyle = up ? '#5bd17f' : '#e85d4a'; const cx = i * bw + bw / 2; g.beginPath(); g.moveTo(cx, Y(x.h)); g.lineTo(cx, Y(x.l)); g.stroke(); const y1 = Y(Math.max(x.o, x.c)), y2 = Y(Math.min(x.o, x.c)); g.fillRect(cx - bw * .3, y1, bw * .6, Math.max(1.5, y2 - y1)); });
  }
  function hud() {
    try { checkNewParts(); } catch (e) { }
    const S = S0(); const p = Sim.priceAt(S.t);
    { Sim.tradeFlowTake(); const dayN = Math.floor(S.t / 1440); if (tradeDay == null || tradeDay > dayN) tradeDay = dayN;
      if (lastCash != null && S.cash > lastCash + .5) tradeAcc += S.cash - lastCash;   // every cash gain is collected and shown once a game day
      if (dayN > tradeDay) { if (tradeAcc >= .5) cashPop(tradeAcc, ' today'); tradeAcc = 0; tradeDay = dayN; } }
    lastCash = S.cash;
    $('#hDate').textContent = Sim.fmtDate(S.t) + ' ' + Sim.fmtTime(S.t); $('#hCash').textContent = usdA(S.cash); $('#hCashW').className = 'lcd' + (S.cash < 0 ? ' red' : '');
    $('#hBtc').textContent = (abbr(S.btc) || fmtBTC(S.btc)) + ' BTC'; $('#hPrice').textContent = fmtPrice(p);
    { const stB = Sim.stakeBtc(); const bv = S.btc * Math.max(0, p); const nwB = (S.btc + stB) * Math.max(0, p); let stash = 0; for (const k in S.inv) if (Sim.PART[k]) stash += S.inv[k] * Sim.PART[k].price * .5; const nw = S.cash + nwB + stash; { const hs = $('#hShare'); if (hs) { const rsx = Sim.stats(), nt = Sim.netTH ? Sim.netTH(S.t) : 0, shr = rsx.hashTH / Math.max(1e-12, nt + rsx.hashTH); hs.lastChild.textContent = rsx.hashTH > 0 ? (shr >= .01 ? (shr * 100).toFixed(1) : (shr * 100).toFixed(3)) + '% · ' + (144 * shr).toFixed(shr * 144 >= 10 ? 0 : 2) + '/day' : '-'; } } { const hk = $('#hStake'); if (hk) { const st = Sim.stk(); const acc = st.pos.reduce((a, q) => a + q.acc, 0); hk.lastChild.textContent = stB > 0 ? fmtBTC(stB) + ' (+' + fmtBTC(acc) + ')' : '0'; } const hf = $('#hFleet'); if (hf) { const c = Sim.cst(); hf.lastChild.textContent = 'rank ' + c.rep + ' · ' + c.drivers.length + ' drv'; } } const a = $('#hBval'), b = $('#hWorth'); if (a) a.lastChild.textContent = p > 0 ? usdA(bv) : 'no market'; if (b) { b.lastChild.textContent = usdA(nw); b.title = 'Cash ' + usd(S.cash) + ' + BTC ' + usd(bv) + ' + stash parts ' + usd(stash) + ' (half price)'; } }
    { const hs2 = $('#hSolar'); if (hs2) { const V = Sim.solar(); hs2.style.display = V.lic ? '' : 'none'; if (V.lic) hs2.lastChild.textContent = usd(V.savedUsd) + ' · ' + fmt(Sim.solarNowKW(S.t), 0) + ' kW'; } }
    try { drawBlockHud(); } catch (e) { }
    try { drawCandHud(); } catch (e) { }
    const st = Sim.stats(); const s = S.breaker.tripped ? 'POWER LOST' : !S.pc ? 'NO RIG' : !S.pc.booted ? 'OFF' : S.rig.status.toUpperCase();
    const hs = $('#hStat'); hs.lastChild.textContent = s + (S.rig.status === 'running' ? ' · ' + fmtHash(st.hashTH) : ''); hs.className = 'lcd ' + (S.rig.status === 'running' ? 'green' : (S.breaker.tripped || S.rig.status === 'crashed') ? 'red' : '');
    document.querySelectorAll('[data-sp]').forEach(b => b.classList.toggle('on', +b.dataset.sp === speed));
    tipTick();
    const tk = $('#ticker'); tk.innerHTML = S.log.slice(-3).reverse().map(l => `<div class="k-${l.kind}">${Sim.fmtDate(l.t)}  ${esc(l.msg)}</div>`).join('');
  }

  function consumeEvents(silent) {
    const S = S0(); const ev = S.events; S.events = [];
    for (const e of ev) {
      if (e.type === 'block' && !silent) { const p = Sim.priceAt(S.t); blockToastShow(e.btc, p); tone([784, 1047], .08, 'sine', .025); }
      else if (e.type === 'crash') { if (!silent) { toast('RIG CRASHED: ' + e.why, 'bad'); tone([180, 120], .25, 'sawtooth', .08); } if (speed > 1) setSpeed(1); }
      else if (e.type === 'trip') { if (!silent) { toast('BREAKER TRIPPED', 'bad'); tone([120, 90, 60], .25, 'sawtooth', .09); } if (speed > 1) setSpeed(1); }
      else if (e.type === 'delivery' && !silent) { toast('📦 Delivery at the door', 'ok'); tone([700, 900], .1, 'triangle'); if (speed > 10) setSpeed(10); }
      else if (e.type === 'gig' && !silent) { toast('Gig paid +' + usd(e.pay), 'ok'); tone([660, 880], .08, 'triangle'); }
      else if (e.type === 'synced' && !silent) toast('Chain synced. Tick Generate coins.', 'ok');
      else if (e.type === 'payout' && !silent) toast('Pool payout +' + fmt(e.btc, 4) + ' BTC', 'ok');
      else if (e.type === 'bankrupt') { showBankrupt(); }
      else if (e.type === 'day') { }
    }
    if (ev.some(e => e.type === 'day')) Sim.save();
  }
  function showBankrupt() { const S = S0(); const b = S.bankrupt; if (!b) return; setSpeed(0); $('#modal').classList.add('open'); $('#modalBox').innerHTML = `<h1>BANKRUPT</h1><p>${esc(b.why)}</p><p class="mono dim">${Sim.fmtDate(b.t)} · ${b.blocks} blocks · ${fmtBTC(b.btc)} BTC mined in total</p><button class="btn go" id="again">Start over</button>`; $('#again').onclick = newGame; Sim.wipe(); }
  function newGame() { Sim.restart(); $('#modal').classList.remove('open'); setSpeed(0); refreshAll(); }
  function refreshAll() { hud(); refreshWin(); }
  function setSpeed(v) { speed = v; if (v === 0) Sim.save(); hud(); }

  // ---------- ISO WORLD HOOKS ----------
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-rack0]'); if (b) { GAME.ctx = ISO.byId('rig'); openWin = null; openWindow('rackwin'); } });
  window.GAME = { deliver: id => deliverParcel(id), open(w) { if (!storeIsOpen(w)) { toast('Closed right now. Hours: ' + STORE_HOURS[w][0] + ':00 to ' + STORE_HOURS[w][1] + ':00 (game clock).', 'bad'); return; } openWin = null; openWindow(w); }, close: closeWindow, get win() { return openWin; }, get speed() { return speed; }, toast: t => toast(t), storeOpen: w => storeIsOpen(w), blocked: () => $('#mg').classList.contains('open') || $('#modal').classList.contains('open') };
  window.addEventListener('keydown', e => { if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (e.code === 'Space') { e.preventDefault(); setSpeed(speed ? 0 : 1); } else if (e.key === '1') setSpeed(1); else if (e.key === '2') setSpeed(10); else if (e.key === '3') setSpeed(100); else if (e.key === 'Escape') closeWindow(); else if (e.key === 'F2' || e.key === '`') { e.preventDefault(); GAME.open('test'); } });
  function resize() { let dpr = Math.min(2, devicePixelRatio || 1); const cap = ISO.cfg.renderScale; if (cap === 'low') dpr = 1; else dpr = Math.min(dpr, Math.sqrt(2400000 / (innerWidth * innerHeight))); dpr = Math.max(.75, dpr); ISO.resize(innerWidth, innerHeight, dpr); }
  window.__resize = () => resize();

  // ---------- boot ----------
  // ---------- failsafe: never leave a black screen without a way out
  let fatalShown = false, lastErr = '';
  function showFatal(e, why) {
    if (fatalShown) return; fatalShown = true;
    const msg = (why || 'The game hit an error.') + '\n\n' + ((e && (e.stack || e.message)) || lastErr || String(e || 'unknown'));
    const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#101216;color:#e8e4d4;font:14px Segoe UI,Arial,sans-serif;padding:24px;overflow:auto';
    d.innerHTML = '<h2 style="color:#ffb000;margin:0 0 8px">Game error: your save is safe</h2><div style="margin-bottom:12px">Pick a way out. If this keeps happening, copy the text below and send it to me.</div><div id="fxBtns" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"></div><pre style="white-space:pre-wrap;background:#0a0b0c;padding:10px;border:1px solid #333;max-height:50vh;overflow:auto;font-size:12px"></pre>';
    d.querySelector('pre').textContent = msg; document.body.appendChild(d);
    const add = (t, fn) => { const b = document.createElement('button'); b.textContent = t; b.style.cssText = 'padding:8px 12px;background:#2a2f36;color:#ffd45a;border:1px solid #555;cursor:pointer;font-size:13px'; b.onclick = fn; d.querySelector('#fxBtns').appendChild(b); };
    add('Reload', () => location.reload());
    for (let n = 0; n < 3; n++) add('Restore backup ' + (n + 1), () => { try { Sim.restoreBackup(n); } catch (x) { } location.reload(); });
    add('Reset view settings and reload', () => { try { Object.keys(localStorage).filter(k => /^btc_(iso|cfg|tips|cand)|iso_cfg/i.test(k)).forEach(k => localStorage.removeItem(k)); } catch (x) { } location.reload(); });
    add('Download save file', () => { try { const t = Sim.exportSave(); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([typeof t === 'string' ? t : JSON.stringify(t)], { type: 'application/json' })); a.download = 'btc-miner-save.json'; a.click(); } catch (x) { alert('Could not export: ' + x.message); } });
    add('Start a new game (wipes save)', () => { if (confirm('This deletes your current save. Download it first if you want a copy. Continue?')) { try { Sim.wipe(); } catch (x) { } location.reload(); } });
  }
  window.__fatal = showFatal;
  window.addEventListener('error', ev => { lastErr = (ev.error && ev.error.stack) || ev.message || ''; });
  window.addEventListener('unhandledrejection', ev => { lastErr = String(ev.reason && (ev.reason.stack || ev.reason)); });
  setTimeout(() => { if (!window.__drawn) showFatal(null, 'The first frame never drew (black screen).'); }, 5000);
  function init() {
    try { init0(); } catch (e) { console.error('init failed', e); showFatal(e, 'Startup failed.'); }
  }
  function init0() {
    { const ab = $('#arrBtn'); if (ab) ab.onclick = () => ISO.setEdit(); const ad = $('#arrDone'); if (ad) ad.onclick = () => ISO.setEdit(false); const ar = $('#arrReset'); if (ar) ar.onclick = () => ISO.resetLayout(); }
    document.querySelectorAll('#nav [data-w]').forEach(b => b.onclick = () => { ISO.lastSt = null; openWindow(b.dataset.w); });
    document.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => setSpeed(+b.dataset.sp));
    $('#tipsBtn').onclick = () => setTips(!tipsOn); $('#tipsBtn').classList.toggle('on', tipsOn);
    $('#dockClose').onclick = closeWindow; document.body.classList.add('nodock');
    ISO.init(cv); window.addEventListener('resize', resize); resize();
    if (!Sim.load()) { Sim.setState(Sim.newState()); Sim.log('Welcome. It is 9 January 2009. Bitcoin v0.1 came out today. You have $2,000 and a garage.', 'news'); Sim.log('Walk to the laptop on the desk (WASD, then E) to open the shop. Press F2 for test controls.', 'info'); }
    window.addEventListener('beforeunload', () => Sim.save()); document.addEventListener('visibilitychange', () => { if (document.hidden) { Sim.save(); Sim.saveBackup(); } }); window.addEventListener('pagehide', () => Sim.save()); if (Sim.fromBackup()) Sim.log('The main save could not be read, so the newest backup was loaded.', 'warn');
    if (S0().bankrupt) showBankrupt();
    hud();
    window.__mg = () => MG; window.__game = { WINS, hud, pushHist, Sim, setSpeed, openWindow, skip, ISO, get speed() { return speed; } };
    requestAnimationFrame(loop);
  }
  let fEma = 16, slowT = 0, perfStage = 0, fpsT = 0;
  function perfTick(dtms) {
    fEma += (Math.min(dtms, 200) - fEma) * .05; fpsT += dtms;
    if (fpsT > 500) { fpsT = 0; const pf = $('#perf'); if (pf) { pf.style.display = ISO.cfg.showFps ? 'block' : 'none'; if (ISO.cfg.showFps) pf.textContent = Math.round(1000 / fEma) + ' fps · ' + fEma.toFixed(1) + ' ms · quality ' + (perfStage ? 'reduced ' + perfStage : 'full'); } }
    if (!ISO.cfg.autoPerf || document.hidden) { slowT = 0; return; }
    if (fEma > 38) slowT += dtms; else slowT = Math.max(0, slowT - dtms);
    if (slowT > 4000 && perfStage < 3) {
      slowT = 0; perfStage++; fEma = 16;
      if (perfStage === 1) { ISO.cfg.fpsCap = 30; ISO.cfg.renderScale = 'low'; window.__resize(); ISO.cfg.density = Math.min(ISO.cfg.density, .5); toast('Game is running slow: lowered render sharpness and traffic', ''); }
      else if (perfStage === 2) { ISO.cfg.shadows = false; toast('Still slow: shadows off', ''); }
      else { ISO.cfg.labels = false; ISO.cfg.density = 0; ISO.cfg.minimap = false; toast('Performance mode: labels, traffic and minimap off. Test panel > Performance to change.', ''); }
    }
  }
  let badFrames = 0;
  function loop(now) {
    try { loopBody(now); badFrames = 0; } catch (e) { console.error('frame error', e); if (++badFrames >= 20 && !window.__drawn) showFatal(e, 'Every frame fails to draw.'); if (!window.__loopErr) { window.__loopErr = 1; toast('A UI error was caught: ' + (e && e.message), 'bad'); } }
    requestAnimationFrame(loop);
  }
  let asT = 0, bkT = 0, sfT = 0;
  function saveFlash() { const e = $('#saveNote'); if (!e) return; e.textContent = 'Autosaved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); e.classList.add('on'); clearTimeout(sfT); sfT = setTimeout(() => e.classList.remove('on'), 1800); }
  let lastDrawT = 0, drawSkip = 0;
  function loopBody(now) {
    const dt = (now - last) / 1000; perfTick(dt * 1000); last = now;
    if (speed > 0) { Sim.advance(dt, speed); consumeEvents(); }
    asT += dt; bkT += dt; if (asT > 15) { asT = 0; if (Sim.save()) saveFlash(); } if (bkT > 180) { bkT = 0; Sim.saveBackup(); }
    if (autoFix && speed > 0) { const S = S0(); if (S.rig.status === 'crashed') Sim.reboot(); if (S.breaker.tripped) Sim.resetBreaker(); }
    if (!ISO.cfg.fpsCap || now - lastDrawT >= 1000 / ISO.cfg.fpsCap - 3) { lastDrawT = now; ISO.draw(now / 1000, dt + drawSkip); drawSkip = 0; window.__drawn = true; } else drawSkip += dt; if (tipsOn) tipTick();
    uiTick += dt; if (uiTick > 0.25) { uiTick = 0; pushHist(); hud(); if (openWin === 'test') WINS.test.update(); else if (openWin === 'console') WINS.console.update(); else if (openWin === 'wallet') WINS.wallet.update(); else if (openWin === 'exchange') WINS.exchange.update(); else if (openWin === 'upg' && (Math.random() < 0.25)) { const a = document.activeElement; if (!a || a.tagName === 'BODY') WINS.upg.render(); } else if (openWin === 'log') WINS.log.render(); else if (openWin === 'gigs' && !$('#mg').classList.contains('open')) gigsRefresh(); }
    
  }
  init();
})();
