// ===================== SIM CORE (no DOM, no canvas) =====================
// All truth lives in the state object S. UI sends commands, reads state.
const Sim = (function () {
  const DAY0 = Date.UTC(2009, 0, 3) / 86400000; // data index 0 = 2009-01-03
  const START_T = 6 * 1440 + 9 * 60;            // 2009-01-09 09:00 (client 0.1 release day)
  const EXCHANGE_IDX = Math.round(Date.UTC(2010, 6, 18) / 86400000 - DAY0); // first row of real daily file
  const POOL_IDX = Math.round(Date.UTC(2010, 11, 16) / 86400000 - DAY0);
  const GPUSW_IDX = Math.round(Date.UTC(2010, 8, 18) / 86400000 - DAY0);
  const OPTSW_IDX = Math.round(Date.UTC(2009, 9, 1) / 86400000 - DAY0);
  const LAST_IDX = DATA.close.length - 1;

  // ---------- tunable settings (test panel) ----------
  const DEFAULT_SETTINGS = {
    secPerDay: 60,
    courierPay: 1, courierDeadlines: true, stakeMult: 1,        // real seconds per game day at 1x
    netFloorMH: 1000,      // early-network floor, MH/s (ghost miners; keeps 2009 blocks lumpy not constant)
    crashMult: 0.25,      // failure rate multiplier
    elecMult: 1,          // electricity price multiplier
    gpuFromStart: true,   // GPUs and the GPU miner available from day one (real history: Sep 2010)
    wearMult: 1,          // part wear speed multiplier
    priceVol: 0.035,      // synthetic daily volatility used for intraday bridge
  };

  // ---------- helpers ----------
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash32(a, b) { let h = (a ^ 0x9e3779b9) + Math.imul(b | 0, 0x85ebca6b) | 0; h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15; return h >>> 0; }
  function gauss(r) { let u = 0, v = 0; while (u === 0) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * v); }
  const idxOf = t => Math.min(LAST_IDX, Math.max(0, Math.floor(t / 1440)));
  const rawIdx = t => Math.floor(t / 1440);
  function dateOf(t) { return new Date((DAY0 * 86400000) + t * 60000); }
  function fmtDate(t) { const d = dateOf(t); return d.toISOString().slice(0, 10); }
  function fmtTime(t) { const d = dateOf(t); return d.toISOString().slice(11, 16); }
  function dateToT(y, m, d) { return (Date.UTC(y, m - 1, d) / 86400000 - DAY0) * 1440; }

  // ---------- catalog (fictional brands resembling real ones). Specs: see research doc; E = estimated ----------
  const PARTS = [];
  function P(o) { PARTS.push(o); return o; }
  const rel = (y, m) => dateToT(y, m, 1);
  // CPUs: mh = MH/s with optimized CPU miner, tdp watts
  P({ id: 'cpu_e8400', cat: 'cpu', name: 'Intellix Core Duo E8400', price: 183, rel: rel(2008, 1), socket: 'LGA775', mh: 4, tdp: 65, note: '2 cores, 3.0 GHz' });
  P({ id: 'cpu_q9550', cat: 'cpu', name: 'Intellix Core Quad Q9550', price: 320, rel: rel(2008, 3), socket: 'LGA775', mh: 8, tdp: 95, note: '4 cores, 2.83 GHz (hash est.)' });
  P({ id: 'cpu_i7_920', cat: 'cpu', name: 'Intellix i7-920', price: 284, rel: rel(2008, 11), socket: 'LGA1366', mh: 17, tdp: 130, note: '4 cores / 8 threads' });
  P({ id: 'cpu_x4_955', cat: 'cpu', name: 'Advanx Phenom II X4 955', price: 245, rel: rel(2009, 4), socket: 'AM3', mh: 12, tdp: 125, note: '4 cores (hash est.)' });
  P({ id: 'cpu_i7_975', cat: 'cpu', name: 'Intellix i7-975 Extreme', price: 999, rel: rel(2009, 6), socket: 'LGA1366', mh: 26, tdp: 130, note: 'Top-end, overpriced (hash est.)' });
  P({ id: 'cpu_x6_1090t', cat: 'cpu', name: 'Advanx Phenom II X6 1090T', price: 295, rel: rel(2010, 4), socket: 'AM3', mh: 20, tdp: 125, note: '6 cores (hash est.)' });
  P({ id: 'cpu_2600k', cat: 'cpu', name: 'Intellix i7-2600K', price: 317, rel: rel(2011, 1), socket: 'LGA1155', mh: 35, tdp: 95, note: '4 cores / 8 threads, AVX' });
  // Motherboards
  P({ id: 'mb_p45', cat: 'mobo', name: 'Gigabit P45-DS3 (ATX)', price: 95, rel: rel(2008, 6), socket: 'LGA775', ram: 'DDR2', pcie: 2, base: 28, note: '2 PCIe x16 slots' });
  P({ id: 'mb_x58', cat: 'mobo', name: 'Gigabit X58-UD5 (ATX)', price: 240, rel: rel(2008, 11), socket: 'LGA1366', ram: 'DDR3', pcie: 3, base: 38, note: '3 PCIe x16 slots' });
  P({ id: 'mb_x58ws', cat: 'mobo', name: 'Asustek Rampage II Extreme', price: 400, rel: rel(2008, 11), socket: 'LGA1366', ram: 'DDR3', pcie: 4, base: 45, note: '4 PCIe x16 slots' });
  P({ id: 'mb_am3', cat: 'mobo', name: 'Gigabit 790GX-UD4 (ATX)', price: 110, rel: rel(2009, 2), socket: 'AM3', ram: 'DDR3', pcie: 2, base: 30, note: '2 PCIe x16 slots' });
  P({ id: 'mb_am3b', cat: 'mobo', name: 'Asustek 890FX Crosshair IV', price: 230, rel: rel(2010, 4), socket: 'AM3', ram: 'DDR3', pcie: 4, base: 40, note: '4 PCIe x16 slots' });
  P({ id: 'mb_p67', cat: 'mobo', name: 'Gigabit P67A-UD4 (ATX)', price: 190, rel: rel(2011, 1), socket: 'LGA1155', ram: 'DDR3', pcie: 3, base: 34, note: '3 PCIe slots' });
  // RAM
  P({ id: 'ram_d2_2', cat: 'ram', name: 'Corsairy 2 GB DDR2-800', price: 35, rel: rel(2008, 1), type: 'DDR2', gb: 2, w: 3 });
  P({ id: 'ram_d2_4', cat: 'ram', name: 'Corsairy 4 GB DDR2-800 kit', price: 65, rel: rel(2008, 1), type: 'DDR2', gb: 4, w: 6 });
  P({ id: 'ram_d3_4', cat: 'ram', name: 'Corsairy 4 GB DDR3-1333 kit', price: 60, rel: rel(2008, 11), type: 'DDR3', gb: 4, w: 5 });
  P({ id: 'ram_d3_6', cat: 'ram', name: 'Corsairy 6 GB DDR3-1333 triple', price: 100, rel: rel(2008, 11), type: 'DDR3', gb: 6, w: 8 });
  P({ id: 'ram_d3_8', cat: 'ram', name: 'Corsairy 8 GB DDR3-1600 kit', price: 110, rel: rel(2010, 3), type: 'DDR3', gb: 8, w: 9 });
  // Storage
  P({ id: 'hdd_250', cat: 'hdd', name: 'Westbound 250 GB HDD', price: 45, rel: rel(2008, 1), w: 7 });
  P({ id: 'hdd_1t', cat: 'hdd', name: 'Westbound 1 TB HDD', price: 85, rel: rel(2009, 1), w: 8 });
  // PSU
  P({ id: 'psu_400', cat: 'psu', name: 'Seasonical 400 W (basic)', price: 45, rel: rel(2008, 1), watts: 400, eff: 0.74 });
  P({ id: 'psu_650', cat: 'psu', name: 'Seasonical 650 W Bronze', price: 90, rel: rel(2008, 1), watts: 650, eff: 0.82 });
  P({ id: 'psu_850', cat: 'psu', name: 'Seasonical 850 W Gold', price: 150, rel: rel(2008, 6), watts: 850, eff: 0.87 });
  P({ id: 'psu_1200', cat: 'psu', name: 'Seasonical 1200 W Gold', price: 260, rel: rel(2008, 9), watts: 1200, eff: 0.88 });
  // later models (released over time; older parts get cheaper, see repriceParts)
  P({ id: 'cpu_3770k', cat: 'cpu', name: 'Intellix i7-3770K', price: 332, rel: rel(2012, 4), socket: 'LGA1155', mh: 40, tdp: 77, note: '4 cores / 8 threads (hash est.)' });
  P({ id: 'cpu_4770k', cat: 'cpu', name: 'Intellix i7-4770K', price: 339, rel: rel(2013, 6), socket: 'LGA1150', mh: 48, tdp: 84, note: '4 cores / 8 threads (hash est.)' });
  P({ id: 'mb_z87', cat: 'mobo', name: 'Gigabit Z87X-UD5H (ATX)', price: 210, rel: rel(2013, 6), socket: 'LGA1150', ram: 'DDR3', pcie: 4, base: 36, note: '4 PCIe slots' });
  P({ id: 'cpu_6700k', cat: 'cpu', name: 'Intellix i7-6700K', price: 350, rel: rel(2015, 8), socket: 'LGA1151', mh: 60, tdp: 91, note: '4 cores / 8 threads, DDR4 (hash est.)' });
  P({ id: 'mb_z170', cat: 'mobo', name: 'Gigabit Z170X-Gaming 5', price: 190, rel: rel(2015, 8), socket: 'LGA1151', ram: 'DDR4', pcie: 4, base: 38, note: '4 PCIe slots, DDR4' });
  P({ id: 'ram_d3_16', cat: 'ram', name: 'Corsairy 16 GB DDR3-1600 kit', price: 140, rel: rel(2011, 6), type: 'DDR3', gb: 16, w: 10 });
  P({ id: 'ram_d4_16', cat: 'ram', name: 'Corsairy 16 GB DDR4-2400 kit', price: 150, rel: rel(2015, 8), type: 'DDR4', gb: 16, w: 8 });
  P({ id: 'hdd_2t', cat: 'hdd', name: 'Westbound 2 TB HDD', price: 110, rel: rel(2010, 6), w: 8 });
  P({ id: 'hdd_ssd', cat: 'hdd', name: 'Sandstone 120 GB SSD', price: 190, rel: rel(2011, 1), w: 2 });
  P({ id: 'psu_1600', cat: 'psu', name: 'Seasonical 1600 W Platinum', price: 340, rel: rel(2012, 3), watts: 1600, eff: 0.91 });
  P({ id: 'gpu_7990', cat: 'gpu', name: 'Radion HD 7990 (dual)', price: 899, rel: rel(2013, 4), mh: 1000, w: 375 });
  P({ id: 'gpu_r290x', cat: 'gpu', name: 'Radion R9 290X', price: 549, rel: rel(2013, 10), mh: 900, w: 290 });
  // ---- tech keeps moving: new generations every year or two (names are fictional lookalikes) ----
  P({ id: 'cpu_7700k', cat: 'cpu', name: 'Intellix i7-7700K', price: 339, rel: rel(2017, 1), socket: 'LGA1151', mh: 68, tdp: 91, note: '4 cores / 8 threads, DDR4' });
  P({ id: 'cpu_r7_1800x', cat: 'cpu', name: 'Advanx Ryzor 7 1800X', price: 499, rel: rel(2017, 3), socket: 'AM4', mh: 95, tdp: 95, note: '8 cores / 16 threads' });
  P({ id: 'cpu_r9_3950x', cat: 'cpu', name: 'Advanx Ryzor 9 3950X', price: 749, rel: rel(2019, 11), socket: 'AM4', mh: 190, tdp: 105, note: '16 cores / 32 threads' });
  P({ id: 'cpu_10900k', cat: 'cpu', name: 'Intellix i9-10900K', price: 488, rel: rel(2020, 5), socket: 'LGA1200', mh: 150, tdp: 125, note: '10 cores / 20 threads' });
  P({ id: 'cpu_12900k', cat: 'cpu', name: 'Intellix i9-12900K', price: 589, rel: rel(2021, 11), socket: 'LGA1700', mh: 230, tdp: 125, note: '16 cores, DDR5' });
  P({ id: 'cpu_r9_7950x', cat: 'cpu', name: 'Advanx Ryzor 9 7950X', price: 699, rel: rel(2022, 9), socket: 'AM5', mh: 340, tdp: 170, note: '16 cores, DDR5' });
  P({ id: 'cpu_u9_285k', cat: 'cpu', name: 'Intellix Ultra 9 285K', price: 589, rel: rel(2024, 10), socket: 'LGA1851', mh: 380, tdp: 125, note: '24 cores, DDR5' });
  P({ id: 'cpu_r9_9950x', cat: 'cpu', name: 'Advanx Ryzor 9 9950X', price: 649, rel: rel(2024, 8), socket: 'AM5', mh: 420, tdp: 170, note: '16 cores, DDR5' });
  P({ id: 'mb_z270', cat: 'mobo', name: 'Gigabit Z270 Gaming 7', price: 210, rel: rel(2017, 1), socket: 'LGA1151', ram: 'DDR4', pcie: 4, base: 38, note: '4 PCIe slots' });
  P({ id: 'mb_btc8', cat: 'mobo', name: 'Biostar-style mining board, 8 slots', price: 135, rel: rel(2018, 3), socket: 'LGA1151', ram: 'DDR4', pcie: 8, base: 40, note: '8 PCIe x1 slots with risers. Built for GPU mining.' });
  P({ id: 'mb_btc12', cat: 'mobo', name: 'Asustek mining board, 12 slots', price: 190, rel: rel(2019, 2), socket: 'LGA1151', ram: 'DDR4', pcie: 12, base: 46, note: '12 PCIe slots' });
  P({ id: 'mb_x370', cat: 'mobo', name: 'Gigabit X370 Gaming', price: 170, rel: rel(2017, 3), socket: 'AM4', ram: 'DDR4', pcie: 5, base: 36, note: '5 PCIe slots' });
  P({ id: 'mb_x570', cat: 'mobo', name: 'Gigabit X570 Aorus Master', price: 360, rel: rel(2019, 7), socket: 'AM4', ram: 'DDR4', pcie: 6, base: 42, note: '6 PCIe slots' });
  P({ id: 'mb_z490', cat: 'mobo', name: 'Gigabit Z490 Aorus', price: 280, rel: rel(2020, 5), socket: 'LGA1200', ram: 'DDR4', pcie: 5, base: 40, note: '5 PCIe slots' });
  P({ id: 'mb_z690', cat: 'mobo', name: 'Gigabit Z690 Aorus Elite', price: 290, rel: rel(2021, 11), socket: 'LGA1700', ram: 'DDR5', pcie: 6, base: 42, note: '6 PCIe slots, DDR5' });
  P({ id: 'mb_x670', cat: 'mobo', name: 'Asustek X670E Crosshair', price: 450, rel: rel(2022, 9), socket: 'AM5', ram: 'DDR5', pcie: 6, base: 46, note: '6 PCIe slots, DDR5' });
  P({ id: 'mb_z890', cat: 'mobo', name: 'Gigabit Z890 Aorus', price: 400, rel: rel(2024, 10), socket: 'LGA1851', ram: 'DDR5', pcie: 6, base: 46, note: '6 PCIe slots, DDR5' });
  P({ id: 'ram_d4_32', cat: 'ram', name: 'Corsairy 32 GB DDR4-3200 kit', price: 120, rel: rel(2019, 1), type: 'DDR4', gb: 32, w: 10 });
  P({ id: 'ram_d5_32', cat: 'ram', name: 'Corsairy 32 GB DDR5-5600 kit', price: 190, rel: rel(2021, 11), type: 'DDR5', gb: 32, w: 11 });
  P({ id: 'ram_d5_64', cat: 'ram', name: 'Corsairy 64 GB DDR5-6000 kit', price: 260, rel: rel(2023, 6), type: 'DDR5', gb: 64, w: 14 });
  P({ id: 'hdd_ssd500', cat: 'hdd', name: 'Sandstone 500 GB SATA SSD', price: 140, rel: rel(2014, 6), w: 3 });
  P({ id: 'hdd_nvme1', cat: 'hdd', name: 'Sandstone 1 TB NVMe SSD', price: 130, rel: rel(2018, 6), w: 5 });
  P({ id: 'hdd_nvme2', cat: 'hdd', name: 'Sandstone 2 TB NVMe SSD', price: 150, rel: rel(2021, 6), w: 6 });
  P({ id: 'psu_2000', cat: 'psu', name: 'Seasonical 2000 W Titanium', price: 450, rel: rel(2018, 9), watts: 2000, eff: 0.94 });
  // ---- supercomputer-class parts: main rig only (multi-socket boards, ECC memory, redundant PSU shelves, immersion) ----
  P({ id: 'cpu_x_9554', cat: 'cpu', name: 'Epyx 9554 (64 cores)', price: 3200, rel: rel(2023, 1), socket: 'SP5', mh: 620, tdp: 360, sc: true, note: 'Server CPU, main rig only' });
  P({ id: 'cpu_x_9754', cat: 'cpu', name: 'Epyx 9754 (128 cores)', price: 6500, rel: rel(2023, 6), socket: 'SP5', mh: 1100, tdp: 400, sc: true, note: 'Server CPU, main rig only' });
  P({ id: 'mb_sp5_2', cat: 'mobo', name: 'Dual-socket server board', price: 1900, rel: rel(2023, 1), socket: 'SP5', ram: 'DDR5', pcie: 10, sockets: 2, base: 110, sc: true, note: '2 CPUs, 10 PCIe slots, ECC' });
  P({ id: 'mb_sp5_4', cat: 'mobo', name: 'Quad-socket server board', price: 5200, rel: rel(2024, 1), socket: 'SP5', ram: 'DDR5', pcie: 16, sockets: 4, base: 190, sc: true, note: '4 CPUs, 16 PCIe slots, ECC' });
  P({ id: 'mb_sc8', cat: 'mobo', name: 'Supercomputer node board (8 sockets)', price: 16000, rel: rel(2024, 9), socket: 'SP5', ram: 'DDR5', pcie: 32, sockets: 8, base: 380, sc: true, note: '8 CPUs, 32 GPU slots via backplane' });
  P({ id: 'ram_ecc_512', cat: 'ram', name: 'ECC 512 GB DDR5 registered', price: 2900, rel: rel(2023, 3), type: 'DDR5', gb: 512, w: 60, sc: true });
  P({ id: 'ram_ecc_2t', cat: 'ram', name: 'ECC 2 TB DDR5 registered', price: 9800, rel: rel(2025, 1), type: 'DDR5', gb: 2048, w: 200, sc: true });
  P({ id: 'psu_8k', cat: 'psu', name: 'Redundant 8 kW PSU shelf (N+1)', price: 3400, rel: rel(2023, 6), watts: 8000, eff: 0.965, sc: true });
  P({ id: 'psu_16k', cat: 'psu', name: 'Redundant 16 kW PSU shelf (N+1)', price: 8800, rel: rel(2025, 1), watts: 16000, eff: 0.97, sc: true });
  P({ id: 'case_sc16', cat: 'case', name: 'Supercomputer chassis, 16 GPU', price: 2400, rel: rel(2023, 3), cool: 2.2, gpuMax: 16, nbr: .06, sc: true, note: 'Forced-air server chassis' });
  P({ id: 'case_sc32', cat: 'case', name: 'Supercomputer chassis, 32 GPU', price: 5800, rel: rel(2024, 9), cool: 2.6, gpuMax: 32, nbr: .03, sc: true, note: 'Liquid-ready 32-GPU chassis' });
  P({ id: 'cool_imm', cat: 'cooler', name: 'Immersion cold-plate stack', price: 2600, rel: rel(2023, 6), rth: 0.12, sc: true });
  P({ id: 'cool_2ph', cat: 'cooler', name: 'Two-phase immersion bath', price: 7000, rel: rel(2025, 1), rth: 0.07, sc: true });
  P({ id: 'psu_2400', cat: 'psu', name: 'Seasonical 2400 W Titanium', price: 560, rel: rel(2021, 6), watts: 2400, eff: 0.95 });
  P({ id: 'psu_3200', cat: 'psu', name: 'Seasonical 3200 W Titanium (dual input)', price: 890, rel: rel(2022, 3), watts: 3200, eff: 0.955 });
  P({ id: 'psu_4200', cat: 'psu', name: 'Seasonical 4200 W Titanium (dual input)', price: 1290, rel: rel(2024, 6), watts: 4200, eff: 0.96 });
  P({ id: 'gpu_gtx980', cat: 'gpu', name: 'Geoforce GTX 980', price: 549, rel: rel(2014, 9), mh: 700, w: 165 });
  P({ id: 'gpu_fury', cat: 'gpu', name: 'Radion R9 Fury X', price: 649, rel: rel(2015, 6), mh: 1100, w: 275 });
  P({ id: 'gpu_gtx1080', cat: 'gpu', name: 'Geoforce GTX 1080', price: 599, rel: rel(2016, 5), mh: 1600, w: 180 });
  P({ id: 'gpu_rx580', cat: 'gpu', name: 'Radion RX 580', price: 229, rel: rel(2017, 4), mh: 1500, w: 185 });
  P({ id: 'gpu_rtx2080', cat: 'gpu', name: 'Geoforce RTX 2080', price: 699, rel: rel(2018, 9), mh: 2800, w: 215 });
  P({ id: 'gpu_rx5700', cat: 'gpu', name: 'Radion RX 5700 XT', price: 399, rel: rel(2019, 7), mh: 3100, w: 225 });
  P({ id: 'gpu_rtx3080', cat: 'gpu', name: 'Geoforce RTX 3080', price: 699, rel: rel(2020, 9), mh: 6500, w: 320 });
  P({ id: 'gpu_rx6800', cat: 'gpu', name: 'Radion RX 6800 XT', price: 649, rel: rel(2020, 11), mh: 6000, w: 300 });
  P({ id: 'gpu_rtx4090', cat: 'gpu', name: 'Geoforce RTX 4090', price: 1599, rel: rel(2022, 10), mh: 14000, w: 450 });
  P({ id: 'gpu_rx7900', cat: 'gpu', name: 'Radion RX 7900 XTX', price: 999, rel: rel(2022, 12), mh: 9500, w: 355 });
  P({ id: 'gpu_rtx5090', cat: 'gpu', name: 'Geoforce RTX 5090', price: 1999, rel: rel(2025, 1), mh: 24000, w: 575 });
  P({ id: 'case_mesh', cat: 'case', name: 'Meshify airflow tower', price: 120, rel: rel(2015, 6), cool: 1.6, gpuMax: 4, note: 'Mesh front, great airflow' });
  P({ id: 'case_frame8', cat: 'case', name: 'Open rig frame, 8 GPU', price: 110, rel: rel(2018, 1), cool: 1.65, gpuMax: 8, note: 'Aluminium mining frame' });
  P({ id: 'case_frame12', cat: 'case', name: 'Open rig frame, 12 GPU', price: 160, rel: rel(2019, 2), cool: 1.7, gpuMax: 12, note: 'Double-deck mining frame' });
  P({ id: 'cool_aio240', cat: 'cooler', name: 'Corsairy 240 mm closed loop', price: 110, rel: rel(2013, 6), rth: 0.5 });
  P({ id: 'cool_aio360', cat: 'cooler', name: 'Corsairy 360 mm closed loop', price: 160, rel: rel(2018, 5), rth: 0.42 });
  P({ id: 'cool_custom', cat: 'cooler', name: 'Custom water loop', price: 420, rel: rel(2021, 1), rth: 0.33 });
  // Cases: cool = airflow factor (higher = cooler), gpuMax = GPU slots it can hold
  P({ id: 'case_office', cat: 'case', name: 'Dull office mid-tower', price: 40, rel: rel(2008, 1), cool: 0.8, gpuMax: 2, note: 'Poor airflow' });
  P({ id: 'case_game', cat: 'case', name: 'Coolermax gaming tower', price: 100, rel: rel(2008, 1), cool: 1.15, gpuMax: 3, note: 'Good airflow' });
  P({ id: 'case_bench', cat: 'case', name: 'Open-air test bench', price: 30, rel: rel(2008, 1), cool: 1.35, gpuMax: 4, note: 'Best cooling, noisy, dusty' });
  P({ id: 'case_frame', cat: 'case', name: 'Open GPU rig frame', price: 70, rel: rel(2011, 1), cool: 1.5, gpuMax: 6, note: 'Built for multi-GPU' });
  // CPU coolers: mult on thermal resistance
  P({ id: 'cool_stock', cat: 'cooler', name: 'Stock cooler (included)', price: 0, rel: 0, rth: 1.0, free: true });
  P({ id: 'cool_tower', cat: 'cooler', name: 'Frozen Pro tower air cooler', price: 35, rel: rel(2008, 1), rth: 0.72 });
  P({ id: 'cool_aio', cat: 'cooler', name: 'Corsairy closed-loop water cooler', price: 90, rel: rel(2010, 6), rth: 0.58 });
  // OS
  P({ id: 'os_linux', cat: 'os', name: 'Linus (free OS)', price: 0, rel: 0, hashx: 1.03, crashx: 1.35, note: '+3% hash, less stable' });
  P({ id: 'os_win', cat: 'os', name: 'Winders (OEM license)', price: 110, rel: rel(2008, 1), hashx: 1.0, crashx: 1.0, note: 'Stable' });
  // GPUs (mh from hardware_timeline.csv; MH/s with GPU miner)
  P({ id: 'gpu_5850', cat: 'gpu', name: 'Radion HD 5850', price: 259, rel: rel(2009, 9), mh: 245, w: 155 });
  P({ id: 'gpu_5870', cat: 'gpu', name: 'Radion HD 5870', price: 379, rel: rel(2009, 9), mh: 350, w: 188 });
  P({ id: 'gpu_5970', cat: 'gpu', name: 'Radion HD 5970 (dual)', price: 599, rel: rel(2009, 11), mh: 650, w: 294 });
  P({ id: 'gpu_6990', cat: 'gpu', name: 'Radion HD 6990 (dual)', price: 699, rel: rel(2011, 3), mh: 750, w: 375 });
  P({ id: 'gpu_7970', cat: 'gpu', name: 'Radion HD 7970', price: 549, rel: rel(2012, 1), mh: 650, w: 250 });
  // Standalone miners (from hardware_timeline.csv). th = TH/s. need host PC running the client.
  const MACH = [
    ['fpga_x6500', 'ngzhang X6500 FPGA', 2011, 7, 0.0004, 17.2, 550],
    ['fpga_icarus', 'Lancelot Icarus FPGA', 2012, 2, 0.00038, 19.2, 569],
    ['fpga_modminer', 'BitMine ModMiner Quad', 2012, 1, 0.0008, 40, 1069],
    ['asic_erupter', 'ASICMine Block Erupter USB', 2013, 1, 0.000335, 2.5, 30],
    ['asic_avalan1', 'Avalan Batch 1', 2013, 1, 0.0663, 620, 1299],
    ['asic_bfl', 'Butterfly Works SC Single', 2013, 3, 0.06, 240, 1299],
    ['asic_s1', 'Bitmark Antminer S1', 2013, 11, 0.18, 360, 299],
    ['asic_s3', 'Bitmark Antminer S3', 2014, 7, 0.441, 340, 382],
    ['asic_s5', 'Bitmark Antminer S5', 2014, 12, 1.155, 590, 370],
    ['asic_s7', 'Bitmark Antminer S7', 2015, 9, 4.86, 1210, 1823],
    ['asic_s9', 'Bitmark Antminer S9', 2016, 6, 14, 1375, 2400],
    ['asic_s15', 'Bitmark Antminer S15', 2018, 10, 28, 1596, 1500],
    ['asic_s17p', 'Bitmark Antminer S17 Pro', 2019, 4, 53, 2094, 2200],
    ['asic_s19', 'Bitmark Antminer S19', 2020, 5, 95, 3250, 2500],
    ['asic_s19p', 'Bitmark Antminer S19 Pro', 2020, 6, 110, 3250, 3000],
    ['asic_m30', 'MicroBit M30S++', 2020, 9, 112, 3472, 3500],
    ['asic_s19xp', 'Bitmark Antminer S19 XP', 2022, 2, 140, 3010, 3500],
    ['asic_s21', 'Bitmark Antminer S21', 2023, 12, 200, 3500, 3300],
    ['asic_bitaxe', 'Open-source Bitaxe solo miner', 2024, 1, 1.2, 17, 150],
    ['asic_s21xp', 'Bitmark Antminer S21 XP', 2024, 10, 270, 3645, 4250],
  ];
  MACH.forEach(m => P({ id: m[0], cat: 'miner', name: m[1], price: m[6], rel: rel(m[2], m[3]), th: m[4], w: m[5] }));
  // prices fall with age (from release, or from game start for parts already on sale): per-day rate and floor by category
  const DECAY = { cpu: [0.00045, 0.4], gpu: [0.0007, 0.3], ram: [0.0007, 0.25], hdd: [0.0006, 0.35], psu: [0.0002, 0.65], case: [0.0001, 0.75], cooler: [0.0002, 0.65], mobo: [0.0004, 0.45], miner: [0.0011, 0.12], server: [0.0005, 0.4] };
  function repriceParts() {
    const t = S ? S.t : START_T;
    PARTS.forEach(p => { if (p.p0 === undefined) p.p0 = p.price; const d = DECAY[p.cat]; if (!d || p.free || !p.p0) return; const age = Math.max(0, t - Math.max(p.rel, START_T)) / 1440; p.price = Math.max(1, Math.round(p.p0 * Math.max(d[1], 1 - d[0] * age))); });
  }
  // Rack servers sold only at the downtown computer store (pickup, no shipping)
  P({ id: 'srv_1u', cat: 'server', name: 'RackWorks 1U dual-Xeon server', price: 1899, rel: rel(2009, 1), cpuMH: 34, gpuMH: 0, w: 300, slots: 3, note: 'Two quad-core Xeons, Linux, headless' });
  P({ id: 'srv_2u', cat: 'server', name: 'RackWorks 2U quad-Xeon server', price: 3499, rel: rel(2009, 6), cpuMH: 66, gpuMH: 0, w: 540, slots: 4, note: 'Four quad-core Xeons, redundant PSU' });
  P({ id: 'srv_gpu4', cat: 'server', name: 'RackWorks 4U four-GPU server', price: 4800, rel: rel(2010, 10), cpuMH: 17, gpuMH: 980, w: 1250, slots: 6, note: 'Four 5850-class cards. Needs the GPU miner software.' });
  const PART = {}; PARTS.forEach(p => PART[p.id] = p);
  const HW = {
    tool_drill: { name: 'Cordless drill and bits', price: 89, slots: 1, kind: 'tool', desc: 'Drives the frame screws.' },
    tool_wrench: { name: 'Wrench and socket set', price: 45, slots: 1, kind: 'tool', desc: 'For the frame bolts.' },
    tool_tape: { name: 'Tape measure and level', price: 18, slots: 1, kind: 'tool', desc: 'Square racks only.' },
    mat_frame: { name: 'Steel rack frame kit', price: 85, slots: 4, kind: 'mat', desc: 'Posts and braces for one rack.' },
    mat_boards: { name: 'Shelf boards (set)', price: 30, slots: 2, kind: 'mat', desc: 'Slabs for the rack levels.' },
    mat_bolts: { name: 'Bolts, nuts and zip ties', price: 12, slots: 1, kind: 'mat', desc: 'Hardware for one rack.' },
    mat_strip: { name: 'Surge power strip', price: 18, slots: 1, kind: 'mat', desc: 'Power for the new rack.' },
    ctrl_1: { name: 'RigWatch controller', price: 450, slots: 0, kind: 'ctrl', tier: 1, desc: 'Auto-restarts crashed machines after 10 minutes and shows part wear. Needs 2+ machines.' },
    ctrl_2: { name: 'RigWatch Pro controller', price: 1500, slots: 0, kind: 'ctrl', tier: 2, desc: 'Restarts in 2 minutes, predicts failures, swaps worn parts from your spares and rush-orders replacements.' },
    tool_screwdriver: { name: 'Precision screwdriver set', price: 22, slots: 1, kind: 'tool', desc: 'Workshop level 1. For RAM, drives and coolers.' },
    tool_antistatic: { name: 'Anti-static mat and wrist strap', price: 19, slots: 1, kind: 'tool', desc: 'Workshop level 2. Needed to touch CPUs, GPUs and PSUs.' },
    tool_multimeter: { name: 'Digital multimeter', price: 65, slots: 1, kind: 'tool', desc: 'Workshop level 3. Test power rails and PSUs.' },
    tool_lift: { name: 'Server lift cart', price: 240, slots: 3, kind: 'tool', desc: 'Workshop level 3. Lifts heavy 2U and 4U servers into racks.' },
    tool_crimp: { name: 'Network crimper kit', price: 55, slots: 1, kind: 'tool', desc: 'Workshop level 4. Makes your own network cables.' },
    tool_tester: { name: 'Cable tester', price: 40, slots: 1, kind: 'tool', desc: 'Workshop level 4. Verifies every rack link.' },
    mat_paste: { name: 'Thermal paste tube', price: 9, slots: 1, kind: 'mat', desc: 'Used up when you upgrade the workshop.' },
    mat_rails: { name: 'Rack rail kit', price: 35, slots: 2, kind: 'mat', desc: 'Slide rails for servers.' },
    mat_cable: { name: 'Cat6 cable (25 m)', price: 15, slots: 1, kind: 'mat', desc: 'Network cabling for more racks.' },
  };

  // Upgrades
  const UPGRADES = [
    { id: 'circ20', cat: 'Electrical', name: '20 A / 120 V circuit', cost: 320, desc: 'Thicker wire and 20 A breaker. 1,920 W continuous.', req: 'circ15', rel: 0 },
    { id: 'circ30', cat: 'Electrical', name: '30 A / 240 V circuit (dryer class)', cost: 1100, desc: '5,760 W continuous. Needs the 20 A step first.', req: 'circ20', rel: 0 },
    { id: 'circ50', cat: 'Electrical', name: '50 A / 240 V subpanel', cost: 1800, desc: '9,600 W continuous. Licensed electrician only.', req: 'circ30', rel: 0, pro: 1 },
    { id: 'circ100', cat: 'Electrical', name: '100 A service upgrade', cost: 4200, desc: '19,200 W continuous. Licensed electrician only.', req: 'circ50', rel: 0, pro: 1 },
    { id: 'circ200', cat: 'Electrical', name: '200 A service and subpanels', cost: 9500, desc: '38,400 W continuous. Licensed electrician only.', req: 'circ100', rel: 0, pro: 1 },
    { id: 'circ400', cat: 'Electrical', name: 'Industrial 3-phase service (400 A)', cost: 26000, desc: '96,000 W continuous. Licensed electrician only.', req: 'circ200', rel: 0, pro: 1 },
    { id: 'circ800', cat: 'Electrical', name: 'Utility transformer, 3-phase (240 kW)', cost: 60000, desc: '240,000 W continuous. Utility crew and licensed electrician only.', req: 'circ400', rel: 0, pro: 1 },
    { id: 'circ2000', cat: 'Electrical', name: 'Dedicated substation feed (600 kW)', cost: 160000, desc: '600,000 W continuous. Data-center scale.', req: 'circ800', rel: 0, pro: 1 },
    { id: 'fan_box', cat: 'Cooling', name: 'Box fan in the door', cost: 25, desc: 'Moves air through the garage. +45 W/K heat loss, uses 60 W.', rel: 0 },
    { id: 'fan_duct', cat: 'Cooling', name: 'Exhaust duct fan', cost: 140, desc: 'Ducted exhaust. +150 W/K heat loss, uses 90 W.', req: 'fan_box', rel: 0 },
    { id: 'ac_win', cat: 'Cooling', name: 'Window AC unit (5,000 BTU)', cost: 280, desc: 'Removes up to 1.4 kW of heat above 24 C. Uses up to 450 W.', rel: 0 },
    { id: 'fan_inline', cat: 'Cooling', name: 'Inline exhaust fan (6 inch)', cost: 600, desc: 'Level 3 ventilation: +300 W/K heat loss, uses 160 W.', req: 'fan_duct', rel: 0 },
    { id: 'fan_roof', cat: 'Cooling', name: 'Roof ventilation system', cost: 2500, desc: 'Level 4 ventilation: +700 W/K heat loss, uses 400 W. Cuts the garage heat for a big farm.', req: 'fan_inline', rel: 0 },
    { id: 'ac_win2', cat: 'Cooling', name: 'Window AC (12,000 BTU)', cost: 650, desc: 'AC level 2: removes up to 3.5 kW. Replaces the small unit.', req: 'ac_win', rel: 0 },
    { id: 'ac_split', cat: 'Cooling', name: 'Ductless mini-split (24,000 BTU)', cost: 2400, desc: 'AC level 3: removes up to 7 kW, more efficient.', req: 'ac_win2', rel: 0 },
    { id: 'ac_chill', cat: 'Cooling', name: 'Commercial chiller (60,000 BTU)', cost: 9500, desc: 'AC level 4: removes up to 17.5 kW. Built for racks of machines.', req: 'ac_split', rel: 0 },
    { id: 'ac_crac', cat: 'Cooling', name: 'Industrial CRAC unit', cost: 32000, desc: 'AC level 5: removes up to 50 kW. Data-center grade.', req: 'ac_chill', rel: 0 },
    { id: 'wc_1', cat: 'Cooling', name: 'Water loop: cold plates and dry cooler', cost: 6500, desc: 'Water cooling level 1. Catches 80% of the heat at the chips (up to 12 kW) and carries it outside. Chips run 25% cooler. Needs workshop level 2. Uses a pump plus 4% of the heat moved.', req: 'ac_split', lvl: 2, rel: 0 },
    { id: 'wc_2', cat: 'Cooling', name: 'Chilled water plant (30 kW)', cost: 18000, desc: 'Water cooling level 2. 90% captured, up to 30 kW, chips 40% cooler. Enough for two full racks of GPU machines. Needs workshop level 3.', req: 'wc_1', lvl: 3, rel: 0 },
    { id: 'wc_3', cat: 'Cooling', name: 'Immersion tank (80 kW)', cost: 48000, desc: 'Water cooling level 3. Single-phase oil immersion: 95% captured, up to 80 kW, chips 60% cooler. Needs workshop level 3.', req: 'wc_2', lvl: 3, rel: 0 },
    { id: 'wc_4', cat: 'Cooling', name: 'Two-phase immersion (160 kW)', cost: 125000, desc: 'Water cooling level 4. 97% captured, up to 160 kW, chips 75% cooler. Data-center grade. Needs workshop level 4.', req: 'wc_3', lvl: 4, rel: 0 },
    { id: 'ac_plant', cat: 'Cooling', name: 'Rooftop chiller plant (150 kW)', cost: 85000, desc: 'AC level 6: removes up to 150 kW. For the warehouse.', req: 'ac_crac', lvl: 4, rel: 0 },
    { id: 'ac_dc', cat: 'Cooling', name: 'Data hall CRAH array (400 kW)', cost: 240000, desc: 'AC level 7: removes up to 400 kW. Data-center hall grade.', req: 'ac_plant', lvl: 4, rel: 0 },
    { id: 'wc_5', cat: 'Cooling', name: 'Facility chilled-water loop (500 kW)', cost: 350000, desc: 'Water cooling level 5. 98% captured, up to 500 kW, chips 80% cooler. Built for the data hall.', req: 'wc_4', lvl: 4, rel: 0 },
    { id: 'fan_evap', cat: 'Cooling', name: 'Evaporative cooling wall', cost: 60000, desc: 'Level 7 ventilation: +9,000 W/K heat loss using 4,000 W of fans and pumps. Appears 2012.', req: 'fan_tunnel', lvl: 4, rel: rel(2012, 3) },
    { id: 'ac_hall', cat: 'Cooling', name: 'Hyperscale chilled-water plant (3 MW)', cost: 900000, desc: 'AC level 8: removes up to 3 MW. Appears 2016.', req: 'ac_dc', lvl: 4, rel: rel(2016, 6) },
    { id: 'ac_free', cat: 'Cooling', name: 'Free-cooling economizer plant (8 MW)', cost: 2200000, desc: 'AC level 9: removes up to 8 MW and uses much less power per kW removed. Appears 2021.', req: 'ac_hall', lvl: 4, rel: rel(2021, 1) },
    { id: 'ac_ai', cat: 'Cooling', name: 'AI-optimized chiller plant (20 MW)', cost: 6000000, desc: 'AC level 10: removes up to 20 MW with the best efficiency yet. Appears 2025.', req: 'ac_free', lvl: 4, rel: rel(2025, 3) },
    { id: 'wc_6', cat: 'Cooling', name: 'Hyperscale two-phase loop (2 MW)', cost: 1200000, desc: 'Water cooling level 6. 98.5% captured, up to 2 MW, chips 85% cooler. Appears 2022.', req: 'wc_5', lvl: 4, rel: rel(2022, 1) },
    { id: 'wc_7', cat: 'Cooling', name: 'Direct-to-chip plus heat-reuse loop (10 MW)', cost: 4000000, desc: 'Water cooling level 7. 99% captured, up to 10 MW, chips 90% cooler. Appears 2025.', req: 'wc_6', lvl: 4, rel: rel(2025, 6) },
    { id: 'fan_wall', cat: 'Cooling', name: 'Wall-mounted exhaust bank', cost: 7500, desc: 'Level 5 ventilation: +1,600 W/K heat loss, uses 900 W. For a full annex row. Needs workshop level 3.', req: 'fan_roof', lvl: 3, rel: 0 },
    { id: 'fan_tunnel', cat: 'Cooling', name: 'Tunnel ventilation fans', cost: 26000, desc: 'Level 6 ventilation: +4,000 W/K heat loss, uses 2,200 W. Needs workshop level 4.', req: 'fan_wall', lvl: 4, rel: 0 },
    { id: 'ac_multi', cat: 'Cooling', name: 'Multi-zone split system (36,000 BTU)', cost: 5200, desc: 'AC level 3.5: removes up to 10.5 kW. Fills the gap between the mini-split and the chiller. Needs workshop level 2.', req: 'ac_split', lvl: 2, rel: 0 },
    { id: 'ct_hot', cat: 'Cooling', name: 'Hot-aisle curtains and blanking panels', cost: 1800, desc: 'Airflow containment: chips run 10% cooler for the same room temperature. Needs workshop level 2.', req: 'fan_duct', lvl: 2, rel: 0 },
    { id: 'ct_cold', cat: 'Cooling', name: 'Full cold-aisle containment and raised floor', cost: 14000, desc: 'Airflow containment level 2: chips run 22% cooler in total. Needs workshop level 3.', req: 'ct_hot', lvl: 3, rel: 0 },
    { id: 'sw_opt', cat: 'Software', name: 'Optimized CPU miner', cost: 0, desc: 'SSE2 miner. Doubles CPU hashrate over the stock client. Appears Oct 2009.', rel: OPTSW_IDX * 1440 },
    { id: 'sw_gpu', cat: 'Software', name: 'GPU miner (OpenCL)', cost: 0, desc: 'Unlocks GPUs. A 5850 does 245 MH/s versus a CPU at 17. Appears Sep 2010.', rel: GPUSW_IDX * 1440 },
    { id: 'sw_pool', cat: 'Software', name: 'Pool mining client', cost: 0, desc: 'Join a pool: small steady payouts, 2% fee. First pools appear Dec 2010.', rel: POOL_IDX * 1440 },
  ];
  const UPG = {}; UPGRADES.forEach(u => UPG[u.id] = u);

  const CIRCUITS = { circ15: { name: '15 A / 120 V', cap: 1440, hard: 1800 }, circ20: { name: '20 A / 120 V', cap: 1920, hard: 2400 }, circ30: { name: '30 A / 240 V', cap: 5760, hard: 7200 }, circ50: { name: '50 A / 240 V subpanel', cap: 9600, hard: 12000 }, circ100: { name: '100 A service', cap: 19200, hard: 24000 }, circ200: { name: '200 A service', cap: 38400, hard: 48000 }, circ800: { name: 'Utility transformer, 3-phase', cap: 240000, hard: 300000 }, circ2000: { name: 'Substation feed', cap: 600000, hard: 750000 }, circ400: { name: '400 A 3-phase', cap: 96000, hard: 120000 } };

  // Electricity price $/kWh (US residential averages, approximate)
  const TARIFF = [[2009, 0.115], [2012, 0.118], [2016, 0.125], [2020, 0.133], [2022, 0.15], [2024, 0.168], [2027, 0.18]];
  function tariff(t) { const y = 2009 + t / 1440 / 365.25; for (let i = TARIFF.length - 1; i >= 0; i--) if (y >= TARIFF[i][0]) return TARIFF[i][1]; return TARIFF[0][1]; }

  const NEWS = [
    [2009, 1, 3, 'The Bitcoin genesis block was mined three days ago.'],
    [2009, 1, 12, 'First Bitcoin transaction: Satoshi sends 10 BTC to Hal Finney.'],
    [2009, 10, 5, 'First published exchange rate: 1,309 BTC per US dollar (New Liberty Standard).'],
    [2010, 5, 22, 'Pizza Day: 10,000 BTC buys two pizzas.'],
    [2010, 7, 18, 'An online exchange opens. You can now sell coins.'],
    [2010, 9, 18, 'GPU mining software appears.'],
    [2010, 12, 16, 'The first public mining pool opens.'],
    [2011, 6, 8, 'BTC spikes toward $30, then crashes.'],
    [2012, 11, 28, 'First halving: block reward falls to 25 BTC.'],
    [2013, 11, 29, 'BTC passes $1,000 for the first time.'],
    [2016, 7, 9, 'Second halving: reward 12.5 BTC.'],
    [2017, 12, 17, 'BTC peaks near $20,000.'],
    [2020, 5, 11, 'Third halving: reward 6.25 BTC.'],
    [2024, 4, 20, 'Fourth halving: reward 3.125 BTC.'],
  ].map(n => ({ t: dateToT(n[0], n[1], n[2]), text: n[3] }));

  // ---------- state ----------
  let S = null;
  function newState(seed) {
    seed = seed || (Math.random() * 2 ** 31) | 0;
    return {
      v: 1, seed, rngState: seed, t: START_T, lastDayIdx: rawIdx(START_T), lastMonth: monthKey(START_T),
      cash: 2000, btc: 0, btcLife: 0, blocksFound: 0, spent: 0, powerBill: 0, billAccrued: 0, lastBill: 0,
      inv: {}, boxes: [], circQ: {}, install: null, hoursLeft: 4, rep: 10, job: null, offers: [], offersDay: -1, gigIncome: 0, gigsDone: 0, orders: [], nextOrder: 1, pc: null, devices: [], upg: { circ15: true }, deviceOn: {},
      mode: 'solo', poolBal: 0, poolPaid: 0, poolFee: 0.02, poolShares: 0,
      rig: { status: 'off', temp: 22, oc: 0, uptimeMin: 0, crashes: 0, throttled: false },
      garageT: 18, sw: 'client', fansOn: true, acOn: true,
      breaker: { tripped: false, acc: 0, trips: 0 },
      sync: { need: 0, done: 0 }, clientInstalled: false, clientSynced: false, generate: false,
      events: [], log: [], hist: [], bankrupt: null, ended: false, newsIdx: 0, packagesAtDoor: 0,
      settings: Object.assign({}, DEFAULT_SETTINGS), minerPopups: [],
      weather: { heat: 0, heatUntil: 0 }, lastBlockT: null,
      ctrl: 0, ctrlLog: [], ctrlRestarts: 0, shop: { lvl: 0 }, pack: { items: {}, cap: 12 }, hw: { tools: {}, mats: {} }, wagon: false, racks: 1, extras: [], nextExtra: 1,
    };
  }
  function monthKey(t) { const d = dateOf(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
  let rng = null;
  function setState(s) { S = s; S.settings = Object.assign({}, DEFAULT_SETTINGS, S.settings || {}); if (!S.settings.tune2) { S.settings.tune2 = true; S.settings.crashMult = DEFAULT_SETTINGS.crashMult; S.settings.wearMult = 1; } if (!S.shop) S.shop = { lvl: 0 }; rng = mulberry32(S.rngState); S._rng = rng; applyGpuEarly(); repriceParts(); sanitizeState(); fixRacks(); }
  function sanitizeState() {
    if (S && S.ctrl > 0) { const rf = S.ctrl >= 2 ? 1950 : 450; S.cash += rf; S.ctrl = 0; log('RigWatch controllers were retired. Refunded $' + rf + '. Rack master nodes and the assistant now handle restarts and part swaps.', 'info'); }   // never let a malformed saved machine stop the game from loading
    try {
      if (S.extras) S.extras = S.extras.filter(e => { if (e.kind === 'pc') { if (e.parts && e.parts.parts && !e.parts.cpu) e.parts = e.parts.parts; return !!(e.parts && PART[e.parts.cpu] && PART[e.parts.psu] && PART[e.parts.os]); } return !!PART[e.sid]; });
      if (S.devices) S.devices = S.devices.filter(d => PART[d.id]);
      if (S.pc && S.pc.parts && S.pc.parts.parts && !S.pc.parts.cpu) S.pc.parts = S.pc.parts.parts;
    } catch (e) { }
  }
  const REL0 = {};
  function applyGpuEarly() {
    const on = !S || !S.settings || S.settings.gpuFromStart !== false;
    PARTS.forEach(p => { if (p.cat === 'gpu' || p.id === 'srv_gpu4') { if (REL0[p.id] === undefined) REL0[p.id] = p.rel; p.rel = on && REL0[p.id] < rel(2012, 6) ? 0 : REL0[p.id]; } });
    const u = UPGRADES.find(x => x.id === 'sw_gpu'); if (u) { if (REL0.sw_gpu === undefined) REL0.sw_gpu = u.rel; u.rel = on ? 0 : REL0.sw_gpu; }
  }
  function setGpuEarly(b) { S.settings.gpuFromStart = !!b; applyGpuEarly(); }
  function R() { const v = rng(); return v; }

  function log(msg, kind) { S.log.push({ t: S.t, msg, kind: kind || 'info' }); if (S.log.length > 300) S.log.shift(); }
  function evt(type, data) { S.events.push(Object.assign({ type, t: S.t }, data)); }

  // ---------- price (daily real closes + synthesized intraday bridge) ----------
  let bridgeCache = { idx: -1, pts: null, seed: -1 };
  function intradayPoints(i) {
    if (bridgeCache.idx === i && bridgeCache.seed === S.seed) return bridgeCache.pts;
    const c1 = DATA.close[Math.min(i, LAST_IDX)], c0 = i > 0 ? DATA.close[i - 1] : 0;
    const pts = new Array(25);
    if (!(c1 > 0) || !(c0 > 0)) { for (let h = 0; h <= 24; h++) pts[h] = c1 > 0 ? c1 : 0; }
    else {
      const r = mulberry32(hash32(S.seed, i)); const sd = S.settings.priceVol / Math.sqrt(24);
      const w = [0]; for (let h = 1; h <= 24; h++) w.push(w[h - 1] + gauss(r) * sd);
      const l0 = Math.log(c0), l1 = Math.log(c1);
      for (let h = 0; h <= 24; h++) pts[h] = Math.exp(l0 + (l1 - l0) * h / 24 + (w[h] - w[24] * h / 24));
    }
    bridgeCache = { idx: i, pts, seed: S.seed }; return pts;
  }
  function priceAt(t) {
    const ri = rawIdx(t); const i = Math.min(ri, LAST_IDX);
    if (ri > LAST_IDX) return DATA.close[LAST_IDX];
    const pts = intradayPoints(i); const hh = (t - ri * 1440) / 60; const h0 = Math.min(23, Math.floor(hh));
    return pts[h0] + (pts[h0 + 1] - pts[h0]) * (hh - h0);
  }
  // candles: real daily closes, synthesized intraday shape; never shows the future
  const ohlcCache = new Map();
  function dayOHLC(i) {
    const k = S.seed + ':' + i; let r = ohlcCache.get(k); if (r) return r;
    const pts = intradayPoints(i); let hi = -1, lo = 1e18; for (const p of pts) { if (p > hi) hi = p; if (p < lo) lo = p; }
    r = { o: pts[0], h: hi, l: lo, c: pts[24] }; if (ohlcCache.size > 3000) ohlcCache.clear(); ohlcCache.set(k, r); return r;
  }
  function priceCandles(tf, n) {
    const ri = Math.min(rawIdx(S.t), LAST_IDX), out = [];
    if (tf === 'H') {
      const hh = Math.floor((S.t - ri * 1440) / 60); let day = ri, h = hh;
      for (let k = 0; k < n && day >= 0; k++) {
        const pts = intradayPoints(day); const o = pts[h], c = (day === ri && h === hh) ? priceAt(S.t) : pts[h + 1];
        if (!(o > 0) || !(c > 0)) break; const w = mulberry32(hash32(S.seed, day * 24 + h)); const hi = Math.max(o, c) * (1 + w() * 0.0012), lo = Math.min(o, c) * (1 - w() * 0.0012);
        out.unshift({ t: day * 1440 + h * 60, o, h: hi, l: lo, c }); h--; if (h < 0) { h = 23; day--; }
      }
      return out;
    }
    const step = tf === 'W' ? 7 : tf === 'M' ? 30 : 1; const cur = priceAt(S.t);
    for (let k = 0; k < n; k++) {
      const end = ri - k * step, start = end - step + 1; if (end < 0) break;
      let o = 0, h = 0, l = 1e18, c = 0, any = false;
      for (let d = Math.max(0, start); d <= end; d++) { const x = dayOHLC(d); if (!(x.c > 0)) continue; if (!any) { o = x.o > 0 ? x.o : x.c; any = true; } h = Math.max(h, x.h); l = Math.min(l, x.l); c = x.c; }
      if (!any) break; if (k === 0) { c = cur; h = Math.max(h, cur); l = Math.min(l, cur); }
      out.unshift({ t: Math.max(0, start) * 1440, o, h, l, c });
    }
    return out;
  }
  function exchangeOpen(t) { return rawIdx(t) >= EXCHANGE_IDX && priceAt(t) > 0; }

  // ---------- network ----------
  function subsidy(t) { const d = rawIdx(t); const dd = DAY0 + d; const ms = dd * 86400000; return ms >= Date.UTC(2024, 3, 20) ? 3.125 : ms >= Date.UTC(2020, 4, 11) ? 6.25 : ms >= Date.UTC(2016, 6, 9) ? 12.5 : ms >= Date.UTC(2012, 10, 28) ? 25 : 50; }
  function netTH(t) { const i = idxOf(t); return Math.max(DATA.hash[i], S.settings.netFloorMH * 1e-6); }
  function netMH(t) { return netTH(t) * 1e6; }
  function feesPerBlock(t) { return DATA.fees[idxOf(t)] / 144; }
  function blockReward(t) { return subsidy(t) + feesPerBlock(t); }
  function difficulty(t) { return netTH(t) * 1e12 * 600 / 4294967296; }

  // ---------- availability ----------
  const availParts = t => PARTS.filter(p => p.rel <= t);
  function hasUpg(id) { return !!S.upg[id]; }
  function circuitId() { for (const id of ['circ2000', 'circ800', 'circ400', 'circ200', 'circ100', 'circ50', 'circ30', 'circ20']) if (hasUpg(id)) return id; return 'circ15'; }
  function circuit() { const id = circuitId(); const b = CIRCUITS[id]; const q = S.circQ && S.circQ[id]; const m = q ? q.capMult : 1; return { id, name: b.name, cap: b.cap * m, hard: b.hard * m, q: q || null }; }
  function swState() {
    return { opt: hasUpg('sw_opt'), gpu: hasUpg('sw_gpu'), pool: hasUpg('sw_pool') };
  }

  // ---------- PC validation / build ----------
  const nbrK = sel => { const c = sel && sel.case && PART[sel.case]; return c && c.nbr != null ? c.nbr : 0.25; };
  const nCpu = sel => { const m = sel && sel.mobo && PART[sel.mobo]; return (m && m.sockets) || 1; };
  const scParts = sel => ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'cooler'].filter(k => sel[k] && PART[sel[k]] && PART[sel[k]].sc);
  function checkBuild(sel) {
    // sel: {cpu, mobo, ram, hdd, psu, case, cooler, os, gpus:[...]} of part ids
    const errs = [], warn = [];
    const g = k => sel[k] ? PART[sel[k]] : null;
    for (const k of ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'os']) if (!g(k)) errs.push('Missing: ' + k);
    const cpu = g('cpu'), mb = g('mobo'), ram = g('ram'), psu = g('psu'), cs = g('case');
    if (cpu && mb && cpu.socket !== mb.socket) errs.push('CPU socket ' + cpu.socket + ' does not fit board socket ' + mb.socket);
    if (ram && mb && ram.type !== mb.ram) errs.push('Board takes ' + mb.ram + ', RAM is ' + ram.type);
    const gpus = (sel.gpus || []).filter(Boolean);
    if (mb && gpus.length > mb.pcie) errs.push('Board only has ' + mb.pcie + ' PCIe slots');
    if (cs && gpus.length > cs.gpuMax) errs.push('Case only fits ' + cs.gpuMax + ' GPUs');
    const dc = dcWatts(sel, 1, 1);
    if (psu) {
      if (dc.peak > psu.watts) errs.push('PSU too small: ' + Math.round(dc.peak) + ' W peak load vs ' + psu.watts + ' W');
      else if (dc.peak > psu.watts * 0.8) warn.push('PSU above 80% load: hotter and less stable');
    }
    return { ok: errs.length === 0, errs, warn, dc };
  }
  function dcWatts(sel, util, ocf) {
    const g = k => sel[k] ? PART[sel[k]] : null;
    const cpu = g('cpu'), mb = g('mobo'), ram = g('ram'), hdd = g('hdd');
    let base = (mb ? mb.base : 0) + (ram ? ram.w : 0) + (hdd ? hdd.w : 0) + 8;
    const cpuW = cpu ? cpu.tdp * nCpu(sel) * util * Math.pow(ocf, 2.4) : 0;
    let gpuW = 0; (sel.gpus || []).forEach(id => { if (id) gpuW += PART[id].w * util * Math.pow(ocf, 2.2); });
    return { base, cpuW, gpuW, dc: base + cpuW + gpuW, peak: base + (cpu ? cpu.tdp * nCpu(sel) * 1.15 : 0) + (sel.gpus || []).reduce((a, id) => a + (id ? PART[id].w * 1.1 : 0), 0) };
  }

  // ---------- rig calc ----------
  function hasMarketMining() { return true; }
  function rigStats() {
    const R0 = { clientUp: false, units: [], hashMH: 0, hashTH: 0, wall: 0, wallG: 0, heatW: 0, cpuMH: 0, gpuMH: 0, devTH: 0, devW: 0, cpuW: 0, gpuW: 0, eff: 0.8, sel: null, peak: 0 };
    const pc = S.pc; if (!pc || !pc.booted) return R0;
    const sel = pc.parts; const g = k => PART[sel[k]];
    const sw = swState(); const oc = S.rig.oc; const ocf = 1 + oc;
    const thr = TF();
    const osx = g('os').hashx;
    const run = S.rig.status === 'running' && S.clientInstalled && S.clientSynced;
    // client failover: if the main PC is down, a running extra PC hosts the client so the fleet keeps mining
    const clientUp = S.clientInstalled && S.clientSynced && (run || (S.generate && S.extras.some(e => e.on && e.status === 'running')));
    const cpuSw = sw.opt ? 1.0 : 0.5;
    let cpuMH = g('cpu').mh * nCpu(sel) * cpuSw * ocf * osx * thr;
    let gpuMH = 0; (sel.gpus || []).forEach(id => { gpuMH += PART[id].mh * ocf * osx * thr; });
    if (!sw.gpu) gpuMH = 0;
    const util = run ? TF() : 0.05;
    const dc = dcWatts(sel, util, run ? ocf : 1);
    const eff = g('psu').eff;
    let devTH = 0, devW = 0, dcW = 0, rcRem = 0, rcFan = 0; const rcA = {};
    if (clientUp) for (const d of S.devices) if (d.on) { const p = PART[d.id]; devTH += p.th * (S.rig.throttled ? 0.8 : 1) * (d.rack >= 12 && S.dc && S.dc.thr != null ? S.dc.thr : 1); devW += p.w; if (d.rack >= 12) dcW += p.w; }
    // extra computers (share the client, mine in tandem). Every machine is also reported as a unit for the console.
    let exMH = 0, exW = 0; const units = [];
    const hm = S.pc ? hInfo(unitList()[0]) : {}; units.push({ health: hm.health, comps: hm.comps, fail: hm.fail, key: 'main', kind: 'main', name: 'Main rig', sub: g('cpu').name, status: S.rig.status === 'running' ? (run ? 'running' : 'syncing') : S.rig.status, on: true, mh: run ? cpuMH + gpuMH : 0, th: run ? (cpuMH + gpuMH) * 1e-6 : 0, w: dc.dc / eff });
    S.extras.forEach((e, i) => {
      let umh = 0, uw = 0;
      if (e.on) {
        if (e.kind === 'pc') { const sp = e.parts, ep = PART[sp.psu], ru = e.status === 'running' && clientUp; const xo = 1 + (e.rack >= 0 ? rackOC(e.rack) : 0); uw = dcWatts(sp, ru ? 1 : 0.05, xo).dc / ep.eff; if (ru) { umh = PART[sp.cpu].mh * nCpu(sp) * cpuSw * PART[sp.os].hashx * thr * xo; if (sw.gpu) (sp.gpus || []).forEach(id => { umh += PART[id].mh * PART[sp.os].hashx * thr * xo; }); } }
        else { const p = PART[e.sid], ru = e.status === 'running' && clientUp, qq = qOf(e); uw = (ru ? p.w : p.w * 0.12) / 0.88 * qq; if (ru) umh = (p.cpuMH * cpuSw + (sw.gpu ? p.gpuMH : 0)) * thr * qq; }
      }
      if (e.rack >= 12) { umh *= (S.dc && S.dc.thr != null ? S.dc.thr : 1); dcW += uw; } else if (e.rack >= 0 && uw > 0) rcA[e.rack] = (rcA[e.rack] || 0) + uw;
      exMH += umh; exW += uw;
      const hx = hInfo({ o: e, st: e, kind: e.kind, parts: e.parts, sid: e.sid, main: false }); units.push({ health: hx.health, comps: hx.comps, fail: hx.fail, key: 'x' + e.id, rack: e.rack, kind: e.kind, idx: i, name: e.kind === 'srv' ? PART[e.sid].name + (qOf(e) > 1 ? ' x' + qOf(e) : '') : 'Custom PC #' + e.id, sub: e.kind === 'srv' ? PART[e.sid].note : PART[e.parts.cpu].name, status: !e.on ? 'off' : e.status === 'crashed' ? 'crashed' : e.status === 'failed' ? 'failed' : run ? 'running' : 'idle', on: e.on, mh: umh, th: umh * 1e-6, w: uw });
    });
    S.devices.forEach((d, i) => { const p = PART[d.id], ru = d.on && clientUp; const th = ru ? p.th * (S.rig.throttled ? 0.8 : 1) : 0; units.push({ key: 'd' + i, rack: d.rack, kind: 'dev', idx: i, name: p.name, sub: 'bench miner', status: !d.on ? 'off' : ru ? 'running' : 'idle', on: d.on, mh: th * 1e6, th, w: d.on ? p.w : 0 }); });
    devW += exW;
    let devGW = 0; S.devices.forEach(d => { if (d.on && d.rack >= 0 && d.rack < 12 && PART[d.id]) { rcA[d.rack] = (rcA[d.rack] || 0) + PART[d.id].w; devGW += PART[d.id].w * (1 - rackCoolFrac(d.rack)); } });
    for (const r in rcA) { const f = rackCoolFrac(+r); if (f > 0) { rcRem += rcA[r] * f; rcFan += RACK_COOL[rackCoolLvl(+r)].w * rcScale(+r); } }
    if (S.rackC) for (let r = 0; r < S.racks; r++) if (r >= 12 && rackCoolLvl(r)) rcFan += RACK_COOL[rackCoolLvl(r)].w * rcScale(r);
    // fans/ac
    let extra = 0;
    extra += fanW();
    const acW = S.acStat ? S.acStat.w : 0;
    const nl = 1 - NET_LOSS[ftier('net')] * (1 - .5 * masterShare());
    const wall = (dc.dc / eff + devW + extra + rcFan + acW + (S.wcStat ? S.wcStat.w : 0)) * (1 + PDU_OVER[ftier('pdu')]) * (1 + (ftier('ups') ? .02 : 0));
    let dcFan = 0; if (S.rackC) for (let r = 12; r < S.racks; r++) if (rackCoolLvl(r)) dcFan += RACK_COOL[rackCoolLvl(r)].w * rcScale(r);
    const wallG = Math.max(0, wall - (dcW + dcFan) * (1 + PDU_OVER[ftier('pdu')]) * (1 + (ftier('ups') ? .02 : 0)));  // the data center has its own electrical service, so only garage load counts on the garage breaker
    const hashMH = ((run ? cpuMH + gpuMH : 0) + (clientUp ? exMH : 0)) * nl;
    return { wallG, clientUp, units, hashMH, exMH, exW, hashTH: (hashMH * 1e-6) + (clientUp ? devTH * nl : 0), wall, heatW: Math.max(0, dc.dc / eff + devW - dcW - rcRem), rcRem, rcFan, devGW, dcHeatW: dcW, cpuMH, gpuMH, devTH, devW, cpuW: dc.cpuW, gpuW: dc.gpuW, eff, sel, extra, acW, dcbase: dc.base };
  }
  function lambdaPerMin(hTH, t) {
    // expected blocks per game minute for solo miner with hashrate hTH (TH/s)
    const n = netTH(t); return 144 / 1440 * (hTH / (n + hTH));
  }
  function stats() {
    const rs = rigStats(); const t = S.t; const lam = lambdaPerMin(rs.hashTH, t);
    const rw = blockReward(t); const p = priceAt(t);
    return Object.assign(rs, { lam, rw, price: p, netTH: netTH(t), share: rs.hashTH / (netTH(t) + rs.hashTH), diff: difficulty(t), minToBlock: lam > 0 ? 1 / lam : Infinity, median: lam > 0 ? Math.LN2 / lam : Infinity, btcPerDay: lam * 1440 * rw * (S.mode === 'pool' ? (1 - S.poolFee) : 1), usdPerDay: lam * 1440 * rw * p, costPerDay: rs.wall / 1000 * 24 * tariff(t) * S.settings.elecMult, tariff: tariff(t) * S.settings.elecMult, circ: circuit() });
  }

  // ---------- weather / thermal ----------
  const FAN_T = [['fan_box', 45, 60], ['fan_duct', 150, 90], ['fan_inline', 300, 160], ['fan_roof', 700, 400], ['fan_wall', 1600, 900], ['fan_tunnel', 4000, 2200], ['fan_evap', 9000, 4000]];
  const AC_T = [['ac_ai', 20000000, 90000, .08], ['ac_free', 8000000, 50000, .1], ['ac_hall', 3000000, 22000, .12], ['ac_dc', 400000, 6000, .14], ['ac_plant', 150000, 2500, .15], ['ac_crac', 50000, 900, .14], ['ac_chill', 17500, 400, .17], ['ac_multi', 10500, 260, .18], ['ac_split', 7000, 180, .2], ['ac_win2', 3500, 120, .25], ['ac_win', 1400, 90, .257]];
  function fanK() { let k = 0; if (S.fansOn) FAN_T.forEach(f => { if (hasUpg(f[0])) k += f[1]; }); return k; }
  function fanW() { let w = 0; if (S.fansOn) FAN_T.forEach(f => { if (hasUpg(f[0])) w += f[2]; }); return w; }
  const WC_T = [['wc_7', 10000000, 60000, .99, .1], ['wc_6', 2000000, 20000, .985, .15], ['wc_5', 500000, 9000, .98, .2], ['wc_4', 160000, 3000, .97, .25], ['wc_3', 80000, 1500, .95, .4], ['wc_2', 30000, 700, .9, .6], ['wc_1', 12000, 300, .8, .75]];
  function wcTier() { for (const t of WC_T) if (hasUpg(t[0])) return { id: t[0], cap: t[1], base: t[2], frac: t[3], rise: t[4] }; return null; }
  const wcRise = () => { const w = wcTier(); return (w ? w.rise : 1) * (hasUpg('ct_cold') ? .78 : hasUpg('ct_hot') ? .9 : 1); };
  function acTier() { for (const t of AC_T) if (hasUpg(t[0])) return { id: t[0], cap: t[1], base: t[2], slope: t[3] }; return null; }
  function ambientAt(t) {
    const d = rawIdx(t); const yday = (d + 2) % 365.25; // day of year from Jan 3
    const season = -Math.cos((yday / 365.25) * 6.2831853); // coldest early Jan
    const dayT = -Math.cos(((t % 1440) / 1440 - 0.1) * 6.2831853);
    const w = mulberry32(hash32(S.seed ^ 0x77, d)); const noise = (w() - 0.5) * 5;
    return 14 + 10 * (season * 0.5 + 0.5) * 1.2 + 4 * dayT + noise + (t < S.weather.heatUntil ? S.weather.heat : 0);
  }
  function kLoss() {
    let k = 80; k += fanK(); k += annexKW(); return k;
  }

  // ---------- main step ----------
  function poisson(lam) {
    if (lam <= 0) return 0;
    if (lam > 30) { return Math.max(0, Math.round(lam + Math.sqrt(lam) * gauss(R))); }
    const L = Math.exp(-lam); let k = 0, p = 1; do { k++; p *= R(); } while (p > L); return k - 1;
  }

  // ---------- part wear, failures and the rig controller ----------
  const WEAR_LIFE = { psu: 72000, fan: 38400, hdd: 57600, gpu: 62400 }; // hours of running at normal temperature
  const COMP_NAME = { psu: 'Power supply', fan: 'Cooling fan', hdd: 'Hard drive', gpu: 'GPU' };
  const COMP_ORDER = ['psu', 'fan', 'hdd', 'gpu'];
  const SRV_PRICE = { psu: 220, fan: 45, hdd: 110, gpu: 600 };
  function compsFor(o) { const c = ['psu', 'fan', 'hdd']; if (o.kind === 'srv' ? PART[o.sid].gpuMH > 0 : ((o.parts && o.parts.gpus) || []).length) c.push('gpu'); return c; }
  function kFor(salt) { return 0.7 + hash32(S.seed || 1, salt | 0) / 4294967296 * 0.7; }
  function led() { if (!S.led) S.led = { minedUsd: 0, soldUsd: 0, boughtUsd: 0, wages: 0, kwh: 0, peakW: 0 }; return S.led; }
  function netWorthOf() { const p = Math.max(0, priceAt(S.t)); const stB = stakeBtc(); let stash = 0; for (const k in S.inv) if (PART[k]) stash += S.inv[k] * PART[k].price * .5; return { cash: S.cash, btcUsd: S.btc * p, stakeUsd: stB * p, stash, total: S.cash + (S.btc + stB) * p + stash }; }
  // make an extra PC the main rig: the machine you pick takes over the client, overclock dial and console; the old main becomes an extra
  function swapMain(i) {
    const e = S.extras[i]; if (!e) return { ok: false, err: 'No such machine' }; if (e.kind !== 'pc') return { ok: false, err: 'Sealed rack servers cannot be the main rig' }; if (!S.pc) return { ok: false, err: 'No main rig' };
    if (e.status === 'failed') return { ok: false, err: 'Replace its failed part first' };
    const old = S.pc; S.pc = { parts: e.parts, booted: true, builtAt: old.builtAt, wear: e.wear }; e.parts = old.parts; e.wear = old.wear; e.status = 'running';
    S.rig.temp = Math.min(S.rig.temp, S.garageT + 10); log('Extra PC #' + e.id + ' is now the main rig. The old main is extra #' + e.id + '.', 'ok'); return { ok: true };
  }
  function unitList() {
    const l = []; if (S.pc) l.push({ key: 'main', o: S.pc, st: S.rig, kind: 'pc', parts: S.pc.parts, main: true, name: 'Main rig' });
    S.extras.forEach(e => l.push({ key: 'x' + e.id, o: e, st: e, kind: e.kind, parts: e.parts, sid: e.sid, main: false, name: e.kind === 'srv' ? PART[e.sid].name : 'Custom PC #' + e.id }));
    return l;
  }
  function wearOf(u) {
    const o = u.o; if (!o.wear) o.wear = {}; const n = u.main ? 1 : (u.o.id || 1);
    compsFor(u).forEach((c, i) => { if (!o.wear[c]) o.wear[c] = { w: 0, k: kFor(n * 17 + i), r: 0 }; });
    return o.wear;
  }
  function wearMultOf(W) { let m = 1; for (const c in W) m += Math.max(0, W[c].w - 0.6) * 2.5; return m; }
  function hInfo(u) {
    const W = wearOf(u); const comps = COMP_ORDER.filter(c => W[c]).map(c => ({ c, name: COMP_NAME[c], w: Math.min(1, W[c].w), eta: W[c].r > 0 ? (1 - W[c].w) / W[c].r : null }));
    const worst = comps.reduce((a, b) => (b.w > a.w ? b : a), comps[0]);
    return { health: 1 - worst.w, worst: worst.c, comps, fail: u.st.fail || null, wearMult: wearMultOf(W) };
  }
  function partIdFor(u, c) { if (u.kind === 'srv') return null; const p = u.parts; return c === 'psu' ? p.psu : c === 'fan' ? (p.cooler || 'cool_stock') : c === 'hdd' ? p.hdd : (p.gpus || [])[0]; }
  function replaceCost(u, c, rush) {
    const id = partIdFor(u, c), qq = u.kind === 'srv' && u.o ? (u.o.q || 1) : 1; if (qq > 1) return { cost: Math.round(SRV_PRICE[c] * qq * .6 * (rush || 1)), spare: false, id }; if (id && id !== 'cool_stock' && invCount(id) > 0) return { cost: 0, spare: true, id };
    const base = u.kind === 'srv' ? SRV_PRICE[c] : Math.max(15, Math.round(PART[id].price * 1.08));
    return { cost: Math.round(base * (rush || 1)), spare: false, id };
  }
  function replaceComp(key, c, opt) {
    opt = opt || {}; const u = unitList().find(x => x.key === key); if (!u) return { ok: false, err: 'No such machine' };
    const W = wearOf(u); if (!W[c]) return { ok: false, err: 'No such part' };
    const rc = replaceCost(u, c, opt.rush); if (opt.spareOnly && !rc.spare) return { ok: false, err: 'No spare in stash' };
    if (rc.cost > S.cash + 1e-9) return { ok: false, err: 'Not enough cash ($' + rc.cost + ')' };
    if (rc.spare) S.inv[rc.id]--; else { S.cash -= rc.cost; S.spent += rc.cost; }
    W[c] = { w: 0, k: kFor((S.t | 0) + c.length * 31 + (u.main ? 1 : u.o.id)), r: 0 };
    if (u.st.alerts) delete u.st.alerts[c];
    if (u.st.fail === c) { delete u.st.fail; if (u.main) S.rig.status = S.clientInstalled && S.clientSynced && S.generate ? 'running' : 'idle'; else u.st.status = 'running'; }
    log('Replaced ' + COMP_NAME[c].toLowerCase() + ' in ' + u.name + (rc.spare ? ' (from your spares).' : ' for $' + rc.cost + '.'), 'ok');
    return { ok: true, cost: rc.cost, spare: rc.spare };
  }
  function replaceWorn(th) { let n = 0, cost = 0, skipped = 0; for (const u of unitList()) { const W = wearOf(u); for (const c in W) if (W[c].w >= th) { const r = replaceComp(u.key, c); if (r.ok) { n++; cost += r.cost || 0; } else skipped++; } } return { n, cost, skipped }; }
  function wornPlan(th) { let n = 0, cost = 0, spare = 0; for (const u of unitList()) { const W = wearOf(u); for (const c in W) if (W[c].w >= th) { n++; const rc = replaceCost(u, c); cost += rc.cost; if (rc.spare) spare++; } } return { n, cost, spare }; }
  // PCs (not the main rig) that carry outdated parts, with the best current prebuilt that would replace each
  function outdatedRigs() {
    const out = [], pbs = prebuiltList().filter(x => x.avail).sort((a, b) => b.mh - a.mh);
    S.extras.forEach((e, i) => {
      if (e.kind !== 'pc' || !e.parts) return; const sp = e.parts; const ids = ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'cooler'].map(k => sp[k]).concat(sp.gpus || []);
      if (!ids.some(id => id && isOutdated(id))) return; const cur = evalSel(sp); let credit = 0; ids.forEach(id => { if (id && id !== 'cool_stock') credit += recycleValue(id); });
      const ng = (sp.gpus || []).length, pick = pbs.filter(x => x.mh > cur.mh * 1.3 && x.t.sel.gpus.length >= Math.min(ng, 4)).sort((a, b) => a.price - b.price)[0];
      if (!pick) return; out.push({ i, id: e.id, rack: e.rack, name: 'PC #' + e.id, mh: cur.mh, to: pick.t.id, toName: pick.t.name, toMh: pick.mh, price: pick.price, credit, net: Math.max(0, pick.price - credit) });
    });
    return out;
  }
  function replaceOutdatedRigs() {
    let n = 0, spent = 0, skipped = 0; const list = outdatedRigs().sort((a, b) => b.i - a.i);
    for (const r of list) {
      const e = S.extras[r.i]; if (!e || e.id !== r.id) continue; if (S.cash < r.net) { skipped++; continue; }
      const sp = e.parts, ids = ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'cooler'].map(k => sp[k]).concat(sp.gpus || []), keepBuy = S.buyRack, rk = e.rack;
      removeExtra(r.i); ids.forEach(id => { if (id && id !== 'cool_stock') { const q = S.inv[id] || 0; if (q > 0) recycle(id, 1); } });
      setBuyRack(rk); const b = buyPrebuilt(r.to); setBuyRack(keepBuy);
      if (b.ok) { n++; spent += b.price; } else skipped++;
    }
    if (n) log('Replaced ' + n + ' outdated rig' + (n > 1 ? 's' : '') + ' with current builds ($' + Math.round(spent).toLocaleString() + ' before recycling).', 'ok'); return { ok: n > 0, n, skipped, spent };
  }
  function failUnit(u, c) {
    u.st.fail = c; if (u.main) { S.rig.status = 'failed'; S.rig.crashes++; } else { u.st.status = 'failed'; u.st.crashes = (u.st.crashes || 0) + 1; }
    log('HARDWARE FAILURE: ' + COMP_NAME[c].toLowerCase() + ' died in ' + u.name + '. Replace it.', 'bad'); evt('crash', { why: COMP_NAME[c] + ' failed' });
  }
  function ctrlLog(msg, lvl) { if (!S.ctrlLog) S.ctrlLog = []; S.ctrlLog.unshift({ t: S.t, msg, lvl: lvl || 'info' }); if (S.ctrlLog.length > 30) S.ctrlLog.length = 30; }
  function TF() { return S.rig.thrF == null ? (S.rig.throttled ? .7 : 1) : S.rig.thrF; }   // thermal throttle factor: the main rig slows itself down in steps until it holds about 90 C
  function healthStep(dt, T, rs) {
    const hrs = dt / 60, mainRun = !!(rs && rs.clientUp) || S.rig.status === 'running';
    for (const u of unitList()) {
      const W = wearOf(u);
      const running = u.main ? (S.pc.booted && S.rig.status === 'running') : (u.st.on && u.st.status === 'running' && mainRun);
      if (running) {
        const psuLoad = u.main && rs.sel ? (rs.cpuW + rs.gpuW + rs.dcbase) / PART[u.parts.psu].watts : 0.6;
        for (const c in W) {
          const heat = 1 + Math.max(0, T - 55) / 18, load = c === 'psu' ? 1 + Math.max(0, psuLoad - 0.65) * 3 : c === 'gpu' && u.main ? 1 + S.rig.oc * 2 : 1;
          W[c].r = heat * load * S.settings.wearMult / (WEAR_LIFE[c] * W[c].k); W[c].w += W[c].r * hrs;
          if (W[c].w >= 1 && !u.st.fail) { W[c].w = 1; failUnit(u, c); break; }
        }
      }
    }
    mainWatchdog();   // RigWatch controllers were removed (rack master nodes and the assistant cover restarts and swaps)
  }
  // free built-in watchdog for the main rig: reboots it after a delay, a few times a day, until RigWatch is bought
  // overclock governor: backs the main rig's overclock off by 2 points whenever it runs hot, sits near its PSU limit, or crashed twice in a day
  function ocGovernor(T) {
    if (S.settings.ocGovernor === false || !S.pc || S.rig.oc <= 0 || S.rig.status !== 'running') return; const r = S.rig; if (r.govAt != null && S.t - r.govAt < 180) return;
    const rs = rigStats(), pl = (rs.cpuW + rs.gpuW + rs.dcbase) / PART[S.pc.parts.psu].watts, rec = (S.crashLog || []).filter(x => S.t - x.t < 1440).length;
    const why = T > 82 ? 'chip at ' + Math.round(T) + ' C' : pl > .88 ? 'power supply at ' + Math.round(pl * 100) + '% load' : rec >= 2 ? rec + ' crashes in a day' : '';
    if (why) { r.govAt = S.t; r.oc = Math.max(0, r.oc - .02); log('Governor lowered the main overclock to +' + Math.round(r.oc * 100) + '% (' + why + ').', 'info'); }
  }
  function mainWatchdog() {
    if (S.settings.mainWatchdog === false || !S.pc) return; const st = S.rig;
    if (st.status !== 'crashed' || S.breaker.tripped) { st.wdSeen = null; return; }
    if (st.wdSeen == null) st.wdSeen = S.t; st.wdR = (st.wdR || []).filter(x => S.t - x < 1440);
    if (st.wdR.length >= 4) { if (!st.wdHeld) { st.wdHeld = true; log('Watchdog gave up: the main rig crashed 4 times in a day. Check the overclock and temperature, then reboot it.', 'bad'); } return; }
    if (S.t - st.wdSeen >= 20) { reboot(); st.wdR.push(S.t); st.wdSeen = null; st.wdHeld = false; log('Watchdog rebooted the main rig.', 'info'); }
  }
  function downReport() {
    const L = (S.crashLog || []).filter(x => S.t - x.t < 7 * 1440), cat = { oc: 0, heat: 0, psu: 0, wear: 0, random: 0 };
    L.forEach(x => { const w = x.why; if (/overclock/.test(w)) cat.oc++; else if (/hot|overheat/.test(w)) cat.heat++; else if (/power supply/.test(w)) cat.psu++; else if (/worn/.test(w)) cat.wear++; else cat.random++; });
    const n = L.length, top = Object.keys(cat).sort((a, b) => cat[b] - cat[a])[0];
    const tip = !n ? '' : { oc: 'Lower the overclock a few points (Auto tune picks a safe one).', heat: 'Add cooling: a stronger fan or AC, or a better CPU/GPU cooler.', psu: 'The power supply is near its limit: fit a bigger one.', wear: 'A worn part is causing crashes: swap it (Main rig upgrade list or Miner Console).', random: 'Mostly random: a lower overclock and a fresher OS image reduce it.' }[top];
    return { n, cat, top, tip, trips: S.breaker.trips || 0 };
  }

  function ctrlStep() {
    const tier = S.ctrl, delay = tier >= 2 ? 2 : 10;
    for (const u of unitList()) {
      const st = u.st, W = wearOf(u); const status = u.main ? S.rig.status : st.status;
      if (!st.alerts) st.alerts = {};
      // wear alerts and preventive swaps
      for (const c in W) {
        if (W[c].w >= 0.8 && !st.alerts[c]) { st.alerts[c] = true; ctrlLog(u.name + ': ' + COMP_NAME[c].toLowerCase() + ' at ' + Math.round(W[c].w * 100) + '% wear.', 'warn'); }
        if (tier >= 2 && W[c].w >= 0.9 && !st.fail) { const r = replaceComp(u.key, c, { spareOnly: true }); if (r.ok) ctrlLog('Swapped worn ' + COMP_NAME[c].toLowerCase() + ' in ' + u.name + ' from spares before it failed.', 'ok'); }
      }
      if (status === 'failed') {
        if (tier >= 2) { const fc = st.fail; const r = replaceComp(u.key, fc, { rush: 1.15 }); if (r.ok) ctrlLog('Replaced failed ' + COMP_NAME[fc].toLowerCase() + ' in ' + u.name + (r.spare ? ' from spares.' : ' by rush order ($' + r.cost + ').'), 'ok'); else if (!st.failLogged) { st.failLogged = true; ctrlLog(u.name + ' is down with a failed part and the rush order failed: ' + r.err, 'bad'); } }
        else if (!st.failLogged) { st.failLogged = true; ctrlLog(u.name + ': ' + COMP_NAME[st.fail].toLowerCase() + ' failed. Needs a manual replacement.', 'bad'); }
        continue;
      }
      st.failLogged = false;
      if (status === 'crashed' && !S.breaker.tripped) {
        if (st.crashSeen == null) st.crashSeen = S.t;
        st.rst = (st.rst || []).filter(x => S.t - x < 1440);
        if (st.rst.length >= 4) { if (!st.held) { st.held = true; ctrlLog(u.name + ' keeps crashing (' + st.rst.length + ' restarts in 24 h). Auto-restart paused: check its parts and temperature.', 'bad'); } continue; }
        if (S.t - st.crashSeen >= delay) {
          if (u.main) reboot(); else if (st.status === 'crashed') { st.status = 'running'; }
          st.rst.push(S.t); S.ctrlRestarts = (S.ctrlRestarts || 0) + 1; st.crashSeen = null; ctrlLog('Auto-restarted ' + u.name + '.', 'info'); log('Controller restarted ' + u.name + '.', 'info');
        }
      } else { st.crashSeen = null; if (st.rst) { st.rst = st.rst.filter(x => S.t - x < 1440); if (st.rst.length < 4) st.held = false; } }
    }
  }
  function step(dt) {
    if (S.bankrupt || S.ended) return;
    const t0 = S.t; const t1 = t0 + dt; S.t = t1;
    // daily events
    const di = rawIdx(t1);
    if (di !== S.lastDayIdx) { S.lastDayIdx = di; dailyTick(); }
    // news
    while (S.newsIdx < NEWS.length && NEWS[S.newsIdx].t <= t1) { if (NEWS[S.newsIdx].t >= t0 - 1440 * 3) log('NEWS: ' + NEWS[S.newsIdx].text, 'news'); S.newsIdx++; }
    // deliveries
    S.orders = S.orders.filter(o => { if (o.at <= t1) { for (const k in o.items) for (let q = 0; q < o.items[k]; q++) S.boxes.push(k); S.packagesAtDoor += 1; log('Order #' + o.id + ' delivered: ' + Object.keys(o.items).reduce((a, k) => a + o.items[k], 0) + ' boxes at the garage door. Unbox them at the workbench.', 'ok'); evt('delivery', { id: o.id }); return false; } return true; });
    proTick(); jobTick(); if (S.rou && S.rou.pending && S.t > S.rou.pending.t0 + 20) rouFinish(); exTick(); farmDeliver(t1); annexStep(t1); supplyDeliver(t1);
    // monthly bill
    const mk = monthKey(t1); if (mk !== S.lastMonth) { S.lastMonth = mk; payBill(); }
    // rig thermal + state
    const rs = rigStats();
    const amb = ambientAt(t1);
    // AC
    let qcool = 0; S.acStat = { w: 0, q: 0 };
    { const at = acTier(); if (at && S.acOn) { qcool = Math.min(at.cap, Math.max(0, (S.garageT - 24) * at.cap / 3)); const wAC = at.base + at.slope * qcool; S.acStat = { w: wAC, q: qcool, cap: at.cap }; } }
    const P = rs.heatW * (S.rig.throttled ? .75 : 1); const k = kLoss(); const Cth = 150000;
    let qw = 0; S.wcStat = { w: 0, q: 0 }; { const wt = wcTier(); if (wt) { qw = Math.min(wt.cap, P * wt.frac); S.wcStat = { w: wt.base * (.2 + .8 * Math.min(1, qw / (wt.cap * .5))) + qw * .04, q: qw, cap: wt.cap, id: wt.id }; } }
    const Teq = amb + (P - qcool - qw) / k; const tau = Cth / k / 60; // minutes
    S.garageT += (Teq - S.garageT) * (1 - Math.exp(-dt / tau));
    // component temp
    let compT = S.garageT;
    if (S.pc && S.pc.booted) {
      const sel = S.pc.parts; const cs = PART[sel.case], cl = PART[sel.cooler || 'cool_stock'];
      const rthC = 0.28 * cl.rth / cs.cool; const rthG = 0.09 / cs.cool;
      const psuLoad = rs.sel ? Math.min(1, ((rs.cpuW + rs.gpuW + rs.dcbase) / PART[sel.psu].watts)) : 0;
      const wr = wcRise(); compT = S.garageT + TF() * wr * (rs.cpuW / nCpu(sel) * rthC + (rs.gpuW / Math.max(1, (S.pc.parts.gpus || []).length)) * rthG * (1 + Math.max(0, (S.pc.parts.gpus || []).length - 1) * nbrK(S.pc.parts)) + psuLoad * 4 + Math.min(12, rs.devGW > 0 ? rs.devGW * 0.02 : 0));
    }
    S.rig.temp += (compT - S.rig.temp) * (1 - Math.exp(-dt / 4));
    const T = S.rig.temp;
    const wasThr = S.rig.throttled; { const f0 = TF(); S.rig.thrF = T > 92 ? Math.max(.3, f0 - .06 * dt / 10) : T < 86 ? Math.min(1, f0 + .06 * dt / 10) : f0; } S.rig.throttled = T > 92 || S.rig.thrF < .999;
    if (S.rig.throttled && !wasThr) log('Thermal throttle: the rig slows to protect itself (' + T.toFixed(0) + ' C).', 'warn');
    outageStep(rs);
    // breaker (the load manager pauses the least efficient machines before an overload can trip it, and resets a tripped breaker on its own)
    const load = rs.wallG; const circ = circuit(); let shedActed = false; try { if (S.settings.loadShed !== false) shedActed = loadShed(rs, circ); } catch (e) { }
    if (!S.breaker.tripped && !shedActed) {
      if (load > circ.hard) tripBreaker(load);
      else if (load > circ.cap) { S.breaker.acc += (load / circ.cap - 1) * dt; if (S.breaker.acc >= 15) tripBreaker(load); }
      else S.breaker.acc = Math.max(0, S.breaker.acc - dt * 0.05);
    }
    if (!S.breaker.tripped && circ.q) {
      const q = circ.q; const fl = q.flaws || [];
      if (q.score < 85 && load > circ.cap * 0.4 && R() < 1 - Math.exp(-(85 - q.score) / 85 * 0.02 * dt / 60)) { tripBreaker(load); log('Loose connection in the panel arced and tripped the breaker.', 'bad'); }
      if ((fl.includes('undersized') || fl.includes('oversize_breaker')) && load > circ.cap * 0.85 && R() < 1 - Math.exp(-0.01 * dt / 60)) circuitFire(circ.id);
    }
    if (S.breaker.tripped && S.rig.status === 'running') { S.rig.status = 'down'; }
    // crash roll
    if (S.rig.status === 'running' && S.pc) {
      const sel = S.pc.parts; const osx = PART[sel.os].crashx;
      const psuLoad = (rs.cpuW + rs.gpuW + rs.dcbase) / PART[sel.psu].watts;
      const perHour = crashPerHour(T, S.rig.oc, psuLoad, osx) * wearMultOf(wearOf(unitList()[0])) * mainRel(sel);
      if (R() < 1 - Math.exp(-(perHour + (T > 103 ? Math.min(.5, (T - 103) * .05) : 0)) * dt / 60)) { crash(crashWhy(T, S.rig.oc, psuLoad, unitList()[0])); }
    }
    if (rs.clientUp) { const fr = fleetRel(); for (const e of S.extras) if (e.on && e.status === 'running') {
      const x = extraThermal(e), Te = x.T, per = crashPerHour(Te, e.kind === 'pc' && e.rack >= 0 ? rackOC(e.rack) : 0, x.pl, e.kind === 'pc' ? PART[e.parts.os].crashx : 1) * 0.8 * RACK_HEAD[rackHeadLvl(e.rack)].mult * (e.kind === 'srv' ? 0.35 : 1) * fr * Math.min(3, qOf(e)) * wearMultOf(wearOf({ o: e, st: e, kind: e.kind, parts: e.parts, sid: e.sid, main: false }));
      if (R() < 1 - Math.exp(-(per + (Te > 103 ? (Te - 103) * .1 : 0)) * dt / 60)) { e.status = 'crashed'; e.crashT = S.t; e.crashes = (e.crashes || 0) + 1; log('Extra PC #' + e.id + ' crashed: ' + (Te > 103 ? 'overheated at ' + Math.round(Te) + ' C' : Te > 78 ? 'running hot (' + Math.round(Te) + ' C)' : x.pl > .85 ? 'power supply at ' + Math.round(x.pl * 100) + '% load' : 'random instability') + '. Reboot it.', 'bad'); evt('crash', { why: 'Extra PC #' + e.id }); }
    } }
    rackHeadStep(); ocGovernor(T);
    { const L = led(); L.kwh += rs.wall * dt / 60 / 1000; if (rs.wall > L.peakW) L.peakW = rs.wall; }
    healthStep(dt, T, rs); try { pressureWarn(rs, T); } catch (e) { }
    if (S.rig.status === 'running') S.rig.uptimeMin += dt;
    // client sync
    if (S.pc && S.pc.booted && S.clientInstalled && !S.clientSynced && S.rig.status !== 'down' && !S.breaker.tripped) {
      S.sync.done += dt; if (S.sync.done >= S.sync.need) { S.clientSynced = true; log('Block chain sync complete. Tick "Generate coins" to start mining.', 'ok'); evt('synced', {}); }
    }
    // mining
    const curt = curtailNow(t1); if (curt) powerStepPay(rs.wall / 1000, dt, tariff(t1) * S.settings.elecMult, true); powerBattStep(dt, t1, tariff(t1) * S.settings.elecMult);
    if (rs.clientUp && !curt) {
      const lam = lambdaPerMin(rs.hashTH, t1) * dt; S.bcH = (S.bcH || 0) + lam;
      if (S.mode === 'solo' || !swState().pool) {
        const n = poisson(lam);
        for (let i = 0; i < n; i++) foundBlock();
      } else {
        const rw = blockReward(t1); S.poolBal += lam * rw * (1 - S.poolFee); S.poolShares += lam * 1e3;
        if (S.poolBal >= 0.05) { const pay = S.poolBal; S.poolBal = 0; S.poolPaid += pay; S.btc += pay; S.btcLife += pay; led().minedUsd += pay * Math.max(0, priceAt(S.t)); log('Pool payout: ' + pay.toFixed(4) + ' BTC', 'ok'); evt('payout', { btc: pay }); }
      }
      S.billAccrued += solarStep(rs.wall / 1000 + ((S.dc && S.dc.over) || 0), dt, t1, tariff(t1) * S.settings.elecMult) * (dt / 60) * tariff(t1) * S.settings.elecMult;
    } else if (rs.wall > 0 && !curt) S.billAccrued += solarStep(rs.wall / 1000, dt, t1, tariff(t1) * S.settings.elecMult) * (dt / 60) * tariff(t1) * S.settings.elecMult;
    try { dcUpdate(rs); const U = S.util; if (U && S.dc && S.dc.outage && S.dc.thr < 1) U.downMin = (U.downMin || 0) + dt; } catch (e) { }
    if (rawIdx(t1) > LAST_IDX + 1 && !S.ended) { S.ended = true; log('You have reached the present day. The end of the real data. Future scenarios come in a later build.', 'news'); }
  }
  // stability model: each extra machine has its own temperature and PSU load; farm hardware (UPS, PDU, network) and server grade lower the base rate
  function fleetRel() { return Math.max(.45, 1 - .08 * ((ftier('ups') || 0) + (ftier('pdu') || 0) + (ftier('net') || 0))); }
  function mainRel(sel) { return .5 * (1 - .6 * scParts(sel).length / 7) * Math.max(.5, 1 - .04 * masterCount()); }
  function extraThermal(e, ocOver) {
    const oc = ocOver != null ? ocOver : e.rack >= 0 ? rackOC(e.rack) : 0, om = e.kind === 'pc' ? Math.pow(1 + oc, 2.4) : 1;
    let x = e._x; const sig = e.kind === 'pc' ? (e.parts.cpu + e.parts.mobo + e.parts.psu + e.parts.case + e.parts.cooler + (e.parts.gpus || []).join()) + wcRise() : 'srv' + e.sid + wcRise();
    if (!x || x.sig !== sig) { let dT = 14, pl = .6; if (e.kind === 'pc') { try { const ev = evalSel(e.parts); dT = ev.dT; pl = ev.psuLoad; } catch (er) { } } x = e._x = { sig, dT, pl }; }
    let T; if (e.rack >= 12) T = 26 + x.dT * .6 + (S.dc && S.dc.thr != null ? (1 - S.dc.thr) * 35 : 0); else T = S.garageT + x.dT * om * (1 - .5 * rackCoolFrac(e.rack >= 0 ? e.rack : 0));
    return { T, pl: x.pl * om };
  }
  // why does the main rig crash? every multiplier in the hazard, ranked, with what removing it would do
  function mainDiag() {
    if (!S.pc || !S.pc.booted) return null; const sel = S.pc.parts, rs = rigStats(), T = S.rig.temp, oc = S.rig.oc, osx = PART[sel.os].crashx;
    const pl = (rs.cpuW + rs.gpuW + rs.dcbase) / PART[sel.psu].watts, W = wearOf(unitList()[0]), wm = wearMultOf(W), rel = mainRel(sel);
    const f = { oc: Math.pow(1 + oc * 10, 1.6), heat: T > 76 ? Math.pow(1.06, T - 76) : 1, psu: pl > .8 ? 1 + (pl - .8) * 10 : 1, wear: wm, os: osx };
    const base = .0016 * S.settings.crashMult * rel * 24, hard = T > 103 ? Math.min(.5, (T - 103) * .05) * 24 : 0, perDay = base * f.oc * f.heat * f.psu * f.wear * f.os + hard;
    let worst = null, wc = null; for (const c in W) if (!wc || W[c].w > W[wc].w) wc = c; if (wc) worst = { c: wc, w: W[wc].w };
    const rows = [];
    if (f.oc > 1.05) { let o2 = oc; while (o2 > 0 && Math.pow(1 + o2 * 10, 1.6) > f.oc / 1.8) o2 -= .01; rows.push({ k: 'Overclock +' + Math.round(oc * 100) + '%', x: f.oc, fix: 'Drop to +' + Math.max(0, Math.round(o2 * 100)) + '% (Auto tune picks a safe value)' }); }
    if (f.heat > 1.05 || hard) rows.push({ k: 'Chip temperature ' + Math.round(T) + ' C (garage ' + Math.round(S.garageT) + ' C)', x: f.heat * (hard ? 1 + hard / Math.max(1e-6, perDay) : 1), fix: S.rig.throttled ? 'It is throttling: add cooling (fan tier, AC tier, better cooler, bigger case) or cut the garage heat from racks' : 'Better cooler or case, or lower the garage temperature' });
    if (f.psu > 1.05) rows.push({ k: 'Power supply at ' + Math.round(pl * 100) + '% load', x: f.psu, fix: 'Fit a PSU with at least 25% headroom' });
    if (f.wear > 1.05) rows.push({ k: COMP_NAME[worst.c] + ' ' + Math.round(worst.w * 100) + '% worn', x: f.wear, fix: 'Swap the worn part (workbench: Swap all worn parts)' });
    if (osx > 1.05) rows.push({ k: 'Operating system', x: osx, fix: 'Switch to the Linux image: more stable' });
    { const cap = circuit().cap, ld = rs.wallG / cap; if (ld > .85 || S.breaker.trips > 2) rows.push({ k: 'Circuit at ' + Math.round(ld * 100) + '% load' + (S.breaker.trips ? ', ' + S.breaker.trips + ' trips so far' : ''), x: 1 + Math.max(0, ld - .85) * 12 + Math.min(3, S.breaker.trips * .3), fix: 'A tripped breaker takes the whole rig down until you reset it and reboot. Upgrade the circuit, or move load off it.' }); }
    rows.sort((a, b) => b.x - a.x); rows.forEach(r => { r.save = perDay - perDay / r.x; });
    return { perDay, perWeek: perDay * 7, base, f, T, oc, pl, rel, rows, trips: S.breaker.trips || 0, throttled: !!S.rig.throttled, sc: scParts(sel).length };
  }
  // KPIs for one rack: what it makes, costs, how hot and how healthy it is
  function rackKpi(r) {
    const rs = rigStats(), us = rs.units.filter(u => u.rack === r && u.kind !== 'main'); let n = 0, mh = 0, w = 0, run = 0, down = 0, off = 0, crashes = 0, wmax = 0, wsum = 0, wn = 0, Tmax = 0, Tsum = 0, Tn = 0;
    us.forEach(u => { const q = (u.name.match(/ x(\d+)$/) || [0, 1])[1] | 0 || 1; n += u.kind === 'srv' ? q : 1; mh += u.mh || 0; w += u.w || 0; if (u.status === 'running') run += q; else if (u.status === 'off') off += q; else down += q; (u.comps || []).forEach(c => { wmax = Math.max(wmax, c.w); wsum += c.w; wn++; }); });
    S.extras.forEach(e => { if (e.rack !== r) return; crashes += e.crashes || 0; const x = extraThermal(e); Tmax = Math.max(Tmax, x.T); Tsum += x.T; Tn++; });
    S.devices.forEach(d => { if (d.rack === r && PART[d.id]) { n++; w += d.on ? PART[d.id].w : 0; mh += d.on && rs.clientUp ? PART[d.id].th * 1e6 : 0; if (d.on) run++; else off++; } });
    const rev = mh * usdPerMhDay(), el = w / 1000 * 24 * tariff(S.t) * S.settings.elecMult;
    const frac = rackCoolFrac(r);
    return { n, slots: rackSlots(r), mh, w, hpw: w > 0 ? mh / w : 0, run, down, off, crashes, wmax, wavg: wn ? wsum / wn : 0, Tmax, Tavg: Tn ? Tsum / Tn : S.garageT, rev, el, net: rev - el, coolPct: Math.round(frac * 100), heatOut: w * frac, head: rackHeadLvl(r) };
  }
  function crashPerHour(T, oc, psuLoad, osx) {
    const ocr = Math.pow(1 + oc * 10, 1.6); const tr = T > 76 ? Math.min(8, Math.pow(1.06, T - 76)) : 1; const pr = psuLoad > 0.8 ? 1 + (psuLoad - 0.8) * 10 : 1;
    return 0.0016 * osx * ocr * tr * pr * S.settings.crashMult;
  }
  // steady-state prediction for a given overclock (drives the tuning dial UI)
  function predict(oc) {
    // uses the same thermal model as the live rig: current garage temperature, shifted by how the main rig's own heat would change
    const pc = S.pc; if (!pc || !pc.booted) return null; const sel = pc.parts; const g = k => PART[sel[k]]; const sw = swState(); const ocf = 1 + oc;
    const dc = dcWatts(sel, 1, ocf), dcNow = dcWatts(sel, S.rig.status === 'running' ? 1 : .05, 1 + S.rig.oc); const eff = g('psu').eff; const extra = fanW();
    const osx = g('os'); const baseMH = g('cpu').mh * nCpu(sel) * (sw.opt ? 1 : 0.5) * osx.hashx + (sw.gpu ? (sel.gpus || []).reduce((a, id) => a + PART[id].mh * osx.hashx, 0) : 0);
    const dHeat = (dc.dc - dcNow.dc) / eff; const Tg = S.garageT + (S.rig.status === 'running' ? dHeat / kLoss() : (dc.dc / eff) / kLoss());
    const cs = g('case'), cl = PART[sel.cooler || 'cool_stock']; const rthC = 0.28 * cl.rth / cs.cool, rthG = 0.09 / cs.cool; const ng = Math.max(1, (sel.gpus || []).length); const psuLoad = (dc.cpuW + dc.gpuW + dc.base) / g('psu').watts;
    let devGW = 0; for (const d of S.devices) if (d.on && d.rack >= 0 && d.rack < 12 && PART[d.id]) devGW += PART[d.id].w * (1 - rackCoolFrac(d.rack));
    const T = Tg + wcRise() * (dc.cpuW / nCpu(sel) * rthC + (dc.gpuW / ng) * rthG * (1 + Math.max(0, ng - 1) * nbrK(sel)) + psuLoad * 4 + Math.min(12, devGW * 0.02));
    let Tp = T, thr = 1; if (T > 92) { thr = 0.7; Tp = Tg + (T - Tg) * 0.72 * .8; } const hashMH = baseMH * ocf * thr; const wm = wearMultOf(wearOf(unitList()[0])) * mainRel(sel);
    return { oc, hashMH, wall: dc.dc / eff + extra, T: Tp, throttled: T > 92, crashPerDay: (crashPerHour(Tp, oc, psuLoad, osx.crashx) * wm + (Tp > 103 ? Math.min(.5, (Tp - 103) * .05) : 0)) * 24, hpw: hashMH / (dc.dc / eff) };
  }
  function autoTune() {
    if (!S.pc || !S.pc.booted) return null; let best = 0;
    for (let o = 0; o <= 0.4001; o += 0.01) { const r = predict(o); if (r && r.crashPerDay <= 0.25 && r.T <= 72) best = o; else if (r) break; }
    S.rig.oc = best; log('Auto tune: set overclock to +' + Math.round(best * 100) + '% (conservative, safe profile).', 'info'); return best;
  }
  function foundBlock() {
    const rw = blockReward(S.t); S.btc += rw; S.btcLife += rw; led().minedUsd += rw * Math.max(0, priceAt(S.t)); S.blocksFound++; S.lastBlockT = S.t; S.bcH = 0; (S.blockLog = S.blockLog || []).push({ t: S.t, btc: rw }); if (S.blockLog.length > 12) S.blockLog.shift();
    log('BLOCK FOUND! +' + rw.toFixed(2) + ' BTC', 'block'); evt('block', { btc: rw });
  }
  function circuitFire(id) { delete S.upg[id]; delete S.circQ[id]; S.cash -= 400; S.breaker.tripped = true; S.rig.status = 'down'; log('FIRE: the new circuit wiring overheated and burned out. Repairs cost $400 and the circuit is gone.', 'bad'); evt('trip', { load: 0 }); evt('fire', {}); }
  function loadShed(rs, circ) {
    const A = S.shed || (S.shed = { off: [], at: 0, events: 0, resets: 0 });
    if (S.breaker.tripped) { if (!S.breaker.manual && !S.breaker.outage && S.t - (S.breaker.at || 0) >= 15) { resetBreaker(); A.resets++; log('Load manager reset the tripped breaker.', 'info'); } return false; }
    const cap = circ.cap, load = rs.wallG;
    if (load > cap * .97) {
      let cut = load - cap * .88, n = 0, w = 0; const cand = rs.units.filter(u => u.kind !== 'main' && u.on && u.w > 0 && u.status === 'running' && (u.kind === 'dev' ? u.rack < 12 : u.rack < 12)).sort((a, b) => (a.mh / a.w) - (b.mh / b.w));
      for (const u of cand) { if (cut <= 0) break; if (u.kind === 'dev') { const d = S.devices[u.idx]; if (!d) continue; d.on = false; A.off.push({ k: 'd', id: d.id, idx: u.idx, w: u.w }); } else { const e = S.extras[u.idx]; if (!e) continue; e.on = false; A.off.push({ k: 'x', id: e.id, w: u.w }); } cut -= u.w * 1.1; n++; w += u.w; }
      if (n) { A.at = S.t; A.events++; log('Load manager paused ' + n + ' machine' + (n > 1 ? 's' : '') + ' (' + Math.round(w) + ' W) to keep the breaker from tripping. Upgrade the circuit to run them all.', 'warn'); return true; }
      return false;
    }
    if (A.off.length && load < cap * .72 && S.t - A.at >= 60) { const r = A.off[0]; if (load + r.w * 1.1 < cap * .9) { A.off.shift(); A.at = S.t; if (r.k === 'd') { const d = S.devices[r.idx]; if (d && d.id === r.id) d.on = true; } else { const e = S.extras.find(x => x.id === r.id); if (e) e.on = true; } } else A.at = S.t; }
    return false;
  }
  function tripBreaker(load) { S.breaker.at = S.t; S.breaker.tripped = true; S.breaker.trips++; S.breaker.acc = 0; log('BREAKER TRIPPED at ' + Math.round(load) + ' W. Reset it at the panel.', 'bad'); evt('trip', { load }); }
  // short human reason for a crash, from the conditions at that moment
  function crashWhy(T, oc, psuLoad, unit) {
    const parts = []; try { const h = hInfo(unit); const w = h.comps.reduce((a, b) => b.w > a.w ? b : a, h.comps[0]); if (w && w.w >= .5) parts.push(COMP_NAME[w.c] + ' ' + Math.round(w.w * 100) + '% worn'); } catch (e) { }
    if (T > 103) return 'overheated at ' + Math.round(T) + ' C';
    if (T > 78) parts.unshift('running hot (' + Math.round(T) + ' C)'); if (oc > .1) parts.unshift('overclock +' + Math.round(oc * 100) + '%'); if (psuLoad > .9) parts.unshift('power supply at ' + Math.round(psuLoad * 100) + '% load');
    return parts.length ? parts.slice(0, 2).join(' and ') : 'random instability, nothing obvious';
  }
  function pressureWarn(rs, T) {   // early warnings before things break, at most once per 6 game hours each
    if (!S.warnAt) S.warnAt = {}; const w = (k, msg) => { if (!S.warnAt[k] || S.t - S.warnAt[k] > 360) { S.warnAt[k] = S.t; log('Warning: ' + msg, 'bad'); } };
    if (S.pc && S.rig.status === 'running') { if (T > 85) w('hot', 'rig at ' + Math.round(T) + ' C. Crashes get likely. Add cooling or lower the overclock.'); const cap = circuit().cap; if (rs.wallG > cap * .92) w('circ', 'circuit at ' + Math.round(rs.wallG / cap * 100) + '% load. The breaker may trip. Upgrade the circuit.'); }
    S.extras.forEach(e => { try { const h = hInfo({ o: e, st: e, kind: e.kind, parts: e.parts, sid: e.sid, main: false }); const x = h.comps.reduce((a, b) => b.w > a.w ? b : a, h.comps[0]); if (x && x.w >= .85 && e.on) w('wear' + e.id, 'PC #' + e.id + ' ' + COMP_NAME[x.c] + ' is ' + Math.round(x.w * 100) + '% worn. Swap it before it fails.'); } catch (er) { } });
    if (S.dc && S.dc.thr < .95 && S.dc.itKW > 0) w('dcthr', 'data center at ' + Math.round(S.dc.thr * 100) + '% output: ' + (S.dc.outage ? 'grid outage' : S.dc.capKW / (S.dc.itKW * S.dc.pue) < S.dc.coolKW / S.dc.itKW ? 'not enough power' : 'not enough cooling') + '.');
  }
  function crash(why) { S.rig.status = 'crashed'; S.rig.crashes++; (S.crashLog = S.crashLog || []).push({ t: S.t, why }); if (S.crashLog.length > 60) S.crashLog.shift(); log('RIG CRASHED: ' + why + '. Reboot it.', 'bad'); evt('crash', { why }); }
  // ---------- ASSISTANT: one hire on a daily wage, working a job board ----------
  const ASST_FEE = 1.1;
  function asst() {
    if (!S.asst) S.asst = { hired: false, wage: 140, repl: { on: true, th: .7, budget: 3000, perDay: 40 }, build: { on: false, kind: 'build', n: 1, type: 'dense', budget: 30000 }, upg: { on: false, budget: 5000, perDay: 10 }, log: [], st: { swapped: 0, spent: 0, built: 0, upgraded: 0, days: 0, paid: 0 }, stuck: '' };
    if (!S.asst.upg) S.asst.upg = { on: false, budget: 5000, perDay: 10 };
    return S.asst;
  }
  function asstLog(m, k) { const A = asst(); A.log.unshift({ t: S.t, msg: m, k: k || 'info' }); if (A.log.length > 12) A.log.length = 12; }
  function asstHire() { const A = asst(); if (A.hired) return { ok: false, err: 'Already hired' }; if (S.cash < 1500) return { ok: false, err: 'Signing cost is $1,500' }; S.cash -= 1500; S.spent += 1500; A.hired = true; asstLog('Hired. Wage $' + A.wage + ' a day.', 'ok'); log('You hired an assistant ($' + A.wage + '/day).', 'ok'); return { ok: true }; }
  function asstFire() { const A = asst(); A.hired = false; asstLog('Let go.', 'info'); return { ok: true }; }
  function asstBuyHW(ids, mats) {   // buy missing tools and materials at a 10% buying fee
    let cost = 0; RACK_NEED.tools.forEach(t => { if (!S.hw.tools[t]) cost += Math.round(HW[t].price * ASST_FEE); });
    for (const k in mats) { const need = mats[k] - (S.hw.mats[k] || 0); if (need > 0) cost += Math.round(need * HW[k].price * ASST_FEE); }
    return cost;
  }
  function asstGetHW(mats) { RACK_NEED.tools.forEach(t => { if (!S.hw.tools[t]) { S.hw.tools[t] = true; } }); for (const k in mats) { const need = mats[k] - (S.hw.mats[k] || 0); if (need > 0) S.hw.mats[k] = (S.hw.mats[k] || 0) + need; } }
  function asstDay() {
    const A = asst(); if (!A.hired) return;
    if (S.cash < A.wage) { A.hired = false; asstLog('Quit: could not be paid.', 'bad'); log('Your assistant quit because you could not pay the wage.', 'bad'); return; }
    S.cash -= A.wage; S.spent += A.wage; A.st.paid += A.wage; A.st.days++; A.stuck = '';
    // job 1: part replacement
    const R = A.repl; if (R.on && S.pc) { let n = 0, spent = 0;
      const todo = []; for (const u of unitList()) { const W = wearOf(u); for (const c in W) if (W[c].w >= R.th) todo.push({ u, c, w: W[c].w }); } todo.sort((a, b) => b.w - a.w);
      for (const t of todo) { if (n >= R.perDay) break; const rc = replaceCost(t.u, t.c), fee = rc.cost ? Math.round(rc.cost * .08) : 0; if (spent + rc.cost + fee > R.budget) { A.stuck = 'Part budget for the day reached'; break; } if (rc.cost + fee > S.cash) { A.stuck = 'Not enough cash for parts'; break; }
        const r = replaceComp(t.u.key, t.c); if (r.ok) { if (fee) { S.cash -= fee; S.spent += fee; } n++; spent += (r.cost || 0) + fee; } }
      if (n) { A.st.swapped += n; A.st.spent += spent; asstLog('Replaced ' + n + ' worn part' + (n > 1 ? 's' : '') + (spent ? ' for $' + Math.round(spent).toLocaleString() : ' from spares') + '.', 'ok'); } }
    // job 3: upgrade parts inside the PCs. Hash-rate upgrades (CPU, GPU) first; the other parts only once none of those are left.
    const U = A.upg; if (U && U.on && S.pc) { try {
      const bp = bulkPlan(true); const hashy = pl => pl.ch.some(c => c.part === 'cpu' || c.part === 'gpu');
      let list = bp.plans.filter(hashy); const tier = list.length ? 1 : 2; if (!list.length) list = bp.plans.slice();
      list.sort((a, b) => tier === 1 ? ((b.after - b.before) / Math.max(1, b.cost)) - ((a.after - a.before) / Math.max(1, a.cost)) : a.cost - b.cost);
      let n = 0, spent = 0, parts = 0;
      for (const pl of list) { if (n >= U.perDay) break; const fee = Math.round(pl.cost * .08), tot = pl.cost + fee;
        if (spent + tot > U.budget) { if (!n) A.stuck = 'Upgrade budget for the day too small for the next job ($' + Math.round(tot).toLocaleString() + ')'; continue; }
        if (tot > S.cash) { A.stuck = 'Not enough cash for upgrades'; break; }
        for (const id in pl.buy) S.inv[id] = (S.inv[id] || 0) + pl.buy[id]; const r = modifyUnit(pl.key, pl.next);
        if (r.ok) { S.cash -= tot; S.spent += tot; spent += tot; n++; parts += pl.ch.length; } else { for (const id in pl.buy) S.inv[id] -= pl.buy[id]; } }
      if (n) { A.st.upgParts = (A.st.upgParts || 0) + parts; A.st.spent += spent; asstLog('Upgraded ' + parts + ' part' + (parts > 1 ? 's' : '') + ' in ' + n + ' PC' + (n > 1 ? 's' : '') + ' for $' + Math.round(spent).toLocaleString() + (tier === 1 ? ' (hash rate first).' : ' (efficiency and stability).'), 'ok'); }
      else if (!list.length) asstLog('Every PC already has the best parts it can take.', 'info');
    } catch (e) { } }
    // job 2: buy materials and build / upgrade racks (one per day)
    const B = A.build; if (B.on && B.n > 0) {
      if (B.kind === 'build') {
        const dcR = S.racks >= DC_BASE, mats = dcR ? RACK_TYPES[2].mats : RACK_NEED.mats, extra = dcR ? RACK_TYPES[2].cost : 0;
        const room = S.racks < rackMax(), wl = shopLvl() >= Math.min(4, S.racks + 1);
        if (!room) A.stuck = 'No room for another rack: build an annex first'; else if (!wl) A.stuck = 'Workshop level too low for the next rack';
        else { const cost = asstBuyHW(null, mats) + extra; if (cost > B.budget) A.stuck = 'Rack costs $' + cost.toLocaleString() + ', over the job budget'; else if (cost > S.cash) A.stuck = 'Not enough cash ($' + cost.toLocaleString() + ')';
          else { const hwCost = asstBuyHW(null, mats); asstGetHW(mats); S.cash -= hwCost; S.spent += hwCost; const r = buildRack(); if (r.ok) { B.n--; A.st.built++; A.st.spent += hwCost + extra; asstLog('Bought materials ($' + hwCost.toLocaleString() + ') and built rack ' + S.racks + '.', 'ok'); } else A.stuck = r.err || 'Could not build'; } }
      } else {
        const t = RACK_TYPES.find(x => x.id === B.type), ti = RACK_TYPES.indexOf(t); let r0 = -1; for (let r = 0; r < S.racks; r++) if (t && (((S.rackT && S.rackT[r]) || 0) < ti)) { r0 = r; break; }
        if (!t || r0 < 0) { A.stuck = 'Every rack is already ' + (t ? t.name : 'upgraded'); B.n = 0; }
        else if (shopLvl() < t.wl) A.stuck = 'Workshop level ' + t.wl + ' needed';
        else { const cost = asstBuyHW(null, t.mats) + t.cost; if (cost > B.budget) A.stuck = 'Upgrade costs $' + cost.toLocaleString() + ', over the job budget'; else if (cost > S.cash) A.stuck = 'Not enough cash ($' + cost.toLocaleString() + ')';
          else { const hwCost = asstBuyHW(null, t.mats); asstGetHW(t.mats); S.cash -= hwCost; S.spent += hwCost; const r = upgradeRack(r0, t.id); if (r.ok) { B.n--; A.st.upgraded++; A.st.spent += hwCost + t.cost; asstLog('Upgraded rack ' + (r0 + 1) + ' to ' + t.name + ' ($' + (hwCost + t.cost).toLocaleString() + ').', 'ok'); } else A.stuck = r.err || 'Could not upgrade'; } } }
      if (A.stuck) asstLog('Waiting: ' + A.stuck + '.', 'warn');
    }
  }
  function dailyTick() {
    repriceParts(); try { asstDay(); } catch (e) { } driversDay(); stakeDay(); farmDaily(); announceParts(); try { utilDaily(); } catch (e) { } try { bizDaily(rigStats()); } catch (e) { }
    const i = rawIdx(S.t);
    // weather: summer heat waves
    const d = dateOf(S.t); const m = d.getUTCMonth();
    if (S.t > S.weather.heatUntil && m >= 5 && m <= 8 && R() < 0.035) { S.weather.heat = 6 + R() * 6; S.weather.heatUntil = S.t + (3 + Math.floor(R() * 4)) * 1440; log('Heat wave forecast: +' + S.weather.heat.toFixed(0) + ' C for a few days.', 'warn'); }
    S.hoursLeft = dayHours(S.t); S.hist.push({ d: i, btc: S.btc, cash: S.cash, price: DATA.close[Math.min(i, LAST_IDX)] }); if (S.hist.length > 4000) S.hist.shift();
    S.rngState = (R() * 4294967296) | 0; rng = mulberry32(S.rngState); // keep rng state serialisable
    evt('day', { idx: i });
  }
  function payBill() {
    const amt = S.billAccrued; S.billAccrued = 0; if (amt < 0.005) return;
    S.powerBill += amt; S.lastBill = amt;
    if (S.cash < amt && exchangeOpen(S.t) && S.btc > 0) {
      const need = amt - Math.max(0, S.cash); const p = priceAt(S.t) * 0.995; const sellBtc = Math.min(S.btc, need / p);
      S.btc -= sellBtc; S.cash += sellBtc * p; led().soldUsd += sellBtc * p; log('Power bill short on cash: auto-sold ' + sellBtc.toFixed(3) + ' BTC.', 'warn');
    }
    S.cash -= amt; log('Electric bill: $' + amt.toFixed(2), 'warn'); evt('bill', { amt });
    if (S.cash < -300) bankrupt('Unpaid power bills. The utility shut you off and the bank closed your account.');
  }
  function bankrupt(why) { S.bankrupt = { why, t: S.t, btc: S.btcLife, blocks: S.blocksFound }; log('BANKRUPT: ' + why, 'bad'); evt('bankrupt', { why }); }


  // ---------- side hustles: hands-on PC work + tutoring (shared daily hours budget) ----------
  const REPAIRS = [
    { sym: 'Will not power on. The fan twitches once, then nothing.', cause: 'psu' },
    { sym: 'Grinding noise from inside, then a blue screen at boot.', cause: 'hdd' },
    { sym: 'Three beeps at startup and a black screen.', cause: 'ram' },
    { sym: 'Runs fine for ten minutes, then shuts itself off. The case is hot to the touch.', cause: 'cooler' },
    { sym: 'Painfully slow. Pop-ups everywhere and the home page keeps changing.', cause: 'virus' },
    { sym: 'Powers on, but the monitor says "no signal".', cause: 'cable' },
    { sym: 'Restarts at random during games while the fans scream.', cause: 'cooler' },
  ];
  const CAUSES = { psu: 'Dead power supply', hdd: 'Failing hard drive', ram: 'Bad or loose RAM', cooler: 'Clogged heatsink / dried thermal paste', virus: 'Malware infection', cable: 'Loose monitor cable' };
  const BUILD_ARCH = [
    { id: 'office', title: 'Office PC for a family member', price: 650, ram: 2, mh: 0, gpu: false },
    { id: 'student', title: 'Study PC for a classmate', price: 800, ram: 4, mh: 8, gpu: false },
    { id: 'power', title: 'Power-user rig for a CS grad', price: 1500, ram: 6, mh: 17, gpu: true },
  ];
  const NAMES = ['Dana', 'Mike', 'Priya', 'Chen', 'Lena', 'Omar', 'Sam', 'Aisha'];
  function dayHours(t) { const wd = dateOf(t).getUTCDay(); return wd === 0 || wd === 6 ? 9 : 4; }
  function gigOffers() {
    const di = rawIdx(S.t); if (S.offersDay === di) return S.offers;
    const r = mulberry32(hash32(S.seed ^ 0xA5A5, di)); const mul = 1 + S.rep / 50; const offers = []; const shuf = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    for (let k = 0; k < 2; k++) { const t = REPAIRS[Math.floor(r() * REPAIRS.length)]; const hrs = r() < 0.5 ? 1 : 2; const wrong = shuf(Object.keys(CAUSES).filter(c => c !== t.cause)).slice(0, 3); offers.push({ id: 'rep' + di + k, type: 'repair', title: 'PC repair: ' + NAMES[Math.floor(r() * NAMES.length)] + "'s computer", sym: t.sym, cause: t.cause, options: shuf([t.cause].concat(wrong)), hours: hrs, pay: Math.round((26 + r() * 20) * hrs * mul) }); }
    const lvl = Math.min(2, Math.floor(r() * (1 + Math.min(2, S.rep / 20)))); const a = BUILD_ARCH[lvl]; offers.push({ id: 'bld' + di, type: 'build', title: 'Custom build: ' + a.title, arch: a, hours: 3, pay: Math.round(a.price * mul / 10) * 10 });
    const tut = r() < 0.5 ? { t: 'Tutor intro CS (2 h)', h: 2, rate: 15 } : { t: 'Stats exam prep (3 h)', h: 3, rate: 18 }; offers.push({ id: 'tut' + di, type: 'tutor', title: tut.t, hours: tut.h, pay: Math.round(tut.rate * tut.h * mul) });
    const yrs = Math.max(0, (S.t - START_T) / 525960); const ex = 1 + yrs * 0.55 + Math.min(1.5, (S.gigsDone || 0) / 120);   // you are an expert now: gigs pay more as years and jobs add up
    if (yrs >= 1.5) { const dp = [['Data pipeline fix for a small shop', 3, 60], ['Dashboard build for a sales team', 4, 70], ['SQL tuning contract', 3, 85]][Math.floor(r() * 3)]; offers.push({ id: 'dat' + di, type: 'tutor', title: dp[0], hours: dp[1], pay: Math.round(dp[2] * dp[1] * mul) }); }
    if (yrs >= 5) { const ai = [['ML model for demand forecasting', 5, 120], ['Analytics automation for a retailer', 4, 150], ['Mining-farm consulting day', 4, 200]][Math.floor(r() * 3)]; offers.push({ id: 'ai' + di, type: 'tutor', title: ai[0], hours: ai[1], pay: Math.round(ai[2] * ai[1] * mul) }); }
    offers.forEach(o => { if (o.pay != null) o.pay = Math.round(o.pay * ex / 5) * 5; if (o.sym && o.pay == null) { } });
    S.offers = offers; S.offersDay = di; return offers;
  }
  function startJob(offer, o) { // o: {pay, hours, cost, rep}
    if (S.job) return { ok: false, err: 'You are already working a job' };
    const hrs = o.hours != null ? o.hours : offer.hours; if (hrs > S.hoursLeft + 1e-9) return { ok: false, err: 'Not enough free hours today (' + S.hoursLeft.toFixed(1) + ' h left)' };
    if ((o.cost || 0) > S.cash) return { ok: false, err: 'Not enough cash for the parts' };
    S.cash -= (o.cost || 0); S.spent += (o.cost || 0); S.hoursLeft -= hrs; offer.done = true;
    S.job = { title: offer.title, type: offer.type, start: S.t, end: S.t + hrs * 60, pay: Math.round(o.pay), rep: o.rep || 0 };
    log('Started: ' + offer.title + ' (' + hrs + ' h, pays $' + S.job.pay + ').', 'info'); return { ok: true };
  }
  function spendHours(h) { if (h > S.hoursLeft) return false; S.hoursLeft -= h; return true; }
  function jobTick() {
    const j = S.job; if (!j || S.t < j.end) return;
    S.cash += j.pay; S.gigIncome += j.pay; S.gigsDone++; S.rep = Math.max(0, Math.min(100, S.rep + j.rep)); S.job = null; log('Job done: ' + j.title + '. Paid $' + j.pay + (j.rep ? ' (reputation ' + (j.rep > 0 ? '+' : '') + j.rep + ')' : '') + '.', 'ok'); evt('gig', { pay: j.pay });
  }
  function autoSpec(arch) {
    const av = availParts(S.t); const by = c => av.filter(p => p.cat === c).sort((a, b) => a.price - b.price); const gpuReq = arch.gpu && PART.gpu_5850.rel <= S.t;
    let best = null; const cases = by('case'), hdds = by('hdd'), psus = by('psu'), gpus = by('gpu');
    for (const cpu of by('cpu').filter(c => c.mh >= arch.mh)) for (const mb of by('mobo').filter(m => m.socket === cpu.socket)) for (const ram of by('ram').filter(r => r.type === mb.ram && r.gb >= arch.ram)) {
      const sel = { cpu: cpu.id, mobo: mb.id, ram: ram.id, hdd: hdds[0].id, case: cases[0].id, os: 'os_win', cooler: 'cool_stock', gpus: gpuReq ? [gpus[0].id] : [] };
      for (const ps of psus) { sel.psu = ps.id; if (checkBuild(sel).ok) { const cost = ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'os'].reduce((a, k) => a + PART[sel[k]].price, 0) + sel.gpus.reduce((a, g) => a + PART[g].price, 0); if (!best || cost < best.cost) best = { sel: Object.assign({}, sel, { gpus: sel.gpus.slice() }), cost }; break; } }
    }
    return best;
  }

  // ---------- commands ----------
  function order(items) { // items {partId: qty}
    let total = 0; for (const k in items) total += PART[k].price * items[k];
    if (total > S.cash + 1e-9) return { ok: false, err: 'Not enough cash' };
    for (const k in items) if (PART[k].rel > S.t) return { ok: false, err: PART[k].name + ' is not released yet' };
    S.cash -= total; S.spent += total;
    const nextDay = (rawIdx(S.t) + 1) * 1440 + 9 * 60;
    const id = S.nextOrder++; S.orders.push({ id, items: Object.assign({}, items), at: nextDay, total });
    log('Order #' + id + ' placed ($' + total.toFixed(2) + '). Arrives tomorrow 09:00.', 'info'); evt('order', { id, total });
    return { ok: true, id };
  }
  function buyUpgrade(id) {
    const u = UPG[id]; if (!u || S.upg[id]) return { ok: false, err: 'Already owned' };
    if (CIRCUITS[id]) return { ok: false, err: 'Circuits are installed by hand' };
    if (u.req && !S.upg[u.req]) return { ok: false, err: 'Needs ' + (UPG[u.req] ? UPG[u.req].name : u.req) };
    if (u.lvl && shopLvl() < u.lvl) return { ok: false, err: 'Needs workshop level ' + u.lvl };
    if (u.rel > S.t) return { ok: false, err: 'Not available yet' };
    if (u.cost > S.cash) return { ok: false, err: 'Not enough cash' };
    S.cash -= u.cost; S.spent += u.cost; S.upg[id] = true;
    if (id === 'sw_opt' || id === 'sw_gpu' || id === 'sw_pool') log('Installed: ' + u.name, 'ok'); else log('Bought: ' + u.name, 'ok');
    return { ok: true };
  }

  // ---------- farm essentials: internet, UPS, PDU, security, switches, bags. Ordered on the laptop, delivered next morning ----------
  const FG = { net: 'Internet', ups: 'UPS and batteries', pdu: 'Power distribution', sec: 'Security', sw: 'Network switches', bag: 'Backpack and carts' };
  const FARM = [
    { id: 'net_1', g: 'net', n: 1, name: 'Cable internet, 100 Mbps', cost: 90, lvl: 0, days: 1, desc: 'Stale-share loss 3.5% (was 6%).' },
    { id: 'net_2', g: 'net', n: 2, name: 'Fiber, 1 Gbps', cost: 450, lvl: 1, days: 2, desc: 'Stale-share loss 1.5%.', rel: rel(2011, 1) },
    { id: 'net_3', g: 'net', n: 3, name: 'Business fiber, static IP', cost: 1800, lvl: 2, days: 2, desc: 'Stale-share loss 0.6%.', rel: rel(2013, 1) },
    { id: 'net_4', g: 'net', n: 4, name: 'Dedicated 10G link', cost: 7500, lvl: 3, days: 3, desc: 'Stale-share loss 0.2%. Data-center grade.', rel: rel(2016, 1) },
    { id: 'net_5', g: 'net', n: 5, name: 'Multi-homed 100G transit', cost: 30000, lvl: 4, days: 4, desc: 'No stale-share loss at all.', rel: rel(2020, 1) },
    { id: 'ups_1', g: 'ups', n: 1, name: 'Desktop UPS, 900 VA', cost: 140, lvl: 0, days: 1, desc: 'Rides out grid outages up to 12 min, 600 W load.', w: 600, h: .2 },
    { id: 'ups_2', g: 'ups', n: 2, name: 'Rack UPS, 3 kVA', cost: 900, lvl: 1, days: 2, desc: 'Outages up to 1 h, 2.4 kW load.', w: 2400, h: 1 },
    { id: 'ups_3', g: 'ups', n: 3, name: 'Battery cabinet, 10 kWh', cost: 4200, lvl: 2, days: 3, desc: 'Outages up to 3 h, 8 kW load.', w: 8000, h: 3 },
    { id: 'ups_4', g: 'ups', n: 4, name: 'Battery bank and inverter, 40 kWh', cost: 15000, lvl: 3, days: 4, desc: 'Outages up to 8 h, 30 kW load.', w: 30000, h: 8 },
    { id: 'pdu_1', g: 'pdu', n: 1, name: 'Metered PDU', cost: 60, lvl: 0, days: 1, desc: 'Wiring and conversion waste 4% (was 7%).' },
    { id: 'pdu_2', g: 'pdu', n: 2, name: 'Switched rack PDU', cost: 240, lvl: 1, days: 1, desc: 'Waste 2.5%.' },
    { id: 'pdu_3', g: 'pdu', n: 3, name: 'Smart PDU and monitoring', cost: 900, lvl: 2, days: 2, desc: 'Waste 1.2%.' },
    { id: 'pdu_4', g: 'pdu', n: 4, name: '3-phase busway', cost: 3800, lvl: 3, days: 3, desc: 'Waste 0%.' },
    { id: 'sec_1', g: 'sec', n: 1, name: 'Deadbolt and motion lights', cost: 80, lvl: 0, days: 1, desc: 'Break-in chance x0.55.' },
    { id: 'sec_2', g: 'sec', n: 2, name: 'Camera system, 4 cams', cost: 350, lvl: 0, days: 1, desc: 'Break-in chance x0.3. Half of stolen gear is recovered.' },
    { id: 'sec_3', g: 'sec', n: 3, name: 'Monitored alarm', cost: 1400, lvl: 2, days: 2, desc: 'Break-in chance x0.12. Half recovered.' },
    { id: 'sec_4', g: 'sec', n: 4, name: 'Fence, gate and guard service', cost: 6000, lvl: 3, days: 3, desc: 'Break-in chance x0.03. Most gear recovered.' },
    { id: 'ups_5', g: 'ups', n: 5, name: 'Containerized battery plant, 400 kWh', cost: 90000, lvl: 4, days: 5, desc: 'Outages up to 12 h, 150 kW load.', w: 150000, h: 12 },
    { id: 'pdu_5', g: 'pdu', n: 5, name: 'Branch-metered busway', cost: 15000, lvl: 4, days: 4, desc: 'Waste 0%.' },
    { id: 'sec_5', g: 'sec', n: 5, name: 'Security team and perimeter', cost: 40000, lvl: 4, days: 4, desc: 'Break-in chance x0.01. Nearly all gear recovered.' },
    { id: 'sw_5', g: 'sw', n: 5, name: 'Spine-leaf network fabric', cost: 22000, lvl: 4, days: 5, desc: 'Up to 384 machines.', ports: 384, rel: rel(2011, 6) },
    { id: 'bag_5', g: 'bag', n: 5, name: 'Utility cart train', cost: 3500, lvl: 3, days: 2, desc: 'Backpack +60 slots.', slots: 60 },
    { id: 'sw_6', g: 'sw', n: 6, name: 'Core-and-pod network', cost: 90000, lvl: 4, days: 6, desc: 'Up to 1,536 machines.', ports: 1536, rel: rel(2013, 1) },
    { id: 'sw_7', g: 'sw', n: 7, name: 'Hyperscale leaf-spine fabric', cost: 380000, lvl: 4, days: 8, desc: 'Up to 6,144 machines.', ports: 6144, rel: rel(2016, 1) },
    { id: 'sw_8', g: 'sw', n: 8, name: 'Campus super-spine fabric', cost: 1500000, lvl: 4, days: 10, desc: 'Up to 24,576 machines.', ports: 24576, rel: rel(2020, 1) },
    { id: 'sw_1', g: 'sw', n: 1, name: '8-port switch', cost: 35, lvl: 0, days: 1, desc: 'Up to 8 machines on the network (router only: 4).', ports: 8 },
    { id: 'sw_2', g: 'sw', n: 2, name: '24-port managed switch', cost: 180, lvl: 1, days: 1, desc: 'Up to 24 machines.', ports: 24 },
    { id: 'sw_3', g: 'sw', n: 3, name: '48-port switch, 10G uplinks', cost: 900, lvl: 2, days: 2, desc: 'Up to 48 machines.', ports: 48, rel: rel(2009, 6) },
    { id: 'sw_4', g: 'sw', n: 4, name: 'Core switch stack', cost: 4500, lvl: 3, days: 3, desc: 'Up to 96 machines.', ports: 96, rel: rel(2010, 6) },
    { id: 'bag_1', g: 'bag', n: 1, name: 'Hiking pack', cost: 60, lvl: 0, days: 1, desc: 'Backpack +4 slots.', slots: 4 },
    { id: 'bag_2', g: 'bag', n: 2, name: 'Tactical pack', cost: 180, lvl: 0, days: 1, desc: 'Backpack +10 slots.', slots: 10 },
    { id: 'bag_3', g: 'bag', n: 3, name: 'Duffel and roller cart', cost: 550, lvl: 1, days: 2, desc: 'Backpack +20 slots.', slots: 20 },
    { id: 'bag_4', g: 'bag', n: 4, name: 'Folding cargo trolley', cost: 1500, lvl: 2, days: 2, desc: 'Backpack +36 slots.', slots: 36 },
  ];
  const FI = {}; FARM.forEach(f => FI[f.id] = f);
  const NET_LOSS = [.06, .035, .015, .006, .002, 0], PDU_OVER = [.07, .04, .025, .012, .005, 0], SEC_MULT = [1, .55, .3, .12, .03, .01], PORTS = [4, 8, 24, 48, 96, 384, 1536, 6144, 24576], BAG_PLUS = [0, 4, 10, 20, 36, 60];
  function farm() { if (!S.farm) S.farm = { tiers: {}, orders: [], nextId: 1, outage: null, outages: 0, covered: 0, breakins: 0, lost: 0 }; return S.farm; }
  const ftier = g => (farm().tiers[g] || 0);
  const fpend = g => farm().orders.filter(o => FI[o.id].g === g).length;
  const farmItem = g => FARM.find(f => f.g === g && f.n === ftier(g));
  function portsCap() { let m = 0; for (let r = 0; r < S.racks; r++) { const l = rackHeadLvl(r); m += l >= 2 ? 192 : l >= 1 ? 48 : 0; } return PORTS[ftier('sw')] + m; }
  function masterCount() { let n = 0; for (let r = 0; r < S.racks; r++) if (rackHeadLvl(r) > 0) n++; return n; }
  function masterShare() { let n = 0; for (let r = 0; r < S.racks; r++) if (rackHeadLvl(r) > 0) n++; return S.racks ? n / S.racks : 0; }
  function farmOrder(id) {
    const f = FI[id], F = farm(); if (!f) return { ok: false, err: 'Unknown item' };
    if (ftier(f.g) >= f.n || F.orders.some(o => o.id === id)) return { ok: false, err: 'Already owned or on order' };
    if (ftier(f.g) + fpend(f.g) !== f.n - 1) return { ok: false, err: f.n > 1 ? 'Needs ' + FI[f.g + '_' + (f.n - 1)].name + ' first' : 'Not available' };
    if (shopLvl() < f.lvl) return { ok: false, err: 'Needs workshop level ' + f.lvl };
    if (f.rel && f.rel > S.t) return { ok: false, err: 'Not on the market until ' + fmtDate(f.rel) };
    if (f.cost > S.cash) return { ok: false, err: 'Not enough cash' };
    S.cash -= f.cost; S.spent += f.cost;
    const at = (rawIdx(S.t) + f.days) * 1440 + 9 * 60; F.orders.push({ id, at });
    log('Ordered ' + f.name + ' ($' + f.cost + '). Arrives ' + (f.days === 1 ? 'tomorrow' : 'in ' + f.days + ' days') + ' at 09:00 and gets fitted the same morning.', 'info');
    return { ok: true };
  }
  function farmDeliver(t1) {
    const F = farm(); if (!F.orders.length) return;
    F.orders = F.orders.filter(o => { if (o.at > t1) return true; const f = FI[o.id]; F.tiers[f.g] = Math.max(F.tiers[f.g] || 0, f.n); log('Delivered and fitted: ' + f.name + '.', 'ok'); evt('farm', { id: o.id }); return false; });
  }
  function farmGive(g, n) { const F = farm(); F.tiers[g] = n; F.orders = F.orders.filter(o => FI[o.id].g !== g); }
  function farmSkip() { farm().orders.forEach(o => o.at = S.t); }
  function upsInfo() { const u = farmItem('ups'); return u ? { w: u.w, h: u.h, name: u.name } : { w: 0, h: 0, name: 'none' }; }
  function announceParts() {
    if (S.t < START_T + 1440) return; const a = S.t - 1440; const fresh = PARTS.filter(p => p.rel > a && p.rel <= S.t && !p.free && p.cat !== 'miner' && p.cat !== 'os');
    fresh.forEach(p => log('NEW ON SALE: ' + p.name + ' ($' + p.price + ')' + (p.mh ? ', ' + p.mh + ' MH/s' : p.cpuMH ? '' : ''), 'news'));
    MACH.filter(m => { const r = rel(m[2], m[3]); return r > a && r <= S.t; }).forEach(m => log('NEW MINER ON SALE: ' + m[1] + ' (' + m[4] + ' TH/s, ' + m[5] + ' W)', 'news'));
  }
  function farmDaily() { const F = farm(); if (!F.outage && R() < 0.05 * (S.settings.outageMult == null ? 1 : S.settings.outageMult)) { F.outage = { start: S.t + R() * 1200, dur: Math.round((1 + R() * 5) * 60), on: false, done: false }; } farmBreakin(); }
  function farmOutage(hours) { const F = farm(); F.outage = { start: S.t + 1, dur: Math.round(hours * 60), on: false, done: false }; }
  function outageStep(rs) {
    const F = farm(), o = F.outage; if (!o) return;
    if (!o.on && !o.done && S.t >= o.start) {
      o.on = true; F.outages++; const u = upsInfo(); const dur = o.dur;
      if (u.w >= rs.wall && u.h * 60 >= dur) { o.covered = true; F.covered++; log('GRID OUTAGE (' + (dur / 60).toFixed(1) + ' h). The ' + u.name + ' carried the rig through.', 'ok'); }
      else { o.covered = false; log('GRID OUTAGE for about ' + (dur / 60).toFixed(1) + ' h. The rig is down' + (u.w ? ' (UPS too small for ' + Math.round(rs.wall) + ' W or ' + (dur / 60).toFixed(1) + ' h)' : ' (no UPS)') + '.', 'bad'); if (!S.breaker.tripped) { S.breaker.tripped = true; S.breaker.outage = true; if (S.rig.status === 'running') S.rig.status = 'down'; } }
    }
    if (o.on && S.t >= o.start + o.dur) { if (S.breaker.outage) { S.breaker.outage = false; resetBreaker(); log('Power is back. The rig restarts.', 'ok'); } else if (o.covered) log('Grid power is back.', 'info'); F.outage = null; }
  }
  function farmBreakin(force) {
    const F = farm(), sm = SEC_MULT[ftier('sec')];
    const p = 0.012 * (1 + S.extras.length * .15) * sm * (S.settings.breakinMult == null ? 1 : S.settings.breakinMult);
    if (!force && R() >= p) return null;
    F.breakins++;
    const have = Object.keys(S.inv).filter(k => S.inv[k] > 0 && PART[k]); const stolen = [];
    for (let i = 0; i < 3 && have.length; i++) { const k = have[Math.floor(R() * have.length)]; if (S.inv[k] > 0) { S.inv[k]--; stolen.push(k); } }
    let cashLoss = 0; if (!stolen.length) { cashLoss = Math.min(400, Math.round(S.cash * .02)); S.cash -= cashLoss; }
    const rec = ftier('sec') >= 5 ? .95 : ftier('sec') >= 4 ? .85 : ftier('sec') >= 2 ? .5 : 0; let back = 0;
    stolen.forEach(k => { if (R() < rec) { S.inv[k] = (S.inv[k] || 0) + 1; back++; } });
    const lost = stolen.length - back; F.lost += lost;
    log('BREAK-IN at the garage. ' + (stolen.length ? stolen.length + ' stash part(s) stolen' + (back ? ', ' + back + ' recovered' : '') + '.' : 'Cash taken: $' + cashLoss + '.') + (ftier('sec') < 1 ? ' A deadbolt and lights would help.' : ''), 'bad');
    return { stolen: stolen.length, back, cashLoss };
  }

  // ---------- annex buildings on the lot south of the garage: the garage holds 2 racks, these hold the rest ----------
  const ANNEX = [
    { id: 'shed', name: 'Shed wing', pad: 'padA', racks: 6, cost: 8000, days: 2, lvl: 3, kw: 300, desc: 'Extends the garage south: same walls and floor, own vents. Room for 2 rows of 3 racks (54 machines).' },
    { id: 'wh', name: 'Warehouse wing', pad: 'padB', racks: 4, cost: 38000, days: 5, lvl: 4, kw: 2000, req: 'shed', desc: 'Next wing south, one roof with the shed. Roof extraction fans. Room for 2 rows of 2 racks (36 machines).' },
    { id: 'dc', name: 'Data center', pad: 'padC', racks: 18, cost: 600000, days: 21, lvl: 4, kw: 14000, req: 'wh', gate: 12, desc: 'A separate business across the alley: its own 12 x 27 hall with raised floor, containment and chillers. Room for 6 rows of 3 cabinets (18 cabinets, 648 machines). Needs 12 full racks of mining servers.' },
    { id: 'dcw1', name: 'Data center west 1', pad: 'padW1', racks: 18, cost: 900000, days: 21, lvl: 4, kw: 14000, req: 'dc', desc: 'Expands the hall west: 18 more cabinets under the same roof.' },
    { id: 'dcw2', name: 'Data center west 2', pad: 'padW2', racks: 18, cost: 1500000, days: 28, lvl: 4, kw: 14000, req: 'dcw1', desc: 'Second western expansion: 18 more cabinets.' },
  ];
  const AX = {}; ANNEX.forEach(a => AX[a.id] = a);
  function annex() { if (!S.annex) S.annex = {}; ANNEX.forEach(a => { if (!S.annex[a.id]) S.annex[a.id] = { st: 'none' }; }); return S.annex; }
  const annexDone = id => annex()[id].st === 'done';
  function rackMax() { let n = 2; ANNEX.forEach(a => { if (annexDone(a.id)) n += a.racks; }); return Math.max(n, S ? S.racks : 0); }
  function annexKW() { let k = 0; ANNEX.forEach(a => { if (annexDone(a.id)) k += a.kw; }); return k; }
  function dcGateCount() { let n = 0; for (let r = 0; r < S.racks; r++) if (rackCount(r) >= 9) n++; return n; }
  function annexOrder(id) {
    const a = AX[id], A = annex(); if (!a) return { ok: false, err: 'Unknown building' };
    if (A[id].st !== 'none') return { ok: false, err: 'Already built or under construction' };
    if (a.req && !annexDone(a.req)) return { ok: false, err: 'Needs the ' + AX[a.req].name + ' first' };
    if (shopLvl() < a.lvl) return { ok: false, err: 'Needs workshop level ' + a.lvl };
    if (a.gate) { const n = dcGateCount(); if (n < a.gate) return { ok: false, err: 'The data center needs ' + a.gate + ' racks of mining servers, each holding at least 9 machines (you have ' + n + ').' }; }
    if (a.cost > S.cash) return { ok: false, err: 'Not enough cash' };
    S.cash -= a.cost; S.spent += a.cost; A[id] = { st: 'building', at: S.t + a.days * 1440, from: S.t };
    log('Contractor hired for the ' + a.name + ' ($' + a.cost.toLocaleString() + '). Ready in ' + a.days + ' days.', 'info'); return { ok: true };
  }
  function annexStep(t) { const A = annex(); ANNEX.forEach(a => { const x = A[a.id]; if (x.st === 'building' && t >= x.at) { x.st = 'done'; log('The ' + a.name + ' is finished: room for ' + a.racks + ' more racks.', 'ok'); evt('annex', { id: a.id }); } }); }
  function annexGive(id, on) { annex()[id] = on ? { st: 'done' } : { st: 'none' }; if (!on) { /* keep racks as they are */ } }


  // ---------- SOLAR: field west of the sheds and the data center halls; a tech tree that improves over time ----------
  const SOLAR_SLOTS = 24;
  const SOLAR_TREE = {
    panel: [
      { id: 'p1', name: 'Polycrystalline panels', eff: .15, ppw: 2.4, rel: '2009-01', desc: '15% efficient. Cheap and heavy.' },
      { id: 'p2', name: 'Monocrystalline panels', eff: .19, ppw: 1.6, rel: '2013-01', desc: '19% efficient.' },
      { id: 'p3', name: 'PERC mono panels', eff: .22, ppw: .95, rel: '2017-01', desc: '22% efficient, better in haze.' },
      { id: 'p4', name: 'Bifacial panels', eff: .25, ppw: .62, rel: '2021-01', desc: '25%: also collects reflected light.' },
      { id: 'p5', name: 'Tandem perovskite panels', eff: .30, ppw: .5, rel: '2025-06', desc: '30% efficient. Newest tech.' },
      { id: 'p6', name: 'Tandem gen 2, glass-glass', eff: .33, ppw: .5, rel: '2026-09', desc: '33% efficient, longer life.' },
    ],
    track: [
      { id: 't0', name: 'Fixed mounts', gain: 0, ppw: 0, rel: '2009-01', desc: 'No moving parts.' },
      { id: 't1', name: 'Single-axis trackers', gain: .22, ppw: .14, rel: '2012-01', desc: '+22% output, longer morning and evening.' },
      { id: 't2', name: 'Dual-axis trackers', gain: .34, ppw: .26, rel: '2019-01', desc: '+34% output.' },
      { id: 't3', name: 'AI-steered bifacial trackers', gain: .40, ppw: .34, rel: '2026-06', desc: '+40% output, adjusts per panel row.' },
    ],
    batt: [
      { id: 'b0', name: 'No storage', kwh: 0, cost: 0, rel: '2009-01', desc: 'Solar only runs the farm while the sun is up.' },
      { id: 'b1', name: 'Lead-acid bank', kwh: 600, cost: 150000, rel: '2009-01', desc: '600 kWh.' },
      { id: 'b2', name: 'Li-ion containers', kwh: 2500, cost: 520000, rel: '2014-01', desc: '2.5 MWh.' },
      { id: 'b3', name: 'LFP battery yard', kwh: 7000, cost: 1100000, rel: '2020-01', desc: '7 MWh, long life.' },
      { id: 'b4', name: 'Grid-scale storage', kwh: 22000, cost: 2800000, rel: '2024-06', desc: '22 MWh, runs the farm overnight.' },
      { id: 'b5', name: 'Sodium-ion storage yard', kwh: 60000, cost: 6500000, rel: '2026-03', desc: '60 MWh, cheap cells, no lithium.' },
    ],
    wire: [
      { id: 'w1', name: 'Copper string cabling', kw: 1500, cost: 40000, rel: '2009-01', desc: 'Carries up to 1.5 MW to the farm.' },
      { id: 'w2', name: 'Aluminium DC bus and combiner boxes', kw: 4500, cost: 180000, rel: '2013-01', desc: 'Up to 4.5 MW.' },
      { id: 'w3', name: 'Medium-voltage collector line', kw: 14000, cost: 600000, rel: '2019-01', desc: 'Up to 14 MW, low losses.' },
      { id: 'w4', name: 'High-voltage DC link', kw: 45000, cost: 2400000, rel: '2025-06', desc: 'Up to 45 MW.' },
    ],
    opt: [
      { id: 'o0', name: 'No optimizers', gain: 0, cost: 0, rel: '2009-01', desc: 'Shaded or dirty panels drag the whole string down.' },
      { id: 'o1', name: 'MPPT string optimizers', gain: .06, cost: 90000, rel: '2012-01', desc: '+6% output.' },
      { id: 'o2', name: 'Module-level electronics', gain: .11, cost: 320000, rel: '2020-01', desc: '+11% output and per-panel monitoring.' },
      { id: 'o3', name: 'AI cleaning and fault detection', gain: .15, cost: 850000, rel: '2026-02', desc: '+15% output: robot cleaning, fast fault finding.' },
    ],
    inv: [
      { id: 'i1', name: 'String inverters', kw: 800, cost: 60000, rel: '2009-01', desc: 'Up to 800 kW to the farm.' },
      { id: 'i2', name: 'Central inverter', kw: 3000, cost: 240000, rel: '2013-01', desc: 'Up to 3 MW.' },
      { id: 'i3', name: 'Hybrid inverter plant', kw: 9000, cost: 700000, rel: '2019-01', desc: 'Up to 9 MW.' },
      { id: 'i4', name: 'Utility grid-forming inverters', kw: 30000, cost: 2200000, rel: '2024-09', desc: 'Up to 30 MW.' },
    ],
  };
  const SOLAR_LICENSE = 150000;
  const relT = r => { const [y, m] = r.split('-').map(Number); return dateToT(y, m, 1); };
  function solar() { if (!S.solar) S.solar = { lic: false, slots: 0, built: [], panel: 0, track: 0, batt: 0, inv: 0, wire: 0, opt: 0, chg: 0, genKwh: 0, savedUsd: 0, todayKwh: 0, day: -1, nowKw: 0, usedKw: 0 }; const V = S.solar; if (!V.built) { V.built = []; for (let i = 0; i < SOLAR_SLOTS; i++) V.built.push(i < (V.slots || 0)); } if (V.wire == null) { V.wire = 0; V.opt = 0; } V.slots = V.built.filter(Boolean).length; return V; }
  function solarSlotKW(V) { V = V || solar(); const p = SOLAR_TREE.panel[V.panel], tr = SOLAR_TREE.track[V.track]; return 1000 * p.eff * (1 + tr.gain) * 1.6; }  // nameplate kW per array block with tracking gain
  function solarCapKW() { const V = solar(); return V.slots * solarSlotKW(V); }
  function sunAt(t) { const hr = (t % 1440) / 60, d = rawIdx(t); const yday = (d + 2) % 365.25, season = -Math.cos((yday / 365.25) * 6.2831853); const day = Math.max(0, Math.sin(Math.PI * (hr - 6) / 12)); const w = mulberry32(hash32(S.seed ^ 0x51, d)); const clear = .6 + .4 * w(); const wide = solar().track > 0 ? Math.pow(day, .55) : day; return wide * clear * (.85 + .15 * (season * .5 + .5)); }
  function solarNowKW(t) { const V = solar(); if (!V.lic || !V.slots) return 0; return Math.min(solarCapKW() * sunAt(t) * (1 + SOLAR_TREE.opt[V.opt].gain), SOLAR_TREE.inv[V.inv].kw, SOLAR_TREE.wire[V.wire].kw); }
  function solarBattKWh() { return SOLAR_TREE.batt[solar().batt].kwh; }
  function solarStep(loadKW, dtMin, t, price) {  // returns grid kW still to buy
    const V = solar(); if (!V.lic) return loadKW; const gen = solarNowKW(t), dh = dtMin / 60, cap = solarBattKWh();
    V.nowKw = gen; const direct = Math.min(loadKW, gen); let need = loadKW - direct, surplus = gen - direct;
    if (surplus > 0) { const add = cap > 0 ? Math.min(surplus * dh, cap - V.chg) : 0; V.chg += add; const ex = surplus * dh - add; if (S.biz) biz(); const PW = S.biz && S.biz.power; if (PW && PW.own && ex > 0) { const pay = ex * price * POWER_UP.inter.fac[PW.up.inter] * (powerSpike(t) ? PW.mult : 1); PW.earned += pay; PW.exportKwh += ex; S.cash += pay; } }
    if (need > 0 && V.chg > 0) { const take = Math.min(need * dh, V.chg, SOLAR_TREE.inv[V.inv].kw * dh); V.chg -= take; need -= take / dh; }
    const used = loadKW - need; V.usedKw = used; const kwh = used * dh; V.genKwh += kwh; V.savedUsd += kwh * price; const dy = rawIdx(t); if (V.day !== dy) { V.day = dy; V.todayKwh = 0; } V.todayKwh += kwh;
    return Math.max(0, need);
  }
  function solarSlotKWPlain(i) { return 1000 * SOLAR_TREE.panel[i].eff * 1.6; }
  // installed $/W follows the real market: utility/commercial PV fell from about $4-5/W in 2009-10 to about $1.3/W now (US DOE/NREL benchmarks: 2026 Q1 utility $1.18-1.32, commercial $1.95-2.10 per Wdc)
  const PV_PPW = [4.4, 2.3, 1.4, 1.15, 1.3, 1.35];   // installed cost per W at the release of each panel tier
  const yrsSince = rel => Math.max(0, (S.t - relT(rel)) / 525960);
  const solarItc = () => (S.t < dateToT(2028, 1, 1) ? .7 : 1);   // US 30% investment tax credit, modelled through 2027
  function solarPPW(idx) { const n = SOLAR_TREE.panel[idx]; return PV_PPW[idx] * Math.max(.6, 1 - .06 * yrsSince(n.rel)); }
  const SLOT_COST = idx => Math.round(1000 * SOLAR_TREE.panel[idx].eff * 1.6 * 1000 * solarPPW(idx) * solarItc() / 1000) * 1000;   // one 24th of the field, net of the tax credit
  function solarOptCost(kind, n) { const y = yrsSince(n.rel), f = kind === 'batt' ? Math.max(.45, 1 - .09 * y) : Math.max(.6, 1 - .05 * y); return Math.round(n.cost * f * solarItc() / 1000) * 1000; }
  function solarSlotCost() { const V = solar(); return SLOT_COST(V.panel) + Math.round(solarSlotKWPlain(V.panel) * 1000 * SOLAR_TREE.track[V.track].ppw * solarItc() / 1000) * 1000; }
  function solarBuy(kind, idx) {
    const V = solar(), dc = annex().dc.st === 'done'; if (kind === 'lic') { if (!dc) return { ok: false, err: 'Build the data center first.' }; if (V.lic) return { ok: false, err: 'Already licensed' }; if (S.cash < SOLAR_LICENSE) return { ok: false, err: 'Not enough cash' }; S.cash -= SOLAR_LICENSE; S.spent += SOLAR_LICENSE; V.lic = true; log('Solar permit and interconnect bought. The field west of the wings is yours to build.', 'ok'); return { ok: true }; }
    if (!V.lic) return { ok: false, err: 'Buy the solar permit first.' };
    if (kind === 'slot') { if (V.slots >= SOLAR_SLOTS) return { ok: false, err: 'The field is full' }; let sl = idx; if (sl == null || V.built[sl]) sl = V.built.findIndex(x => !x); const c = solarSlotCost(); if (S.cash < c) return { ok: false, err: 'Not enough cash ($' + c.toLocaleString() + ')' }; S.cash -= c; S.spent += c; V.built[sl] = true; V.slots = V.built.filter(Boolean).length; log('Solar array ' + V.slots + ' of ' + SOLAR_SLOTS + ' built (' + Math.round(solarSlotKW(V)) + ' kW peak).', 'ok'); return { ok: true }; }
    const arr = SOLAR_TREE[kind]; if (!arr || !arr[idx]) return { ok: false, err: 'Unknown upgrade' }; if (relT(arr[idx].rel) > S.t) return { ok: false, err: 'Not available until ' + arr[idx].rel };
    if (V[kind] >= idx) return { ok: false, err: 'You already have that or better' }; const c = solarCost(kind, idx);
    if (S.cash < c) return { ok: false, err: 'Not enough cash ($' + c.toLocaleString() + ')' }; S.cash -= c; S.spent += c; V[kind] = idx; log(arr[idx].name + ' installed ($' + c.toLocaleString() + ').', 'ok'); return { ok: true, cost: c };
  }
  function solarCost(kind, idx) { const V = solar(), arr = SOLAR_TREE[kind]; return kind === 'panel' ? Math.round(V.slots * (SLOT_COST(idx) - SLOT_COST(V.panel) * .2)) : kind === 'track' ? Math.round(V.slots * solarSlotKWPlain(V.panel) * 1000 * arr[idx].ppw * solarItc() / 1000) * 1000 : solarOptCost(kind, arr[idx]); }


  // ---------- DATA CENTER UTILITIES, OUTAGES AND HOSTING ----------
  const UTIL = {
    grid: [
      { id: 'g0', name: 'Shared garage feed', kw: 30, cost: 0, rel: '2009-01', desc: '30 kW. Enough for one cabinet.' },
      { id: 'g1', name: 'Commercial 3-phase service', kw: 150, cost: 40000, rel: '2009-01', desc: '150 kW.' },
      { id: 'g2', name: 'Pad-mount transformer', kw: 450, cost: 120000, rel: '2009-06', desc: '450 kW.' },
      { id: 'g3', name: 'Private substation (2 MVA)', kw: 1800, cost: 450000, rel: '2013-01', desc: '1.8 MW.' },
      { id: 'g4', name: 'Substation (8 MVA)', kw: 7200, cost: 1600000, rel: '2018-01', desc: '7.2 MW.' },
      { id: 'g5', name: 'High-voltage feed (30 MVA)', kw: 27000, cost: 5000000, rel: '2022-01', desc: '27 MW.' },
      { id: 'g6', name: 'Dedicated 138 kV substation', kw: 120000, cost: 18000000, rel: '2022-01', desc: '120 MW.' },
      { id: 'g7', name: 'Campus power plant tie (500 MW)', kw: 500000, cost: 70000000, rel: '2022-01', desc: '500 MW for a hyperscale campus.' },
    ],
    cool: [
      { id: 'c0', name: 'Wall fans', kw: 25, pue: 1.9, cost: 0, rel: '2009-01', desc: '25 kW of heat. PUE 1.9.' },
      { id: 'c1', name: 'CRAC units', kw: 150, pue: 1.6, cost: 60000, rel: '2009-01', desc: '150 kW. PUE 1.6.' },
      { id: 'c2', name: 'Rooftop chillers', kw: 600, pue: 1.4, cost: 240000, rel: '2011-01', desc: '600 kW. PUE 1.4.' },
      { id: 'c3', name: 'Containment and chilled water', kw: 2400, pue: 1.25, cost: 900000, rel: '2015-01', desc: '2.4 MW. PUE 1.25.' },
      { id: 'c4', name: 'Rear-door liquid cooling', kw: 9000, pue: 1.12, cost: 3200000, rel: '2021-01', desc: '9 MW. PUE 1.12.' },
      { id: 'c5', name: 'Immersion cooling halls', kw: 40000, pue: 1.06, cost: 14000000, rel: '2023-01', desc: '40 MW. PUE 1.06.' },
      { id: 'c6', name: 'Campus chilled-water loop', kw: 160000, pue: 1.04, cost: 55000000, rel: '2025-01', desc: '160 MW. PUE 1.04.' },
    ],
    gen: [
      { id: 'n0', name: 'No backup', kw: 0, cost: 0, rel: '2009-01', desc: 'Outages take the hall down.' },
      { id: 'n1', name: 'Diesel generator', kw: 500, cost: 80000, rel: '2009-01', desc: '500 kW backup.' },
      { id: 'n2', name: 'Diesel generator set', kw: 1800, cost: 260000, rel: '2012-01', desc: '1.8 MW backup.' },
      { id: 'n3', name: 'Gas turbine plant', kw: 7000, cost: 1100000, rel: '2016-01', desc: '7 MW backup, long runtime.' },
      { id: 'n4', name: 'Turbine farm', kw: 40000, cost: 9000000, rel: '2019-01', desc: '40 MW backup.' },
      { id: 'n5', name: 'Campus microgrid', kw: 200000, cost: 48000000, rel: '2024-01', desc: '200 MW backup.' },
    ],
  };
  function util() { if (!S.util) S.util = { grid: 0, cool: 0, gen: 0, outageUntil: 0, outages: 0, downMin: 0 }; return S.util; }
  const dcDone = () => annex().dc.st === 'done';
  function dcUpdate(rs) {
    if (!dcDone()) { S.dc = { itKW: 0, capKW: 0, coolKW: 0, thr: 1, pue: 1, over: 0, outage: false }; return; }
    const U = util(); let it = 0; rs.units.forEach(u => { if (u.rack >= 12) it += (u.w || 0) / 1000; }); 
    const gen = UTIL.gen[U.gen].kw, cool = UTIL.cool[U.cool], out = S.t < U.outageUntil; const sol = solarNowKW(S.t);
    const cap = (out ? 0 : UTIL.grid[U.grid].kw) + gen + sol; const pue = cool.pue, load = it * pue;
    let itC = 0; rs.units.forEach(u => { if (u.rack >= 12) itC += (u.w || 0) / 1000 * (1 - rackCoolFrac(u.rack)); });
    const thr = it <= 0 ? 1 : Math.min(1, cap / Math.max(1e-6, load), cool.kw / Math.max(1e-6, itC));
    S.dc = { itKW: it, capKW: cap, coolKW: cool.kw, thr, pue, over: it * (pue - 1), outage: out };
  }
  function utilBuy(kind, idx) {
    if (!dcDone()) return { ok: false, err: 'Build the data center first.' }; const U = util(), arr = UTIL[kind], n = arr && arr[idx]; if (!n) return { ok: false, err: 'Unknown upgrade' };
    if (relT(n.rel) > S.t) return { ok: false, err: 'Not available until ' + n.rel }; if (U[kind] >= idx) return { ok: false, err: 'You already have that or better' };
    if (S.cash < n.cost) return { ok: false, err: 'Not enough cash ($' + n.cost.toLocaleString() + ')' }; S.cash -= n.cost; S.spent += n.cost; U[kind] = idx; log(n.name + ' installed ($' + n.cost.toLocaleString() + ').', 'ok'); return { ok: true };
  }
  function utilDaily() {
    if (!dcDone()) return; const U = util(), r = mulberry32(hash32(S.seed ^ 0x3C, rawIdx(S.t)));
    if (r() < 0.035) { const h = 1 + Math.floor(r() * 6); U.outageUntil = S.t + h * 60; U.outages++; const gen = UTIL.gen[U.gen].kw; log('GRID OUTAGE at the data center for about ' + h + ' h. ' + (gen ? 'Backup power is carrying ' + gen + ' kW.' : 'No backup power: the hall is down.'), 'bad'); }
  }


  // ---------- BUSINESSES: unlocked with cash after couriers are maxed ----------
  const BIZ_COST = 500000;
  function bizReady() { const c = cst(); return c.drivers.length >= 12 && drvMax() >= 12; }
  function biz() {
    if (!S.biz) S.biz = {
      power: { own: false, earned: 0, exportKwh: 0, spikes: 0, curtail: true, start: 0, until: 0, mult: 1, curtKwh: 0, up: { contract: 0, inter: 0, batt: 0, fcst: 0 }, chg: 0, battKwh: 0, capPaid: 0 },
      pool: { own: false, tier: 0, th: 0, rep: 20, mkt: 0, feeBtc: 0, earned: 0, days: 0, bad: 0 },
      cons: { own: false, rep: 0, staff: [], jobs: [], offers: [], offDay: -1, earned: 0, done: 0, nextId: 1, auto: false, wages: 0 },
      trade: { own: false, desk: 0, traders: 0, nav: 0, hwm: 0, earned: 0, days: 0, strat: 'arb', research: 0, hist: [], dep: 0, wages: 0, shocks: 0 },
    };
    { const pw = S.biz.power; if (!pw.up) { pw.up = { contract: 0, inter: 0, batt: 0, fcst: 0 }; pw.chg = 0; pw.battKwh = 0; pw.capPaid = 0; } }
    return S.biz;
  }
  // office annex west of the garage: one desk per owned business, in the order they were opened
  function officeSlots() { const B = biz(); if (!B.order) B.order = []; for (const id of ['trade', 'cons', 'pool', 'power']) if (B[id].own && !B.order.includes(id)) B.order.push(id); return B.order.filter(id => B[id] && B[id].own); }
  function bizUnlock(id) {
    const B = biz(), b = B[id]; if (!b) return { ok: false, err: 'Unknown business' }; if (b.own) return { ok: false, err: 'You already own this business' };
    if (!bizReady()) return { ok: false, err: 'Max out your courier business first (12 drivers).' }; if (S.cash < BIZ_COST) return { ok: false, err: 'You need $500,000 cash.' };
    S.cash -= BIZ_COST; S.spent += BIZ_COST; b.own = true; officeSlots(); log('New business opened: ' + ({ power: 'Power export and curtailment', pool: 'Mining pool operator', cons: 'Analytics consultancy', trade: 'Crypto trading firm' }[id]) + '.', 'ok'); return { ok: true };
  }
  // 1. power export and curtailment
  function powerSpike(t) { const P = biz().power; return t >= P.start && t < P.until; }
  function curtailNow(t) { const P = biz().power; return P.own && P.curtail && powerSpike(t); }
  // grid operations upgrades (the power business levels up here)
  const POWER_UP = {
    contract: { name: 'Utility contracts', tiers: [['Spot market only', 0], ['Demand-response program', 120000], ['Preferred curtailment contract', 450000], ['Grid reliability partner', 1500000]], fac: [.7, .8, .9, 1.0], capd: [0, .6, 1.4, 2.6], desc: 'Pays more for every kWh you curtail, plus a daily capacity payment per kW of rig load when curtailing is on.' },
    inter: { name: 'Grid interconnect', tiers: [['Residential tie', 0], ['Commercial service', 100000], ['Substation tap', 350000], ['Transmission interconnect', 1200000]], fac: [.55, .65, .75, .85], desc: 'Raises the share of the power price you get for exported solar.' },
    batt: { name: 'Grid battery bank', tiers: [['None', 0], ['Container battery (500 kWh)', 40000], ['Battery yard (3 MWh)', 160000], ['Grid-scale storage (15 MWh)', 600000]], kwh: [0, 500, 3000, 15000], desc: 'Charges from the grid at night (60% of the price) and sells into price spikes at 90% of the spike price.' },
    fcst: { name: 'Grid forecasting desk', tiers: [['None', 0], ['Day-ahead price feed', 30000], ['Three-day outlook', 90000], ['Weekly outlook and alerts', 250000]], days: [0, 1, 3, 7], desc: 'Shows when the next price spikes hit so you can plan batteries and maintenance.' },
  };
  const powerFac = () => POWER_UP.contract.fac[biz().power.up.contract];
  function powerBuy(k) { const P = biz().power, d = POWER_UP[k]; if (!P.own || !d) return { ok: false, err: 'Open the power business first' }; const L = P.up[k]; if (L >= 3) return { ok: false, err: 'Already maxed' }; const c = d.tiers[L + 1][1]; if (S.cash < c) return { ok: false, err: 'You need $' + c.toLocaleString() }; S.cash -= c; S.spent += c; P.up[k] = L + 1; log('Power business upgrade: ' + d.tiers[L + 1][0] + '.', 'ok'); return { ok: true }; }
  function spikeFor(di) { const r = mulberry32(hash32(S.seed ^ 0x9E, di)); if (r() < 0.12) { const st = di * 1440 + (12 + Math.floor(r() * 8)) * 60; return { start: st, until: st + (2 + Math.floor(r() * 4)) * 60, mult: 3 + Math.floor(r() * 7) }; } return null; }
  function powerForecast() { const P = biz().power, n = POWER_UP.fcst.days[P.up.fcst], out = []; for (let i = 0; i <= n; i++) { const sp = spikeFor(rawIdx(S.t) + i); if (sp && sp.until > S.t) out.push(sp); } return out; }
  function powerDaily(rs) {
    const P = biz().power; if (!P.own) return; const sp = spikeFor(rawIdx(S.t));
    if (sp) { P.start = sp.start; P.until = sp.until; P.mult = sp.mult; P.spikes++; log('Grid price spike today from ' + fmtTime(P.start) + ' to ' + fmtTime(P.until) + ': power pays ' + P.mult + 'x. ' + (P.curtail ? 'Mining will pause and you get paid for the power.' : 'Curtailing is off.'), 'info'); }
    const cd = POWER_UP.contract.capd[P.up.contract]; if (cd > 0 && P.curtail && rs && rs.wall > 0) { const pay = rs.wall / 1000 * cd; P.earned += pay; P.capPaid += pay; S.cash += pay; }
  }
  function powerBattStep(dt, t, price) {
    if (!S.biz) return; biz(); const P = S.biz.power; if (!P || !P.own || !P.up.batt) return; const cap = POWER_UP.batt.kwh[P.up.batt], dh = dt / 60, hr = (t % 1440) / 60; P.battKwh = cap;
    if (powerSpike(t)) { const sell = Math.min(P.chg, cap / 3 * dh); if (sell > 0) { const pay = sell * price * P.mult * .9; P.chg -= sell; P.earned += pay; S.cash += pay; } }
    else if (hr < 6 && P.chg < cap) { const add = Math.min(cap - P.chg, cap / 6 * dh), cost = add * price * .6; P.chg += add; const c2 = Math.min(S.cash, cost); S.cash -= c2; P.earned -= c2; }
  }
  function powerStepPay(loadKW, dt, price) { if (S.biz) biz(); const P = S.biz && S.biz.power; if (!P || !P.own) return; const kwh = loadKW * dt / 60, pay = kwh * price * P.mult * powerFac(); P.curtKwh += kwh; P.earned += pay; S.cash += pay; }
  // 3. mining pool operator
  const POOL_TIERS = [
    { id: 'pt0', name: 'Single pool server', cap: 0.0005, fee: .010, cost: 0, rel: '2009-01', run: 150 },
    { id: 'pt1', name: 'Stratum server cluster', cap: 0.004, fee: .013, cost: 150000, rel: '2010-12', run: 600 },
    { id: 'pt2', name: 'Multi-region pool', cap: 0.02, fee: .017, cost: 700000, rel: '2013-01', run: 2500 },
    { id: 'pt3', name: 'Global pool network', cap: 0.07, fee: .021, cost: 3000000, rel: '2017-01', run: 9000 },
    { id: 'pt4', name: 'Pool exchange platform', cap: 0.16, fee: .025, cost: 11000000, rel: '2021-01', run: 30000 },
  ];
  POOL_TIERS.push({ id: 'pt5', name: 'Sovereign pool alliance', cap: 0.30, fee: .027, cost: 40000000, rel: '2024-01', run: 90000 }, { id: 'pt6', name: 'Planetary pool exchange', cap: 0.50, fee: .029, cost: 140000000, rel: '2026-01', run: 260000 });
  const POOL_LVL = [0, 40, 120, 260, 480, 800];   // days of operation per pool level
  function poolLevel() { const P = biz().pool; let l = 0; for (let i = 0; i < POOL_LVL.length; i++) if ((P.days | 0) >= POOL_LVL[i]) l = i; return l; }
  const poolElite = () => biz().pool.rep >= 99.5;   // 100 / 100 reputation: upgrades cost 15% less, new perks
  const poolDisc = () => poolElite() ? .85 : 1;
  const POOL_UP = {
    dos: { name: 'DDoS protection', desc: 'Outages and attacks hurt your reputation less.', tiers: [['None', 0, 0], ['Scrubbing service', 120000, 0], ['Anycast network', 600000, 2], ['Sovereign shield', 3000000, 4]], eff: [1, .7, .45, .25] },
    support: { name: 'Member support team', desc: 'Reputation grows faster each day you stay online.', tiers: [['Forum moderator', 0, 0], ['Support desk', 90000, 1], ['24/7 operations centre', 500000, 3], ['Account managers', 2500000, 5]], eff: [1, 1.3, 1.7, 2.2] },
    api: { name: 'Miner API and app', desc: 'More hashrate joins your pool.', tiers: [['Web dashboard', 0, 0], ['Public API', 150000, 1], ['Mobile app', 800000, 3], ['Smart routing', 4000000, 5]], eff: [1, 1.12, 1.28, 1.5] },
    payout: { name: 'Payout engine', desc: 'Better payout schemes let you keep a higher fee.', tiers: [['Proportional', 0, 0], ['PPLNS', 100000, 2], ['FPPS', 700000, 4], ['FPPS+ with insurance fund', 3500000, 5]], eff: [1, 1.06, 1.12, 1.2] },
  };
  function poolUpBuy(k) { const P = biz().pool, d = POOL_UP[k]; if (!P.own || !d) return { ok: false, err: 'Unavailable' }; if (!P.up) P.up = {}; const L = P.up[k] | 0, nx = d.tiers[L + 1]; if (!nx) return { ok: false, err: 'Maxed' }; if (poolLevel() < nx[2]) return { ok: false, err: 'Needs pool level ' + nx[2] }; const c = Math.round(nx[1] * poolDisc() / 1000) * 1000; if (S.cash < c) return { ok: false, err: 'Not enough cash ($' + c.toLocaleString() + ')' }; S.cash -= c; S.spent += c; P.up[k] = L + 1; log('Pool upgrade: ' + nx[0] + ' ($' + c.toLocaleString() + ').', 'ok'); return { ok: true }; }
  const poolUpL = k => { const P = biz().pool; return (P.up && P.up[k]) | 0; };
  const POOL_MKT = [[0, 'No marketing', 0, 1], [1, 'Forum ads', 150, 1.25], [2, 'Sponsorships', 700, 1.6], [3, 'Global campaign', 3000, 2.2]];
  function poolBuy(idx) { const P = biz().pool, n = POOL_TIERS[idx]; if (!P.own) return { ok: false, err: 'Unlock the business first' }; if (!n || P.tier >= idx) return { ok: false, err: 'You already have that or better' }; if (relT(n.rel) > S.t) return { ok: false, err: 'Not available until ' + n.rel }; if (poolLevel() < Math.max(0, idx - 1)) return { ok: false, err: 'Needs pool level ' + (idx - 1) }; const pc = Math.round(n.cost * poolDisc() / 1000) * 1000; if (S.cash < pc) return { ok: false, err: 'Not enough cash ($' + pc.toLocaleString() + ')' }; S.cash -= pc; S.spent += pc; P.tier = idx; log(n.name + ' online.', 'ok'); return { ok: true }; }
  function poolDaily(rs) {
    const P = biz().pool; if (!P.own) return; const t = POOL_TIERS[P.tier], up = !!(rs && rs.clientUp), mk = POOL_MKT[P.mkt];
    P.rep = Math.max(0, Math.min(100, P.rep + (up ? .5 * POOL_UP.support.eff[poolUpL('support')] : -3 * POOL_UP.dos.eff[poolUpL('dos')]))); if (!up) P.bad++;
    const target = netTH(S.t) * t.cap * Math.pow(P.rep / 100, 1.2) * mk[3] * POOL_UP.api.eff[poolUpL('api')] * (poolElite() ? 1.08 : 1); P.th += (target - P.th) * .12; P.days++;
    const perTH = 144 * blockReward(S.t) / Math.max(1e-9, netTH(S.t)), r = mulberry32(hash32(S.seed ^ 0x4F, rawIdx(S.t))), luck = .85 + r() * .3;
    const fee = P.th * perTH * t.fee * POOL_UP.payout.eff[poolUpL('payout')] * luck, cost = t.run + mk[2]; S.btc += fee; S.btcLife += 0; P.feeBtc += fee; const usd = fee * Math.max(0, priceAt(S.t)); P.earned += usd; S.cash -= Math.min(S.cash, cost); S.spent += cost;
  }
  // 6. analytics consultancy
  const CONS_ROLES = [{ id: 'jr', name: 'Junior analyst', skill: 1, wage: 90, hire: 2000 }, { id: 'sr', name: 'Senior analyst', skill: 2.5, wage: 220, hire: 8000 }, { id: 'ld', name: 'Lead data engineer', skill: 5, wage: 450, hire: 25000 }];
  const CONS_JOBS = [['Dashboard rebuild', 'a regional retailer'], ['Churn model', 'a telecom'], ['Data pipeline migration', 'a logistics firm'], ['Campaign analytics', 'an ad agency'], ['Forecasting model', 'a mining supplier'], ['Warehouse redesign', 'a bank'], ['AI reporting assistant', 'a hospital group']];
  const CONS_XP = [0, 2, 5, 9, 14, 20, 28, 38, 50, 65];   // jobs completed needed for level 0..9 (+6% skill each)
  const consLvl = m => { let l = 0; for (let i = 0; i < CONS_XP.length; i++) if ((m.done | 0) >= CONS_XP[i]) l = i; return l; };
  const consSkill = m => CONS_ROLES.find(x => x.id === m.role).skill * (1 + .06 * consLvl(m));
  function consTeamSkill() { return biz().cons.staff.reduce((a, m) => a + consSkill(m), 0); }
  function consStaffMax() { return Math.min(25, 3 + Math.floor(biz().cons.rep / 10)); }
  function consHire(role) { const C = biz().cons, r = CONS_ROLES.find(x => x.id === role); if (!C.own) return { ok: false, err: 'Unlock the business first' }; if (C.staff.length >= consStaffMax()) return { ok: false, err: 'Office is full (' + consStaffMax() + '). Reputation opens more desks.' }; if (S.cash < r.hire) return { ok: false, err: 'Not enough cash' }; S.cash -= r.hire; S.spent += r.hire; C.staff.push({ id: C.nextId++, role, busy: 0 }); return { ok: true }; }
  function consSyn() { const C = biz().cons; let q = 0; C.staff.forEach(m => { q += m.role === 'sr' ? .03 : m.role === 'ld' ? .06 : 0; }); return Math.min(.4, q); }
  function consPromote(id) { const C = biz().cons, m = C.staff.find(x => x.id === id); if (!m) return { ok: false, err: 'Not found' }; if (m.busy) return { ok: false, err: 'Busy on a project' }; const k = CONS_ROLES.findIndex(x => x.id === m.role), nx = CONS_ROLES[k + 1]; if (!nx) return { ok: false, err: 'Already at the top' }; const cost = Math.round(nx.hire * .5); if (S.cash < cost) return { ok: false, err: 'Promotion costs $' + cost.toLocaleString() }; S.cash -= cost; S.spent += cost; m.role = nx.id; log('Analyst promoted to ' + nx.name + '.', 'ok'); return { ok: true }; }
  function consFire(id) { const C = biz().cons; const m = C.staff.find(x => x.id === id); if (!m || m.busy) return { ok: false, err: 'Busy on a project' }; C.staff = C.staff.filter(x => x.id !== id); return { ok: true }; }
  function consOffers() {
    const C = biz().cons, di = rawIdx(S.t); if (C.offDay === di) return C.offers; const r = mulberry32(hash32(S.seed ^ 0xC0, di)), yrs = Math.max(0, (S.t - START_T) / 525960), out = [];
    for (let i = 0; i < 3; i++) { const j = CONS_JOBS[Math.floor(r() * CONS_JOBS.length)], big = i === 2 ? 2.2 : 1, need = Math.round((2 + Math.floor(r() * 5) * big + C.rep / 12) * (1 + consTeamSkill() / 14) * 2) / 2, days = 4 + Math.floor(r() * 12); out.push({ id: 'c' + di + '_' + i, title: j[0], client: j[1], need, days, pay: Math.round(need * days * 150 * (1 + yrs * .1) * (1 + C.rep / 60) / 100) * 100 }); }
    C.offers = out; C.offDay = di; return out;
  }
  function consAccept(id) {
    const C = biz().cons, o = C.offers.find(x => x.id === id); if (!o) return { ok: false, err: 'Offer expired' }; const free = C.staff.filter(m => !m.busy).sort((a, b) => consSkill(b) - consSkill(a));
    const pick = []; let sum = 0; for (const m of free) { if (sum >= o.need) break; pick.push(m); sum += consSkill(m); } if (sum < o.need) return { ok: false, err: 'Not enough free analyst skill (need ' + o.need + ', free ' + sum.toFixed(1) + ')' };
    pick.forEach(m => m.busy = o.days); C.jobs.push({ id: o.id, title: o.title, client: o.client, left: o.days, pay: o.pay, crew: pick.map(m => m.id) }); C.offers = C.offers.filter(x => x !== o); return { ok: true };
  }
  function consDaily() {
    const C = biz().cons; if (!C.own) return; let w = 0; C.staff.forEach(m => { w += CONS_ROLES.find(x => x.id === m.role).wage; }); S.cash -= Math.min(S.cash, w); S.spent += w; C.wages += w;
    C.jobs.slice().forEach(j => { j.left--; if (j.left <= 0) { const pay = Math.round(j.pay * (1 + consSyn())); S.cash += pay; C.earned += pay; j.pay = pay; C.done++; C.rep = Math.min(100, C.rep + 1.6); C.staff.forEach(m => { if (j.crew.includes(m.id)) { m.busy = 0; const l0 = consLvl(m); m.done = (m.done | 0) + 1; if (consLvl(m) > l0) log('A consultant reached level ' + consLvl(m) + ' (skill x' + (1 + .06 * consLvl(m)).toFixed(2) + ').', 'ok'); } }); C.jobs = C.jobs.filter(x => x !== j); log('Consulting project done for ' + j.client + ': ' + j.title + '. Paid $' + j.pay.toLocaleString() + '.', 'ok'); } else C.staff.forEach(m => { if (j.crew.includes(m.id)) m.busy = j.left; }); });
    if (C.auto) { consOffers().slice().sort((a, b) => b.pay / b.need - a.pay / a.need).forEach(o => { consAccept(o.id); }); }
  }
  // 4. crypto trading firm
  const TRADE_STRAT = {
    arb: { name: 'Exchange arbitrage', desk: 0, mu: .0015, sd: .0012, beta: 0, desc: 'Small steady edge, rare liquidity shocks.' },
    mm: { name: 'Market making', desk: 1, mu: .0022, sd: .0035, beta: 0, desc: 'Earns spread, wider swings.' },
    quant: { name: 'Quant momentum', desk: 2, mu: .0012, sd: .0045, beta: .5, desc: 'Follows trends, half BTC exposure.' },
    macro: { name: 'Macro and derivatives', desk: 3, mu: .0008, sd: .011, beta: 1.6, desc: 'Leveraged BTC views. High risk, high reward.' },
  };
  const TRADE_DESK = [{ name: 'Seed desk', cost: 0, rel: '2009-01' }, { name: 'Quant team', cost: 400000, rel: '2012-01' }, { name: 'Algo cluster', cost: 1500000, rel: '2016-01' }, { name: 'Macro and derivatives desk', cost: 5000000, rel: '2020-01' }];
  const TRADE_RESEARCH = [[0, 'No research', 0, 0], [1, 'Data feeds', 300, .00015], [2, 'Research team', 1200, .0003], [3, 'ML lab', 4000, .0005]];
  const T_FIRST = ['Mia', 'Leo', 'Priya', 'Jon', 'Ava', 'Kai', 'Noor', 'Sam', 'Zoe', 'Raj', 'Eli', 'Tess', 'Omar', 'Ines', 'Finn', 'Yuki', 'Dara', 'Luca', 'Nia', 'Hugo', 'Sana', 'Troy', 'Vera', 'Milo', 'Aria', 'Bram', 'Cleo', 'Dev', 'Esme', 'Felix', 'Greta', 'Hana', 'Ivo', 'Jade', 'Kofi', 'Lena', 'Marco', 'Nell', 'Otis', 'Pia', 'Quin', 'Rhea', 'Seth', 'Tara', 'Uma', 'Vik', 'Wes', 'Xena', 'Yara', 'Zane', 'Abel', 'Bea', 'Cruz', 'Dina'], T_LAST = ['Park', 'Cole', 'Shah', 'Reyes', 'Novak', 'Kerr', 'Ito', 'Voss', 'Lund', 'Diaz', 'Hale', 'Ford', 'Moss', 'Cruz', 'Bell', 'Roy', 'Adler', 'Brandt', 'Chen', 'Duarte', 'Ekwueme', 'Fischer', 'Gupta', 'Haas', 'Iyer', 'Jansen', 'Khan', 'Laurent', 'Mori', 'Nash', 'Okafor', 'Petrov', 'Quist', 'Rossi', 'Sato', 'Tan', 'Ueda', 'Varga', 'Wolfe', 'Yilmaz', 'Zhou', 'Abbott', 'Byrne', 'Costa'];
  const T_LVL = [['Trader', 150, 1, 0], ['Senior trader', 260, 1.5, 15000], ['Head trader', 420, 2, 40000]];
  const tradeSyn = () => { const R = tradeRoster(); let q = 0; for (const t of R) q += (t.lvl | 0) * (t.lvl | 0 ? 1 : 0); return Math.min(.003, q * .0003); };   // daily return bonus every trader gets from senior people on the floor
  const tradeSeniors = () => tradeRoster().reduce((a, t) => a + ((t.lvl | 0) > 0 ? 1 : 0), 0);
  const tradeWages = () => tradeRoster().reduce((a, t) => a + T_LVL[t.lvl | 0][1], 0);
  const ALLOC_OPT = [[1, 2, 3], [1, 2, 3, 4], [1, 2, 3, 5, 8]];   // capital multipliers you may set per level (Trader, Senior, Head)
  const allocW = t => { const T = biz().trade, l = t.lvl | 0; return Math.max(1, (T.alloc && T.alloc[l]) || 1); };
  function tradeAlloc(l, w) { const T = biz().trade; if (!ALLOC_OPT[l] || !ALLOC_OPT[l].includes(w)) return { ok: false, err: 'Not an option' }; T.alloc = T.alloc || [1, 1, 1]; T.alloc[l] = w; return { ok: true }; }
  const tradeCap = () => { const T = biz().trade, R = T.roster || []; const n = T.roster ? R.reduce((a, t) => a + T_LVL[t.lvl | 0][2] * Math.pow(allocW(t), .85), 0) : T.traders; return n * 250000 * (1 + T.desk * .8); };
  function tradePromote(id) { const R = tradeRoster(), t = R.find(x => x.id === id); if (!t) return { ok: false, err: 'Trader not found' }; const L = t.lvl | 0; if (L >= 2) return { ok: false, err: 'Already at the top' }; const nx = T_LVL[L + 1]; if (t.days < 30) return { ok: false, err: 'Needs 30 days on the desk first' }; if (S.cash < nx[3]) return { ok: false, err: 'Promotion costs ' + '$' + nx[3].toLocaleString() }; S.cash -= nx[3]; S.spent += nx[3]; t.lvl = L + 1; log(t.name + ' promoted to ' + nx[0] + '.', 'ok'); return { ok: true }; }
  function traderName(r) {
    const T = biz().trade; if (!T.nameHist) T.nameHist = (tradeRoster() || []).map(t => t.name); const used = new Set(T.nameHist);
    for (let i = 0; i < 80; i++) { const n = T_FIRST[Math.floor(r() * T_FIRST.length)] + ' ' + T_LAST[Math.floor(r() * T_LAST.length)]; if (!used.has(n)) { T.nameHist.push(n); return n; } }
    for (let i = 0; i < 400; i++) { const n = T_FIRST[Math.floor(r() * T_FIRST.length)] + ' ' + String.fromCharCode(65 + Math.floor(r() * 26)) + '. ' + T_LAST[Math.floor(r() * T_LAST.length)]; if (!used.has(n)) { T.nameHist.push(n); return n; } }
    const n = 'Trader ' + (T.nameHist.length + 1); T.nameHist.push(n); return n;
  }
  function newTrader(seedA) { const T = biz().trade, r = mulberry32(hash32(S.seed ^ 0x7A, seedA)), sk = Math.max(.05, Math.min(.95, .5 + (r() + r() + r() - 1.5) * .42)); return { id: T.nid++, name: traderName(r), skill: sk, since: S.t, pnl: 0, days: 0, win: 0, loss: 0, cd: 0, last: 0 }; }
  function tradeRoster() { const T = biz().trade; if (!T.roster) { T.roster = []; T.alum = []; T.nid = 1; T.cands = []; T.cDay = -1; for (let i = 0; i < (T.traders || 0); i++) T.roster.push(newTrader(900 + i)); } T.traders = T.roster.length; return T.roster; }
  function tradeCands() {   // three applicants a day; the star rating is only a noisy read on real skill
    const T = biz().trade; tradeRoster(); const di = rawIdx(S.t); if (T.cDay === di && T.cands.length) return T.cands;
    T.cDay = di; T.cands = []; for (let i = 0; i < 3; i++) { const sd = di * 7 + i + (T.reroll | 0) * 1000, t = newTrader(sd), r = mulberry32(hash32(S.seed ^ 0x5C, sd)), est = Math.max(0, Math.min(1, t.skill + (r() - .5) * .5)); t.stars = Math.max(1, Math.min(5, Math.round(1 + est * 4))); T.cands.push(t); } return T.cands;
  }
  function tradeHire(i) { const T = biz().trade; if (!T.own) return { ok: false, err: 'Unlock the business first' }; const R = tradeRoster(); if (R.length >= 40) return { ok: false, err: 'Desk is full' }; if (S.cash < 3000) return { ok: false, err: 'Not enough cash' }; const c = tradeCands(), t = c[i | 0]; if (!t) return { ok: false, err: 'That applicant is gone' }; S.cash -= 3000; S.spent += 3000; c.splice(i | 0, 1); t.since = S.t; delete t.stars; R.push(t); T.traders = R.length; return { ok: true, name: t.name }; }
  function tradeFire(id) { const T = biz().trade, R = tradeRoster(); if (!R.length) return { ok: false, err: 'No traders' }; let k = R.findIndex(x => x.id === id); if (k < 0) { k = 0; R.forEach((x, j) => { if (x.pnl < R[k].pnl) k = j; }); } const t = R.splice(k, 1)[0]; T.alum.unshift({ name: t.name, days: t.days, pnl: t.pnl, why: 'fired' }); T.alum.length = Math.min(T.alum.length, 8); T.traders = R.length; return { ok: true }; }
  function tradeDesk(i) { const T = biz().trade, d = TRADE_DESK[i]; if (!d || T.desk >= i) return { ok: false, err: 'You already have that or better' }; if (relT(d.rel) > S.t) return { ok: false, err: 'Not available until ' + d.rel }; if (S.cash < d.cost) return { ok: false, err: 'Not enough cash' }; S.cash -= d.cost; S.spent += d.cost; T.desk = i; return { ok: true }; }
  function tradeStrat(k) { const T = biz().trade; if (TRADE_STRAT[k].desk > T.desk) return { ok: false, err: 'Needs the ' + TRADE_DESK[TRADE_STRAT[k].desk].name }; T.strat = k; return { ok: true }; }
  function tradeFund(amt) { const T = biz().trade; if (amt > 0) { if (tradeRoster().length < 1) return { ok: false, err: 'Hire a trader first' }; amt = Math.min(amt, S.cash, Math.max(0, tradeCap() - T.nav)); if (amt <= 0) return { ok: false, err: 'Desk capacity reached or no cash. Hire more traders.' }; S.cash -= amt; T.nav += amt; T.dep += amt; } else { amt = Math.min(-amt, T.nav); const fee = amt * .005; T.nav -= amt; S.cash += amt - fee; tFlow(amt - fee); T.dep -= amt; } T.hwm = Math.max(T.hwm, T.nav); return { ok: true }; }
  function tradeDaily() {
    const T = biz().trade; if (!T.own) return; const R = tradeRoster(), w = tradeWages() + TRADE_RESEARCH[T.research][2]; S.cash -= Math.min(S.cash, w); S.spent += w; T.wages += w;
    if (T.nav <= 0 || !R.length) { T.earned -= w; return; } const st = TRADE_STRAT[T.strat], r = mulberry32(hash32(S.seed ^ 0x2D, rawIdx(S.t))), z = (r() + r() + r() + r() - 2) * 1.73, p1 = priceAt(S.t), p0 = priceAt(S.t - 1440), br = p0 > 0 && p1 > 0 ? p1 / p0 - 1 : 0;
    let com = st.mu + TRADE_RESEARCH[T.research][3] + st.beta * br + st.sd * z; const crowd = Math.min(1, tradeCap() / Math.max(1, T.nav));
    if ((T.strat === 'arb' || T.strat === 'mm') && r() < .012) { com -= .02 + r() * .03; T.shocks++; log('Trading desk hit a liquidity shock.', 'bad'); }
    const wsum = R.reduce((a, t) => a + allocW(t), 0), share0 = T.nav / wsum, syn = tradeSyn(), sen = Math.min(3, tradeSeniors()); let tot = 0;
    for (const t of R) { let ri = com + syn + (t.skill - .5 + (t.lvl | 0) * .08) * .0035 + (r() + r() - 1) * .0035; if (ri > 0) ri *= crowd; ri = Math.max(-.6, ri); const share = share0 * allocW(t), pl = share * ri; t.pnl += pl; t.days++; t.cd += share; t.last = pl; if (pl >= 0) t.win++; else t.loss++; tot += pl; t.skill = Math.min(.97, t.skill + .0004 + (t.days < 90 && !(t.lvl | 0) ? sen * .0004 : 0)); }
    T.nav += tot; T.earned += tot - w; T.days++; T.hwm = Math.max(T.hwm, T.nav); T.hist.push(Math.round(T.nav)); if (T.hist.length > 40) T.hist.shift();
    for (let i = R.length - 1; i >= 0; i--) { const t = R[i], q = (.001 + .0025 * (1 - t.skill) + (t.days > 30 && t.pnl < 0 ? .002 : 0)) * ((t.lvl | 0) ? .4 : 1); if (r() < q) { R.splice(i, 1); T.alum.unshift({ name: t.name, days: t.days, pnl: t.pnl, why: t.skill > .6 ? 'poached by a rival' : 'quit' }); T.alum.length = Math.min(T.alum.length, 8); log(t.name + ' left the trading desk (' + (t.skill > .6 ? 'poached by a rival firm' : 'quit') + ') after ' + t.days + ' days, P/L ' + (t.pnl >= 0 ? '+' : '-') + '$' + Math.abs(Math.round(t.pnl)) + '.', 'info'); } }
    T.traders = R.length;
  }
  function bizDaily(rs) { try { powerDaily(rs); poolDaily(rs); consDaily(); tradeDaily(); } catch (e) { } }

  // ---------- online supply orders: hardware-store gear, server hardware and controllers delivered to the stash ----------
  function supplyPrice(id) { const h = HW[id]; return h ? Math.round(h.price * 1.1) : Math.round(PART[id].price * 1.1); }
  function supplyOrder(items) { // {id: qty}
    let total = 0, days = 1; for (const id in items) { const q = items[id]; if (!(q > 0)) continue; const h = HW[id], p = PART[id]; if (!h && !p) return { ok: false, err: 'Unknown item' }; if (h && h.kind === 'ctrl') return { ok: false, err: 'Controllers are fitted by hand: buy at ByteBarn' }; if (!h && p.rel > S.t) return { ok: false, err: p.name + ' is not released yet' }; if (h && h.kind === 'tool' && (S.hw.tools[id] || q > 1)) return { ok: false, err: 'You already have that tool' }; total += supplyPrice(id) * q; if (!h && p.cat === 'server') days = 2; }
    if (!total) return { ok: false, err: 'Nothing selected' }; total += 15;
    if (total > S.cash + 1e-9) return { ok: false, err: 'Not enough cash' };
    S.cash -= total; S.spent += total; if (!S.supply) S.supply = []; const at = (rawIdx(S.t) + days) * 1440 + 9 * 60;
    S.supply.push({ id: S.nextOrder++, items: Object.assign({}, items), at, total }); log('Supply order placed ($' + total.toFixed(0) + ' with $15 delivery). Arrives ' + (days === 1 ? 'tomorrow' : 'in 2 days') + ' at 09:00 straight into the stash.', 'info'); return { ok: true };
  }
  function supplyDeliver(t1) {
    if (!S.supply || !S.supply.length) return;
    S.supply = S.supply.filter(o => { if (o.at > t1) return true; for (const id in o.items) { const q = o.items[id]; if (HW[id]) { if (HW[id].kind === 'tool') S.hw.tools[id] = 1; else S.hw.mats[id] = (S.hw.mats[id] || 0) + q; } else S.inv[id] = (S.inv[id] || 0) + q; } log('Supply order #' + o.id + ' delivered to the stash.', 'ok'); return false; });
  }

  // ---------- online roulette (in-game money). Real wheel layouts and payouts; the house edge is the real one (2.70% European, 5.26% American) ----------
  const ROU_EU = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const ROU_US = [0, 28, 9, 26, 30, 11, 7, 20, 32, 17, 5, 22, 34, 15, 3, 24, 36, 13, 1, 37, 27, 10, 25, 29, 12, 8, 19, 31, 18, 6, 21, 33, 16, 4, 23, 35, 14, 2];   // 37 = double zero
  const ROU_RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  function rou() { if (!S.rou) S.rou = { spins: 0, wagered: 0, returned: 0, hist: [], best: 0, pending: null, table: 'eu', last: null, streak: 0 }; return S.rou; }
  const rouMax = () => (S.settings.rouMax || 500);
  function rouGroupOk(nums) {
    const n = nums.length, a = nums.slice().sort((x, y) => x - y); if (new Set(a).size !== n) return false;
    if (a.some(v => v < 0 || v > 37)) return false; if (n === 1) return true;
    const z = a.includes(0), st = a.filter(v => v >= 1 && v <= 36); if (a.includes(37)) return n === 2 && z;
    const cr = v => [Math.floor((v - 1) / 3), (v - 1) % 3];
    if (z) { if (n === 2) return st[0] >= 1 && st[0] <= 3; if (n === 3) return (st[0] === 1 && st[1] === 2) || (st[0] === 2 && st[1] === 3); if (n === 4) return st.join() === '1,2,3'; return false; }
    if (n === 2) { const p = cr(a[0]), q = cr(a[1]); return (p[0] === q[0] && Math.abs(p[1] - q[1]) === 1) || (p[1] === q[1] && Math.abs(p[0] - q[0]) === 1); }
    if (n === 3) { const p = a.map(cr); return p.every(x => x[0] === p[0][0]); }
    if (n === 4) { const p = a.map(cr), cs = [...new Set(p.map(x => x[0]))], rs = [...new Set(p.map(x => x[1]))]; return cs.length === 2 && rs.length === 2 && cs[1] - cs[0] === 1 && rs.length === 2 && Math.abs(rs[0] - rs[1]) === 1; }
    if (n === 6) { const p = a.map(cr), cs = [...new Set(p.map(x => x[0]))]; return cs.length === 2 && cs[1] - cs[0] === 1; }
    if (n === 12 || n === 18) return true;   // dozens, columns, halves, colours, odd/even are built by the table
    return false;
  }
  function rouStart(bets, force) { // bets: [{nums:[..], amt}]
    const R0 = rou(); if (R0.pending) return { ok: false, err: 'The wheel is still spinning' };
    if (!bets || !bets.length) return { ok: false, err: 'Place a bet first' };
    const us = R0.table === 'us'; let total = 0;
    for (const b of bets) { if (!(b.amt >= 1) || b.amt !== Math.floor(b.amt)) return { ok: false, err: 'Bets are whole dollars, $1 minimum' }; if (!b.nums.every(v => v >= 0 && v <= (us ? 37 : 36))) return { ok: false, err: 'Bad number' }; if (![1, 2, 3, 4, 6, 12, 18].includes(b.nums.length) || (b.nums.length < 12 && !rouGroupOk(b.nums))) return { ok: false, err: 'That group of numbers is not a valid roulette bet' }; total += b.amt; }
    if (total > rouMax()) return { ok: false, err: 'Table limit: $' + rouMax() + ' total per spin' };
    if (total > S.cash + 1e-9) return { ok: false, err: 'Not enough cash' };
    if (force == null && S.settings.rouForce != null && S.settings.rouForce >= 0) { force = S.settings.rouForce; S.settings.rouForce = -1; }
    const pockets = us ? 38 : 37; const out = force != null && force >= 0 && force < pockets ? force : Math.floor(Math.random() * pockets);
    S.cash -= total; R0.pending = { bets: bets.map(b => ({ nums: b.nums.slice(), amt: b.amt })), out, total, t0: S.t }; R0.wagered += total; led().gambled = (led().gambled || 0) + total;
    return { ok: true, out, total };
  }
  function rouFinish() {
    const R0 = rou(), p = R0.pending; if (!p) return null; let ret = 0;
    for (const b of p.bets) if (b.nums.includes(p.out)) ret += b.amt * 36 / b.nums.length;
    R0.pending = null; R0.spins++; R0.returned += ret; S.cash += ret; led().gambledBack = (led().gambledBack || 0) + ret;
    R0.hist.unshift(p.out); if (R0.hist.length > 30) R0.hist.pop(); if (ret - p.total > R0.best) R0.best = ret - p.total;
    R0.streak = ret > p.total ? Math.max(1, R0.streak + 1) : Math.min(-1, R0.streak - 1); R0.last = { out: p.out, total: p.total, ret };
    log('Roulette: ' + (p.out === 37 ? '00' : p.out) + '. Bet $' + p.total + ', ' + (ret > 0 ? 'paid $' + ret.toFixed(0) : 'lost') + '.', ret > p.total ? 'ok' : 'info');
    return R0.last;
  }
  function rouTable(t) { rou().table = t === 'us' ? 'us' : 'eu'; }
  // ---------- exchanges, order book, limit orders, leveraged trading ----------
  const EX_VENUES = [
    { id: 'bb', name: 'BitBazaar', open: [2010, 7, 18], fee: 0.005, depth: 2500, lev: 1, note: 'First exchange. Thin book, 0.5% fee, no margin.' },
    { id: 'ark', name: 'ArkEx', open: [2013, 1, 1], fee: 0.003, depth: 60000, lev: 3, note: 'Deeper book, 0.3% fee, margin up to 3x.' },
    { id: 'mer', name: 'Meridian', open: [2015, 6, 1], fee: 0.002, depth: 600000, lev: 5, note: 'Big book, 0.2% fee, margin up to 5x.' },
    { id: 'apex', name: 'Apex Pro', open: [2018, 1, 1], fee: 0.001, depth: 6000000, lev: 10, note: 'Pro venue, 0.1% fee, margin up to 10x.' }
  ];
  const EX_WINDOWS = [{ k: '1h', m: 60 }, { k: '4h', m: 240 }, { k: '24h', m: 1440 }];
  function ex() { if (!S.ex) S.ex = { v: null, xp: 0, trades: 0, vol: 0, pnl: 0, fees: 0, orders: [], pos: [], hist: [], nid: 1, shock: 0, lastT: S.t, wins: 0, losses: 0, liqs: 0 }; return S.ex; }
  function exOpenAt(v, t) { return rawIdx(t) >= Math.round(Date.UTC(v.open[0], v.open[1] - 1, v.open[2]) / 86400000 - DAY0); }
  function exVenues() { return EX_VENUES.filter(v => exOpenAt(v, S.t)); }
  function exVenue() { const E = ex(), open = exVenues(); return (E.v && open.find(v => v.id === E.v)) || open[open.length - 1] || null; }
  function exSetVenue(id) { const v = EX_VENUES.find(x => x.id === id); if (!v || !exOpenAt(v, S.t)) return false; ex().v = id; return true; }
  function exMid() { const p = priceAt(S.t); return p > 0 ? p * (1 + ex().shock) : 0; }
  function exLevel() { return Math.floor(ex().xp / 100); }
  function exMaxLev() { const v = exVenue(); if (!v) return 1; const L = exLevel(); const byXp = L >= 5 ? 10 : L >= 3 ? 5 : L >= 2 ? 3 : L >= 1 ? 2 : 1; return Math.max(1, Math.min(v.lev, byXp)); }
  function exMarginCap() { const L = exLevel(); return Math.round(100 * Math.pow(1 + L, 2)); }
  function exMarginUsed() { return ex().pos.reduce((a, p) => a + p.margin, 0); }
  // average fill price for a market order of usd notional: half spread plus linear impact against the book depth
  function exSlip(v, usd) { return 0.0005 + 0.5 * (usd / v.depth) * 0.01; }
  function exBook(levels) {
    const v = exVenue(), m = exMid(); if (!v || !(m > 0)) return null; levels = levels || 8;
    const asks = [], bids = []; let ca = 0, cb = 0; const q = v.depth * 0.1 / m;
    for (let k = 0; k < levels; k++) { const f = 0.0005 + k * 0.001; const qa = q * (0.6 + 0.8 * Math.abs(Math.sin(k * 1.7 + 1))), qb = q * (0.6 + 0.8 * Math.abs(Math.sin(k * 2.3 + 2))); ca += qa; cb += qb; asks.push({ p: m * (1 + f), q: qa, c: ca }); bids.push({ p: m * (1 - f), q: qb, c: cb }); }
    return { mid: m, asks, bids, v };
  }
  function exXp(n) { const E = ex(); E.xp += n; }
  function exMarket(side, amt) {
    const v = exVenue(); const m = exMid(); if (!v || !(m > 0)) return { ok: false, err: 'No exchange open yet' };
    const E = ex();
    if (side === 'buy') {
      let usd = Math.min(amt, S.cash); if (usd < 1) return { ok: false, err: 'Not enough cash' };
      const px = m * (1 + exSlip(v, usd)); const fee = usd * v.fee; const btc = (usd - fee) / px;
      S.cash -= usd; S.btc += btc; E.fees += fee; E.vol += usd; E.trades++; exXp(5 + usd / 500); led().boughtUsd += usd;
      log('Bought ' + btc.toFixed(4) + ' BTC at $' + px.toFixed(2) + ' on ' + v.name + ' (fee $' + fee.toFixed(2) + ')', 'ok'); return { ok: true, btc, usd, px, fee };
    }
    const btc = Math.min(amt, S.btc); if (btc <= 0) return { ok: false, err: 'Nothing to sell' };
    const px = m * (1 - exSlip(v, btc * m)); const gross = btc * px, fee = gross * v.fee, usd = gross - fee;
    S.btc -= btc; S.cash += usd; tFlow(usd); E.fees += fee; E.vol += gross; E.trades++; exXp(5 + gross / 500); led().soldUsd += usd;
    log('Sold ' + btc.toFixed(4) + ' BTC at $' + px.toFixed(2) + ' on ' + v.name + ' (fee $' + fee.toFixed(2) + ')', 'ok'); return { ok: true, btc, usd, px, fee };
  }
  function exLimit(side, amt, price) {
    const v = exVenue(); const m = exMid(); if (!v || !(m > 0)) return { ok: false, err: 'No exchange open yet' };
    const E = ex(); if (E.orders.length >= 10) return { ok: false, err: 'Max 10 open orders' };
    if (!(price > 0)) return { ok: false, err: 'Enter a limit price' };
    if (side === 'buy') { if (price >= m) return { ok: false, err: 'A buy limit must sit below the market ($' + m.toFixed(2) + '). Use a market order.' }; const usd = Math.min(amt, S.cash); if (usd < 1) return { ok: false, err: 'Not enough cash' }; S.cash -= usd; E.orders.push({ id: E.nid++, side, usd, price, v: v.id }); }
    else { if (price <= m) return { ok: false, err: 'A sell limit must sit above the market ($' + m.toFixed(2) + '). Use a market order.' }; const btc = Math.min(amt, S.btc); if (btc <= 0) return { ok: false, err: 'Nothing to sell' }; S.btc -= btc; E.orders.push({ id: E.nid++, side, btc, price, v: v.id }); }
    return { ok: true };
  }
  function exCancel(id) { const E = ex(); const i = E.orders.findIndex(o => o.id === id); if (i < 0) return false; const o = E.orders.splice(i, 1)[0]; if (o.side === 'buy') S.cash += o.usd; else S.btc += o.btc; return true; }
  function exFillOrders(m) {
    const E = ex(); for (let i = E.orders.length - 1; i >= 0; i--) {
      const o = E.orders[i]; const v = EX_VENUES.find(x => x.id === o.v) || EX_VENUES[0];
      if (o.side === 'buy' && m <= o.price) { const fee = o.usd * v.fee; const btc = (o.usd - fee) / o.price; S.btc += btc; E.fees += fee; E.vol += o.usd; E.trades++; exXp(8 + o.usd / 500); led().boughtUsd += o.usd; E.orders.splice(i, 1); log('Limit buy filled: ' + btc.toFixed(4) + ' BTC at $' + o.price.toFixed(2), 'ok'); }
      else if (o.side === 'sell' && m >= o.price) { const gross = o.btc * o.price, fee = gross * v.fee; S.cash += gross - fee; tFlow(gross - fee); E.fees += fee; E.vol += gross; E.trades++; exXp(8 + gross / 500); led().soldUsd += gross - fee; E.orders.splice(i, 1); log('Limit sell filled: ' + o.btc.toFixed(4) + ' BTC at $' + o.price.toFixed(2), 'ok'); }
    }
  }
  // ----- leveraged positions: short windows, caps, liquidation -----
  function exPosEquity(p, m) { const dir = p.dir === 'long' ? 1 : -1; return p.margin + dir * (m - p.entry) / p.entry * p.notional; }
  function exOpen(dir, margin, lev, winMin) {
    const v = exVenue(), m = exMid(); const E = ex(); if (!v || !(m > 0)) return { ok: false, err: 'No exchange open yet' };
    const ml = exMaxLev(); if (ml < 2) return { ok: false, err: 'Leverage unlocks at trader level 1 (earn XP by trading) on a venue with margin' };
    lev = Math.max(2, Math.min(lev, ml)); margin = Math.floor(margin); if (margin < 10) return { ok: false, err: 'Minimum margin $10' };
    if (margin > S.cash) return { ok: false, err: 'Not enough cash' };
    if (E.pos.length >= 5) return { ok: false, err: 'Max 5 open positions' };
    if (exMarginUsed() + margin > exMarginCap()) return { ok: false, err: 'Position cap: $' + exMarginCap() + ' total margin at your level (used $' + Math.round(exMarginUsed()) + ')' };
    const notional = margin * lev; const entry = m * (1 + (dir === 'long' ? 1 : -1) * exSlip(v, notional)); const fee = notional * v.fee;
    if (margin + fee > S.cash) return { ok: false, err: 'Cash must also cover the $' + fee.toFixed(2) + ' fee' };
    S.cash -= margin + fee; E.fees += fee; E.vol += notional;
    E.pos.push({ id: E.nid++, dir, margin, lev, notional, entry, t0: S.t, exp: S.t + winMin, v: v.id });
    log('Opened ' + lev + 'x ' + dir + ' on ' + v.name + ': $' + margin + ' margin at $' + entry.toFixed(2), 'info'); return { ok: true };
  }
  let tradeFlow = 0; function tFlow(v) { tradeFlow += v; } function tradeFlowTake() { const v = tradeFlow; tradeFlow = 0; return v; }
  function exClose(id, why) {
    const E = ex(); const i = E.pos.findIndex(p => p.id === id); if (i < 0) return null; const p = E.pos.splice(i, 1)[0]; const v = EX_VENUES.find(x => x.id === p.v) || EX_VENUES[0];
    const m = exMid(); const dir = p.dir === 'long' ? 1 : -1; const exitPx = m * (1 - dir * exSlip(v, p.notional)); let eq = p.margin + dir * (exitPx - p.entry) / p.entry * p.notional; const fee = p.notional * v.fee;
    let liq = why === 'liq'; if (liq) eq = 0; else eq = Math.max(0, eq - fee);
    S.cash += eq; tFlow(eq); E.fees += fee; E.vol += p.notional; E.trades++; const pnl = eq - p.margin; E.pnl += pnl; led().tradeNet = (led().tradeNet || 0) + pnl; if (pnl > 0) E.wins++; else E.losses++; if (liq) E.liqs++;
    exXp(20 + p.notional / 200); E.hist.unshift({ t: S.t, dir: p.dir, lev: p.lev, margin: p.margin, pnl, why: why || 'closed' }); if (E.hist.length > 15) E.hist.pop();
    log((liq ? 'LIQUIDATED ' : 'Closed ') + p.lev + 'x ' + p.dir + ': ' + (pnl >= 0 ? '+' : '-') + '$' + Math.abs(pnl).toFixed(2), liq ? 'bad' : (pnl >= 0 ? 'ok' : 'warn')); return { pnl, liq };
  }
  function exTick() {
    const E = S.ex; if (!E) return; const dt = Math.max(0, S.t - (E.lastT || S.t)); E.lastT = S.t;
    if (E.shock) { E.shock *= Math.pow(0.97, dt / 10); if (Math.abs(E.shock) < 0.001) E.shock = 0; }
    if (!E.orders.length && !E.pos.length) return; const m = exMid(); if (!(m > 0)) return;
    if (E.orders.length) exFillOrders(m);
    for (let i = E.pos.length - 1; i >= 0; i--) { const p = E.pos[i]; if (exPosEquity(p, m) <= p.margin * 0.1) exClose(p.id, 'liq'); else if (S.t >= p.exp) exClose(p.id, 'expired'); }
  }
  function unbox(i) { const id = S.boxes[i]; if (!id) return null; S.boxes.splice(i, 1); S.inv[id] = (S.inv[id] || 0) + 1; return id; }
  function startInstall(id) {
    const u = UPG[id]; if (!u || S.upg[id] || !CIRCUITS[id]) return { ok: false, err: 'Cannot install' };
    if (u.pro) return { ok: false, err: 'This one needs a licensed electrician' };
    if (S.install && S.install.id === id) return { ok: true, resumed: true };
    if (u.req && !S.upg[u.req]) return { ok: false, err: 'Needs ' + UPG[u.req].name };
    if (u.cost > S.cash) return { ok: false, err: 'Not enough cash for materials' };
    S.cash -= u.cost; S.spent += u.cost; S.install = { id }; log('Bought materials for the ' + u.name + '. Time to wire it.', 'info'); return { ok: true };
  }
  const LABOR = { circ20: 350, circ30: 800, circ50: 1200, circ100: 2500, circ200: 5000, circ400: 12000, circ800: 25000, circ2000: 60000 };
  function hireElectrician(id) {
    const u = UPG[id]; if (!u || S.upg[id] || !CIRCUITS[id]) return { ok: false, err: 'Cannot install' };
    if (u.req && !S.upg[u.req]) return { ok: false, err: 'Needs ' + UPG[u.req].name };
    if (S.install && S.install.pro) return { ok: false, err: 'An electrician is already booked' };
    const paidMat = S.install && S.install.id === id; const cost = (paidMat ? 0 : u.cost) + LABOR[id];
    if (cost > S.cash) return { ok: false, err: 'Not enough cash: ' + cost };
    S.cash -= cost; S.spent += cost; const at = (rawIdx(S.t) + 1) * 1440 + 10 * 60;
    S.install = { id, pro: true, at, started: false }; log('Electrician booked for ' + fmtDate(at) + ' 10:00 (about 4 hours, power off).', 'info'); return { ok: true, at };
  }
  function proTick() {
    const ins = S.install; if (!ins || !ins.pro) return;
    if (!ins.started && S.t >= ins.at) { ins.started = true; cutPower(true); log('The electrician arrived and shut off the main.', 'warn'); }
    if (ins.started && S.t >= ins.at + 240) { const id = ins.id; S.upg[id] = true; S.circQ[id] = { score: 95, flaws: [], capMult: 1 }; S.install = null; cutPower(false); log('Electrician finished: ' + UPG[id].name + ' installed and inspected (95/100).', 'ok'); evt('pro', {}); }
  }
  function cutPower(on) { if (on) { S.breaker.tripped = true; S.breaker.manual = true; if (S.rig.status === 'running') S.rig.status = 'down'; log('Main breaker OFF for wiring.', 'warn'); } else if (S.breaker.manual) { S.breaker.manual = false; resetBreaker(); } }
  function finishInstall(id, res) { S.upg[id] = true; S.circQ[id] = { score: Math.round(res.score), flaws: res.flaws.slice(), capMult: res.capMult || 1 }; S.install = null; log('Installed ' + UPG[id].name + ' (workmanship ' + Math.round(res.score) + '/100).', 'ok'); }
  function invCount(id) { return S.inv[id] || 0; }
  function buildPC(sel) {
    const chk = checkBuild(sel); if (!chk.ok) return { ok: false, err: chk.errs[0] };
    sel = Object.assign({}, sel); if (!sel.cooler) sel.cooler = 'cool_stock'; sel.gpus = (sel.gpus || []).filter(Boolean);
    const need = {}; for (const k of ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'os']) need[sel[k]] = (need[sel[k]] || 0) + 1;
    if (sel.cooler !== 'cool_stock') need[sel.cooler] = (need[sel.cooler] || 0) + 1;
    sel.gpus.forEach(id => need[id] = (need[id] || 0) + 1);
    for (const k in need) if (invCount(k) < need[k]) return { ok: false, err: 'Not in stash: ' + PART[k].name };
    for (const k in need) S.inv[k] -= need[k];
    S.pc = { parts: sel, booted: false, builtAt: S.t };
    S.rig.status = 'off'; S.clientInstalled = false; S.clientSynced = false; S.rig.oc = 0;
    log('PC assembled to spec. Press the power button.', 'ok'); evt('built', {});
    return { ok: true };
  }
  function disassemble() {
    if (!S.pc) return; const sel = S.pc.parts;
    ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'os'].forEach(k => S.inv[sel[k]] = (S.inv[sel[k]] || 0) + 1);
    if (sel.cooler && sel.cooler !== 'cool_stock') S.inv[sel.cooler] = (S.inv[sel.cooler] || 0) + 1;
    sel.gpus.forEach(id => S.inv[id] = (S.inv[id] || 0) + 1);
    S.pc = null; S.rig.status = 'off'; S.clientInstalled = false; S.clientSynced = false; log('PC stripped back to parts in the stash.', 'info');
  }
  function powerOn() {
    if (!S.pc) return { ok: false, err: 'No PC built' };
    if (S.breaker.tripped) return { ok: false, err: 'Breaker is tripped' };
    if (!S.pc.booted) { S.pc.booted = true; S.rig.status = 'idle'; log('First boot OK. Install the Bitcoin client from the desktop.', 'ok'); evt('boot', { first: true }); return { ok: true }; }
    if (S.rig.status === 'crashed' || S.rig.status === 'down' || S.rig.status === 'off') { S.rig.status = S.clientInstalled && S.clientSynced && S.generate ? 'running' : 'idle'; S.rig.temp = Math.min(S.rig.temp, S.garageT + 8); log('Rig rebooted.', 'info'); }
    return { ok: true };
  }
  function installClient() {
    if (!S.pc || !S.pc.booted) return; if (S.clientInstalled) return;
    S.clientInstalled = true; const h = DATA.hash.length ? Math.max(0, Math.min(1e6, 144 * rawIdx(S.t))) : 0;
    const sizeMB = 0.0005 * h + 1e-7 * h * h + 0.5; S.sync = { need: Math.max(1, sizeMB / 11), done: 0, sizeMB };
    log('Bitcoin client downloaded. Syncing block chain (' + sizeMB.toFixed(1) + ' MB).', 'info');
  }
  function setGenerate(on) {
    if (!S.clientInstalled || !S.clientSynced || !S.pc) return { ok: false, err: 'Client not ready' };
    S.generate = on; if (on && (S.rig.status === 'idle' || S.rig.status === 'off')) S.rig.status = 'running';
    if (!on && S.rig.status === 'running') S.rig.status = 'idle';
    log(on ? 'Generate coins: ON' : 'Generate coins: OFF', 'info'); return { ok: true };
  }
  function reboot() {
    if (!S.pc) return; if (S.breaker.tripped || S.rig.status === 'failed') return;
    S.rig.status = S.clientInstalled && S.clientSynced && S.generate ? 'running' : 'idle'; S.rig.temp = Math.min(S.rig.temp, S.garageT + 6); log('Rig rebooted.', 'info');
  }
  function resetBreaker() { if (!S.breaker.tripped) return; S.breaker.tripped = false; S.breaker.acc = 0; log('Breaker reset.', 'info'); if (S.rig.status === 'down') S.rig.status = S.clientSynced && S.generate ? 'running' : 'idle'; }
  function setOC(v) { S.rig.oc = Math.max(0, Math.min(0.5, v)); }
  function setMode(m) { if (m === 'pool' && !swState().pool) return false; S.mode = m; log('Mining mode: ' + m, 'info'); return true; }
  function placeDevice(id) { if (invCount(id) < 1) return { ok: false, err: 'None in stash' }; if (rackUsed() >= rackCap()) return { ok: false, err: 'Rack is full. Build another rack.' }; if (rackUsed() >= portsCap()) return { ok: false, err: 'No free network ports (' + portsCap() + '). Order a bigger switch on the laptop (Farm tab).' }; const rk = pickRack(S.buyRack); if (rk < 0) return { ok: false, err: 'That rack is full. Pick another rack or upgrade it to a denser one.' }; S.inv[id]--; S.devices.push({ id, on: true, rack: rk }); log('Installed ' + PART[id].name + ' on the rack.', 'ok'); return { ok: true }; }
  function removeDevice(i) { const d = S.devices.splice(i, 1)[0]; if (d) S.inv[d.id] = (S.inv[d.id] || 0) + 1; }
  function sell(btc) {
    if (!exchangeOpen(S.t)) return { ok: false, err: 'No exchange open yet' };
    btc = Math.min(btc, S.btc); if (btc <= 0) return { ok: false, err: 'Nothing to sell' };
    const p = priceAt(S.t); const usd = btc * p * 0.995; S.btc -= btc; S.cash += usd; tFlow(usd); led().soldUsd += usd; log('Sold ' + btc.toFixed(3) + ' BTC for $' + usd.toFixed(2), 'ok'); return { ok: true, usd };
  }

  function buyBtc(usd) {
    if (!exchangeOpen(S.t)) return { ok: false, err: 'No exchange open yet' };
    const p = priceAt(S.t); if (!(p > 0)) return { ok: false, err: 'No market price' };
    usd = Math.min(usd, S.cash); if (usd < 1) return { ok: false, err: 'Not enough cash' };
    const btc = usd * 0.995 / p; S.cash -= usd; S.btc += btc; led().boughtUsd += usd; log('Bought ' + btc.toFixed(4) + ' BTC for $' + usd.toFixed(2), 'ok'); return { ok: true, btc };
  }
  // ---------- city economy: backpack, hardware, racks, extra PCs ----------
  const SLOT_OF = { cpu: 1, mobo: 2, ram: 1, hdd: 1, psu: 2, case: 4, cooler: 2, os: 1, gpu: 2, miner: 3, server: 4 };
  function slotsOf(id) { if (HW[id]) return HW[id].slots; const p = PART[id]; if (!p) return 1; return p.slots != null ? p.slots : (SLOT_OF[p.cat] || 1); }
  function packCap() { return Math.max(12, S.pack.cap) + BAG_PLUS[ftier('bag')]; }
  function packUsed() { let n = 0; for (const k in S.pack.items) n += slotsOf(k) * S.pack.items[k]; return n; }
  function storeBuy(id, store) {
    const hw = HW[id]; const p = hw || PART[id]; if (!p) return { ok: false, err: 'Unknown item' };
    const price = hw ? hw.price : Math.round(p.price * 1.08);
    if (!hw && p.rel > S.t) return { ok: false, err: 'Not released yet' };
    if (price > S.cash + 1e-9) return { ok: false, err: 'Not enough cash' };
    if (hw && hw.kind === 'ctrl') {
      if (!S.pc || S.extras.length < 1) return { ok: false, err: 'A controller needs at least two machines on your network' };
      if ((S.ctrl || 0) >= hw.tier) return { ok: false, err: 'You already have that controller or better' };
      S.cash -= price; S.spent += price; S.ctrl = hw.tier; ctrlLog(hw.name + ' installed.', 'ok'); log('Installed the ' + hw.name + '. Open the console to see the health panel.', 'ok'); return { ok: true, price, installed: true };
    }
    if (hw && hw.kind === 'tool' && ((S.hw.tools[id]) || S.pack.items[id])) return { ok: false, err: 'You already have that tool' };
    if (packUsed() + slotsOf(id) > packCap()) return { ok: false, err: 'Backpack full (' + packUsed() + '/' + packCap() + '). Take this load home first.' };
    S.cash -= price; S.spent += price; S.pack.items[id] = (S.pack.items[id] || 0) + 1; return { ok: true, price };
  }
  function unloadPack() {
    let n = 0; for (const id in S.pack.items) { const q = S.pack.items[id]; n += q; if (HW[id]) { if (HW[id].kind === 'tool') S.hw.tools[id] = 1; else S.hw.mats[id] = (S.hw.mats[id] || 0) + q; } else S.inv[id] = (S.inv[id] || 0) + q; }
    S.pack.items = {}; if (n) log('Unloaded the backpack into the stash (' + n + ' items).', 'ok'); return n;
  }
  // rack types: more machines per rack means fewer, more compact racks
  const RACK_TYPES = [
    { id: 'shelf', name: 'Steel shelf rack', slots: 9, wl: 0, cost: 0, mats: {} },
    { id: 'dense', name: 'Dense rack (2 columns, 1U shelves)', slots: 18, wl: 3, cost: 700, mats: { mat_frame: 2, mat_boards: 2, mat_bolts: 2, mat_strip: 1 }, desc: 'Twice the machines in the same floor space.' },
    { id: 'cab', name: 'Server cabinet (42U, PDU and fans)', slots: 36, wl: 4, cost: 3200, mats: { mat_frame: 4, mat_boards: 4, mat_bolts: 4, mat_strip: 2 }, desc: 'Four times the machines in the same floor space.' },
    { id: 'blade', name: 'Blade chassis rack (72 blades)', slots: 72, wl: 4, cost: 9000, mats: { mat_frame: 8, mat_boards: 8, mat_bolts: 8, mat_strip: 4 }, desc: 'Twice a cabinet: half-width blades in sealed chassis.' },
    { id: 'pod', name: 'Hyperscale liquid pod (216 machines)', slots: 216, wl: 4, cost: 40000, mats: { mat_frame: 16, mat_boards: 16, mat_bolts: 16, mat_strip: 8 }, desc: 'Three blade racks in one liquid-cooled pod.' },
  ];
  // rack cooling add-ons: bolt-on coolers that pull a share of each rack's heat out before it reaches the room / hall
  const RACK_COOL = [
    { id: 'rc0', name: 'None', frac: 0, w: 0, cost: 0, rel: '2009-01', desc: 'Heat goes straight into the room.' },
    { id: 'rc1', name: 'Rear-door fan panel', frac: .15, w: 40, cost: 450, rel: '2009-06', desc: 'Pulls 15% of the rack heat out the back.' },
    { id: 'rc2', name: 'Ducted exhaust and blanking kit', frac: .32, w: 120, cost: 1800, rel: '2010-06', desc: 'Hot/cold aisle ducting. 32% removed.' },
    { id: 'rc3', name: 'Rear-door water heat exchanger', frac: .55, w: 260, cost: 7500, rel: '2013-01', desc: 'Chilled-water door. 55% removed.' },
    { id: 'rc4', name: 'In-rack liquid loop', frac: .76, w: 600, cost: 28000, rel: '2017-01', desc: 'Cold plates on every machine. 76% removed.' },
    { id: 'rc5', name: 'Single-phase immersion tank', frac: .9, w: 1100, cost: 95000, rel: '2021-01', desc: 'Machines sit in dielectric fluid. 90% removed.' },
    { id: 'rc6', name: 'Two-phase immersion tank', frac: .96, w: 1800, cost: 320000, rel: '2024-01', desc: 'Boiling-fluid tank. 96% removed.' },
    { id: 'rc7', name: 'Direct-to-chip plus heat reuse', frac: .985, w: 2400, cost: 700000, rel: '2026-02', desc: 'Cold plates and a heat-recovery loop. 98.5% removed.' },
  ];
  const rcScale = r => Math.pow(Math.max(9, rackSlots(r)) / 9, .8);
  function rackCoolLvl(r) { return (S.rackC && S.rackC[r]) || 0; }
  function rackCoolFrac(r) { return RACK_COOL[rackCoolLvl(r)].frac; }
  function rackCoolCost(r, idx) { return Math.round(RACK_COOL[idx].cost * rcScale(r) / 10) * 10; }
  function rackCoolBuy(r, idx) {
    const t = RACK_COOL[idx]; if (!t || idx <= rackCoolLvl(r)) return { ok: false, err: 'You already have that or better' };
    if (relT(t.rel) > S.t) return { ok: false, err: 'Not available until ' + t.rel }; const c = rackCoolCost(r, idx), refund = rackCoolLvl(r) ? Math.round(rackCoolCost(r, rackCoolLvl(r)) * .4) : 0;
    if (S.cash < c - refund) return { ok: false, err: 'Not enough cash ($' + (c - refund).toLocaleString() + ')' };
    S.cash -= c - refund; S.spent += c - refund; if (!S.rackC) S.rackC = []; S.rackC[r] = idx; log('Rack ' + (r + 1) + ': ' + t.name + ' fitted ($' + (c - refund).toLocaleString() + ').', 'ok'); return { ok: true };
  }
  // rack head node: a small controller per rack that auto-reboots that rack's machines and trims their crash rate
  const RACK_HEAD = [
    { name: 'None', delay: 0, mult: 1, cost: 0, rel: '2009-01' },
    { name: 'Rack master node', delay: 8, mult: .85, cost: 1500, rel: '2010-06', desc: 'Computer 1 of the rack (takes one slot). Carries the rack signal: +48 network ports, halves network loss. Overclock dial, auto-reboot after 8 min, 15% fewer crashes.' },
    { name: 'Rack master node Pro', delay: 2, mult: .7, cost: 6000, rel: '2014-01', desc: 'Takes one slot. +192 network ports, auto-swap at 90% wear (spares first), reboot after 2 min, 30% fewer crashes.' },
  ];
  function rackHeadLvl(r) { return (S.rackH && S.rackH[r]) || 0; }
  function rackHeadCost(r, lvl) { return Math.round(RACK_HEAD[lvl].cost * rcScale(r) / 10) * 10; }
  function rackHeadBuy(r, lvl) {
    const t = RACK_HEAD[lvl]; if (!t || lvl <= rackHeadLvl(r)) return { ok: false, err: 'You already have that or better' }; if (relT(t.rel) > S.t) return { ok: false, err: 'Not available until ' + t.rel };
    if (!rackHeadLvl(r) && rackFree(r) < 1) return { ok: false, err: 'No free slot in this rack: the master is computer 1' }; const c = rackHeadCost(r, lvl); if (S.cash < c) return { ok: false, err: 'Not enough cash ($' + c.toLocaleString() + ')' }; S.cash -= c; S.spent += c; if (!S.rackH) S.rackH = []; S.rackH[r] = lvl; log('Rack ' + (r + 1) + ': ' + t.name + ' installed ($' + c.toLocaleString() + ').', 'ok'); return { ok: true };
  }
  function rackHeadBuyAll(lvl) { let n = 0, err = ''; for (let r = 0; r < S.racks; r++) { if (lvl <= rackHeadLvl(r)) continue; const x = rackHeadBuy(r, lvl); if (x.ok) n++; else { err = x.err; break; } } return { ok: n > 0, n, err }; }
  function rackOC(r) { return rackHeadLvl(r) > 0 ? ((S.rackOCv && S.rackOCv[r]) || 0) : 0; }
  function setRackOC(r, v) { if (rackHeadLvl(r) < 1) return { ok: false, err: 'Install a rack master node first' }; if (!S.rackOCv) S.rackOCv = []; S.rackOCv[r] = Math.max(0, Math.min(.3, v)); return { ok: true }; }
  // best overclock for this rack that keeps its hottest PC under 78 C and the crash multiplier under 2.2
  function rackAutoTune(r) {
    if (rackHeadLvl(r) < 1) return { ok: false, err: 'Install a rack master node first' }; const xs = S.extras.filter(e => e.rack === r && e.kind === 'pc'); if (!xs.length) return { ok: false, err: 'No custom PCs in this rack to tune' };
    let best = 0; for (let o = 0; o <= .3001; o += .01) { let ok = true; for (const e of xs) { const x = extraThermal(e, o); if (x.T > 78 || x.pl * Math.pow(1 + o, 2.4) > .85) { ok = false; break; } } if (ok && Math.pow(1 + o * 10, 1.6) <= 2.2) best = o; else break; }
    if (!S.rackOCv) S.rackOCv = []; S.rackOCv[r] = best; log('Rack ' + (r + 1) + ' auto tune: overclock +' + Math.round(best * 100) + '%.', 'info'); return { ok: true, oc: best };
  }
  function replaceWornRack(r, th) { let n = 0, cost = 0, skipped = 0; for (const u of unitList()) { if (u.main || !u.o || u.o.rack !== r) continue; const W = wearOf(u); for (const c in W) if (W[c].w >= th) { const x = replaceComp(u.key, c); if (x.ok) { n++; cost += x.cost || 0; } else skipped++; } } return { n, cost, skipped }; }
  function rackHeadStep() {
    for (let r = 0; r < S.racks; r++) if (rackHeadLvl(r) >= 2 && (!S.rackSw || S.t - (S.rackSw[r] || 0) > 60)) { (S.rackSw = S.rackSw || [])[r] = S.t; for (const u of unitList()) { if (u.main || !u.o || u.o.rack !== r) continue; const W = wearOf(u); for (const c in W) if (W[c].w >= .9 && !u.st.fail) { const x = replaceComp(u.key, c, { spareOnly: true }); if (x.ok) ctrlLog('Rack ' + (r + 1) + ' master swapped a worn ' + COMP_NAME[c].toLowerCase() + ' in ' + u.name + ' from spares.', 'ok'); } } }
    if (!S.rackH) return; for (const e of S.extras) { if (e.status !== 'crashed' || !e.on) continue; const h = RACK_HEAD[rackHeadLvl(e.rack)]; if (!h.delay) continue;
      if (e.crashT == null) e.crashT = S.t; e.hr = (e.hr || []).filter(x => S.t - x < 1440); const cap = rackHeadLvl(e.rack) >= 2 ? 10 : 6; if (e.hr.length >= cap) continue;
      if (S.t - e.crashT >= h.delay) { e.status = 'running'; e.hr.push(S.t); e.crashT = null; } }
  }
  function rackCoolBuyAll(idx) { let n = 0, err = ''; for (let r = 0; r < S.racks; r++) { if (idx <= rackCoolLvl(r)) continue; const x = rackCoolBuy(r, idx); if (x.ok) n++; else { err = x.err; break; } } return { ok: n > 0, n, err }; }
  function rackType(r) { return RACK_TYPES[(S.rackT && S.rackT[r]) || 0] || RACK_TYPES[0]; }
  function rackSlots(r) { return rackType(r).slots; }
  function rackCap() { let n = 0; for (let r = 0; r < S.racks; r++) n += rackSlots(r); return n; }
  const qOf = e => e.q || 1;
  function rackUsed() { return masterCount() + (S.pc ? 1 : 0) + S.extras.reduce((a, e) => a + qOf(e), 0) + S.devices.length; }
  function rackCount(r) { return (rackHeadLvl(r) > 0 ? 1 : 0) + (r === 0 && S.pc ? 1 : 0) + S.extras.reduce((a, e) => a + (e.rack === r ? qOf(e) : 0), 0) + S.devices.filter(d => d.rack === r).length; }
  function rackFree(r) { return rackSlots(r) - rackCount(r); }
  // give every extra and device a rack (older saves filled racks in order)
  function fixRacks() { if (!S) return; const items = S.extras.concat(S.devices); items.forEach(o => { if (o.rack != null && o.rack >= Math.max(1, S.racks)) o.rack = null; }); items.forEach(o => { if (o.rack == null) { const r = pickRack(null); o.rack = r < 0 ? 0 : r; } }); }
  function pickRack(want) { if (want != null && want >= 0 && want < S.racks && rackFree(want) > 0) return want; for (let r = 0; r < S.racks; r++) if (rackFree(r) > 0) return r; return -1; }
  function setBuyRack(r) { S.buyRack = r; }
  function rackUpgradeMissing(r, tid) {
    const t = RACK_TYPES.find(x => x.id === tid), cur = rackType(r), m = []; if (!t || t.slots <= cur.slots) return ['Not an upgrade'];
    if (shopLvl() < t.wl) m.push('Workshop level ' + t.wl + ' (' + WORKSHOP[t.wl - 1].name + ')'); if (S.cash < t.cost) m.push('$' + t.cost);
    for (const k in t.mats) if ((S.hw.mats[k] || 0) < t.mats[k]) m.push(t.mats[k] + ' x ' + HW[k].name); return m;
  }
  function upgradeRack(r, tid) {
    const m = rackUpgradeMissing(r, tid); if (m.length) return { ok: false, err: 'Missing: ' + m.join(', ') }; const t = RACK_TYPES.find(x => x.id === tid);
    for (const k in t.mats) S.hw.mats[k] -= t.mats[k]; S.cash -= t.cost; S.spent += t.cost; if (!S.rackT) S.rackT = []; S.rackT[r] = RACK_TYPES.indexOf(t);
    log('Rack ' + (r + 1) + ' upgraded to ' + t.name + ': ' + t.slots + ' machines.', 'ok'); return { ok: true };
  }
  const RACK_NEED = { mats: { mat_frame: 1, mat_boards: 1, mat_bolts: 1, mat_strip: 1 }, tools: ['tool_drill', 'tool_wrench', 'tool_tape'] };

  // ---------- courier runs: parcels from the depot, delivered on foot / cargo bike / hauling truck
  const VEH = {
    foot: { name: 'Courier bag (on foot)', cap: 6, spd: 1, price: 0, up: 'Bigger courier bag' },
    bike: { name: 'Cargo bike + trailer', cap: 28, spd: 1.8, price: 400, up: 'Bigger trailer box' },
    truck: { name: 'Hauling truck', cap: 60, spd: 2.7, price: 6500, up: 'Cargo box extension', req: 'bike', rep: 25 },
  };
  const VEH_ORDER = ['foot', 'bike', 'truck'];
  // courier XP = on-time deliveries (rank). Milestones list what the next unlocks are and how far away they are.
  function courierNext() {
    const c = cst(), r = c.rep || 0, out = [];
    const slot = drvMax() < 12 ? (Math.floor(r / 8) + 1) * 8 : 0; if (slot) out.push({ label: 'Fleet slot ' + (drvMax() + 1) + ' of 12', need: slot, have: r });
    if (!c.own.truck) out.push({ label: 'Hauling truck (also $' + VEH.truck.price.toLocaleString() + ')', need: VEH.truck.rep, have: r });
    if (r < 60) out.push({ label: 'Next rank milestone (pay rises about 1.25% per rank)', need: (Math.floor(r / 10) + 1) * 10, have: r });
    return out.filter(o => o.need > o.have).sort((a, b) => (a.need - a.have) - (b.need - b.have));
  }
  const PARCEL = [{ k: 'env', name: 'Envelope', size: 1 }, { k: 'box', name: 'Box', size: 2 }, { k: 'crate', name: 'Crate', size: 4 }, { k: 'pallet', name: 'Pallet', size: 10 }];
  let PLACES = [], DEPOT = { x: 60.7, y: 8.8 };
  function setPlaces(list, depot) { PLACES = list || []; if (depot) DEPOT = depot; }
  function cst() {
    if (!S.courier) S.courier = { drivers: [], rep: 0, done: 0, earned: 0, late: 0, veh: 'foot', own: {}, up: {}, offers: [], day: -1, load: [] };
    const c = S.courier; if (S.wagon) { S.wagon = false; S.cash += 150; log('The wagon idea was dropped: refunded $150.', 'info'); } if (c.veh === 'wagon') c.veh = 'foot'; delete c.own.wagon; c.own.foot = true; if (!c.drivers) c.drivers = []; return c;
  }
  function vehCap(k) { const c = cst(); return Math.floor(VEH[k].cap * (1 + .25 * (c.up[k] || 0))); }
  function vehSpd() { const c = cst(); return VEH[c.veh] ? VEH[c.veh].spd : 1; }
  function vehKey() { return cst().veh; }
  function courierUsed() { return cst().load.reduce((a, p) => a + p.size, 0); }
  function courierCap() { return vehCap(cst().veh); }
  function walkMin(dist, spd) { return dist / (3.1 * (spd || 1)) * 1440 / S.settings.secPerDay; }
  function courierOffers() {
    const c = cst(), di = rawIdx(S.t); if (c.day === di) return c.offers;
    const r = mulberry32(hash32(S.seed ^ 0xC0DE, di)); const offers = [];
    const n = 8 + Math.min(6, Math.floor(c.rep / 8)); const far = PLACES.filter(p => Math.hypot(p.x - DEPOT.x, p.y - DEPOT.y) > 6);
    for (let i = 0; i < n && far.length; i++) {
      const pl = far[Math.floor(r() * far.length)], d = Math.hypot(pl.x - DEPOT.x, pl.y - DEPOT.y) * 1.25;
      const q = r(); const maxK = c.rep >= 12 ? 3 : c.rep >= 5 ? 2 : 1; let ki = q < .45 ? 0 : q < .75 ? 1 : q < .93 ? 2 : 3; ki = Math.min(ki, maxK); const kind = PARCEL[ki];
      const base = (6 + d * .6) * Math.pow(kind.size, .95) * (1 + c.rep / 80);
      const hrs = Math.max(4, Math.round(walkMin(d, 1) / 60 * 2.2 + 4));
      offers.push({ id: 'p' + di + '_' + i, kind: kind.k, kname: kind.name, size: kind.size, pid: pl.id, dest: pl.name, zone: pl.zone || '', x: pl.x, y: pl.y, tx: pl.tx, ty: pl.ty, dist: Math.round(d), pay: Math.round(base * 100) / 100, hrs });
    }
    c.offers = offers; c.day = di; return offers;
  }
  function courierLoad(id) {
    const c = cst(), o = c.offers.find(x => x.id === id); if (!o) return { ok: false, err: 'Offer is gone' };
    if (c.veh === 'truck' || true) { if (courierUsed() + o.size > courierCap()) return { ok: false, err: 'Does not fit. ' + courierUsed() + '/' + courierCap() + ' loaded.' }; }
    c.offers = c.offers.filter(x => x !== o); c.load.push(Object.assign({}, o, { due: S.t + o.hrs * 60 })); return { ok: true };
  }
  function courierUnload(id) { const c = cst(), i = c.load.findIndex(x => x.id === id); if (i < 0) return; const p = c.load.splice(i, 1)[0]; delete p.due; c.offers.push(p); }
  function courierDeliver(id) {
    const c = cst(), i = c.load.findIndex(x => x.id === id); if (i < 0) return { ok: false };
    const p = c.load.splice(i, 1)[0]; const late = S.settings.courierDeadlines && S.t > p.due; let pay = p.pay * (S.settings.courierPay || 1); if (late) pay *= .5;
    S.cash += pay; c.earned += pay; c.done++; if (late) c.late++; else c.rep++;
    log('Delivered a ' + p.kname.toLowerCase() + ' to ' + p.dest + (late ? ' (late, half pay)' : '') + ': +$' + pay.toFixed(2), late ? 'warn' : 'ok'); return { ok: true, pay, late, p };
  }
  const AUTO_CUT = .55;
  function courierAutoRoute(list) { // nearest-neighbour route from the depot, returns total tiles
    let x = DEPOT.x, y = DEPOT.y, tot = 0; const left = list.slice(); while (left.length) { let bi = 0, bd = 1e9; left.forEach((p, i) => { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; bi = i; } }); const p = left.splice(bi, 1)[0]; tot += bd * 1.25; x = p.x; y = p.y; } tot += Math.hypot(x - DEPOT.x, y - DEPOT.y) * 1.25; return tot;
  }
  function courierAutoPlan(list) { const c = cst(); const tiles = courierAutoRoute(list); const mins = Math.max(20, Math.round(walkMin(tiles, VEH[c.veh].spd))); const pay = list.reduce((a, p) => a + p.pay, 0) * AUTO_CUT * (S.settings.courierPay || 1); return { mins, pay, tiles: Math.round(tiles) }; }
  function courierAutoDone(list, plan) { const c = cst(); S.cash += plan.pay; c.earned += plan.pay; c.done += list.length; log('A runner delivered ' + list.length + ' parcels: +$' + plan.pay.toFixed(2), 'ok'); }
  function courierAutoLoaded() { const c = cst(); const list = c.load.slice(); if (!list.length) return { ok: false, err: 'Nothing loaded' }; const plan = courierAutoPlan(list); c.load = []; return { ok: true, plan, list }; }
  function vehUpCost(k) { const c = cst(), l = c.up[k] || 0; return Math.round(Math.max(200, VEH[k].price) * [.3, .6, 1.2][l]); }
  function courierBuy(k) {
    const c = cst(), v = VEH[k]; if (!v || c.own[k]) return { ok: false, err: 'Already owned' };
    if (v.req && !c.own[v.req]) return { ok: false, err: 'Needs the ' + VEH[v.req].name + ' first' };
    if (v.rep && c.rep < v.rep) return { ok: false, err: 'Needs ' + v.rep + ' on-time deliveries (you have ' + c.rep + ')' };
    if (S.cash < v.price) return { ok: false, err: 'Not enough cash' };
    S.cash -= v.price; S.spent += v.price; c.own[k] = true; c.veh = k; log('Bought: ' + v.name + '. Capacity ' + vehCap(k) + ' units.', 'ok'); return { ok: true };
  }
  function courierUp(k) { const c = cst(); if (!c.own[k]) return { ok: false, err: 'You do not own it' }; if ((c.up[k] || 0) >= 3) return { ok: false, err: 'Maxed' }; const p = vehUpCost(k); if (S.cash < p) return { ok: false, err: 'Not enough cash' }; S.cash -= p; S.spent += p; c.up[k] = (c.up[k] || 0) + 1; return { ok: true }; }
  function courierUse(k) { const c = cst(); if (!c.own[k]) return { ok: false }; if (c.load.length && courierUsed() > vehCap(k)) return { ok: false, err: 'Your load will not fit in that. Deliver or drop parcels first.' }; c.veh = k; return { ok: true }; }

  // ---------- hired courier drivers: run routes on their own, paid daily
  const DRV = {
    foot: { name: 'Foot runner', cap: 6, trips: 1, wage: 12, hire: 120 },
    bike: { name: 'Bike courier', cap: 28, trips: 2, wage: 35, hire: 1200 },
    van: { name: 'Van driver', cap: 40, trips: 2, wage: 60, hire: 4500 },
    truck: { name: 'Truck driver', cap: 60, trips: 3, wage: 90, hire: 12000 },
  };
  const DRV_ORDER = ['foot', 'bike', 'van', 'truck'];
  const DRV_NAMES = ['Sam', 'Maria', 'Devon', 'Priya', 'Luis', 'Tess', 'Omar', 'Jin', 'Nora', 'Cal', 'Ivy', 'Raj'];
  function drvMax() { return Math.min(12, 3 + Math.floor(cst().rep / 8)); }
  function drvRate() { return 6 * (1 + cst().rep / 160) * (S.settings.courierPay || 1); }
  function drvNet(tier) { const d = DRV[tier]; return d.cap * d.trips * drvRate() - d.wage; }
  function drvHire(tier) {
    const c = cst(), d = DRV[tier]; if (!d) return { ok: false };
    if (c.drivers.length >= drvMax()) return { ok: false, err: 'Fleet is full (' + drvMax() + '). More on-time deliveries raise the limit.' };
    if (S.cash < d.hire) return { ok: false, err: 'Not enough cash' };
    S.cash -= d.hire; S.spent += d.hire; c.drvSeq = (c.drvSeq || 0) + 1; c.drivers.push({ id: c.drvSeq, tier, name: DRV_NAMES[(c.drvSeq - 1) % DRV_NAMES.length], earned: 0, days: 0 });
    log('Hired ' + c.drivers[c.drivers.length - 1].name + ' (' + d.name + ').', 'ok'); return { ok: true };
  }
  function drvFire(id) { const c = cst(); c.drivers = c.drivers.filter(x => x.id !== id); }
  function driversDay() {
    const c = cst(); if (!c.drivers.length) return 0; const di = rawIdx(S.t); let net = 0, brk = 0;
    for (const dr of c.drivers) {
      const d = DRV[dr.tier], r = mulberry32(hash32(S.seed ^ 0xD71, di * 64 + dr.id));
      if (S.cash < d.wage) { dr.idle = (dr.idle || 0) + 1; continue; }
      S.cash -= d.wage; S.spent += d.wage; led().wages += d.wage; net -= d.wage; dr.days++;
      if (r() < .04) { const rep = d.wage * 2; S.cash -= rep; net -= rep; brk++; continue; }
      const rev = d.cap * d.trips * drvRate() * (.85 + r() * .3); S.cash += rev; net += rev; dr.earned += rev - d.wage; c.fleetEarned = (c.fleetEarned || 0) + rev - d.wage;
    }
    c.fleetLast = net; log('Fleet day: ' + c.drivers.length + ' driver' + (c.drivers.length > 1 ? 's' : '') + ', net ' + (net >= 0 ? '+$' : '-$') + Math.abs(net).toFixed(0) + (brk ? ' (' + brk + ' breakdown)' : ''), net >= 0 ? 'ok' : 'warn'); return net;
  }
  // ---------- staking: lock BTC to earn interest paid in BTC
  const STAKE = [
    { id: 'flex', name: 'Flexible', days: 0, apr: .02 },
    { id: 's30', name: '30-day lock', days: 30, apr: .05 },
    { id: 's90', name: '90-day lock', days: 90, apr: .08 },
    { id: 's365', name: '1-year lock', days: 365, apr: .12 },
  ];
  function stk() { if (!S.stake) S.stake = { pos: [], seq: 0, earned: 0 }; return S.stake; }
  function stakeApr(t) { return t.apr * (S.settings.stakeMult || 1); }
  function stakeBtc() { return stk().pos.reduce((a, p) => a + p.amt + p.acc, 0); }
  function stakeStart(tid, amt) {
    const t = STAKE.find(x => x.id === tid); if (!t) return { ok: false, err: 'Unknown plan' };
    amt = Math.min(amt, S.btc); if (!(amt > 0)) return { ok: false, err: 'No BTC to stake' };
    const st = stk(); st.seq++; S.btc -= amt; st.pos.push({ id: st.seq, tid, amt, apr: stakeApr(t), acc: 0, start: S.t, end: t.days ? S.t + t.days * 1440 : 0 });
    log('Staked ' + amt.toFixed(4) + ' BTC (' + t.name + ', ' + (stakeApr(t) * 100).toFixed(1) + '% a year).', 'ok'); return { ok: true };
  }
  function stakeWithdraw(id) {
    const st = stk(), i = st.pos.findIndex(p => p.id === id); if (i < 0) return { ok: false }; const p = st.pos[i]; const locked = p.end && S.t < p.end;
    const back = locked ? p.amt : p.amt + p.acc; S.btc += back; if (!locked) st.earned += p.acc; st.pos.splice(i, 1);
    log(locked ? 'Withdrew early: ' + back.toFixed(4) + ' BTC, interest forfeited.' : 'Stake paid out: ' + back.toFixed(4) + ' BTC (+' + p.acc.toFixed(4) + ' interest).', locked ? 'warn' : 'ok'); return { ok: true, back, locked };
  }
  function stakeDay() {
    const st = stk(); for (const p of st.pos.slice()) { p.acc += p.amt * p.apr / 365; if (p.end && S.t >= p.end) stakeWithdraw(p.id); }
  }
  // ---------- prebuilt PCs: arrive fully assembled (assembly fee on top of parts)
  const PREBUILT = [
    { id: 'pb_office', name: 'Office CPU miner', blurb: 'Cheap and quiet. No GPU.', sel: { cpu: 'cpu_e8400', mobo: 'mb_p45', ram: 'ram_d2_4', hdd: 'hdd_250', psu: 'psu_400', case: 'case_office', cooler: 'cool_stock', os: 'os_linux', gpus: [] } },
    { id: 'pb_gpu1', name: 'Starter GPU rig', blurb: 'One GPU on a solid board. The sweet spot to begin.', sel: { cpu: 'cpu_i7_920', mobo: 'mb_x58', ram: 'ram_d3_6', hdd: 'hdd_1t', psu: 'psu_650', case: 'case_game', cooler: 'cool_tower', os: 'os_linux', gpus: ['gpu_5850'] } },
    { id: 'pb_gpu2', name: 'Dual-GPU rig', blurb: 'Two GPUs, bigger power supply. Runs hot, add airflow.', sel: { cpu: 'cpu_i7_920', mobo: 'mb_x58', ram: 'ram_d3_6', hdd: 'hdd_1t', psu: 'psu_850', case: 'case_game', cooler: 'cool_tower', os: 'os_linux', gpus: ['gpu_5870', 'gpu_5870'] } },
    { id: 'pb_gpu4', name: 'Quad-GPU monster', blurb: 'Four GPUs on a workstation board. Needs a strong circuit.', sel: { cpu: 'cpu_i7_920', mobo: 'mb_x58ws', ram: 'ram_d3_6', hdd: 'hdd_1t', psu: 'psu_1200', case: 'case_bench', cooler: 'cool_tower', os: 'os_linux', gpus: ['gpu_5870', 'gpu_5870', 'gpu_5870', 'gpu_5870'] } },
    { id: 'pb_mod1', name: 'Modern single-GPU', blurb: 'Newer platform with an SSD.', sel: { cpu: 'cpu_3770k', mobo: 'mb_p67', ram: 'ram_d3_16', hdd: 'hdd_ssd', psu: 'psu_850', case: 'case_frame', cooler: 'cool_aio', os: 'os_linux', gpus: ['gpu_7970'] } },
    { id: 'pb_mod4', name: 'Modern quad-GPU', blurb: 'Late-era rig with four GPUs.', sel: { cpu: 'cpu_6700k', mobo: 'mb_z170', ram: 'ram_d4_16', hdd: 'hdd_ssd', psu: 'psu_1600', case: 'case_frame', cooler: 'cool_aio', os: 'os_linux', gpus: ['gpu_r290x', 'gpu_r290x', 'gpu_r290x', 'gpu_r290x'] } },
    { id: 'pb_mod2', name: 'Modern dual-GPU', blurb: 'Ivy Bridge board, two fast GPUs.', sel: { cpu: 'cpu_3770k', mobo: 'mb_p67', ram: 'ram_d3_16', hdd: 'hdd_ssd', psu: 'psu_1200', case: 'case_frame', cooler: 'cool_aio', os: 'os_linux', gpus: ['gpu_7970', 'gpu_7970'] } },
    { id: 'pb_gtx4', name: 'GTX quad rig', blurb: 'Efficient quad-GPU build.', sel: { cpu: 'cpu_6700k', mobo: 'mb_z170', ram: 'ram_d4_16', hdd: 'hdd_ssd', psu: 'psu_1600', case: 'case_frame', cooler: 'cool_aio', os: 'os_linux', gpus: ['gpu_gtx980', 'gpu_gtx980', 'gpu_gtx980', 'gpu_gtx980'] } },
    { id: 'pb_btc8', name: '8-GPU mining board', blurb: 'Purpose-built mining board. Big power draw.', sel: { cpu: 'cpu_7700k', mobo: 'mb_btc8', ram: 'ram_d4_16', hdd: 'hdd_ssd500', psu: 'psu_2000', case: 'case_frame8', cooler: 'cool_aio', os: 'os_linux', gpus: Array(8).fill('gpu_gtx1080') } },
    { id: 'pb_btc12', name: '10-GPU mining rig', blurb: 'Top-density open frame rig.', sel: { cpu: 'cpu_7700k', mobo: 'mb_btc12', ram: 'ram_d4_16', hdd: 'hdd_nvme1', psu: 'psu_2400', case: 'case_frame12', cooler: 'cool_aio', os: 'os_linux', gpus: Array(10).fill('gpu_rx580') } },
    { id: 'pb_rtx6', name: 'RTX six-pack', blurb: 'Current-gen cards on a workstation board.', sel: { cpu: 'cpu_12900k', mobo: 'mb_z690', ram: 'ram_d5_32', hdd: 'hdd_nvme2', psu: 'psu_2400', case: 'case_frame12', cooler: 'cool_aio', os: 'os_linux', gpus: Array(6).fill('gpu_rtx3080') } },
    { id: 'pb_n1', name: 'Ryzor + RX 5700 rig', blurb: '2019 platform, NVMe and a closed loop. Replaces the first-gen starters.', sel: { cpu: 'cpu_r9_3950x', mobo: 'mb_x570', ram: 'ram_d4_32', hdd: 'hdd_nvme1', psu: 'psu_850', case: 'case_mesh', cooler: 'cool_aio240', os: 'os_linux', gpus: ['gpu_rx5700'] } },
    { id: 'pb_n2', name: 'Dual RTX 3080 rig', blurb: 'Ampere pair on a Z490 board with a 360 mm loop.', sel: { cpu: 'cpu_10900k', mobo: 'mb_z490', ram: 'ram_d4_32', hdd: 'hdd_nvme1', psu: 'psu_1200', case: 'case_mesh', cooler: 'cool_aio360', os: 'os_linux', gpus: ['gpu_rtx3080', 'gpu_rtx3080'] } },
    { id: 'pb_n10', name: '10-GPU RX 5700 farm rig', blurb: 'Dense open frame with efficient cards.', sel: { cpu: 'cpu_7700k', mobo: 'mb_btc12', ram: 'ram_d4_32', hdd: 'hdd_nvme1', psu: 'psu_3200', case: 'case_frame12', cooler: 'cool_aio360', os: 'os_linux', gpus: Array(10).fill('gpu_rx5700') } },
    { id: 'pb_n4', name: 'Quad RTX 4090 workstation', blurb: 'Zen 4 and DDR5, four of the fastest cards of 2022.', sel: { cpu: 'cpu_r9_7950x', mobo: 'mb_x670', ram: 'ram_d5_32', hdd: 'hdd_nvme2', psu: 'psu_2400', case: 'case_frame12', cooler: 'cool_custom', os: 'os_linux', gpus: Array(4).fill('gpu_rtx4090') } },
    { id: 'pb_n6', name: 'Six RX 7900 workstation', blurb: 'Six big Radion cards on a Z690 board.', sel: { cpu: 'cpu_12900k', mobo: 'mb_z690', ram: 'ram_d5_32', hdd: 'hdd_nvme2', psu: 'psu_3200', case: 'case_frame12', cooler: 'cool_custom', os: 'os_linux', gpus: Array(6).fill('gpu_rx7900') } },
    { id: 'pb_n5', name: 'Quad RTX 5090 ultra', blurb: 'Newest silicon, DDR5-6000, custom loop. The current top build.', sel: { cpu: 'cpu_u9_285k', mobo: 'mb_z890', ram: 'ram_d5_64', hdd: 'hdd_nvme2', psu: 'psu_4200', case: 'case_frame12', cooler: 'cool_custom', os: 'os_linux', gpus: Array(4).fill('gpu_rtx5090') } },
  ];
  // an older prebuilt is retired as soon as the build that replaces it is on sale
  const PB_REP = { pb_office: 'pb_n1', pb_gpu1: 'pb_n1', pb_gpu2: 'pb_n2', pb_gpu4: 'pb_n4', pb_mod1: 'pb_n1', pb_mod2: 'pb_n2', pb_mod4: 'pb_n4', pb_gtx4: 'pb_n4', pb_btc8: 'pb_n10', pb_btc12: 'pb_n10', pb_rtx6: 'pb_n6', pb_n10: 'pb_n6' };
  function prebuiltInfo(t) {
    const ids = []; for (const k of ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'cooler', 'os']) ids.push(t.sel[k]); (t.sel.gpus || []).forEach(g => ids.push(g));
    let parts = 0, avail = true; ids.forEach(id => { const p = PART[id]; if (!p) { avail = false; return; } if (p.rel > S.t) avail = false; parts += p.price; });
    const chk = checkBuild(Object.assign({}, t.sel)); let mh = 0; try { if (avail && chk.ok) mh = evalSel(t.sel).mh; } catch (e) { } return { avail: avail && chk.ok, price: Math.round(parts * 1.15 + 40), parts: Math.round(parts), mh, err: chk.ok ? '' : chk.errs[0] };
  }
  function prebuiltList() {
    const all = PREBUILT.map(t => Object.assign({ t }, prebuiltInfo(t))), ok = {}; all.forEach(x => ok[x.t.id] = x.avail);
    const gone = id => { const r = PB_REP[id]; return !!r && (ok[r] || gone(r)); };
    return all.filter(x => !gone(x.t.id)).sort((a, b) => a.price - b.price);
  }
  function buyPrebuilt(id) {
    const t = PREBUILT.find(x => x.id === id); if (!t) return { ok: false, err: 'Unknown PC' }; const inf = prebuiltInfo(t);
    if (!inf.avail) return { ok: false, err: 'Not available yet' }; if (inf.price > S.cash + 1e-9) return { ok: false, err: 'Not enough cash ($' + inf.price + ')' };
    const sel = JSON.parse(JSON.stringify(t.sel)); const add = {}; const put = id2 => { if (id2 !== 'cool_stock') { S.inv[id2] = (S.inv[id2] || 0) + 1; add[id2] = (add[id2] || 0) + 1; } };
    for (const k of ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'cooler', 'os']) put(sel[k]); sel.gpus.forEach(put);
    const r = S.pc ? buildExtra(sel) : buildPC(sel);
    if (!r.ok) { for (const k in add) S.inv[k] -= add[k]; return r; }
    S.cash -= inf.price; S.spent += inf.price; log('Bought a prebuilt: ' + t.name + ' for $' + inf.price + ' (delivered assembled).', 'ok'); return { ok: true, price: inf.price };
  }
  // ---------- workshop levels (hideout style: keep the tools, spend the materials) and editing machines ----------
  const WORKSHOP = [
    { lvl: 1, name: 'Bench setup', tools: ['tool_screwdriver'], mats: { mat_strip: 1 }, cash: 40, unlocks: 'Swap RAM, drives and coolers in your PCs.' },
    { lvl: 2, name: 'Anti-static station', tools: ['tool_screwdriver', 'tool_antistatic'], mats: { mat_paste: 2 }, cash: 150, unlocks: 'Swap CPUs, PSUs and add or remove GPUs. Rack 2. Rack 1U servers.' },
    { lvl: 3, name: 'Test bench', tools: ['tool_multimeter', 'tool_lift'], mats: { mat_paste: 4, mat_rails: 4, mat_cable: 6 }, cash: 600, unlocks: 'Swap boards, cases and OS. Rack 2U and 4U GPU servers. Rack 3.' },
    { lvl: 4, name: 'Server room', tools: ['tool_crimp', 'tool_tester'], mats: { mat_rails: 8, mat_cable: 20, mat_strip: 4 }, cash: 2000, unlocks: 'Rack 4: the garage is full.' },
  ];
  const SRV_LVL = { srv_1u: 2, srv_2u: 3, srv_gpu4: 3 };
  const PART_LVL = { ram: 1, hdd: 1, cooler: 1, cpu: 2, psu: 2, gpus: 2, mobo: 3, case: 3, os: 3 };
  const shopLvl = () => (S.shop && S.shop.lvl) || 0;
  function shopStatus(lvl) {
    const w = WORKSHOP[lvl - 1]; if (!w) return null;
    const tools = w.tools.map(t => ({ id: t, name: HW[t].name, ok: !!S.hw.tools[t] }));
    const mats = Object.keys(w.mats).map(m => ({ id: m, name: HW[m].name, need: w.mats[m], have: S.hw.mats[m] || 0, ok: (S.hw.mats[m] || 0) >= w.mats[m] }));
    return { w, tools, mats, cashOk: S.cash >= w.cash, ready: tools.every(x => x.ok) && mats.every(x => x.ok) && S.cash >= w.cash };
  }
  function upgradeShop() {
    const lvl = shopLvl() + 1, st = shopStatus(lvl); if (!st) return { ok: false, err: 'Workshop is at max level' };
    if (!st.ready) return { ok: false, err: 'Missing requirements for ' + st.w.name };
    for (const m in st.w.mats) S.hw.mats[m] -= st.w.mats[m]; S.cash -= st.w.cash; S.spent += st.w.cash; S.shop.lvl = lvl;
    log('Workshop upgraded to level ' + lvl + ': ' + st.w.name + '. ' + st.w.unlocks, 'ok'); return { ok: true };
  }
  const EDIT_KEYS = ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'cooler', 'os'];
  // change the parts of a PC (main rig or extra PC). next = full part selection; new parts come from the stash, removed parts go back to it.
  function modifyUnit(key, next) {
    const u = unitList().find(x => x.key === key); if (!u || u.kind !== 'pc') return { ok: false, err: 'Only PCs can be edited' };
    const cur = u.parts; next = Object.assign({}, next); next.gpus = (next.gpus || []).filter(Boolean); if (!next.cooler) next.cooler = 'cool_stock';
    const chg = []; EDIT_KEYS.forEach(k => { if ((next[k] || '') !== (cur[k] || '')) chg.push(k); });
    const curG = (cur.gpus || []).slice().sort().join(), nextG = next.gpus.slice().sort().join(); if (curG !== nextG) chg.push('gpus');
    if (!chg.length) return { ok: false, err: 'Nothing changed' };
    
    const chk = checkBuild(next); if (!chk.ok) return { ok: false, err: chk.errs[0] }; if (!u.main && scParts(next).length) return { ok: false, err: 'Supercomputer parts only fit the main rig' };
    const give = {}, take = {}; const add = (m, id) => { if (id && id !== 'cool_stock') m[id] = (m[id] || 0) + 1; };
    EDIT_KEYS.forEach(k => { if (chg.includes(k)) { add(give, cur[k]); add(take, next[k]); } });
    if (chg.includes('gpus')) { (cur.gpus || []).forEach(id => add(give, id)); next.gpus.forEach(id => add(take, id)); }
    for (const id in take) { if ((S.inv[id] || 0) + (give[id] || 0) < take[id]) return { ok: false, err: 'Not in stash: ' + PART[id].name }; }
    for (const id in give) S.inv[id] = (S.inv[id] || 0) + give[id]; for (const id in take) S.inv[id] -= take[id];
    const W = wearOf(u); const fresh = c => { W[c] = { w: 0, k: kFor((S.t | 0) + c.length * 13), r: 0 }; };
    if (chg.includes('psu')) fresh('psu'); if (chg.includes('cooler')) fresh('fan'); if (chg.includes('hdd')) fresh('hdd');
    if (chg.includes('gpus')) { if (next.gpus.length) fresh('gpu'); else delete W.gpu; }
    Object.assign(cur, next); cur.gpus = next.gpus;
    log('Modified ' + u.name + ': ' + chg.map(k => k === 'gpus' ? 'GPUs (' + next.gpus.length + ')' : k).join(', ') + '.', 'ok');
    return { ok: true, changed: chg };
  }
  // ----- bulk upgrade: plan the best CPU, GPUs (and the PSU they need), RAM and cooler for every PC -----
  let bpCache = [null, null];
  function planSig() { let sig = Math.floor(S.t / 1440) + '|'; for (const k in S.inv) if (S.inv[k] > 0) sig += k + S.inv[k] + ',';
    for (const u of unitList()) if (u.kind === 'pc') { const p = u.parts; sig += '|' + u.key + p.cpu + p.mobo + p.ram + p.psu + p.case + (p.cooler || '') + (p.gpus || []).join('.'); } return sig; }
  function bulkPlan(allowBuy) {   // memoized: recomputed only when the date, stash or any PC's parts change
    const sig = planSig() + (allowBuy ? 1 : 0);
    const k = allowBuy ? 1 : 0; if (bpCache[k] && bpCache[k].sig === sig) return bpCache[k].v;
    const v = bulkPlanRaw(allowBuy); bpCache[k] = { sig, v }; return v;
  }
  function bulkPlanRaw(allowBuy) {
    const pool = Object.assign({}, S.inv), buy = {}; let cost = 0; const plans = [];
    const hashOf = s => (PART[s.cpu] ? PART[s.cpu].mh * nCpu(s) : 0) + (s.gpus || []).reduce((a, id) => a + (PART[id] ? PART[id].mh : 0), 0);
    const cands = cat => PARTS.filter(p => p.cat === cat && !p.hide && !p.sc && ((pool[p.id] || 0) > 0 || (allowBuy && p.rel <= S.t)));
    const take = id => { if ((pool[id] || 0) > 0) { pool[id]--; return 'stash'; } buy[id] = (buy[id] || 0) + 1; cost += PART[id].price; return 'buy'; };
    const give = id => { if (id && id !== 'cool_stock') pool[id] = (pool[id] || 0) + 1; };
    unitList().filter(u => u.kind === 'pc').forEach(u => {
      const cost0 = cost, buy0 = Object.assign({}, buy); const sel = JSON.parse(JSON.stringify(u.parts)); sel.gpus = (sel.gpus || []).slice(); const before = hashOf(sel); const ch = []; const mb = PART[sel.mobo], cs = PART[sel.case];
      const note = (part, from, to, src, n) => { const e = ch.find(c => c.part === part && part === 'psu'); if (e) { e.to = to; if (src === 'buy') e.src = 'buy'; } else ch.push({ part, from, to, src, n: n || 1 }); };
      // CPU
      { const cur = PART[sel.cpu]; let best = null; cands('cpu').forEach(p => { if (p.socket !== mb.socket || p.mh <= cur.mh * 1.05) return; if (!checkBuild(Object.assign({}, sel, { cpu: p.id })).ok) return; if (!best || p.mh > best.mh || (p.mh === best.mh && p.price < best.price)) best = p; });
        if (best) { const src = take(best.id); give(sel.cpu); note('cpu', sel.cpu, best.id, src); sel.cpu = best.id; } }
      // GPUs (+ PSU if the board and case allow more power than the current one gives)
      { const N = Math.min(mb.pcie || 0, cs.gpuMax || 0); const curTot = sel.gpus.reduce((a, id) => a + PART[id].mh, 0); const psuCur = PART[sel.psu];
        const psus = [null].concat(cands('psu').filter(p => p.watts > psuCur.watts).sort((a, b) => a.price - b.price)); let opt = null;
        if (N > 0) cands('gpu').filter(p => p.mh > 0).forEach(p => { for (let k = N; k >= 1; k--) { let hit = null; for (const ps of psus) { if (checkBuild(Object.assign({}, sel, { gpus: Array(k).fill(p.id), psu: ps ? ps.id : sel.psu })).ok) { hit = ps; break; } } if (hit !== undefined && (hit || checkBuild(Object.assign({}, sel, { gpus: Array(k).fill(p.id) })).ok)) { const tot = k * p.mh; const have = sel.gpus.filter(x => x === p.id).length; const buys = Math.max(0, k - have - Math.max(0, (pool[p.id] || 0))) * p.price + (hit && (pool[hit.id] || 0) < 1 ? hit.price : 0); if (!opt || tot > opt.tot || (tot === opt.tot && buys < opt.buys)) opt = { id: p.id, k, tot, ps: hit, buys }; break; } } });
        if (opt && opt.tot > curTot * 1.05) {
          if (opt.ps) { const src = take(opt.ps.id); give(sel.psu); note('psu', sel.psu, opt.ps.id, src); sel.psu = opt.ps.id; }
          const have = sel.gpus.filter(x => x === opt.id).length, keep = Math.min(have, opt.k); sel.gpus.forEach(id => { if (id !== opt.id) give(id); }); const extra = sel.gpus.filter(x => x === opt.id).length - keep; for (let i = 0; i < extra; i++) give(opt.id);
          let st = 0, by = 0; for (let i = 0; i < opt.k - keep; i++) { if (take(opt.id) === 'stash') st++; else by++; }
          note('gpu', sel.gpus.length ? sel.gpus.length + 'x ' + PART[sel.gpus[0]].name : 'none', opt.k + 'x ' + opt.id, by ? (st ? 'stash+buy' : 'buy') : 'stash', opt.k); sel.gpus = Array(opt.k).fill(opt.id); }
      }
      // PSU: replace one that runs above 80% load (can buy), or swap in a better stash unit
      { const cur = PART[sel.psu]; const load = checkBuild(sel).dc.peak / cur.watts; let best = null;
        cands('psu').forEach(p => { if (p.id === sel.psu) return; const okc = checkBuild(Object.assign({}, sel, { psu: p.id })); if (!okc.ok) return; const fits = okc.dc.peak <= p.watts * 0.8; const stashBetter = (pool[p.id] || 0) > 0 && (p.eff > cur.eff + 0.01 || p.watts > cur.watts) && load > 0.5;
          if (!(load > 0.8 && fits) && !stashBetter) return; const sc = (pool[p.id] || 0) > 0 ? 0 : p.price; if (!best || sc < best.sc || (sc === best.sc && p.eff > best.p.eff)) best = { p, sc }; });
        if (best) { const src = take(best.p.id); give(sel.psu); note('psu', sel.psu, best.p.id, src); sel.psu = best.p.id; } }
      // RAM and cooler: only from the stash
      { const cur = PART[sel.ram]; let best = null; Object.keys(pool).forEach(id => { const p = PART[id]; if (!p || p.cat !== 'ram' || pool[id] < 1 || p.type !== mb.ram || p.gb <= cur.gb) return; if (!checkBuild(Object.assign({}, sel, { ram: id })).ok) return; if (!best || p.gb > best.gb) best = p; }); if (best) { take(best.id); give(sel.ram); note('ram', sel.ram, best.id, 'stash'); sel.ram = best.id; } }
      { const cur = PART[sel.cooler || 'cool_stock']; let best = null; Object.keys(pool).forEach(id => { const p = PART[id]; if (!p || p.cat !== 'cooler' || pool[id] < 1 || p.rth >= cur.rth * 0.95) return; if (!best || p.rth < best.rth) best = p; }); if (best) { take(best.id); give(sel.cooler); note('cooler', sel.cooler || 'cool_stock', best.id, 'stash'); sel.cooler = best.id; } }
      if (ch.length) { const bu = {}; for (const id in buy) if (buy[id] > (buy0[id] || 0)) bu[id] = buy[id] - (buy0[id] || 0); plans.push({ key: u.key, name: u.name, ch, next: sel, before, after: hashOf(sel), cost: cost - cost0, buy: bu }); }
    });
    return { plans, buy, cost };
  }
  function bulkApply() {
    const bp = bulkPlan(false); let n = 0; const errs = [];
    bp.plans.forEach(pl => { const r = modifyUnit(pl.key, pl.next); if (r.ok) n += pl.ch.length; else errs.push(pl.name + ': ' + r.err); });
    return { ok: n > 0, n, errs };
  }
  // one button: buy whatever is missing at a 12% rush premium, deliver it instantly, and install every recommended upgrade
  function upgradeAllNow() {
    const bp = bulkPlan(true); if (!bp.plans.length) return { ok: false, err: 'Every PC already has the best it can take' };
    const cost = Math.round(bp.cost * 1.12); if (cost > S.cash + 1e-9) return { ok: false, err: 'Not enough cash ($' + cost.toLocaleString() + ' needed)' };
    if (cost) { S.cash -= cost; S.spent += cost; } for (const id in bp.buy) S.inv[id] = (S.inv[id] || 0) + bp.buy[id];
    const r = bulkApply(); if (r.n) log('Upgrade all: ' + r.n + ' parts installed' + (cost ? ' (bought missing parts for $' + cost.toLocaleString() + ' with rush delivery)' : '') + '.', 'ok'); return Object.assign({ cost }, r);
  }
  function bulkOrder() { const bp = bulkPlan(true); const ids = Object.keys(bp.buy); if (!ids.length) return { ok: false, err: 'Nothing to order' }; return Object.assign({ cost: bp.cost }, order(bp.buy)); }
  function unboxAll() { let n = 0; while (S.boxes.length) { unbox(0); n++; } if (n) log('Unboxed ' + n + ' item' + (n > 1 ? 's' : '') + ' and moved them to the stash.', 'ok'); return n; }
  // ----- recycling outdated stash parts -----
  const YR = 365 * 1440;
  function recycleValue(id) { const p = PART[id]; if (!p) return 0; if (p.cat === 'miner') return Math.max(1, Math.round(p.price * 0.2)); return Math.max(1, Math.round(p.price * 0.25)); }
  function minerOld(p) { return S.t - p.rel > 1 * YR && PARTS.some(q => q.cat === 'miner' && q.rel <= S.t && !q.hide && q.th >= p.th * 3); }
  function oldMiners() { const l = []; (S.devices || []).forEach((d, i) => { const p = PART[d.id]; if (p && minerOld(p)) l.push({ i, id: d.id, usd: recycleValue(d.id), rack: d.rack }); }); return l; }
  function recycleHw(id, n) { const it = HW[id]; if (!it) return { ok: false, err: 'Unknown item' }; const have = it.kind === 'tool' ? (S.hw.tools[id] ? 1 : 0) : (S.hw.mats[id] || 0); n = Math.min(n || 1, have); if (n < 1) return { ok: false, err: 'None' }; const v = Math.max(1, Math.round(it.price * .3)) * n; if (it.kind === 'tool') delete S.hw.tools[id]; else S.hw.mats[id] -= n; S.cash += v; S.recycled = (S.recycled || 0) + v; log('Sold ' + n + ' x ' + it.name + ' for $' + v + '.', 'ok'); return { ok: true, usd: v }; }
  function recycleOldMiners() { const l = oldMiners(); let usd = 0; for (let q = l.length - 1; q >= 0; q--) { S.devices.splice(l[q].i, 1); usd += l[q].usd; } if (usd) { S.cash += usd; S.recycled = (S.recycled || 0) + usd; log('Recycled ' + l.length + ' old miners for $' + usd + '.', 'ok'); } return { ok: l.length > 0, n: l.length, usd }; }
  function isOutdated(id) {
    const p = PART[id]; if (p && p.cat === 'miner') return minerOld(p); if (!p || p.free || ['os', 'server'].includes(p.cat)) return false; const age = S.t - p.rel;
    if (p.cat === 'cpu' || p.cat === 'gpu') { if (age < 1.5 * YR) return false; return PARTS.some(q => q.cat === p.cat && q.rel <= S.t && !q.hide && q.mh >= p.mh * 2 && (p.cat !== 'cpu' || q.socket === p.socket || true)); }
    return age > 4 * YR && PARTS.some(q => q.cat === p.cat && q.rel > p.rel && q.rel <= S.t && !q.hide);
  }
  function recycle(id, n) { n = Math.min(n || 1, S.inv[id] || 0); if (n < 1) return { ok: false, err: 'None in stash' }; const v = recycleValue(id) * n; S.inv[id] -= n; S.cash += v; S.recycled = (S.recycled || 0) + v; log('Recycled ' + n + ' x ' + PART[id].name + ' for $' + v + '.', 'ok'); return { ok: true, usd: v }; }
  function recycleOutdated() { let usd = 0, n = 0; Object.keys(S.inv).forEach(id => { if (S.inv[id] > 0 && isOutdated(id)) { const c = S.inv[id], r = recycle(id, c); if (r.ok) { usd += r.usd; n += c; } } }); return { ok: n > 0, n, usd }; }
  // ----- upgrade across the board: cost-benefit study -----
  function evalSel(sel) {
    const dc = dcWatts(sel, 1, 1), eff = PART[sel.psu].eff, sw = { opt: true, gpu: true }, osx = PART[sel.os], cs = PART[sel.case], cl = PART[sel.cooler || 'cool_stock'];
    const ng = (sel.gpus || []).length; const mh = PART[sel.cpu].mh * nCpu(sel) * (sw.opt ? 1 : 0.5) * osx.hashx + (sw.gpu ? (sel.gpus || []).reduce((a, id) => a + PART[id].mh * osx.hashx, 0) : 0);
    const rthC = 0.28 * cl.rth / cs.cool, rthG = 0.09 / cs.cool, psuLoad = (dc.cpuW + dc.gpuW + dc.base) / PART[sel.psu].watts;
    const dT = wcRise() * (dc.cpuW / nCpu(sel) * rthC + (dc.gpuW / Math.max(1, ng)) * rthG * (1 + Math.max(0, ng - 1) * nbrK(sel)) + psuLoad * 4);
    return { mh, wall: dc.dc / eff, dT, psuLoad, crashx: osx.crashx };
  }
  // one flat list of every part that could go into the main rig, with hash / temp / power / reliability / cost
  function mainUpgradeList() {
    if (!S.pc) return [];
    const base = S.pc.parts, cur = evalSel(base), tar = tariff(S.t), uMh = usdPerMhDay(), lk = kLoss(), rows = [], T0 = S.garageT + cur.dT;
    const risk = ev => crashPerHour(S.garageT + ev.dT, S.rig.oc, ev.psuLoad, ev.crashx) * 24;
    const r0 = risk(cur), mb = PART[base.mobo], cs = PART[base.case];
    const add = (cat, c, nx, oldIds, n) => {
      if (!checkBuild(nx).ok) return; const nw = evalSel(nx); const need = {}; n.forEach(id => need[id] = (need[id] || 0) + 1);
      let cost = 0, missing = {}; for (const id in need) { const have = S.inv[id] || 0; if (have < need[id]) { missing[id] = need[id] - have; cost += (need[id] - have) * PART[id].price; } }
      let credit = 0; oldIds.forEach(id => { if (id && id !== 'cool_stock') credit += recycleValue(id); });
      const dMH = nw.mh - cur.mh, dW = nw.wall - cur.wall, dT = nw.dT - cur.dT + dW / lk, dRisk = risk(nw) - r0;
      const dNet = dMH * uMh - dW / 1000 * 24 * tar, net = Math.max(0, cost - credit), pb = dNet > 0 ? net / dNet : Infinity;
      if (dMH <= 0.0001 && dW >= -0.5 && dT >= -0.2 && dRisk >= -0.0005) return;
      rows.push({ cat, id: c.id, name: c.name, n: n.length, dMH, dW, dT, dRisk, risk: risk(nw), cost, credit, net, inStash: !Object.keys(missing).length, missing, dNet, payback: pb < 3650 ? pb : Infinity, nx });
    };
    ['cpu', 'mobo', 'ram', 'psu', 'cooler', 'case', 'hdd', 'os'].forEach(cat => studyCands(cat, true).forEach(c => {
      const key = cat === 'cpu' ? 'cpu' : cat; if ((base[key] || (cat === 'cooler' ? 'cool_stock' : '')) === c.id) return;
      if (cat === 'cpu' && c.socket !== mb.socket) return;
      const nx = JSON.parse(JSON.stringify(base)); nx.gpus = (base.gpus || []).slice(); nx[key] = c.id; add(cat, c, nx, [base[key]], [c.id]);
    }));
    { const N = Math.min(mb.pcie || 0, cs.gpuMax || 0); if (N) studyCands('gpu').filter(c => c.mh > 0).forEach(c => { let k = N; const nx = JSON.parse(JSON.stringify(base)); while (k >= 1) { nx.gpus = Array(k).fill(c.id); if (checkBuild(nx).ok) break; k--; } if (k < 1) return; nx.gpus = Array(k).fill(c.id); if (nx.gpus.join() === (base.gpus || []).join()) return; add('gpu', Object.assign({}, c, { name: k + 'x ' + c.name }), nx, base.gpus || [], nx.gpus); }); }
    rows.sort((a, b) => (b.dNet - a.dNet) || (a.dRisk - b.dRisk)); return { rows, cur: { mh: cur.mh, wall: cur.wall, T: T0, risk: r0 } };
  }
  function mainUpgradeApply(cat, id) { const r = mainUpgradeList().rows.find(x => x.cat === cat && x.id === id); if (!r) return { ok: false, err: 'No longer available' }; if (!r.inStash) return { ok: false, err: 'Order it first' }; return modifyUnit('main', r.nx); }
  function mainUpgradeOrder(cat, id) { const r = mainUpgradeList().rows.find(x => x.cat === cat && x.id === id); if (!r) return { ok: false, err: 'No longer available' }; return order(r.missing); }
  function usdPerMhDay() { const net = netMH(S.t), p = Math.max(0, priceAt(S.t)); return 144 * blockReward(S.t) * p / (net + 1); }
  function studyCands(cat, withSc) { return PARTS.filter(p => p.cat === cat && !p.hide && p.rel <= S.t && !p.free && (withSc || !p.sc)); }
  // returns rows for each candidate model of a category applied to every PC that can take it
  let usCache = {};
  function upgradeStudy(cat) { const sig = planSig(); if (usCache.sig !== sig) usCache = { sig }; return usCache[cat] || (usCache[cat] = upgradeStudyRaw(cat)); }
  function upgradeStudyRaw(cat) {
    const units = unitList().filter(u => u.kind === 'pc'); const rows = []; const tar = tariff(S.t), uMh = usdPerMhDay(), lk = kLoss();
    studyCands(cat).forEach(c => {
      let n = 0, skipped = 0, dMH = 0, dW = 0, dTmax = -1e9, need = 0, credit = 0, limited = 0; const per = [];
      units.forEach(u => {
        const base = u.parts, cur = evalSel(base); const nx = JSON.parse(JSON.stringify(base)); nx.gpus = (base.gpus || []).slice(); let cnt = 1;
        if (cat === 'cpu') { if (c.socket !== PART[base.mobo].socket || c.id === base.cpu) { skipped++; return; } nx.cpu = c.id; }
        else if (cat === 'psu') { if (c.id === base.psu) { skipped++; return; } nx.psu = c.id; }
        else if (cat === 'cooler') { if (c.id === (base.cooler || 'cool_stock')) { skipped++; return; } nx.cooler = c.id; }
        else if (cat === 'ram' || cat === 'case') { if (c.id === base[cat]) { skipped++; return; } nx[cat] = c.id; }
        else if (cat === 'gpu') { const N = Math.min(PART[base.mobo].pcie || 0, PART[base.case].gpuMax || 0); if (!N) { skipped++; return; } let k = N; while (k >= 1 && !checkBuild(Object.assign({}, nx, { gpus: Array(k).fill(c.id) })).ok) k--; if (k < 1) { skipped++; return; } if (k < N) limited++; nx.gpus = Array(k).fill(c.id); cnt = k; if (nx.gpus.join() === (base.gpus || []).join()) { skipped++; return; } }
        if (!checkBuild(nx).ok) { skipped++; return; }
        const nw = evalSel(nx); if (cat === 'gpu' ? nw.mh <= cur.mh * 1.0001 && false : false) return;
        n++; dMH += nw.mh - cur.mh; dW += nw.wall - cur.wall; dTmax = Math.max(dTmax, nw.dT - cur.dT); need += cnt;
        const oldIds = cat === 'ram' || cat === 'case' ? [base[cat]] : cat === 'cpu' ? [base.cpu] : cat === 'psu' ? [base.psu] : cat === 'cooler' ? [base.cooler || 'cool_stock'] : (base.gpus || []);
        oldIds.forEach(id => { if (id !== 'cool_stock') credit += recycleValue(id); });
      });
      if (!n) return; const have = Math.min(S.inv[c.id] || 0, need), buy = need - have, cost = buy * c.price; const dTg = dW / lk;
      const dRev = dMH * uMh, dEl = dW / 1000 * 24 * tar, dNet = dRev - dEl; const netCost = Math.max(0, cost - credit);
      let payback = dNet > 0 ? netCost / dNet : Infinity; if (payback > 3650) payback = Infinity;
      const dTc = (dTmax === -1e9 ? 0 : dTmax) + dTg; const verdict = (dMH <= 0.5 && (dTc < -1 || dW < -5)) ? 'cool' : dNet <= 0 ? (dMH > 0 ? 'no' : 'no') : netCost === 0 ? 'great' : payback <= 90 ? 'great' : payback <= 240 ? 'ok' : payback <= 720 ? 'slow' : 'no';
      rows.push({ id: c.id, name: c.name, n, skipped, limited, need, have, buy, cost, credit, dMH, dW, dT: dTc, dRev, dEl, dNet, payback, verdict });
    });
    rows.sort((a, b) => b.dNet - a.dNet); return rows;
  }
  function upgradeApply(cat, id) {
    const units = unitList().filter(u => u.kind === 'pc'); let n = 0; const errs = [];
    units.forEach(u => {
      const base = u.parts, nx = JSON.parse(JSON.stringify(base)); nx.gpus = (base.gpus || []).slice(); const c = PART[id];
      if (cat === 'cpu') { if (c.socket !== PART[base.mobo].socket || base.cpu === id) return; nx.cpu = id; }
      else if (cat === 'psu') { if (base.psu === id) return; nx.psu = id; }
      else if (cat === 'cooler') { if ((base.cooler || 'cool_stock') === id) return; nx.cooler = id; }
      else if (cat === 'ram' || cat === 'case') { if (base[cat] === id) return; nx[cat] = id; }
      else { const N = Math.min(PART[base.mobo].pcie || 0, PART[base.case].gpuMax || 0); let k = N; while (k >= 1 && !checkBuild(Object.assign({}, nx, { gpus: Array(k).fill(id) })).ok) k--; if (k < 1) return; nx.gpus = Array(k).fill(id); if (nx.gpus.join() === (base.gpus || []).join()) return; }
      const r = modifyUnit(u.key, nx); if (r.ok) n++; else errs.push(u.name + ': ' + r.err);
    });
    return { ok: n > 0, n, errs };
  }
  function upgradeOrder(cat, id) { const row = upgradeStudy(cat).find(r => r.id === id); if (!row) return { ok: false, err: 'Not available' }; if (row.buy < 1) return { ok: false, err: 'You already have enough in the stash. Press Upgrade all.' }; const r = order({ [id]: row.buy }); return Object.assign({ n: row.buy, cost: row.cost }, r); }
  function rackMissing() { const m = []; if (S.racks >= rackMax()) return [S.racks >= 2 ? 'No room: the garage holds 2 racks. Build an annex (Farm tab on the laptop)' : 'No room']; const need = Math.min(4, S.racks + 1); if (shopLvl() < need) m.push('Workshop level ' + need + ' (' + WORKSHOP[need - 1].name + ')'); RACK_NEED.tools.forEach(t => { if (!S.hw.tools[t]) m.push(HW[t].name); }); const dcR = S.racks >= DC_BASE, mt = dcR ? RACK_TYPES[2].mats : RACK_NEED.mats; for (const k in mt) if ((S.hw.mats[k] || 0) < mt[k]) m.push(mt[k] + ' x ' + HW[k].name); if (dcR && S.cash < RACK_TYPES[2].cost) m.push('$' + RACK_TYPES[2].cost.toLocaleString() + ' for the cabinet'); return m; }
  const DC_BASE = 12;
  function buildRack() {
    const m = rackMissing(); if (m.length) return { ok: false, err: 'Missing: ' + m.join(', ') };
    if (S.racks >= DC_BASE) { const ct = RACK_TYPES[2]; for (const k in ct.mats) S.hw.mats[k] -= ct.mats[k]; S.cash -= ct.cost; S.spent += ct.cost; if (!S.rackT) S.rackT = []; S.rackT[S.racks] = 2; }
    else for (const k in RACK_NEED.mats) S.hw.mats[k] -= RACK_NEED.mats[k];
    S.racks++; log('Built rack #' + S.racks + '. Room for ' + rackSlots(S.racks - 1) + ' more machines.', 'ok'); return { ok: true };
  }
  function buildExtra(sel) {
    if (!S.pc) return { ok: false, err: 'Build and boot the main rig first' };
    const chk = checkBuild(sel); if (!chk.ok) return { ok: false, err: chk.errs[0] }; if (scParts(sel).length) return { ok: false, err: 'Supercomputer parts only fit the main rig' };
    if (rackUsed() >= rackCap()) return { ok: false, err: 'Rack is full. Build another rack.' }; if (rackUsed() >= portsCap()) return { ok: false, err: 'No free network ports (' + portsCap() + '). Order a bigger switch on the laptop (Farm tab).' };
    sel = Object.assign({}, sel); if (!sel.cooler) sel.cooler = 'cool_stock'; sel.gpus = (sel.gpus || []).filter(Boolean);
    const need = {}; for (const k of ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'os']) need[sel[k]] = (need[sel[k]] || 0) + 1;
    if (sel.cooler !== 'cool_stock') need[sel.cooler] = (need[sel.cooler] || 0) + 1; sel.gpus.forEach(id => need[id] = (need[id] || 0) + 1);
    for (const k in need) if (invCount(k) < need[k]) return { ok: false, err: 'Not in stash: ' + PART[k].name };
    const rk = pickRack(S.buyRack); if (rk < 0) return { ok: false, err: 'That rack is full. Pick another rack or upgrade it to a denser one.' }; for (const k in need) S.inv[k] -= need[k];
    const e = { id: S.nextExtra++, kind: 'pc', parts: sel, on: true, status: 'running', crashes: 0, rack: rk }; S.extras.push(e);
    log('Extra PC #' + e.id + ' assembled and joined your mining over the LAN.', 'ok'); return { ok: true };
  }
  function installServer(id, n) {
    n = Math.max(1, Math.floor(n) || 1);
    if (!S.pc) return { ok: false, err: 'Build and boot the main rig first' };
    if (shopLvl() < (SRV_LVL[id] || 2)) return { ok: false, err: 'Racking this server needs workshop level ' + (SRV_LVL[id] || 2) + ' (' + WORKSHOP[(SRV_LVL[id] || 2) - 1].name + ')' };
    if (invCount(id) < 1) return { ok: false, err: 'None in stash' };
    if (rackUsed() >= rackCap()) return { ok: false, err: 'Rack is full. Build another rack.' }; if (rackUsed() >= portsCap()) return { ok: false, err: 'No free network ports (' + portsCap() + '). Order a bigger switch on the laptop (Farm tab).' };
    const rk = pickRack(S.buyRack); if (rk < 0) return { ok: false, err: 'That rack is full. Pick another rack or upgrade it to a denser one.' };
    let left = Math.min(n, invCount(id), rackCap() - rackUsed(), portsCap() - rackUsed()), k = 0, cur = rk;
    while (left > 0 && cur >= 0) {
      const put = Math.min(left, rackFree(cur)); if (put < 1) { cur = pickRack(-1); continue; }
      S.inv[id] -= put; left -= put; k += put;
      const same = S.extras.find(e => e.kind === 'srv' && e.sid === id && e.rack === cur && e.status === 'running');
      if (same) same.q = qOf(same) + put;
      else S.extras.push({ id: S.nextExtra++, kind: 'srv', sid: id, on: true, status: 'running', crashes: 0, rack: cur, q: put });
      cur = pickRack(-1);
    }
    if (k < 1) return { ok: false, err: 'No room' };
    log('Racked ' + k + ' x ' + PART[id].name + '.', 'ok');
    return { ok: true, n: k };
  }
  function removeExtra(i) { const e = S.extras[i]; if (!e) return; if (e.kind === 'srv') S.inv[e.sid] = (S.inv[e.sid] || 0) + qOf(e); else { const sp = e.parts; ['cpu', 'mobo', 'ram', 'hdd', 'psu', 'case', 'os'].forEach(k => S.inv[sp[k]] = (S.inv[sp[k]] || 0) + 1); if (sp.cooler && sp.cooler !== 'cool_stock') S.inv[sp.cooler] = (S.inv[sp.cooler] || 0) + 1; sp.gpus.forEach(id => S.inv[id] = (S.inv[id] || 0) + 1); } S.extras.splice(i, 1); }
  function rebootExtra(i) { const e = S.extras[i]; if (e && e.status === 'crashed') { e.status = 'running'; log('Extra PC #' + e.id + ' rebooted.', 'ok'); } }
  function toggleExtra(i) { const e = S.extras[i]; if (e) e.on = !e.on; }
  function restart() { setState(newState()); log('New run. It is 9 January 2009. You have $2,000 and a garage.', 'info'); }

  // ---------- persistence ----------
  const KEY = 'btcminer_save_v1';
  function serialize() { const c = Object.assign({}, S); delete c._rng; delete c.events; c.rngState = S.rngState; return JSON.stringify(c); }
  let quotaWarned = false;
  function dropBackups() { for (let n = 0; n < 3; n++) { try { localStorage.removeItem(KEY + '_bk' + n); } catch (e) { } } }
  function save() { const j = serialize(); for (let tries = 0; tries < 2; tries++) { try { localStorage.setItem(KEY, j); localStorage.setItem(KEY + '_at', String(Date.now())); return true; } catch (e) { if (tries === 0) dropBackups(); } }
    if (!quotaWarned) { quotaWarned = true; log('Browser storage is full: autosave failed. Use Export JSON in the Test panel to keep your game.', 'bad'); } return false; }
  // rolling backups: 3 slots written in turn, so a bad or corrupt save never costs more than a few minutes
  function saveBackup() { try { const j = serialize(), slots = j.length > 1.2e6 ? 1 : j.length > 600e3 ? 2 : 3, n = (+localStorage.getItem(KEY + '_bn') || 0) % slots; for (let q = slots; q < 3; q++) localStorage.removeItem(KEY + '_bk' + q); localStorage.setItem(KEY + '_bk' + n, JSON.stringify({ at: Date.now(), t: S.t, cash: Math.round(S.cash), btc: S.btc, d: j })); localStorage.setItem(KEY + '_bn', String(n + 1)); return true; } catch (e) { return false; } }
  function listBackups() { const r = []; for (let n = 0; n < 3; n++) { try { const b = JSON.parse(localStorage.getItem(KEY + '_bk' + n)); if (b && b.d) r.push({ n, at: b.at, t: b.t, cash: b.cash, btc: b.btc }); } catch (e) { } } return r.sort((a, b) => b.at - a.at); }
  function restoreBackup(n) { try { const b = JSON.parse(localStorage.getItem(KEY + '_bk' + n)); const s = JSON.parse(b.d); if (!s || s.v !== 1) return false; s.events = []; s.minerPopups = []; setState(Object.assign(newState(s.seed), s)); save(); return true; } catch (e) { return false; } }
  function exportSave() { return serialize(); }
  function importSave(txt) { try { const s = JSON.parse(txt); if (!s || s.v !== 1) return false; s.events = []; s.minerPopups = []; setState(Object.assign(newState(s.seed), s)); save(); return true; } catch (e) { return false; } }
  function lastSaveAt() { return +localStorage.getItem(KEY + '_at') || 0; }
  function load() {
    try { const j = localStorage.getItem(KEY); if (j) { const s = JSON.parse(j); if (s && s.v === 1) { s.events = []; s.minerPopups = []; setState(Object.assign(newState(s.seed), s)); return true; } } } catch (e) { }
    const b = listBackups(); for (const x of b) if (restoreBackup(x.n)) { loadedFromBackup = x; return true; }   // main save missing or corrupt: newest backup
    return false;
  }
  let loadedFromBackup = null; const fromBackup = () => loadedFromBackup;
  function wipe() { try { localStorage.removeItem(KEY); } catch (e) { } }

  // advance by real dt (seconds) given speed multiplier. returns game minutes advanced
  function advance(realSec, speed) {
    if (speed <= 0 || S.bankrupt || S.ended) return 0;
    const minPerSec = 1440 / S.settings.secPerDay * speed;
    let rem = Math.min(realSec, 0.25) * minPerSec; const total = rem;
    const chunk = speed >= 100 ? 30 : speed >= 10 ? 10 : 5;
    let n = 0; while (rem > 1e-9 && n++ < 600 && !S.bankrupt && !S.ended) { const d = Math.min(chunk, rem); step(d); rem -= d; }
    return total - rem;
  }

  return { ALLOC_OPT, tradeAlloc, tradeFlowTake, recycleHw, oldMiners, recycleOldMiners, minerOld, POOL_UP, POOL_LVL, poolLevel, poolElite, poolDisc, poolUpBuy, poolUpL, consLvl, consSkill, consTeamSkill, CONS_XP, solarPPW, solarItc, asst, asstHire, asstFire, asstDay, masterCount, masterShare, rackOC, setRackOC, rackAutoTune, replaceWornRack, rackKpi, mainDiag, upgradeAllNow, RACK_HEAD, rackHeadLvl, rackHeadCost, rackHeadBuy, rackHeadBuyAll, wornPlan, outdatedRigs, replaceOutdatedRigs, downReport, RACK_COOL, rackCoolLvl, rackCoolFrac, rackCoolCost, rackCoolBuy, rackCoolBuyAll, mainUpgradeList, mainUpgradeApply, mainUpgradeOrder, RACK_TYPES, rackType, rackSlots, rackCount, rackFree, pickRack, setBuyRack, rackUpgradeMissing, upgradeRack, fixRacks, ROU_EU, ROU_US, ROU_RED, priceCandles, bulkPlan, bulkApply, bulkOrder, unboxAll, recycleValue, isOutdated, recycle, recycleOutdated, upgradeStudy, upgradeApply, upgradeOrder, evalSel, EX_VENUES, EX_WINDOWS, ex, exVenues, exVenue, exSetVenue, exMid, exLevel, exMaxLev, exMarginCap, exMarginUsed, exSlip, exBook, exMarket, exLimit, exCancel, exOpen, exClose, exPosEquity, exTick, rou, rouMax, rouGroupOk, rouStart, rouFinish, rouTable, replaceWorn, led, netWorthOf, swapMain, courierNext, supplyPrice, supplyOrder, HW0: 0, ANNEX, annex, annexOrder, annexGive, rackMax, dcGateCount, biz, bizReady, bizUnlock, BIZ_COST, powerSpike, POOL_TIERS, POOL_MKT, poolBuy, CONS_ROLES, consHire, consFire, consOffers, consAccept, consStaffMax, TRADE_STRAT, TRADE_DESK, TRADE_RESEARCH, tradeCap, tradeHire, tradeFire, tradeDesk, tradeStrat, tradeFund, POWER_UP, powerBuy, powerForecast, tradeRoster, tradePromote, tradeSyn, tradeWages, tradeSeniors, T_LVL, consPromote, consSyn, tradeCands, officeSlots, UTIL, util, utilBuy, SOLAR_TREE, SOLAR_SLOTS, SOLAR_LICENSE, solar, solarCapKW, solarNowKW, solarBattKWh, solarBuy, solarCost, solarSlotCost, solarSlotKW, relT, wcTier, saveBackup, listBackups, restoreBackup, exportSave, importSave, lastSaveAt, fromBackup, FARM, FG, farm, ftier, farmItem, farmOrder, farmGive, farmSkip, farmOutage, farmBreakin, portsCap, upsInfo, NET_LOSS, PDU_OVER, SEC_MULT, acTier, fanK, fanW, PREBUILT, prebuiltList, buyPrebuilt, STAKE, stk, stakeApr, stakeBtc, stakeStart, stakeWithdraw, stakeDay, DRV, DRV_ORDER, drvMax, drvNet, drvHire, drvFire, driversDay, buyBtc, VEH, VEH_ORDER, PARCEL, setPlaces, cst, vehCap, vehSpd, vehKey, courierUsed, courierCap, courierOffers, courierLoad, courierUnload, courierDeliver, courierAutoPlan, courierAutoDone, courierAutoLoaded, courierBuy, courierUp, courierUse, vehUpCost, WORKSHOP, shopStatus, upgradeShop, shopLvl, modifyUnit, repriceParts, replaceComp, replaceCost, unitList, setGpuEarly, COMP_NAME, WEAR_LIFE, get S() { return S; }, newState, setState, step, advance, stats, priceAt, exchangeOpen, subsidy, blockReward, netTH, difficulty, tariff, fmtDate, fmtTime, dateOf, availParts, PARTS, PART, UPGRADES, UPG, CIRCUITS, circuit, circuitId, checkBuild, dcWatts, order, buyUpgrade, buildPC, disassemble, powerOn, installClient, setGenerate, reboot, resetBreaker, setOC, setMode, placeDevice, removeDevice, unbox, predict, autoTune, gigOffers, startJob, spendHours, autoSpec, dayHours, REPAIRS, CAUSES, BUILD_ARCH, startInstall, finishInstall, cutPower, hireElectrician, LABOR, sell, restart, save, slotsOf, HW, packCap, packUsed, storeBuy, unloadPack, rackCap, rackUsed, rackMissing, buildRack, buildExtra, installServer, removeExtra, rebootExtra, toggleExtra, load, wipe, hasUpg, swState, invCount, ambientAt, lambdaPerMin, log, LAST_IDX, EXCHANGE_IDX, POOL_IDX, DEFAULT_SETTINGS, rawIdx, START_T, DAY0, kLoss, dateToT };
})();
if (typeof module !== 'undefined') module.exports = Sim;
