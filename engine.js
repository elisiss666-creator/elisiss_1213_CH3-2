/* Energy Rescue — deterministic, teaching-scale energy model. No real-world grid units. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EnergyEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const clone = x => JSON.parse(JSON.stringify(x));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, Number.isFinite(+x) ? +x : a));
  const SITE = {
    'roof-school': { kind: 'solar', name: '學校屋頂', cost: 22, impact: 0, x: 46, y: 27 },
    'roof-clinic': { kind: 'solar', name: '診所屋頂', cost: 22, impact: 0, x: 69, y: 47 },
    'roof-utility': { kind: 'solar', name: '工務所屋頂', cost: 22, impact: 0, x: 79, y: 27 },
    'wind-coast': { kind: 'wind', name: '海岸空地', cost: 34, impact: 1, factor: 1, x: 23, y: 37 },
    'wind-hill': { kind: 'wind', name: '林邊草地', cost: 26, impact: 4, factor: 0.85, x: 33, y: 17 },
    'battery-pad': { kind: 'battery', name: '儲能空地', cost: 26, impact: 0, x: 82, y: 43 }
  };
  const BUILDINGS = [
    { id: 'clinic', name: '小鎮診所', icon: '✚', x: 69, y: 56, priority: 1 },
    { id: 'homes', name: '居民住宅', icon: '⌂', x: 39, y: 69, priority: 2 },
    { id: 'school', name: '海光國小', icon: '▤', x: 46, y: 40, priority: 3 },
    { id: 'market', name: '星光夜市', icon: '✦', x: 68, y: 81, priority: 4 }
  ];
  const BASE_TURNS = [
    { time: '14:00', sun: 1, wind: 4, weather: '晴朗', symbol: '☀', loads: { clinic: 3, homes: 4, school: 3, market: 2 }, event: '陽光充足，適合替今晚存一點電。' },
    { time: '16:00', sun: 0.6, wind: 5, weather: '多雲', symbol: '☁', loads: { clinic: 3, homes: 5, school: 2, market: 4 }, event: '雲朵飄來，太陽能出力比上一回合少。' },
    { time: '18:00', sun: 0.2, wind: 5, weather: '日落', symbol: '◒', loads: { clinic: 3, homes: 7, school: 1, market: 8 }, event: '夜市開幕！人潮讓夜市需求多了 2 格。' },
    { time: '20:00', sun: 0, wind: 2, weather: '弱風夜晚', symbol: '☾', loads: { clinic: 3, homes: 7, school: 0, market: 6 }, event: '海風暫時轉弱，風機出力下降。' },
    { time: '22:00', sun: 0, wind: 5, weather: '海風恢復', symbol: '☾', loads: { clinic: 3, homes: 6, school: 0, market: 3 }, event: '海風回來了，夜市也準備收攤。' },
    { time: '00:00', sun: 0, wind: 4, weather: '安靜深夜', symbol: '☾', loads: { clinic: 3, homes: 4, school: 0, market: 0 }, event: '小鎮進入夢鄉，診所仍需要電力。' }
  ];
  const SCENARIOS = {
    normal: { name: '守住今晚', budget: 190, carbonLimit: 26, ecologyLimit: 4 },
    cloudy: { name: '連續陰天', budget: 210, carbonLimit: 34, ecologyLimit: 4 },
    calm: { name: '海風轉弱', budget: 210, carbonLimit: 34, ecologyLimit: 4 },
    festival: { name: '節慶尖峰', budget: 210, carbonLimit: 34, ecologyLimit: 4 },
    sandbox: { name: '自由實驗', budget: 300, carbonLimit: 60, ecologyLimit: 8 }
  };
  function turnsFor(mode) {
    const t = clone(BASE_TURNS);
    if (mode === 'cloudy') t.forEach(x => { x.sun = +(x.sun * 0.35).toFixed(2); x.weather = x.sun ? '厚雲' : x.weather; x.event = x.sun ? '厚雲遮住陽光，看看還有哪些供電方法。' : x.event; });
    if (mode === 'calm') t.forEach(x => { x.wind = Math.max(1, Math.floor(x.wind * 0.55)); x.weather = x.sun ? '晴朗、微風' : '微風夜晚'; });
    if (mode === 'festival') [2, 3].forEach(i => { t[i].loads.market += 3; t[i].event = '節慶活動加開，夜市又多需要 3 格電。'; });
    return t;
  }
  function create(mode = 'normal') {
    if (!SCENARIOS[mode]) mode = 'normal';
    const c = SCENARIOS[mode];
    return {
      mode, budget: c.budget, initialBudget: c.budget, turn: 0, assets: {}, upgrades: [],
      mitigated: false, storage: 0, carbon: 0, history: [], surveys: [],
      turns: turnsFor(mode), gasMax: 12, gas: 0, batteryMode: 'idle', batteryRate: 5
    };
  }
  function capacity(s) { return (s.assets['battery-pad'] || 0) * 12; }
  function batteryPower(s) { return (s.assets['battery-pad'] || 0) * 6; }
  function ecology(s) {
    let total = Object.keys(s.assets).reduce((n, id) => n + (SITE[id] ? SITE[id].impact : 0), 0);
    return Math.max(0, total - (s.mitigated && s.assets['wind-hill'] ? 3 : 0));
  }
  function canBuild(s, id) {
    const site = SITE[id];
    if (!site) return '這裡無法施工。';
    if (s.turn >= s.turns.length) return '這次任務已經結束。';
    if ((s.assets[id] || 0) >= (site.kind === 'battery' ? 2 : 1)) return '這個位置已經裝好了。';
    if (s.budget < site.cost) return '預算不夠，先調整建設計畫。';
    if (site.kind === 'wind' && !s.surveys.includes(id)) return '先調查這個位置，再決定要不要興建。';
    return '';
  }
  function build(s, id) {
    const error = canBuild(s, id);
    if (error) return { ok: false, error };
    const n = clone(s);
    n.assets[id] = (n.assets[id] || 0) + 1;
    n.budget -= SITE[id].cost;
    return { ok: true, state: n };
  }
  function upgrade(s, id) {
    if (!['school', 'homes', 'market'].includes(id)) return { ok: false, error: '診所的必要設備要保持運作。' };
    if (s.upgrades.includes(id)) return { ok: false, error: '這裡已完成節能改善。' };
    if (s.budget < 10) return { ok: false, error: '節能改善需要 10 點預算。' };
    const n = clone(s); n.upgrades.push(id); n.budget -= 10;
    return { ok: true, state: n };
  }
  function mitigate(s) {
    if (!s.assets['wind-hill'] || s.mitigated) return { ok: false, error: '目前不需要這項改善。' };
    if (s.budget < 12) return { ok: false, error: '生態調查與位置微調需要 12 點預算。' };
    const n = clone(s); n.mitigated = true; n.budget -= 12;
    return { ok: true, state: n };
  }
  function demands(s, turn) {
    const loads = clone(turn.loads);
    for (const id of s.upgrades) loads[id] = Math.max(0, loads[id] - (id === 'school' ? 1 : 2));
    return loads;
  }
  function preview(s, options = {}) {
    const turn = s.turns[Math.min(s.turn, s.turns.length - 1)];
    const sun = options.sun == null ? turn.sun : clamp(options.sun, 0, 1);
    const wind = options.wind == null ? turn.wind : clamp(options.wind, 0, 8);
    const solar = Object.keys(s.assets).filter(id => SITE[id] && SITE[id].kind === 'solar').reduce(n => n + Math.floor(5 * sun + 1e-9), 0);
    const windPower = Object.keys(s.assets).filter(id => SITE[id] && SITE[id].kind === 'wind').reduce((n, id) => n + Math.floor(wind * SITE[id].factor), 0);
    const gasRequested = Math.floor(clamp(s.gas, 0, s.gasMax));
    const gas = Math.min(gasRequested, Math.floor(s.budget / 2));
    const loads = demands(s, turn), demand = Object.values(loads).reduce((a, b) => a + b, 0);
    const renewable = solar + windPower, generated = renewable + gas;
    const rate = Math.floor(clamp(s.batteryRate, 0, batteryPower(s)));
    const mode = s.batteryMode === 'auto' ? (generated >= demand ? 'charge' : 'discharge') : s.batteryMode;
    let charge = 0, storedGain = 0, discharge = 0;
    if (mode === 'charge') {
      const room = Math.max(0, capacity(s) - s.storage);
      charge = Math.max(0, Math.min(rate, generated - demand, Math.ceil(room / 0.8 - 1e-9)));
      storedGain = Math.min(room, Math.floor(charge * 0.8 + 1e-9));
      if (!storedGain) charge = 0;
    }
    if (mode === 'discharge') discharge = Math.min(rate, s.storage);
    const available = generated + discharge - charge;
    let remaining = available;
    const served = {}, unmet = {};
    for (const b of BUILDINGS) {
      served[b.id] = Math.min(loads[b.id], Math.max(0, remaining));
      unmet[b.id] = loads[b.id] - served[b.id];
      remaining -= served[b.id];
    }
    const shortage = Object.values(unmet).reduce((a, b) => a + b, 0);
    return {
      time: turn.time, weather: turn.weather, sun, wind, solar, windPower, gas, gasRequested,
      gasLimited: gas < gasRequested, fuelCost: gas * 2, carbonAdded: gas, renewable, generated,
      demand, loads, served, unmet, charge, storedGain, discharge,
      storageAfter: s.storage + storedGain - discharge, storageBefore: s.storage,
      losses: charge - storedGain, spill: Math.max(0, remaining),
      available, shortage, ecology: ecology(s), event: turn.event, capacity: capacity(s),
      batteryPower: batteryPower(s), budgetAfter: s.budget - gas * 2
    };
  }
  function advance(s) {
    if (s.turn >= s.turns.length) return { ok: false, error: '任務已結束。' };
    const result = preview(s), n = clone(s);
    n.storage = result.storageAfter; n.budget = result.budgetAfter; n.carbon += result.carbonAdded;
    n.history.push({ ...result, turn: s.turn, carbonTotal: n.carbon }); n.turn++;
    n.gas = 0; n.batteryMode = 'idle'; n.batteryRate = Math.min(5, batteryPower(n));
    return { ok: true, state: n, result };
  }
  function summary(s) {
    const h = s.history, c = SCENARIOS[s.mode] || SCENARIOS.normal;
    const demand = h.reduce((a, r) => a + r.demand, 0);
    const shortage = h.reduce((a, r) => a + r.shortage, 0);
    const clinicUnmet = h.reduce((a, r) => a + r.unmet.clinic, 0);
    const service = demand ? Math.round((demand - shortage) / demand * 100) : 0;
    const eco = ecology(s), finished = s.turn >= s.turns.length;
    const goals = {
      power: finished && shortage === 0, clinic: finished && clinicUnmet === 0,
      carbon: finished && s.carbon <= c.carbonLimit,
      ecology: finished && eco <= c.ecologyLimit,
      budget: s.budget >= 0
    };
    return { ...goals, goals, finished, demand, shortage, clinicUnmet, service, eco,
      carbon: s.carbon, carbonLimit: c.carbonLimit, ecologyLimit: c.ecologyLimit,
      budget: s.budget, stars: [goals.power, goals.carbon, goals.ecology].filter(Boolean).length,
      success: finished && Object.values(goals).every(Boolean) };
  }
  return { clone, clamp, SITE, BUILDINGS, BASE_TURNS, SCENARIOS, create, turnsFor, canBuild, build, upgrade, mitigate, capacity, batteryPower, ecology, demands, preview, advance, summary };
});
