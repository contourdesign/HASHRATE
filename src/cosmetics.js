// ===================== COSMETICS: furniture models + colors =====================
// Persisted separately from the run (key btc_cosm_v1) so it survives a restart / bankruptcy,
// and so real-money (premium) entitlements can plug into the same store later.
const COSM = (function () {
  const KEY = 'btc_cosm_v1';
  const WOOD = [
    { id: 'oak', name: 'Oak', hex: '#8a5a2b', tier: 'free' }, { id: 'birch', name: 'Birch', hex: '#c9a36a', tier: 'free' },
    { id: 'black', name: 'Matte black', hex: '#33383d', tier: 'free' }, { id: 'white', name: 'White', hex: '#e2ddd0', tier: 'free' },
    { id: 'walnut', name: 'Walnut', hex: '#5e3b1b', tier: 'earn', cost: 25 }, { id: 'steel', name: 'Steel blue', hex: '#3f6f9f', tier: 'earn', cost: 35 },
    { id: 'forest', name: 'Forest', hex: '#2f6a43', tier: 'earn', cost: 35 }, { id: 'red', name: 'Fire red', hex: '#b0463a', tier: 'earn', cost: 40 },
    { id: 'neon', name: 'Neon violet', hex: '#7a4fe0', tier: 'prem', prem: 0.99 }, { id: 'gold', name: 'Gold plate', hex: '#d4a017', tier: 'prem', prem: 1.99 },
  ];
  const METAL = [
    { id: 'gray', name: 'Steel gray', hex: '#6a7078', tier: 'free' }, { id: 'dark', name: 'Gunmetal', hex: '#3b4148', tier: 'free' },
    { id: 'silver', name: 'Silver', hex: '#a9b2bb', tier: 'free' }, { id: 'tan', name: 'Sand', hex: '#b9a77d', tier: 'free' },
    { id: 'blue', name: 'Cobalt', hex: '#3563a8', tier: 'earn', cost: 30 }, { id: 'green', name: 'Racing green', hex: '#2e7d4f', tier: 'earn', cost: 30 },
    { id: 'orange', name: 'Safety orange', hex: '#e07a1f', tier: 'earn', cost: 40 }, { id: 'red', name: 'Signal red', hex: '#c13b3b', tier: 'free' },
    { id: 'chrome', name: 'Chrome', hex: '#d8e2ea', tier: 'prem', prem: 1.99 }, { id: 'copper', name: 'Copper', hex: '#b8693a', tier: 'prem', prem: 1.99 },
  ];
  const SURF = [
    { id: 'concrete', name: 'Concrete gray', hex: '#9aa0a7', tier: 'free' }, { id: 'sand', name: 'Sand', hex: '#c4b48a', tier: 'free' },
    { id: 'slate', name: 'Slate', hex: '#5b646e', tier: 'free' }, { id: 'cream', name: 'Cream', hex: '#d8d0b8', tier: 'free' },
    { id: 'sage', name: 'Sage', hex: '#8aa08a', tier: 'earn', cost: 40 }, { id: 'navy', name: 'Navy', hex: '#3b5273', tier: 'earn', cost: 40 },
    { id: 'rust', name: 'Rust', hex: '#a2583a', tier: 'earn', cost: 50 }, { id: 'brick', name: 'Brick red', hex: '#9c4a3c', tier: 'earn', cost: 50 },
    { id: 'midnight', name: 'Midnight', hex: '#252b3a', tier: 'prem', prem: 1.99 }, { id: 'mint', name: 'Mint neon', hex: '#3fd6a6', tier: 'prem', prem: 1.99 },
  ];
  // slot -> label, which world object it themes, palette, models
  const SLOTS = {
    desk: { label: 'Desk', obj: 'laptop', pal: WOOD, models: [
      { id: 'garage', name: 'Garage desk', tier: 'free', blurb: 'Solid slab. It works.' },
      { id: 'student', name: 'Student desk', tier: 'earn', cost: 60, blurb: 'Drawer pedestal and legs.' },
      { id: 'standing', name: 'Standing desk', tier: 'earn', cost: 180, req: { blocks: 1 }, blurb: 'Slim metal legs, clean look.' },
      { id: 'lshape', name: 'Glass top desk', tier: 'prem', prem: 2.99, blurb: 'Glass top over metal side panels.' }] },
    bench: { label: 'Workbench', obj: 'bench', pal: WOOD, models: [
      { id: 'plain', name: 'Workbench', tier: 'free', blurb: 'Heavy and honest.' },
      { id: 'esd', name: 'Anti-static bench', tier: 'earn', cost: 120, blurb: 'ESD mat and a lower shelf.' },
      { id: 'peg', name: 'Pegboard bench', tier: 'earn', cost: 90, blurb: 'Tools on the wall behind.' }] },
    rack: { label: 'Rig rack', obj: 'rig', pal: METAL, models: [
      { id: 'wire', name: 'Steel shelf', tier: 'free', blurb: 'Stock garage shelving.' },
      { id: 'server', name: 'Server rack', tier: 'earn', cost: 220, req: { blocks: 3 }, blurb: 'Black cabinet, perforated front.' },
      { id: 'open', name: 'Open mining frame', tier: 'earn', cost: 140, req: { date: '2010-09-18' }, blurb: 'Posts and slabs, lots of airflow.' }] },
    shelf: { label: 'Shelves', obj: 'shelf', pal: METAL, models: [
      { id: 'steel', name: 'Steel shelves', tier: 'free', blurb: 'Gray and practical.' },
      { id: 'wood', name: 'Wood shelves', tier: 'earn', cost: 50, blurb: 'Warm and a bit nicer.' },
      { id: 'locker', name: 'Parts locker', tier: 'earn', cost: 130, blurb: 'Lockable doors with vents.' }] },
    mail: { label: 'Mailbox', obj: 'mail', pal: METAL, models: [
      { id: 'classic', name: 'Classic mailbox', tier: 'free', blurb: 'The flag goes up for deliveries.' },
      { id: 'modern', name: 'Modern mailbox', tier: 'earn', cost: 45, blurb: 'Slim box on a steel post.' }] },
    floor: { label: 'Floor', obj: null, pal: SURF, models: [
      { id: 'concrete', name: 'Concrete', tier: 'free', blurb: 'Checkered slab. Ugly but honest.' },
      { id: 'tile', name: 'Checker tile', tier: 'earn', cost: 80, blurb: 'Two-tone shop tile.' },
      { id: 'epoxy', name: 'Epoxy coat', tier: 'earn', cost: 150, req: { blocks: 2 }, blurb: 'Glossy single color with flecks.' },
      { id: 'planks', name: 'Wood planks', tier: 'prem', prem: 1.99, blurb: 'A cozy floor over the concrete.' }] },
    wall: { label: 'Walls', obj: null, pal: SURF, models: [
      { id: 'paint', name: 'Painted', tier: 'free', blurb: 'Flat paint.' },
      { id: 'block', name: 'Cinder block', tier: 'earn', cost: 70, blurb: 'Mortar lines, workshop feel.' },
      { id: 'metal', name: 'Corrugated metal', tier: 'earn', cost: 110, blurb: 'Ribbed steel panels.' },
      { id: 'brick', name: 'Brick', tier: 'prem', prem: 2.49, blurb: 'Classic red brick courses.' }] },
  };
  const DEFAULT = { desk: { m: 'garage', c: 'oak' }, bench: { m: 'plain', c: 'oak' }, rack: { m: 'wire', c: 'dark' }, shelf: { m: 'steel', c: 'gray' }, mail: { m: 'classic', c: 'red' }, floor: { m: 'concrete', c: 'concrete' }, wall: { m: 'paint', c: 'cream' } };
  const st = { own: {}, eq: JSON.parse(JSON.stringify(DEFAULT)) };
  try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j) { st.own = j.own || {}; Object.assign(st.eq, j.eq || {}); } } catch (e) { }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } };
  const preview = {}; // slot -> {m,c} (not owned yet, just looking)
  const slot = s => SLOTS[s];
  const model = (s, id) => SLOTS[s].models.find(m => m.id === id);
  const color = (s, id) => SLOTS[s].pal.find(c => c.id === id);
  const owned = (s, kind, id) => { const it = kind === 'm' ? model(s, id) : color(s, id); return !!it && (it.tier === 'free' || !!st.own[s + ':' + kind + ':' + id]); };
  function reqMet(req) {
    if (!req) return true; const S = window.Sim && Sim.S; if (!S) return false;
    if (req.blocks && S.blocksFound < req.blocks) return false;
    if (req.date && S.t < Sim.dateToT(req.date)) return false;
    return true;
  }
  function reqText(req) { if (!req) return ''; const a = []; if (req.blocks) a.push('find ' + req.blocks + (req.blocks > 1 ? ' blocks' : ' block')); if (req.date) a.push('reach ' + req.date); return 'Needs: ' + a.join(' and '); }
  // status of an item: owned | buy | locked | premium
  function status(s, kind, id) {
    const it = kind === 'm' ? model(s, id) : color(s, id);
    if (owned(s, kind, id)) return { k: 'owned' };
    if (it.tier === 'prem') return { k: 'premium', price: it.prem };
    if (!reqMet(it.req)) return { k: 'locked', text: reqText(it.req) };
    return { k: 'buy', cost: it.cost };
  }
  function buy(s, kind, id) {
    const it = kind === 'm' ? model(s, id) : color(s, id), S = Sim.S, stt = status(s, kind, id);
    if (stt.k !== 'buy') return { ok: false, err: stt.k === 'locked' ? stt.text : 'Not available' };
    if (S.cash < it.cost) return { ok: false, err: 'Not enough cash ($' + it.cost + ')' };
    S.cash -= it.cost; st.own[s + ':' + kind + ':' + id] = 1; save(); Sim.log('Bought ' + it.name + ' for ' + SLOTS[s].label.toLowerCase() + ' ($' + it.cost + ').', 'info'); return { ok: true };
  }
  const equip = (s, m, c) => { st.eq[s] = { m: m || st.eq[s].m, c: c || st.eq[s].c }; save(); };
  // current look for a slot (preview wins while the decorate window is open)
  const cur = s => { const p = preview[s], e = st.eq[s]; return { m: (p && p.m) || e.m, c: (p && p.c) || e.c }; };
  const hexOf = s => { const c = color(s, cur(s).c); return c ? c.hex : '#888888'; };
  function unlockAll(prem) { for (const s in SLOTS) { SLOTS[s].models.forEach(m => { if (m.tier === 'earn' || (prem && m.tier === 'prem')) st.own[s + ':m:' + m.id] = 1; }); SLOTS[s].pal.forEach(c => { if (c.tier === 'earn' || (prem && c.tier === 'prem')) st.own[s + ':c:' + c.id] = 1; }); } save(); }
  function reset() { st.own = {}; st.eq = JSON.parse(JSON.stringify(DEFAULT)); for (const k in preview) delete preview[k]; save(); }
  // Hook for real-money purchases later: grant one premium item after a verified payment.
  function grantPremium(s, kind, id) { st.own[s + ':' + kind + ':' + id] = 1; save(); }
  return { SLOTS, st, preview, model, color, owned, status, buy, equip, cur, hexOf, unlockAll, reset, grantPremium, slot, reqMet };
})();
