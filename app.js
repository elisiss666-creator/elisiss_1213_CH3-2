/* 今晚別停電！能源小鎮救援 — local, offline-first classroom game. */
(() => {
  'use strict';
  const E = window.EnergyEngine, C = window.EnergyContent;
  let optionOrders=new Map();
  function shuffledOptions(key,items){
    if(!optionOrders.has(key)){
      const order=items.map((_,i)=>i);
      for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
      optionOrders.set(key,order);
    }
    return optionOrders.get(key).map(i=>({label:items[i],id:i}));
  }
  const KEY = 'energy-town-rescue-v1', READ_MS = 2000;
  const $ = s => document.querySelector(s);
  const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const image = (id, cls = '', alt = '') => '<img class="' + cls + '" src="' + (window.ENERGY_ASSET_URLS?.[id] || 'assets/' + id + '.webp') + '" alt="' + esc(alt) + '" draggable="false">';
  const button = (label, action, kind = 'secondary', id = '', extra = '') => '<button class="btn ' + kind + '" data-action="' + action + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + ' ' + extra + '>' + label + '</button>';
  function fresh() {
    return { version: 1, started: false, screen: 'story', storyIndex: 0, chapter: 0, step: 0,
      done: Array(6).fill(false), board: E.create(), scenario: 'normal', finalPhase: 'plan',
      discoveries: [], answers: [], runs: [], reflection: { strategy: '', text: '', quizScore: null },
      sound: true, pendingReview: false, rewardPending: false, undoTurn: null, planUndo: [], updatedAt: null };
  }
  function load() {
    try {
      const x = JSON.parse(localStorage.getItem(KEY));
      if (!x || x.version !== 1 || !Number.isInteger(x.chapter) || x.chapter < 0 || x.chapter > 5 ||
          !Array.isArray(x.done) || x.done.length !== 6 || !x.board || !Array.isArray(x.board.history) ||
          !Array.isArray(x.board.turns) || !x.board.turns.length || !Number.isFinite(x.board.budget)) return fresh();
      return { ...fresh(), ...x };
    } catch (_) { return fresh(); }
  }
  let state = load(), showingTitle = true, selected = null, panel = 'build', hintLevel = 0;
  let feedback = '', labSun = 1, labWind = 5, currentModal = null, readAt = 0, previousFocus = null, toastTimer;
  let storageOK = true, readingVisibleAt = 0;
  function save() {
    state.updatedAt = new Date().toISOString();
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOK = true; }
    catch (_) { storageOK = false; }
  }
  function toast(text) {
    const el = $('#toast'); el.textContent = text; el.classList.add('visible');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('visible'), 3800);
  }
  let playing;
  function beep(name='select') {
    if(!state.sound)return;
    if(name==='win')name='success';
    playing?.pause();
    playing=new Audio(window.ENERGY_SOUNDS?.[name] || 'sound/'+name+'.mp3');
    playing.volume=.35;playing.play().catch(()=>{});
    if(name==='travel'){const footsteps=playing;setTimeout(()=>footsteps.pause(),700);}
  }
  function dispatchHelp(){
    const b=state.board,p=currentPreview(),target=p.gas+p.shortage;
    if(!p.shortage)return '電夠了！按「送電並前進兩小時」，看大家用電的結果。';
    if(target<=Math.min(b.gasMax,Math.floor(b.budget/2)))return '小鎮要 '+p.demand+' 格，現在還缺 '+p.shortage+' 格。把「天然氣備援」從 '+p.gas+' 格拉到 '+target+' 格，再看看電夠不夠。';
    return '還缺 '+p.shortage+' 格。'+(b.storage?'點「放電」讓電池幫忙，再用備援補電。':'點「節電」看看哪裡能少用電，再回「調度」調高備援。');
  }
  function guide() { return C.guide[state.chapter]?.[state.step]; }
  function primaryReadReady() {
    if (performance.now() - readAt >= READ_MS) return true;
    const feedback = $('#readFeedback');
    if (feedback) feedback.textContent = '請再仔細閱讀';
    toast('請再仔細閱讀'); return false;
  }
  function closeModal(restore = true) {
    const after = currentModal?.afterClose;
    currentModal = null; $('#modalHost').innerHTML = ''; $('#app').inert = false;document.body.classList.remove('has-modal');
    if (restore && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    if (after) after();
  }
  function openModal(config) {
    previousFocus = document.activeElement;document.body.classList.add('has-modal');
    currentModal = config; readAt = performance.now(); readingVisibleAt = readAt;
    const id = 'modalTitle';
    $('#modalHost').innerHTML = '<div class="overlay"><section class="modal ' + (config.wide ? 'wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="' + id + '" tabindex="-1">' +
      (config.closable === false ? '' : '<button class="modal-close" aria-label="關閉視窗" data-action="modal-close">×</button>') +
      '<div class="modal-header"><p class="eyebrow">' + esc(config.eyebrow || '小瓦的提示') + '</p><h2 id="' + id + '">' + esc(config.title || '') + '</h2></div>' +
      '<div class="modal-body">' + config.body + '</div><div class="read-feedback" id="readFeedback" aria-live="polite"></div>' +
      '<div class="modal-footer">' + (config.buttons || [{ label: '知道了', gate: false }]).map((b, i) => button(esc(b.label), 'modal-button', b.kind || (i === (config.buttons?.length || 1) - 1 ? 'primary' : 'secondary'), String(i))).join('') + '</div></section></div>';
    $('#app').inert = true; $('#modalHost .modal').focus({ preventScroll: true });
  }
  function openStory() {
    const story = C.story[state.storyIndex];document.body.classList.add('has-modal');
    currentModal = { story: true, closable: false }; readAt = performance.now(); readingVisibleAt = readAt;
    $('#app').inert = true;
    $('#modalHost').innerHTML = '<div class="overlay"><section class="modal story-modal" role="dialog" aria-modal="true" aria-labelledby="storyTitle" tabindex="-1">' +
      '<div class="story-art ' + (story.image === 'mascot' ? 'mascot' : '') + '">' + image(story.image, story.image === 'mascot' ? 'story-mascot' : 'story-town', story.image === 'mascot' ? '提著記事板的小瓦' : '海光小鎮的學校、診所、住宅與夜市') + '</div>' +
      '<div class="story-copy"><p class="eyebrow">' + esc(story.eyebrow) + '</p><h2 id="storyTitle">' + esc(story.title) + '</h2>' +
      '<p class="story-text">' + esc(story.text) + '</p><p class="story-speaker">' + esc(story.speaker) + '</p>' +
      '<div class="story-bottom"><div class="story-counter" aria-label="故事第 ' + (state.storyIndex + 1) + ' 頁，共 5 頁">' + C.story.map((_, i) => '<i class="' + (i === state.storyIndex ? 'current' : '') + '"></i>').join('') + '</div>' +
      button(state.storyIndex === 4 ? '和小瓦一起出發 →' : '下一步 →', 'story-next', 'primary') + '</div><div class="read-feedback" id="readFeedback" aria-live="polite"></div></div></section></div>';
    $('#modalHost .modal').focus({ preventScroll: true });
  }
  function prepareChapter(n, mode = 'normal') {
    state.chapter = n; state.step = 0; state.screen = 'play'; state.scenario = mode;
    state.pendingReview = false; state.rewardPending = false; state.undoTurn = null; state.planUndo = [];
    state.finalPhase = 'plan'; state.board = E.create(mode);
    selected = null; panel = 'build'; hintLevel = 0; feedback = ''; labSun = 1; labWind = 5;
    const b = state.board;
    if(n===5)state.reflection={strategy:'',text:'',name:''};
    if (n < 5) { b.budget = 110; b.initialBudget = 110; }
    if (n === 2) {
      b.assets = { 'roof-school': 1, 'roof-clinic': 1 };
      b.turns = [
        { time: '14:00', sun: 1, wind: 0, weather: '晴天', symbol: '☀', loads: { clinic: 2, homes: 1, school: 1, market: 1 }, event: '太陽能發出 10 格，小鎮需要 5 格。' },
        { time: '20:00', sun: 0, wind: 0, weather: '夜晚', symbol: '☾', loads: { clinic: 2, homes: 1, school: 0, market: 1 }, event: '夜晚太陽能沒有出力，小鎮需要 4 格。' }
      ];
    }
    if (n === 4) b.assets = { 'roof-school': 1, 'wind-coast': 1 };
    save(); render();
  }
  function startNew() {
    optionOrders=new Map();
    state = fresh(); state.started = true; beep("hello"); showingTitle = false; save(); render(); openStory();
  }
  function continueGame() {
    optionOrders=new Map();
    showingTitle = false; selected = null; panel = state.finalPhase === 'running' ? 'dispatch' : 'build'; render();
    if (state.screen === 'story') openStory();
    else if (state.pendingReview) showRoundResult();
    else if (state.rewardPending) showChapterReward();
    else if (state.chapter === 5 && state.board.turn >= state.board.turns.length) showSummary();
    else toast('歡迎回來，接著完成目前任務。');
  }
  function currentPreview() {
    const options = {};
    if (state.chapter === 1 && state.step >= 2) options.sun = labSun;
    if (state.chapter === 3 && state.step >= 3) options.wind = labWind;
    return E.preview(state.board, options);
  }
  function coverHTML() {
    return '<main class="cover" id="mainContent"><header class="cover-header"><div class="brand"><span class="brand-mark">✦</span>海光小鎮 · 能源冒險</div>' +
      '<span class="pill">自己探索，也能一起討論</span></header><div class="cover-body"><div class="cover-copy"><p class="eyebrow">一場為每盞燈留下光的冒險</p>' +
      '<h1>今晚別停電！</h1><h2>能源小鎮救援</h2><p class="cover-description">太陽會下班，海風會改變。<br>你能用有限的資源，<br>守住小鎮一整晚的光嗎？</p>' +
      '<div class="cover-actions">' + button(state.started ? '繼續冒險 →' : '開始冒險 →', state.started ? 'continue' : 'start', 'primary') +
      (state.started ? button('新的冒險', 'new-confirm', 'ghost') : '') + '</div><p class="small-note" style="margin-top:18px">六段任務，跟著小瓦一步一步學。<br>進度保存在這個瀏覽器，可隨時回來繼續。</p>' +
      (state.done[5] ? '<div style="margin-top:15px">' + button('再挑戰不同的夜晚', 'challenges', 'warm') + '</div>' : '') +
      '</div><div class="cover-image-wrap">' + image('town', 'cover-map', '立體童書風格的海光小鎮') + image('mascot', 'cover-mascot', '你的能源搭檔小瓦') +
      '<div class="cover-stamp">☾ 今晚，每盞燈都很重要。</div></div></div><footer class="cover-footer"><div class="cover-features"><span>⌁ 動手配置</span><span>◉ 看見影響</span><span>↻ 反覆試驗</span></div>' +
      '<div>' + button('玩法與學習說明', 'about', 'ghost small') + '</div></footer></main>';
  }
  function targets() {
    const g = guide(); if (g?.target) return [g.target];
    if (g?.mode === 'wind-choice') return ['wind-coast', 'wind-hill'];
    if (state.chapter === 5 && selected) return Object.keys(E.SITE).filter(id => E.SITE[id].kind === selected && (state.board.assets[id] || 0) < (selected === 'battery' ? 2 : 1));
    return [];
  }
  function isAllowedSite(id) {
    const g = guide();
    if (state.chapter === 5) return (selected === E.SITE[id]?.kind || !selected);
    return g?.target === id || g?.mode === 'wind-choice' && E.SITE[id]?.kind === 'wind';
  }
  function mapHTML() {
    const b = state.board, p = currentPreview(), active = targets();
    const night = state.chapter === 1 && labSun === 0 || state.chapter === 2 && b.turn > 0 || state.chapter === 5 && p.sun === 0;
    const siteIds = Object.keys(E.SITE).filter(id => {
      if (active.includes(id)) return true;
      if (state.chapter === 5 && selected === E.SITE[id].kind && ((b.assets[id] || 0) < (E.SITE[id].kind === 'battery' ? 2 : 1))) return true;
      return false;
    });
    const props = Object.entries(b.assets).map(([id, count]) => {
      const site = E.SITE[id]; if (!site) return '';
      return image(site.kind, 'map-prop ' + site.kind, '') .replace('class="map-prop ' + site.kind + '"', 'class="map-prop ' + site.kind + '" style="left:' + site.x + '%;top:' + (site.y + 4) + '%"') +
        (count > 1 ? '<span class="site-count" style="left:' + (site.x + 2) + '%;top:' + site.y + '%">×' + count + '</span>' : '');
    }).join('');
    const pins = (siteIds.length ? [] : E.BUILDINGS).map(x => {
      const current = active.includes(x.id), affected = b.history.length && b.history[b.history.length - 1].unmet[x.id] > 0;
      return '<button class="map-pin ' + (current ? 'focused' : '') + (active.length && !current ? ' dimmed' : '') + (affected ? ' affected' : '') + (b.upgrades.includes(x.id) ? ' upgraded' : '') +
        '" style="left:' + x.x + '%;top:' + x.y + '%" data-action="building" data-id="' + x.id + '" aria-label="' + x.name + (current ? '，目前任務位置' : '') + '"><span class="pin-dot"></span>' + x.name +
        (state.chapter === 5 || state.chapter === 4 ? '<span class="pin-number">' + p.loads[x.id] + '格</span>' : '') + '</button>';
    }).join('');
    const sites = siteIds.map(id => {
      const x = E.SITE[id];
      return '<button class="map-pin site ' + (active.includes(id) ? 'focused' : '') + (b.surveys.includes(id) ? ' surveyed' : '') + '" style="left:' + x.x + '%;top:' + (x.y + (b.assets[id] ? 8 : 0)) + '%" data-action="site" data-id="' + id + '"><span class="plus">' + (b.surveys.includes(id) && !selected ? '⌕' : '+') + '</span>' + x.name + '</button>';
    }).join('');
    const now = state.chapter === 0 ? '傍晚，先認識小鎮' : state.chapter === 1 ? (labSun === 0 ? '夜晚實驗' : '陽光實驗') : state.chapter === 3 ? '風況實驗' : p.time + ' · ' + p.weather;
    const legend = state.chapter === 5 ? (state.finalPhase === 'running' ? p.event : '點建築查看需求；選設備後，點空地建置。') : active.length ? '找發光的標籤，完成目前任務。' : '先看看操作面板的提示。';
    return '<section class="scene-card" aria-label="海光小鎮互動地圖"><div class="map-toolbar"><p class="scene-caption"><span class="sun">' + (night ? '☾' : '☀') + '</span>' + now + '</p><span class="pill">' + (state.chapter === 5 ? E.SCENARIOS[b.mode].name : '跟著小瓦試一試') + '</span></div>' +
      '<div class="map-stage"><div class="map-board ' + (night ? 'night' : '') + '">' + image('town', 'town-image', '海光小鎮：海岸、學校、診所、住宅、夜市和工務所') + props + pins + sites +
      '<span class="night-spark" style="left:44%;top:65%"></span><span class="night-spark" style="left:69%;top:54%"></span><span class="night-spark" style="left:65%;top:74%"></span></div></div>' +
      '<div class="map-legend"><span>' + legend + '</span><strong>海光小鎮</strong></div>' + energyBarHTML(p) + '</section>';
  }
  function energyBarHTML(p) {
    if(state.chapter===3)return '<div class="wind-caption">'+image('wind','','風機')+'風吹動葉片 → 風機發電 → 小鎮用電</div>';
    if (state.chapter === 0) return '<div class="scene-energy"><div class="energy-balance"><span class="balance-label">先認識需求，再想辦法供電。</span><span class="balance-flag">必要服務，優先保障</span></div></div>';
    if (state.chapter === 4) {
      const before = Object.values(state.board.turns[0].loads).reduce((a, b) => a + b, 0);
      return '<div class="scene-energy"><div class="energy-balance"><div><span class="balance-label">改善前需求</span><div class="balance-number">' + before + ' 格</div></div><span>→</span><div><span class="balance-label">改善後需求</span><div class="balance-number">' + p.demand + ' 格</div></div><span class="balance-flag">省下 ' + (before - p.demand) + ' 格</span></div></div>';
    }
    const total = Math.max(p.demand, p.generated + p.discharge, 1);
    return '<div class="scene-energy"><div class="energy-balance"><div><p class="balance-label">本回合可供使用</p><p class="balance-number">' + p.available + ' 格</p></div><div><p class="balance-label">小鎮需要</p><p class="balance-number">' + p.demand + ' 格</p></div><span class="balance-flag ' + (p.shortage ? 'deficit' : '') + '">' + (p.shortage ? '還缺 ' + p.shortage + ' 格' : p.charge ? '存入 ' + p.storedGain + ' 格' : '供電足夠') + '</span></div>' +
      '<div class="energy-meter" aria-hidden="true"><span class="solar" style="width:' + (p.solar / total * 100) + '%"></span><span class="wind" style="width:' + (p.windPower / total * 100) + '%"></span><span class="gas" style="width:' + (p.gas / total * 100) + '%"></span><span class="battery" style="width:' + (p.discharge / total * 100) + '%"></span></div></div>';
  }
  function equipmentHTML(only) {
    const specs = [['solar', '太陽能板', '22 點'], ['wind', '風力發電', '26–34 點'], ['battery', '儲能電池', '26 點']];
    return '<div class="equipment-grid">' + specs.filter(x => !only || x[0] === only).map(([id, label, cost]) =>
      '<button class="equipment-card ' + (selected === id ? 'selected' : '') + '" data-action="choose-build" data-id="' + id + '">' + image(id, '', '') + '<span>' + label + '</span><small>' + cost + '</small></button>').join('') + '</div>' +
      (selected ? '<p class="selection-note">已選' + specs.find(x => x[0] === selected)[1] + '。現在點地圖上發光的位置。</p>' : '');
  }
  function labHTML(kind) {
    const isSun = kind === 'sun', value = isSun ? labSun : labWind, choices = isSun ? [[1, '晴天'], [.4, '多雲'], [0, '夜晚']] : [[5, '強風'], [3, '和風'], [1, '弱風']];
    const p = currentPreview();
    return '<div class="lab"><h3>' + (isSun ? '☀ 日照小實驗' : '≋ 風況小實驗') + '</h3><div class="segmented">' + choices.map(([v, label]) => '<button class="segment ' + (value === v ? 'active' : '') + '" data-action="lab-' + kind + '" data-id="' + v + '">' + label + '</button>').join('') +
      '</div><div class="lab-number">' + (isSun ? '太陽能' : '風機') + '發電 <strong>' + (isSun ? p.solar : p.windPower) + '</strong> 格</div><p class="small-note">一次改變一個條件，看看結果。</p></div>';
  }
  function questionHTML(id) {
    const q = C.questions[id];
    return (state.chapter === 1 ? labHTML('sun') : state.chapter === 3 ? labHTML('wind') : '') +
      '<div class="question-choices">' + shuffledOptions('lesson:'+guide().question,q.choices).map(({label,id}) => '<button class="choice" data-action="answer" data-id="' + id + '">' + esc(label) + '</button>').join('') + '</div>' +
      (feedback ? '<div class="feedback" role="status">' + esc(feedback) + '</div>' : '');
  }
  function flowHTML(p = currentPreview()) {
    return '<div class="flow-preview" id="flowPreview"><div class="flow-row"><span>太陽能 ＋ 風力</span><strong>' + p.solar + ' ＋ ' + p.windPower + ' 格</strong></div>' +
      '<div class="flow-row"><span>天然氣備援</span><strong>' + p.gas + ' 格</strong></div><div class="flow-row"><span>小鎮需求</span><strong>' + p.demand + ' 格</strong></div>' +
      (p.charge ? '<div class="flow-row"><span>充電送入 ' + p.charge + ' 格</span><strong>存進 ' + p.storedGain + ' 格</strong></div>' : p.discharge ? '<div class="flow-row"><span>電池放電</span><strong>' + p.discharge + ' 格</strong></div>' : '') +
      '<div class="flow-row total ' + (p.shortage ? 'caution' : '') + '"><span>' + (p.shortage ? '還需要補足' : '供電預測') + '</span><strong>' + (p.shortage ? p.shortage + ' 格' : '足夠 ✓') + '</strong></div>' +
      '<div class="flow-row"><small>本回合燃料 ' + p.fuelCost + ' 點</small><small>碳排 ＋' + p.carbonAdded + ' 點</small></div>' +
      (p.gasLimited ? '<p class="small-note" style="color:var(--red)">預算不足，備援出力已受限制。</p>' : '') + '</div>';
  }
  function dispatchHTML(tutorial = false) {
    const b = state.board, cap = E.capacity(b), power = E.batteryPower(b);
    return '<div class="dispatch-block">' +
      (tutorial ? '' : '<div class="dispatch-gas range-row"><label class="range-label" for="gasRange">天然氣備援 <output id="gasValue">' + b.gas + ' 格</output></label><input id="gasRange" data-bind="gas" type="range" min="0" max="' + b.gasMax + '" step="1" value="' + b.gas + '" aria-label="天然氣備援出力"><div class="range-scale"><span>關閉</span><span>最多 ' + b.gasMax + ' 格</span></div></div>') +
      '<div class="dispatch-battery"><p class="dispatch-label">電池：' + b.storage + ' / ' + cap + ' 格</p><div class="segmented">' +
      [['idle', '待命'], ['charge', '充電'], ['discharge', '放電']].concat(tutorial ? [] : [['auto', '自動']]).map(([id, label]) => '<button class="segment ' + (b.batteryMode === id ? 'active' : '') + '" data-action="battery-mode" data-id="' + id + '"' + (!cap ? ' disabled' : '') + '>' + label + '</button>').join('') +
      '</div><div class="range-row" style="margin-top:12px"><label class="range-label" for="batteryRange">這次最多充或放幾格？ <output id="batteryValue">' + b.batteryRate + ' 格</output></label><input id="batteryRange" data-bind="batteryRate" type="range" min="0" max="' + power + '" step="1" value="' + b.batteryRate + '" aria-label="電池本回合充電或放電的上限"' + (!cap ? ' disabled' : '') + '><div class="range-scale"><span>0 格</span><span>最多 ' + power + ' 格</span></div></div></div>' +
      '<p id="chargeHint" class="selection-note">'+chargeHint(currentPreview())+'</p>'+
      (tutorial ? flowHTML() : '<details class="flow-details"><summary>查看供電與費用明細</summary>' + flowHTML() + '</details>') + '</div>';
  }
  function finalPanelHTML() {
    const b = state.board, p = currentPreview();
    const tabs = '<div class="control-tabs" aria-label="控制面板">' + [['build','建設'],['audit','節電'],['dispatch','調度']].map(([id,label])=>'<button class="' + (panel===id?'active':'') + '" data-action="panel" data-id="' + id + '">' + label + '</button>').join('') + '</div>';
    let inner = '';
    if (panel === 'build') inner = equipmentHTML() + '<p class="small-note">生態影響：<b>' + E.ecology(b) + '</b> / ' + E.SCENARIOS[b.mode].ecologyLimit + ' 點。屋頂太陽能不另占用綠地。</p>' +
      (state.planUndo.length && state.finalPhase === 'plan' ? button('撤回上一次建設／改善', 'undo-plan', 'ghost small') : '') +
      (b.assets['wind-hill'] && !b.mitigated ? button('林邊生態改善 · 12 點', 'mitigate', 'secondary small') : '');
    if (panel === 'audit') inner = '<div class="audit-list">' + ['school','homes','market'].map(id=>'<div class="audit-row"><span>' + E.BUILDINGS.find(x=>x.id===id).name + '</span>' + (b.upgrades.includes(id) ? '<strong>已改善 ✓</strong>' : button('改善 10 點', 'audit', 'secondary small', id)) + '</div>').join('') + '</div><p class="small-note">先改善效率，減少不必要的需求。診所必要設備保持運作。</p>';
    if (panel === 'dispatch') inner = button('⌁ 看整晚預報與需求', 'forecast', 'ghost small wide') + dispatchHTML();
    return tabs + inner;
  }
  function helperHTML() {
    const g = guide();
    let hint = g?.hint || finalHint();
    if (hintLevel >= 2 && state.chapter === 5) hint = finalHint(true);
    return button(hintLevel ? '再給我一點提示' : '小瓦，我需要提示', 'hint', 'ghost small wide') +
      (hintLevel ? '<div class="hint-box" role="status">' + esc(hint) + '</div>' : state.chapter === 5 ? '' : '<div class="helper">' + image('mascot', '', '') + '<p><b>小瓦陪你想</b><br>找不到下一步時，就按上面的提示。</p></div>');
  }
  function finalHint(exact = false) {
    const b = state.board, p = currentPreview();
    if (state.finalPhase === 'plan') {
      if (!Object.keys(b.assets).some(id=>E.SITE[id]?.kind==='solar')) return '先選太陽能板，再點學校、診所或工務所的屋頂。';
      if (!Object.keys(b.assets).some(id=>E.SITE[id]?.kind==='wind')) return '選風力發電，先調查地圖左側的兩塊草地，再選位置。';
      if (!E.capacity(b)) return '選儲能電池，再點工務所旁的儲能空地。也別忘了留下燃料預算。';
      return '三種設備都準備好了！可以先做節能改善，再按「開始今晚的調度」。';
    }
    if (p.generated > p.demand && b.storage < E.capacity(b)) return '現在有多餘的電，可以切換成「充電」，替日落後留一些存量。';
    if (p.shortage) return exact ? '現在還缺 ' + p.shortage + ' 格。電池可放出最多 ' + Math.min(b.storage,E.batteryPower(b)) + ' 格；剩下的缺口可調高備援，或用節電改善縮小。' : '先比較可供使用和需求。可以放電、調高備援，或改善耗電設備；再看預測是否足夠。';
    if (b.gas && p.spill) return '目前多出 ' + p.spill + ' 格沒有使用。試著降低備援，或把可存的電留進電池，看看燃料費。';
    return '目前供電足夠。看看下一回合預報，想一想現在要不要保留一些電池存量。';
  }
  function taskHTML() {
    const g = guide(), b = state.board, isFinal = state.chapter === 5;
    const title = isFinal ? (state.finalPhase === 'plan' ? '替今晚排一個好計畫' : currentPreview().time + ' · ' + currentPreview().weather) : g?.title || '這一章完成了';
    const batteryHelp=g?.mode==='dispatch-discharge'?(b.batteryMode!=='discharge'?'電池裡存了 4 格。先點「放電」，讓電流出來。':b.batteryRate!==4?'把滑桿拉到 4 格，剛好夠小鎮用。':'準備好了！按「送電並觀察」，把 4 格電送到小鎮。'):null;
    const text = isFinal ? (state.finalPhase === 'plan' ? '先選設備，再點地圖上的位置。準備好太陽能、風機與電池，就能開始今晚的任務。' : dispatchHelp()) : batteryHelp || g?.text || '把這次的發現收進你的能源筆記。';
    let body = '', primary = '';
    if (isFinal) {
      body = finalPanelHTML(); primary = button(state.finalPhase === 'plan' ? '開始今晚的調度 →' : b.turn >= b.turns.length ? '查看救援結果 →' : '送電並前進兩小時 →', state.finalPhase === 'plan' ? 'begin-dispatch' : b.turn >= b.turns.length ? 'summary' : 'advance', 'primary wide');
    } else if (g) {
      if (g.mode === 'select-solar' || g.mode === 'build-solar') body = equipmentHTML('solar');
      if (g.mode === 'select-battery' || g.mode === 'build-battery') body = equipmentHTML('battery');
      if (g.mode === 'sun-lab') body = labHTML('sun');
      if (g.mode === 'wind-lab') body = labHTML('wind') + (b.assets['wind-hill'] && !b.mitigated ? button('試試生態改善 · 12 點', 'mitigate', 'secondary small') : '');
      if (g.mode === 'question') body = questionHTML(g.question);
      if (g.mode?.startsWith('dispatch')) { body = dispatchHTML(true); primary = button('送電並觀察 →', 'advance', 'primary wide'); }
      if (g.mode === 'wind-choice') body = '<div class="comparison"><button class="site-choice" data-action="site" data-id="wind-coast">蓋在海岸<strong>34 點</strong>風較強，較少打擾動物</button><button class="site-choice" data-action="site" data-id="wind-hill">蓋在林邊<strong>26 點</strong>省 8 點，較容易打擾鳥類</button></div><p class="small-note">直接點地圖上你選的位置。林邊可另花 12 點調查與微調位置，降低生態影響。</p>';
      if (g.mode === 'inspect' || g.mode === 'survey' || g.mode === 'audit') body = '<p class="guide-locator">點地圖上發光的標籤</p>';
    }
    return '<aside class="task-panel" id="mainContent" aria-label="目前任務"><div class="task-top"><div class="task-serial"><span class="pill">現在請做這件事</span>' +
      (isFinal ? '<span class="small-note">' + (state.finalPhase === 'plan' ? '規劃階段' : '第 ' + Math.min(b.turn + 1,6) + ' / 6 回合') + '</span>' : '<span class="step-dots" aria-label="步驟 ' + (state.step+1) + '">' + (C.guide[state.chapter]||[]).map((_,i)=>'<i class="' + (i<state.step?'done':i===state.step?'active':'') + '"></i>').join('') + '</span>') +
      '</div><h2>' + esc(title) + '</h2><p class="task-copy">' + esc(text) + '</p></div><div class="task-body">' + (targets().length ? button('回到小鎮，找發光位置 ↑','show-map','secondary wide back-to-map') : '') + body + helperHTML() + '</div><div class="task-primary">' + primary + '</div></aside>';
  }
  function shellHTML() {
    const b = state.board, p = currentPreview(), isFinal = state.chapter === 5;
    const t = b.turns[Math.min(b.turn,b.turns.length-1)];
    const hud = state.chapter === 0 ? [
      ['◒','目前時段','開幕前',''], ['⌕','用電線索',String(Math.min(state.step,3)),'/ 3'], ['✧','學習發現',String(state.discoveries.length),'則'], ['⌂','小鎮狀態','準備中','']
    ] : [
      [t.symbol || '☀','目前時段',state.chapter===1?(labSun===0?'夜晚':'白天'):state.chapter===3?'試驗中':t.time,''],
      ['◈','可用預算',String(b.budget),'點'],
      ['▥','電池存量',String(b.storage),'/ '+E.capacity(b)+' 格'],
      ['♧',isFinal?'累計碳排':'生態影響',String(isFinal?b.carbon:E.ecology(b)),isFinal?'/ '+E.SCENARIOS[b.mode].carbonLimit+' 點':'點']
    ];
    return '<div class="shell"><header class="app-header"><div class="brand"><span class="brand-mark">✦</span><h1 class="header-title">今晚別停電！<span>能源小鎮救援</span></h1></div><div class="header-buttons">' +
      button(state.sound?'音效：開':'音效：關','sound','ghost small') + button('回首頁','home','ghost small') + '</div></header>' +
      '<nav class="chapter-nav" aria-label="冒險章節">' + C.chapters.map((c,i)=>'<button class="chapter-btn '+(i===state.chapter?'current':state.done[i]?'complete':'locked')+'" data-action="chapter" data-id="'+i+'" aria-current="'+(i===state.chapter?'step':'false')+'"><span class="chapter-no">'+(state.done[i]?'✓':i+1)+'</span><span>'+c.title+'</span></button>').join('') + '</nav>' +
      '<section class="hud" aria-label="小鎮即時狀態">' + hud.map(([icon,label,value,unit],i)=>'<div class="stat '+(isFinal&&i===3&&b.carbon>E.SCENARIOS[b.mode].carbonLimit?'warn':'')+'"><span class="stat-icon" aria-hidden="true">'+icon+'</span><div><p class="stat-label">'+label+'</p><p class="stat-value">'+value+'<small>'+unit+'</small></p></div></div>').join('') + '</section>' +
      '<div class="mobile-task-guide"><span class="pill">現在請做這件事</span><h2>'+esc(isFinal?(state.finalPhase==='plan'?'替今晚排一個好計畫':p.time+' · '+p.weather):guide()?.title||'整理學習發現')+'</h2><p>'+esc(isFinal?(state.finalPhase==='plan'?'先選設備，再點地圖位置。準備好太陽能、風機和電池。':dispatchHelp()):guide()?.text||'看看小瓦留下的提示。')+'</p>'+button('前往操作面板 ↓','show-controls','secondary small')+'</div>'+
      '<div class="workspace">'+mapHTML()+taskHTML()+'</div><footer class="bottom-bar"><div class="bottom-links">'+button('認識小鎮與電量','primer','ghost small')+button('能源筆記','notebook','ghost small')+button('我的紀錄','records','ghost small')+(isFinal?button('重新規劃','restart-final','ghost small'):'')+'</div><span class="status-save"><i class="save-dot"></i>'+(storageOK?'進度已自動保存在此瀏覽器':'目前無法保存，請下載學習紀錄')+'</span></footer></div>';
  }
  let mapObserver;
  function fitMap() {
    const stage=$('.map-stage'),board=$('.map-board');if(!stage||!board)return;
    if(innerWidth>900){const rect=stage.getBoundingClientRect();board.style.width=Math.max(0,Math.min(rect.width,rect.height*1.5))+'px';}
    else board.style.width='100%';
  }
  function render() {
    $('#app').innerHTML = showingTitle ? coverHTML() : shellHTML();
    $('#app').inert = !!currentModal;
    lightMap();if(mapObserver)mapObserver.disconnect();
    if($('.map-stage')){$('.map-stage').style.setProperty('--scenery','url('+$('.town-image').src+')');fitMap();mapObserver=new ResizeObserver(fitMap);mapObserver.observe($('.map-stage'));}
  }
  function nextStep() { state.step++; selected = null; hintLevel = 0; feedback = ''; save(); render(); }
  function applyBoard(result, message = '') {
    if (!result.ok) { toast(result.error); return false; }
    if (state.chapter === 5 && state.finalPhase === 'plan') { state.planUndo.push(E.clone(state.board)); if (state.planUndo.length>15) state.planUndo.shift(); }
    state.board = result.state; save(); beep("place"); if (message) toast(message); return true;
  }
  function noteDiscovery(id, text) {
    if (!state.discoveries.some(x=>x.id===id)) state.discoveries.push({id,text,at:new Date().toISOString()});
  }
  function inspectBuilding(id) { beep("travel");
    const g = guide(), info = C.buildings[id];
    if (!info) return;
    if (state.chapter===4 && g?.mode==='audit') {
      if (g.target!==id) return toast('先完成「'+E.BUILDINGS.find(x=>x.id===g.target).name+'」的節能任務。');
      return openAudit(id);
    }
    if (state.chapter===5 && id!=='clinic' && panel==='audit') return openAudit(id);
    if (g?.mode==='inspect' && g.target===id) {
      return openModal({title:info.title,eyebrow:'用電偵查 · '+E.BUILDINGS.find(x=>x.id===id).name,
        body:'<div class="modal-buddy">'+image('mascot','','小瓦')+'<p>'+esc(info.text)+'</p></div>',
        buttons:[{label:'記下線索，下一步 →',gate:true,fn:()=>{noteDiscovery('clue-'+id,info.clue);nextStep();}}]});
    }
    const p = currentPreview();
    openModal({title:E.BUILDINGS.find(x=>x.id===id).name,eyebrow:'點開看看 · 用電需求',
      body:'<p class="lead">'+esc(info.text).replace(/\n/g,'<br>')+'</p><div class="comparison"><div>本回合需要<strong>'+p.loads[id]+' 格</strong></div><div>節能狀態<strong>'+(state.board.upgrades.includes(id)?'已改善':'可再想想')+'</strong></div></div>',
      buttons:[{label:'回到目前任務',gate:false}]});
  }
  function surveyBody(id) {
    const site=E.SITE[id], coast=id==='wind-coast';
    return '<p class="lead">'+(coast?'靠海的空地，和住宅、濕地保持距離。施工費較高，風況條件較好。':'這裡施工比較便宜，但靠近樹林，需要留意鳥類活動。風況也稍弱。')+'</p>'+
      '<div class="comparison"><div>施工預算<strong>'+site.cost+' 點</strong></div><div>生態影響<strong>'+site.impact+' 點</strong></div></div>'+
      '<p>'+(coast?'即使影響較低，仍應持續觀察周邊環境。':'可另花 12 點做生態調查與位置微調，把影響從 4 降到 1 點。')+'</p>';
  }
  function siteClick(id) { beep("travel");
    const site=E.SITE[id],g=guide(); if(!site) return;
    if (!isAllowedSite(id)) return toast('先依目前任務，找發光的標籤。');
    if (g?.mode==='survey') {
      return openModal({title:site.name,eyebrow:'先調查，再決定',body:surveyBody(id),
        buttons:[{label:'記下調查，下一步 →',gate:true,fn:()=>{if(!state.board.surveys.includes(id))state.board.surveys.push(id);noteDiscovery('survey-'+id,site.name+'：施工 '+site.cost+' 點，生態影響 '+site.impact+' 點。');nextStep();}}]});
    }
    if(site.kind==='wind'&&!state.board.surveys.includes(id)){
      return openModal({title:site.name,eyebrow:'選址調查',body:surveyBody(id),
        buttons:[{label:'先回去比較',gate:false},{label:'記下並選這個位置',gate:true,fn:()=>{state.board.surveys.push(id);save();confirmBuild(id);}}]});
    }
    confirmBuild(id);
  }
  function confirmBuild(id) {
    const site=E.SITE[id],g=guide(),error=E.canBuild(state.board,id); if(error)return toast(error);
    openModal({title:(state.board.assets[id]?'擴充':'安裝')+({solar:'太陽能板',wind:'風機',battery:'儲能電池'}[site.kind]),eyebrow:site.name,
      body:'<div class="modal-buddy">'+image(site.kind,'','設備示意')+'<p>'+(site.kind==='solar'?'晴天每套可發 5 格；日照變少，出力也會下降。':site.kind==='wind'?'按「確認安裝」，就會花 '+site.cost+' 點在這裡蓋一座風機。風越強，這座風機就能發越多電。':'每組最多存 12 格；每回合最多充、放 6 格。送入 5 格，可存進 4 格。')+'</p></div>'+
        '<div class="comparison"><div>施工費用<strong>'+site.cost+' 點</strong></div><div>安裝後預算<strong>'+(state.board.budget-site.cost)+' 點</strong></div></div>',
      buttons:[{label:'再想一想',gate:false},{label:'確認安裝',gate:true,fn:()=>{
        if(!applyBoard(E.build(state.board,id),'設備已就位！'))return;
        selected=null;
        if(g?.mode==='build-solar'||g?.mode==='build-battery'||g?.mode==='wind-choice')nextStep(); else render();
      }}]});
  }
  function openAudit(id) {
    const info=C.audits[id]; if(!info)return toast('診所的必要設備要保持運作。');
    if(state.board.upgrades.includes(id))return toast('這裡已完成節能改善。');
    openModal({title:info.title,eyebrow:'節電不等於犧牲必要服務',
      body:'<p>'+info.before+'。'+info.saving+' 改善需要 10 點預算。</p><div class="question-choices" style="margin-top:18px">'+
        shuffledOptions('audit:'+id,[info.good,info.bad]).map(x=>'<button class="choice" data-action="audit-choice" data-id="'+id+':'+(x.id===0?'good':'bad')+'">'+esc(x.label)+'</button>').join('')+'</div><div id="auditFeedback" role="status"></div>',
      buttons:[{label:'先回到地圖',gate:false}]});
  }
  function chooseAudit(value) {
    const [id,choice]=value.split(':'),info=C.audits[id];
    state.answers.push({type:'audit',id,choice,correct:choice==='good',at:new Date().toISOString()});save();
    if(choice==='bad'){const el=$('#auditFeedback');el.className='feedback';el.textContent=info.explanation;beep("retry");return;}
    const result=E.upgrade(state.board,id);
    if(!result.ok)return toast(result.error);
    closeModal(false);applyBoard(result,'節能改善完成，需求降低了。');
    if(state.chapter===4)nextStep();else render();
  }
  function answerQuestion(i) {
    const g=guide();if(!g?.question)return;
    const q=C.questions[g.question],correct=i===q.correct;
    state.answers.push({type:'question',chapter:state.chapter,id:g.question,choice:i,correct,at:new Date().toISOString()});save();
    if(!correct){beep("retry");feedback=q.feedback[i];render();return;}
    beep('win');
    openModal({title:'你發現了！',eyebrow:'把試驗變成自己的理解',
      body:'<div class="modal-buddy">'+image('mascot','','小瓦')+'<p>'+esc(q.feedback[i])+'</p></div><div class="discovery">'+esc(q.discovery)+'</div>',
      buttons:[{label:'收進筆記，完成這一章 →',gate:true,fn:()=>{noteDiscovery(g.question,q.discovery);finishChapter();}}]});
  }
  function finishChapter() {
    state.done[state.chapter]=true;state.rewardPending=true;save();render();showChapterReward();
  }
  function showChapterReward() {
    const n=state.chapter, q=Object.values(C.questions).find(x=>x===C.questions[C.guide[n]?.find(x=>x.question)?.question]);
    openModal({title:'',eyebrow:'小鎮的光，又多了一點',closable:false,
      body:'<div class="chapter-reward">'+image('star','reward-star','一顆星星')+'<h2>完成「'+C.chapters[n].title+'」</h2><p>'+esc(q?.discovery||'你已經準備好下一段冒險了。')+'</p></div>',
      buttons:[{label:n===4?'準備接下指揮棒 →':'前往下一章 →',gate:true,fn:()=>{state.rewardPending=false;prepareChapter(n+1);window.scrollTo({top:0,behavior:'instant'});}}]});
  }
  function advanceTurn(force=false) {
    const b=state.board,p=E.preview(b),g=guide();
    if(b.turn>=b.turns.length)return showSummary();
    if(state.chapter===2){
      if(g?.mode==='dispatch-charge'&&(p.charge!==5||p.storedGain!==4))return toast('先選「充電」，把上限調成至少 5 格，再看看預測。');
      if(g?.mode==='dispatch-discharge'&&(p.discharge!==4||b.batteryRate!==4||p.shortage))return toast('先選「放電」，把上限調成 4 格，補足夜晚的需求。');
    }
    if(p.shortage&&!force)return openModal({title:'還有 '+p.shortage+' 格缺口',eyebrow:'送電之前，再看一眼',
      body:'<p class="lead">目前預測有些地方的電還不夠。你可以回去調整備援、電池或節能措施。</p><p class="small-note">如果仍然送電，系統會優先保障診所，再依序分配給住宅、學校與夜市。</p>',
      buttons:[{label:'仍要送電，觀察結果',kind:'warm',gate:true,fn:()=>advanceTurn(true)},{label:'回去調整',kind:'primary',gate:false}]});
    state.undoTurn=E.clone(b);
    const result=E.advance(b);if(!result.ok)return toast(result.error);
    state.board=result.state;state.pendingReview=true;selected=null;
    if(state.chapter===2)state.step=b.turn===0?3:4;
    save();render();showRoundResult();
  }
  function showRoundResult() {
    const b=state.board,r=b.history[b.history.length-1];if(!r)return;
    let message=r.shortage?'還有 '+r.shortage+' 格沒供上。看看哪種方法能補上缺口。':r.charge?'白天的 '+r.charge+' 格送進電池，存下 '+r.storedGain+' 格。':r.discharge?'電池送出 '+r.discharge+' 格，和其他電源一起支援小鎮。':'這回合順利供電，小鎮的服務繼續運作。';
    const affected=E.BUILDINGS.filter(x=>r.unmet[x.id]).map(x=>x.name+' '+r.unmet[x.id]+' 格').join('、');
    openModal({title:r.time+' · 這回合發生了什麼？',eyebrow:'先看結果，再做下一個決定',closable:false,
      body:'<div class="result-banner '+(r.shortage?'warn':'')+'">'+esc(message)+'</div><div class="result-flows">'+
        [['solar','太陽能',r.solar],['wind','風力',r.windPower],['gas','備援',r.gas]].map(([im,label,num])=>'<div>'+image(im,'','')+label+'<strong>'+num+' 格</strong></div>').join('')+'</div>'+
        '<div class="comparison"><div>小鎮需要<strong>'+r.demand+' 格</strong></div><div>回合後電池<strong>'+r.storageAfter+' 格</strong></div></div>'+
        (affected?'<p class="feedback">未滿足：'+affected+'。</p>':'')+
        '<p class="small-note">燃料花費 '+r.fuelCost+' 點；碳排增加 '+r.carbonAdded+' 點。'+(r.losses?'儲能轉換損失 '+r.losses+' 格。':'')+(r.spill?'另有 '+r.spill+' 格未使用。':'')+'</p>',
      buttons:[{label:'重做這一回合',gate:false,fn:()=>undoRound()},{label:b.turn>=b.turns.length?(state.chapter===2?'整理這次發現 →':'查看整晚結果 →'):'看過了，下一步 →',gate:true,fn:()=>{
        state.pendingReview=false;save();render();if(state.chapter===5&&b.turn>=b.turns.length)showSummary();
      }}]});
  }
  function undoRound() {
    if(!state.undoTurn)return toast('目前沒有可重做的回合。');
    state.board=E.clone(state.undoTurn);state.pendingReview=false;
    if(state.chapter===2)state.step=state.board.turn===0?2:3;
    save();render();toast('已回到送電之前。天氣相同，可以試試別的方法。');
  }
  function forecastHTML() {
    const b=state.board;
    return '<p class="lead">每回合代表兩小時。先看看日照、風況和需求，替比較困難的時段留一手。</p><div class="table-scroll" style="margin-top:18px"><table class="records-table"><thead><tr><th>時間</th><th>日照</th><th>風機基準</th><th>小鎮需求</th></tr></thead><tbody>'+b.turns.map((t,i)=>'<tr'+(i===b.turn?' style="background:#edf3df;font-weight:bold"':'')+'><td>'+t.time+'</td><td>'+(t.sun?Math.round(t.sun*100)+'%':'無')+'</td><td>'+t.wind+' 格</td><td>'+Object.values(E.demands(b,t)).reduce((a,c)=>a+c,0)+' 格</td></tr>').join('')+'</tbody></table></div><p class="small-note" style="margin-top:14px">風機基準為海岸位置的每回合出力；林邊風況稍弱。需求已包含目前的節能改善。這是已知的教學情境預報。</p>';
  }
  function showForecast() {
    openModal({title:'今晚的天氣與用電預報',eyebrow:'規劃小工具',body:forecastHTML(),wide:true,buttons:[{label:'帶著線索回去規劃',gate:true}]});
  }
  function recordsTable(board=state.board) {
    if(!board.history.length)return '<p class="record-empty">每次送電後，這裡會留下結果，方便比較。</p>';
    return '<div class="table-scroll"><table class="records-table"><thead><tr><th>時間</th><th>需求</th><th>日／風</th><th>備援</th><th>電池後</th><th>缺口</th></tr></thead><tbody>'+board.history.map(r=>'<tr><td>'+r.time+'</td><td>'+r.demand+'</td><td>'+r.solar+'／'+r.windPower+'</td><td>'+r.gas+'</td><td>'+r.storageAfter+'</td><td>'+r.shortage+'</td></tr>').join('')+'</tbody></table></div>';
  }
  function showNotebook() {
    openModal({title:'小瓦的能源筆記',eyebrow:'遇到問題，來找一條有用的線索',wide:true,
      body:'<div class="notebook-grid">'+C.notebook.map(k=>'<article class="knowledge-card"><h3><span>'+k.icon+'</span>'+esc(k.title)+'</h3><p>'+esc(k.text)+'</p><p class="try">試試看：'+esc(k.try)+'</p></article>').join('')+'</div>',
      buttons:[{label:'回到目前任務',gate:false}]});
  }
  function showRecords() {
    openModal({title:'我的能源救援紀錄',eyebrow:'保留發現，也保留試驗的足跡',wide:true,
      body:'<h3 style="font-size:23px;margin-bottom:12px">這次調度</h3>'+recordsTable()+'<h3 style="font-size:23px;margin:24px 0 8px">我找到的線索</h3>'+
        (state.discoveries.length?state.discoveries.map(x=>'<p class="record-item"><b>✓</b> '+esc(x.text)+'</p>').join(''):'<p class="record-empty">開始調查小鎮後，線索會出現在這裡。</p>')+
        (state.runs.length?'<h3 style="font-size:23px;margin:24px 0 8px">完成過的夜晚</h3>'+state.runs.slice(-8).map(r=>'<p class="record-item">'+esc(r.name)+'：供電達成 '+r.summary.service+'%，碳排 '+r.summary.carbon+' 點，生態影響 '+r.summary.eco+' 點。</p>').join(''):''),
      buttons:[{label:'下載學習紀錄',gate:false,fn:downloadReport},{label:'回到任務',gate:false}]});
  }
  function recordRun() {
    const b=state.board,s=E.summary(b);
    const id=JSON.stringify([b.mode,b.assets,b.upgrades,b.history.map(r=>[r.gas,r.charge,r.discharge]),b.mitigated]);
    if(!state.runs.some(x=>x.id===id))state.runs.push({id,name:E.SCENARIOS[b.mode].name,summary:s,board:E.clone(b),at:new Date().toISOString()});
    if(s.success){noteDiscovery('final','我能結合再生能源、儲能、節能與備援，考慮整晚的供電與環境。');}
    save();return s;
  }
  function wordCount(){return (state.reflection.text.match(/[\p{L}\p{N}]/gu)||[]).length;}
  function certificate(){
    if(state.reflection.quizVersion!==2||state.reflection.quizAnswers?.length!==10)return energyQuiz(0,0);
    const name=state.reflection.name.trim(), summary=E.summary(state.board);
    const quizScore=Number.isFinite(state.reflection.quizScore)?state.reflection.quizScore:null;
    const quizHonor=quizScore===null?'尚未挑戰':quizScore>=9?'能源小隊長':quizScore>=7?'能源高手':quizScore>=5?'能源學習家':'能源探險員';
    const stage='第六關｜守住今晚';
    const paper='<article class="award"><div class="award-corner tl">✦ ❧</div><div class="award-corner tr">❧ ✦</div><div class="award-corner bl">❧ ✦</div><div class="award-corner br">✦ ❧</div><div class="award-ribbon">能源小鎮救援・完成認證</div><header>✦　海 光 小 鎮　✦</header><div class="award-mascot">'+image('mascot','','小瓦')+'</div><div class="award-stage">'+stage+'</div><h1>能源救援過關證書</h1><h2>'+esc(name)+' 同學</h2><p class="award-lead">你完成了「'+esc(E.SCENARIOS[state.board.mode].name)+'」六回合供電任務，守護了小鎮的夜晚。</p><section><b>✦ 我的能源救援心得 ✦</b><p class="strategy">'+esc(state.reflection.strategy)+'</p><p class="words">'+esc(state.reflection.text)+'</p></section><div class="award-honor"><span>能源榮譽分數</span><strong>'+(quizScore===null?'—':quizScore+' / 10')+'</strong><b>'+quizHonor+'</b></div><footer><div class="award-powered">供電達成 <strong>'+summary.service+'%</strong>　✦　小瓦與海光小鎮工務所</div><div class="award-date">'+new Date().toLocaleDateString('zh-TW')+'</div></footer></article>';
    const css='.award{box-sizing:border-box;max-width:1200px;margin:auto;padding:30px clamp(28px,5vw,70px) 24px;border:12px double #c99a36;border-radius:28px;background:radial-gradient(ellipse at 50% 45%,#fffef9 25%,#fff8df 72%,#f5e5b7);color:#174b3b;text-align:center;font:22px/1.45 "Microsoft JhengHei",sans-serif;position:relative;overflow:hidden;box-shadow:inset 0 0 0 7px #fffdf7,inset 0 0 50px #eac76b55}.award:before{content:"";position:absolute;inset:9px;border:2px solid #d3a439;border-radius:18px;pointer-events:none}.award:after{content:"✧　✦　✧";position:absolute;top:20%;left:3%;color:#e2ae32;font-size:28px;letter-spacing:28px;pointer-events:none}.award-corner{position:absolute;color:#d8ad43;background:#165943;font-size:26px;padding:12px 20px;border:3px solid #cfa23e}.award-corner.tl{top:0;left:0;border-radius:0 0 42px 0}.award-corner.tr{top:0;right:0;border-radius:0 0 0 42px}.award-corner.bl{bottom:0;left:0;border-radius:0 42px 0 0}.award-corner.br{bottom:0;right:0;border-radius:42px 0 0 0}.award-ribbon{display:inline-block;background:linear-gradient(#247457,#07523d);color:#fff;padding:8px 35px;border:3px solid #d7ab41;border-radius:32px;font-weight:900;letter-spacing:3px;box-shadow:0 4px 0 #a8731d}.award header{color:#78501b;letter-spacing:8px;font-size:26px;margin:7px}.award-mascot{position:absolute;right:7%;top:13%;z-index:2}.award-mascot img{width:clamp(100px,12vw,150px);height:auto;max-height:180px;object-fit:contain}.award-stage{display:block;width:max-content;max-width:84%;margin:8px auto 3px;background:linear-gradient(#f1c84e,#b77b11);color:#fff;padding:8px 38px;border:4px double #fff0ad;border-radius:16px;font-weight:950;font-size:clamp(22px,3vw,34px);letter-spacing:3px;box-shadow:0 4px 0 #80510a}.award h1{font-family:serif;font-size:clamp(35px,5vw,61px);margin:6px 0;color:#116044;letter-spacing:5px;text-shadow:0 2px #d7b35d}.award h2{display:table;margin:4px auto 0;padding:0 28px;font-size:clamp(28px,4vw,40px);color:#15543d;overflow-wrap:anywhere;border-bottom:5px solid #e8df9c}.award-lead{font-size:clamp(18px,2vw,23px);margin:7px auto 14px}.award section{position:relative;text-align:left;background:linear-gradient(110deg,#fffdf4,#fff9e8);border:3px solid #d8a63a;border-radius:22px;padding:14px 25px;margin:14px auto;box-shadow:inset 0 0 0 4px #fff}.award section>b{display:inline-block;background:linear-gradient(#247457,#07523d);color:#fff;padding:5px 20px;border-radius:24px;font-size:21px}.award section p{margin:5px 0}.award .strategy{color:#8c5b19;font-size:clamp(20px,2.2vw,27px);font-weight:900}.award .words{white-space:normal;overflow-wrap:anywhere;font-size:clamp(18px,1.8vw,22px);line-height:1.5}.award-honor{display:flex;align-items:center;justify-content:center;gap:18px;width:max-content;max-width:94%;margin:12px auto 5px;padding:8px 27px;border:4px double #d19d2e;border-radius:45px;background:linear-gradient(90deg,#fff7dc,#fffef8,#fff7dc);box-shadow:0 4px 0 #bd8927}.award-honor span{font-size:clamp(18px,2vw,25px);font-weight:900;color:#805319}.award-honor strong{font-family:Georgia,serif;font-size:clamp(35px,4vw,53px);color:#116044}.award-honor b{font-size:clamp(18px,2vw,25px);color:#805319}.award footer{clear:both;margin-top:8px;color:#174b3b}.award-powered{font-size:clamp(18px,2.2vw,25px);font-weight:750}.award footer strong{font-family:Georgia,serif;font-size:1.4em;color:#116044}.award-date{font-size:23px;letter-spacing:4px;color:#78501b;margin-top:3px}.certificate-tip{text-align:center;color:#8b5b2e;font-weight:900;margin:5px 0 0;font-size:20px}@media print{@page{margin:10mm}.award{font-size:16px;break-inside:avoid}button{display:none}}';
    const body='<style>'+css+'</style><div class="certificate-frame">'+paper+'</div><p class="certificate-tip">請截圖繳交</p>';
    openModal({title:'你的過關證書',wide:true,closable:false,body,buttons:[{label:'小瓦能源快問快答',gate:true,fn:()=>energyQuiz(0,0)},{label:'挑戰另一種夜晚 →',gate:true,fn:showChallenges}]});
    document.querySelector('#modalHost .modal').classList.add('certificate-modal');
    const award=document.querySelector('.award');
    award.classList.add('storybook-award');
    const decoration=document.createElement('div');decoration.className='reflection-art';decoration.setAttribute('aria-hidden','true');decoration.innerHTML=image('solar')+image('battery');award.querySelector('section').append(decoration);
    award.style.backgroundImage='url("'+(window.ENERGY_ASSET_URLS?.certificate||'assets/certificate.webp')+'")';
    const medal=document.createElement('div');medal.className='medal-strip';medal.setAttribute('aria-hidden','true');medal.style.backgroundImage=award.style.backgroundImage;award.prepend(medal);
    document.querySelector('#modalHost .overlay').style.padding='8px';
    requestAnimationFrame(fitCertificate);
  }
  function fitCertificate(){
    const paper=document.querySelector('.certificate-modal .award'),frame=document.querySelector('.certificate-frame');
    if(!paper||!frame)return;
    paper.style.width='1200px';paper.style.maxWidth='none';paper.style.transform='none';
    const words=paper.querySelector('.words'),name=paper.querySelector('h2');
    paper.classList.toggle('long-reflection',words.textContent.length>120);
    words.style.fontSize='32px';name.style.fontSize='32px';
    for(let size=32;size>14&&words.scrollHeight>words.clientHeight;size--)words.style.fontSize=(size-1)+'px';
    for(let size=32;size>14&&name.scrollHeight>name.clientHeight;size--)name.style.fontSize=(size-1)+'px';
    const footer=document.querySelector('.certificate-modal .modal-footer'),tip=document.querySelector('.certificate-tip');
    const scale=Math.min(1,(window.innerWidth-36)/1200,(window.innerHeight-58-footer.offsetHeight-tip.offsetHeight)/paper.offsetHeight);
    frame.style.width=(1200*scale)+'px';frame.style.height=(paper.offsetHeight*scale)+'px';
    paper.style.transform='scale('+scale+')';paper.style.transformOrigin='top left';
  }
  window.addEventListener('resize',()=>{fitCertificate();drawQuizLines();});
  function energyQuiz(index,score){
    const qs=[
      {type:'multi',text:'預報今晚無風、沒有陽光。哪些準備能幫助晚上供電？',items:['等到晚上增加太陽能板','白天先把剩餘電量存好','保留預算使用天然氣電','認定風機夜裡照常滿載'],answer:[1,2],why:'沒有日照、風況弱時，要靠事先儲能與適量備援。'},
      {type:'match',text:'把設備和主要作用配對，每個作用只能用一次。',items:['太陽能板','儲能電池','節能燈具'],options:['留存電力供日後使用','改善效率減少照明電','利用陽光轉換成電力'],answer:[2,0,1],why:'太陽能發電、電池儲電、節能燈減少需求，三者作用不同。'},
      {type:'order',text:'明天傍晚有節慶。請依規劃先後排好步驟。',items:['依照計畫送電並觀察結果','比較每個時段預報與需求','安排白天充電與晚間備援'],answer:[1,2,0],why:'先看預報，再安排能源，最後送電並檢查結果。'},
      {type:'multi',text:'這回合發電 17 格、需求 12 格，電池有空間且充電上限為 6 格。哪些說法正確？',items:['剩餘 5 格可以送去充電','充電之後一定增加 5 格','算入損失實際增加 4 格','用掉 12 格可以收回充電'],answer:[0,2],why:'剩餘 5 格可充電，依本遊戲的損失模型實際存進 4 格。'},
      {type:'match',text:'把天氣與最需要注意的狀況連起來。',items:['連續陰天','整晚微風','夜市節慶'],options:['活動熱鬧增加用電量','日照減少太陽能下降','風速變弱風力電下降'],answer:[1,2,0],why:'天氣影響供電，節慶主要增加需求。'},
      {type:'multi',text:'小鎮需求 14 格，再生能源提供 7 格，電池可放 4 格。哪些做法合理？',items:['只放電池四格即可滿足需求','放電四格再用備援補上三格','不管需求一律使用最大備援','改善效率之後重新計算缺口'],answer:[1,3],why:'14－7－4＝3 格缺口；節能後需求改變，應重新計算。'},
      {type:'order',text:'想在林邊建風機，請排好負責任的選址流程。',items:['比較風況費用與生態影響','調查居民動物與土地狀況','選擇合適位置再確認施工'],answer:[1,0,2],why:'先調查，再比較取捨，最後確認施工。'},
      {type:'match',text:'把觀察結果與最直接的原因配對。',items:['電池充電後存量未增','夜間太陽能出力為零','換節能燈後需求降低'],options:['缺乏日照無法供電','設備效率提高省電','供需剛好沒有餘電'],answer:[2,0,1],why:'電池不能憑空生電；日照決定太陽能出力；節能改善效率。'},
      {type:'multi',text:'預算有限，想兼顧穩定供電與環境，哪些想法合理？',items:['每個時段都用最大天然氣電','比較風機選址對生態的影響','先看節能改善能減少的需求','只看白天發電不必考慮夜晚'],answer:[1,2],why:'先降低需求、比較選址，並根據整晚缺口使用備援。'},
      {type:'order',text:'送電後診所仍缺電。請排好下一次嘗試的處理順序。',items:['依照相同天氣重送電比較','查看紀錄找缺電時間數量','調整儲能節能和備援配置'],answer:[1,2,0],why:'先找證據，再改配置，最後用相同條件比較結果。'}
    ];
    if(index===0){for(const key of optionOrders.keys())if(key.startsWith('quiz:'))optionOrders.delete(key);state.reflection.quizAnswers=[];state.reflection.quizScore=null;state.reflection.quizVersion=2;save();}
    if(index>=qs.length){state.reflection.quizScore=score;save();openModal({title:'十題能源挑戰完成！',closable:false,body:'<p class="lead">能源榮譽分數：'+score+' / 10。每題完整答對得 1 分，證書記錄本次成績。</p>',buttons:[{label:'填寫姓名並領證書 →',gate:true,fn:enterName}]});return;}
    const q=qs[index],kind={multi:'複選題',match:'配對題',order:'排序題'}[q.type];
    let controls='';
    if(q.type==='multi')controls=shuffledOptions('quiz:'+index,q.items).map(({label,id})=>'<label class="quiz-row"><input type="checkbox" name="energyChoice" value="'+id+'"> '+esc(label)+'</label>').join('');
    if(q.type==='match')controls='<p>點左邊一張卡，再點右邊一張卡就能連線。重新配對會取代原來的線。</p><div class="match-board"><svg class="match-lines" aria-hidden="true"></svg><div class="match-column">'+shuffledOptions('quiz:'+index+':left',q.items).map(({label:x,id:i})=>button(esc(x),'quiz-link','secondary match-card','left:'+i,'aria-pressed="false"')).join('')+'</div><div class="match-column">'+shuffledOptions('quiz:'+index+':right',q.options).map(({label:x,id:i})=>button(esc(x),'quiz-link','secondary match-card','right:'+i,'aria-pressed="false"')).join('')+'</div></div><p id="matchStatus" aria-live="polite">已連線 0 / 3 組</p>';
    if(q.type==='order')controls='<p>拖曳卡片排出順序，最先做的放最上面。也可使用 ↑ ↓ 按鈕。</p><div id="quizOrder">'+shuffledOptions('quiz:'+index+':order',q.items).map(({label:x,id:i},position)=>'<div class="quiz-row drag-card" data-item="'+i+'" tabindex="0" aria-label="可拖曳排序：'+esc(x)+'"><span><b class="order-rank">'+(position+1)+'</b> ⠿ '+esc(x)+'</span>'+button('↑','quiz-move','secondary',i+':-1','aria-label="向上移動"')+button('↓','quiz-move','secondary',i+':1','aria-label="向下移動"')+'</div>').join('')+'</div><p id="orderStatus" aria-live="polite">拖曳卡片，排好後按確認作答。</p>';
    openModal({title:'能源挑戰 '+(index+1)+' / 10｜'+kind,closable:false,body:'<p class="lead">'+esc(q.text)+'</p><p>每題 1 分，完成十題後公布總分。</p>'+controls,buttons:[{label:'確認作答 →',gate:true,validate:()=>{
      const values=q.type==='multi'?[...document.querySelectorAll('[name="energyChoice"]:checked')].map(e=>+e.value).sort((a,b)=>a-b):q.type==='match'?quizLinks.slice():[...document.querySelectorAll('#quizOrder [data-item]')].map(e=>+e.dataset.item);
      if(!values.length||values.includes(null)){toast('請先完成這一題的選擇');return false;}
      if(q.type==='match'&&new Set(values).size!==values.length){toast('每個作用只能配對一次');return false;}
      quizSubmitted=values;return true;
    },fn:()=>{
      const values=quizSubmitted;
      const correct=JSON.stringify(values)===JSON.stringify(q.answer);
      state.reflection.quizAnswers.push({index,values,correct});save();beep('select');
      openModal({title:'第 '+(index+1)+' 題已送出',closable:false,body:'<p class="lead">答案已記錄，繼續完成能源挑戰。</p>',buttons:[{label:index===9?'查看總分 →':'下一題 →',gate:true,fn:()=>energyQuiz(index+1,score+(correct?1:0))}]});
    }}]});
    quizLinks=[null,null,null];quizLinkSelected=null;
    if(q.type==='match')requestAnimationFrame(drawQuizLines);
  }
  let quizSubmitted;
  let quizLinks=[null,null,null],quizLinkSelected=null,quizDrag=null;
  function drawQuizLines(){
    const board=document.querySelector('.match-board'),svg=document.querySelector('.match-lines');if(!board||!svg)return;
    const box=board.getBoundingClientRect();svg.setAttribute('viewBox','0 0 '+box.width+' '+box.height);svg.replaceChildren();
    quizLinks.forEach((right,left)=>{
      if(right===null)return;
      const a=board.querySelector('[data-id="left:'+left+'"]').getBoundingClientRect(),b=board.querySelector('[data-id="right:'+right+'"]').getBoundingClientRect();
      const x=a.right-box.left,y=a.top+a.height/2-box.top,xx=b.left-box.left,yy=b.top+b.height/2-box.top;
      const line=document.createElementNS('http://www.w3.org/2000/svg','path');
      line.setAttribute('d','M '+x+' '+y+' C '+(x+35)+' '+y+' '+(xx-35)+' '+yy+' '+xx+' '+yy);
      line.setAttribute('stroke',['#26786c','#9a5ab0','#b66c28'][left]);line.setAttribute('stroke-width','4');line.setAttribute('fill','none');svg.append(line);
    });
    board.querySelectorAll('.match-card').forEach(card=>{
      const [side,num]=card.dataset.id.split(':'),n=+num;
      const paired=side==='left'?quizLinks[n]!==null:quizLinks.includes(n);
      card.classList.toggle('paired',paired);card.classList.toggle('chosen',quizLinkSelected===card.dataset.id);
      card.setAttribute('aria-pressed',String(quizLinkSelected===card.dataset.id));
    });
    document.querySelector('#matchStatus').textContent='已連線 '+quizLinks.filter(x=>x!==null).length+' / 3 組';
  }
  function updateOrderRanks(){
    document.querySelectorAll('#quizOrder .order-rank').forEach((el,i)=>el.textContent=i+1);
    if(document.querySelector('#orderStatus'))document.querySelector('#orderStatus').textContent='順序已更新，可以繼續拖曳或確認作答。';
  }
  document.addEventListener('pointerdown',e=>{
    const row=e.target.closest('#quizOrder .drag-card');if(!row||e.target.closest('button')||e.button!==0)return;
    quizDrag={row,pointer:e.pointerId,x:e.clientX,y:e.clientY,active:false};
    row.setPointerCapture(e.pointerId);
  });
  document.addEventListener('pointermove',e=>{
    if(!quizDrag||quizDrag.pointer!==e.pointerId)return;
    const d=quizDrag;
    if(!d.active&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;
    if(!d.active){d.active=true;d.row.classList.add('dragging');d.ghost=d.row.cloneNode(true);d.ghost.removeAttribute('id');d.ghost.className='drag-ghost';d.ghost.style.width=d.row.offsetWidth+'px';document.body.append(d.ghost);}
    e.preventDefault();d.ghost.style.left=(e.clientX-30)+'px';d.ghost.style.top=(e.clientY-24)+'px';
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('#quizOrder .drag-card');
    if(target&&target!==d.row){const rows=[...target.parentNode.children];if(rows.indexOf(d.row)<rows.indexOf(target))target.after(d.row);else target.before(d.row);updateOrderRanks();}
  },{passive:false});
  function endQuizDrag(e){
    if(!quizDrag||quizDrag.pointer!==e.pointerId)return;
    const d=quizDrag;d.ghost?.remove();d.row.classList.remove('dragging');
    if(d.row.hasPointerCapture(e.pointerId))d.row.releasePointerCapture(e.pointerId);
    quizDrag=null;updateOrderRanks();
  }
  document.addEventListener('pointerup',endQuizDrag);document.addEventListener('pointercancel',endQuizDrag);
  function enterName(){
    if(state.reflection.quizVersion!==2||state.reflection.quizAnswers?.length!==10)return energyQuiz(0,0);
    openModal({title:'證書上要寫誰的名字？',closable:false,body:'<label for="awardName">姓名</label><input id="awardName" maxlength="40" value="'+esc(state.reflection.name||'')+'" autocomplete="off">',buttons:[{label:'回去修改心得',fn:showSummary},{label:'領取過關證書',validate:()=>{const name=$('#awardName').value.trim();if(!name){toast('請先輸入姓名');$('#awardName').focus();return false;}state.reflection.name=name;state.done[5]=true;save();return true;},fn:certificate}]});
  }
  function chargeHint(p){
    const b=state.board;
    if(!p.capacity)return '先到「建設」安裝儲能電池。';
    if(b.batteryMode!=='charge'&&b.batteryMode!=='auto')return '想把多出的電留下來？先選「充電」。';
    if(p.storageBefore===p.capacity)return '電池已經裝滿了。';
    if(b.batteryRate<2)return '把充電上限調到至少 2 格，才能存進 1 格。';
    if(!p.storedGain)return '發電 '+p.generated+' 格，小鎮要 '+p.demand+' 格。先供小鎮，再多出至少 2 格，才能存進 1 格。試試節電或增加供電。';
    return '按送電後，電池會從 '+p.storageBefore+' 格增加到 '+p.storageAfter+' 格（這回合存進 '+p.storedGain+' 格）。';
  }
  function lightMap(){
    if(state.chapter!==5&&state.chapter!==2)return;
    const p=currentPreview();
    for(const place of E.BUILDINGS){
      const pin=document.querySelector('.map-pin[data-id="'+place.id+'"]');if(!pin)continue;
      const need=p.loads[place.id],lack=p.unmet[place.id];
      pin.dataset.power=!need?'idle':lack?'low':'on';
      pin.dataset.status=!need?'休息中':lack?'缺 '+lack+' 格':'供電足夠';
      pin.setAttribute('aria-label',place.name+'，需要 '+need+' 格，預測'+pin.dataset.status);
      const spot=document.createElement('i');spot.className='district-light '+pin.dataset.power;spot.style.left=place.x+'%';spot.style.top=(place.y-5)+'%';spot.style.width=(12+need)+'%';pin.parentNode.prepend(spot);
    }
  }
  function showSummary() {
    const b=state.board;if(b.turn<b.turns.length)return toast('先完成六個回合，再看看整晚結果。');
    const s=recordRun(),success=s.success;
    openModal({reflectionForm:true,title:success?'你守住了小鎮的光！':'這一晚，還有進步的空間',eyebrow:E.SCENARIOS[b.mode].name+' · 救援回顧',wide:true,closable:false,
      body:'<div class="modal-buddy">'+image('mascot','','小瓦')+'<p class="lead">'+(success?'大家的生活順利繼續，你也照顧了預算與環境。試著說出，哪一個決定最有幫助？':'我們已經知道問題出在哪裡。保留這次紀錄，再用相同天氣試一次，就能比較你的改善。')+'</p></div>'+
        '<div class="goal-grid"><div class="goal-card '+(!s.goals.power?'failed':'')+'"><span class="medal">'+(s.goals.power?'★':'☆')+'</span><strong>穩定供電</strong>'+s.service+'% 需求達成<br>診所缺口 '+s.clinicUnmet+' 格</div>'+
        '<div class="goal-card '+(!s.goals.carbon?'failed':'')+'"><span class="medal">'+(s.goals.carbon?'★':'☆')+'</span><strong>低碳調度</strong>'+s.carbon+' / '+s.carbonLimit+' 點</div>'+
        '<div class="goal-card '+(!s.goals.ecology?'failed':'')+'"><span class="medal">'+(s.goals.ecology?'★':'☆')+'</span><strong>生態好鄰居</strong>'+s.eco+' / '+s.ecologyLimit+' 點</div></div>'+
        recordsTable()+'<div class="reflection"><label for="reflectionStrategy">這次最有用的策略是……</label><select id="reflectionStrategy" data-bind="reflection.strategy"><option value="">選一個，再想想原因</option>'+
        ['白天存電，夜晚使用','先改善效率、減少需求','不同能源互相搭配','事先看預報，保留備援','選址前比較居民與生態影響'].map(x=>'<option '+(state.reflection.strategy===x?'selected':'')+'>'+x+'</option>').join('')+
        '</select><textarea data-bind="reflection.text" aria-label="寫下你的發現" maxlength="400" placeholder="我原本以為……，試過之後發現……">'+esc(state.reflection.text)+'</textarea><p class="small-note">請寫至少 30 字，空白和標點不計。已寫 <b id="wordCount">'+wordCount()+'</b> 字。</p></div>',
      buttons:[{label:'下載紀錄',gate:false,fn:()=>{downloadReport();showSummary();}},{label:success?'開始十題能源挑戰 →':'重玩相同的夜晚 →',gate:true,fn:()=>{if(success)energyQuiz(0,0);else prepareChapter(5,b.mode);}}]});
    if(success)beep('finish');
  }
  function showChallenges() {
    if(!state.done[5])return toast('先完成「守住今晚」，就能解鎖更多挑戰。');
    openModal({title:'還有哪一晚，需要你的幫忙？',eyebrow:'新的條件，新的方法',wide:true,
      body:'<div class="challenge-grid">'+[
        ['normal','☾ 守住今晚','相同的天氣，試一種不同的能源組合。'],
        ['cloudy','☁ 連續陰天','陽光更少，要怎麼安排電池與備援？'],
        ['calm','≋ 海風轉弱','整晚風況偏弱，想想如何分散風險。'],
        ['festival','✦ 節慶尖峰','夜市更熱鬧，傍晚和晚間的需求增加。'],
        ['sandbox','⌁ 自由實驗','比較寬裕的預算，自由測試自己的方案。']
      ].map(([id,title,desc])=>'<button class="challenge-card" data-action="challenge" data-id="'+id+'"><h3>'+title+'</h3><p>'+desc+'</p></button>').join('')+'</div>',
      buttons:[{label:'回到首頁',gate:false,fn:()=>{showingTitle=true;render();}}]});
  }
  function downloadReport() {
    const summary=state.board.history.length?E.summary(state.board):null;
    const report='<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>我的能源救援紀錄</title><style>body{font-family:"Microsoft JhengHei",sans-serif;max-width:980px;margin:35px auto;padding:20px;color:#233f3a;line-height:1.9;font-size:20px}h1{font-size:32px}h2{font-size:25px;margin-top:30px}table{border-collapse:collapse;width:100%;font-size:19px}td,th{padding:10px;border:1px solid #cad4c1}th{background:#e7eedc}.table-scroll{overflow:auto}.small-note{font-size:17px}a{color:#235f56}</style><h1>今晚別停電！我的能源救援紀錄</h1><p>完成章節：'+state.done.filter(Boolean).length+' / 6</p>'+
      '<h2>這次調度</h2>'+recordsTable()+(summary?'<p>供電達成：'+summary.service+'%　碳排：'+summary.carbon+' 點　生態影響：'+summary.eco+' 點　剩餘預算：'+summary.budget+' 點</p>':'')+
      '<h2>我找到的線索</h2><ul>'+state.discoveries.map(x=>'<li>'+esc(x.text)+'</li>').join('')+'</ul><h2>我的發現</h2><p>'+esc(state.reflection.strategy)+'</p><p>'+esc(state.reflection.text).replace(/\n/g,'<br>')+'</p>'+
      '<p class="small-note">本遊戲「格」與各項點數為教學用簡化數值，並非真實台灣發電量、設備價格或環評結果。</p></html>';
    const blob=new Blob([report],{type:'text/html;charset=utf-8'}),a=document.createElement('a'),url=URL.createObjectURL(blob);
    a.href=url;a.download='我的能源小鎮救援紀錄.html';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);toast('學習紀錄已準備下載。');
  }
  function showAbout() {
    openModal({title:'一點一點，把小鎮點亮',eyebrow:'遊戲玩法與學習說明',wide:true,
      body:'<p class="lead">先跟著小瓦完成五段練習，再獨立指揮六個回合。每次送電前，都可以看預測、改做法；送電後，也可以重做同一回合。</p><div class="notebook-grid" style="margin-top:18px"><div class="knowledge-card"><h3>怎麼操作？</h3><p>點選設備，再點地圖位置；用滑桿調整備援與電池。找發光標籤，或按「小瓦，我需要提示」。電腦和平板都可使用。</p></div><div class="knowledge-card"><h3>怎麼完成任務？</h3><p>獨立調度時，讓每個回合供電足夠，累計碳排和生態影響在目標內，也不超支。可以搭配不同方法，沒有單一標準配置。</p></div></div>'+
        '<div class="discovery"><b>這是用來思考的模型。</b>每回合代表兩小時。「格」、點數、出力、價格和影響分數都是教學用簡化值，並非真實台灣電力資料。生態影響和碳排分開呈現，不能相互抵銷。</div>'+
        '<p style="margin-top:18px">進度保存在目前裝置的瀏覽器。換裝置、清除瀏覽資料或更換遊戲網址，不會自動移轉進度。下載紀錄可以保留學習成果。</p>'+
        '<div class="sources">教材參考：六上社會第 3-2 課「能源科技如何兼顧用電與環保？」；遊戲故事與任務為原創設計。科學概念核對：'+
        '<a href="https://www.energy.gov/cmei/systems/solar-integration-solar-energy-and-storage-basics" target="_blank" rel="noopener">美國能源部：太陽能與儲能</a>'+
        '<a href="https://www.eia.gov/energyexplained/wind/wind-energy-and-the-environment.php" target="_blank" rel="noopener">EIA：風能與環境</a>'+
        '<a href="https://www.eia.gov/energyexplained/natural-gas/natural-gas-and-the-environment.php" target="_blank" rel="noopener">EIA：天然氣與環境</a></div>',
      buttons:[{label:'知道了，回到遊戲',gate:false}]});
  }
  function beginDispatch() {
    const b=state.board;
    if(!Object.keys(b.assets).some(id=>E.SITE[id]?.kind==='solar'))return toast('先準備至少一套太陽能板。');
    if(!Object.keys(b.assets).some(id=>E.SITE[id]?.kind==='wind'))return toast('先調查位置，準備至少一座風機。');
    if(!E.capacity(b))return toast('先準備至少一組儲能電池。');
    state.finalPhase='running';state.planUndo=[];selected=null;panel='dispatch';hintLevel=0;save();render();
    toast('今晚由你來指揮！先看預測，再決定要充電、放電或調整備援。');
  }
  function updatePreviewOnly() {
    if(guide()?.mode==='dispatch-discharge' && state.board.batteryMode==='discharge')document.querySelectorAll('.task-copy,.mobile-task-guide p').forEach(el=>el.textContent=state.board.batteryRate===4?'準備好了！按「送電並觀察」。':'把滑桿拉到 4 格，剛好夠小鎮用。');
    const p=currentPreview();
    document.querySelectorAll('.district-light').forEach(el=>el.remove());lightMap();
    if($('#chargeHint'))$('#chargeHint').textContent=chargeHint(p);
    if($('#flowPreview'))$('#flowPreview').outerHTML=flowHTML(p);
    if($('#gasValue'))$('#gasValue').textContent=state.board.gas+' 格';
    if($('#batteryValue'))$('#batteryValue').textContent=state.board.batteryRate+' 格';
    if(state.chapter===5&&state.finalPhase==='running')document.querySelectorAll('.task-copy,.mobile-task-guide p').forEach(el=>el.textContent=dispatchHelp());const bar=$('.scene-energy');if(bar)bar.outerHTML=energyBarHTML(p);save();
  }
  document.addEventListener('click',event=>{
    const el=event.target.closest('[data-action]');if(!el||el.disabled)return;
    const action=el.dataset.action,id=el.dataset.id;
    if(action==='modal-close'){if(currentModal?.closable!==false)closeModal();return;}
    if(action==='modal-button'){
      const b=currentModal?.buttons?.[+id]||{gate:false};if(currentModal.reflectionForm&&wordCount()<30){toast('心得還差 '+(30-wordCount())+' 字');document.querySelector('textarea').focus();return;}
      if(b.validate&&!b.validate())return;if(b.gate&&!primaryReadReady())return;if(b.stay){b.fn();return;}
      const fn=b.fn;closeModal();if(fn)fn();return;
    }
    if(action==='story-next'){
      if(!currentModal?.story||!primaryReadReady())return;
      beep("page");closeModal(false);state.storyIndex++;save();
      if(state.storyIndex<C.story.length)openStory();else prepareChapter(0);return;
    }
    if(action==='audit-choice')return chooseAudit(id);
    if(action==='challenge'){
      if(!state.done[5])return;closeModal(false);showingTitle=false;prepareChapter(5,id);return;
    }
    if(action==='quiz-move'){
      const [item,direction]=id.split(':').map(Number),row=document.querySelector('#quizOrder [data-item="'+item+'"]');
      if(!row)return;
      const neighbor=direction<0?row.previousElementSibling:row.nextElementSibling;
      if(neighbor){if(direction<0)neighbor.before(row);else neighbor.after(row);updateOrderRanks();}
      return;
    }
    if(action==='quiz-link'){
      if(!quizLinkSelected||quizLinkSelected.split(':')[0]===id.split(':')[0])quizLinkSelected=quizLinkSelected===id?null:id;
      else{
        const left=+(id.startsWith('left:')?id:quizLinkSelected).split(':')[1],right=+(id.startsWith('right:')?id:quizLinkSelected).split(':')[1];
        quizLinks=quizLinks.map((x,i)=>i===left?right:x===right?null:x);quizLinkSelected=null;beep('select');
      }
      drawQuizLines();return;
    }
    if(currentModal)return;
    switch(action){
      case 'start':startNew();break;
      case 'continue':continueGame();break;
      case 'new-confirm':openModal({title:'展開新的冒險？',eyebrow:'重新開始',body:'<p>目前瀏覽器的進度會重新開始。需要保留成果時，可以先下載學習紀錄。</p>',buttons:[{label:'先保留進度',gate:false},{label:'重新開始',gate:true,fn:startNew}]});break;
      case 'home':showingTitle=true;save();render();break;
      case 'sound':state.sound=!state.sound;if(!state.sound)playing?.pause();save();render();if(state.sound)beep();break;
      case 'chapter':{
        const n=+id,unlocked=n===0||state.done[n-1]||state.done[n];
        if(!unlocked){toast('先完成前面的章節，小瓦會帶你繼續。');break;}
        if(n===state.chapter){toast('你就在這一章，接著完成目前任務。');break;}
        openModal({title:'前往「'+C.chapters[n].title+'」？',eyebrow:'章節練習',body:'<p>將從這一章的開頭重新練習，已完成章節與學習發現會保留。</p>',buttons:[{label:'留在這裡',gate:false},{label:'前往這一章',gate:true,fn:()=>prepareChapter(n)}]});break;
      }
      case 'building':inspectBuilding(id);break;
      case 'site':siteClick(id);break;
      case 'show-controls':$('.task-panel')?.scrollIntoView({behavior:'smooth',block:'start'});break;
      case 'show-map':$('.mobile-task-guide')?.scrollIntoView({behavior:'smooth',block:'start'});break;
      case 'choose-build':{beep('select');
        const g=guide();
        if(state.chapter!==5&&!((g?.mode==='select-solar'||g?.mode==='build-solar')&&id==='solar')&&!((g?.mode==='select-battery'||g?.mode==='build-battery')&&id==='battery'))break;
        selected=selected===id?null:id;
        if(g?.mode==='select-solar'||g?.mode==='select-battery'){state.step++;hintLevel=0;}
        save();render();break;
      }
      case 'lab-sun':labSun=+id;if(state.chapter===1&&state.step===2&&labSun===0)nextStep();else render();break;
      case 'lab-wind':labWind=+id;if(state.chapter===3&&state.step===3&&labWind===1)nextStep();else render();break;
      case 'answer':answerQuestion(+id);break;
      case 'battery-mode':state.board.batteryMode=id;save();render();break;
      case 'panel':panel=id;selected=null;feedback='';render();break;
      case 'audit':openAudit(id);break;
      case 'mitigate':{
        openModal({title:'替林邊多留一點空間',eyebrow:'生態調查與位置微調',body:'<p>花 12 點做調查與調整位置，讓林邊風機的生態影響從 4 降到 1 點。這是遊戲中的簡化改善情境。</p>',buttons:[{label:'再考慮',gate:false},{label:'進行改善',gate:true,fn:()=>{if(applyBoard(E.mitigate(state.board),'生態影響降低了。'))render();}}]});break;
      }
      case 'hint':hintLevel=Math.min(2,hintLevel+1);render();break;
      case 'forecast':showForecast();break;
      case 'primer':openModal({title:'小鎮裡，誰需要電？',eyebrow:'和小瓦重看地圖',body:'<p>'+esc(C.story[3].text)+'</p><p>'+esc(C.story[3].speaker)+'</p><div class="discovery"><b>'+esc(C.story[4].title)+'</b><p>'+esc(C.story[4].text)+'</p></div>',buttons:[{label:'回到任務',gate:true}]});break;
      case 'notebook':showNotebook();break;
      case 'records':showRecords();break;
      case 'about':showAbout();break;
      case 'begin-dispatch':beginDispatch();break;
      case 'advance':advanceTurn();break;
      case 'summary':showSummary();break;
      case 'challenges':showChallenges();break;
      case 'undo-plan':if(state.planUndo.length){state.board=state.planUndo.pop();selected=null;save();render();toast('已撤回上一次建設或改善。');}break;
      case 'restart-final':openModal({title:'用相同條件重新規劃？',eyebrow:'保留學習紀錄，再試一次',body:'<p>這次調度會從 14:00 重新開始，天氣與需求相同。已完成的冒險與發現會保留。</p>',buttons:[{label:'繼續目前任務',gate:false},{label:'重新規劃',gate:true,fn:()=>prepareChapter(5,state.scenario)}]});break;
    }
  });
  document.addEventListener('input',event=>{
    const bind=event.target.dataset.bind;if(!bind)return;
    if(bind==='gas'||bind==='batteryRate'){state.board[bind]=+event.target.value;updatePreviewOnly();}
    if(bind==='reflection.text'){state.reflection.text=event.target.value;if($("#wordCount"))$("#wordCount").textContent=wordCount();save();}
  });
  document.addEventListener('change',event=>{
    if(event.target.dataset.bind==='reflection.strategy'){state.reflection.strategy=event.target.value;save();}
  });
  document.addEventListener('keydown',event=>{
    if(!currentModal)return;
    if(event.key==='Escape'&&currentModal.closable!==false){closeModal();event.preventDefault();}
    if(event.key==='Tab'){
      const nodes=[...$('#modalHost').querySelectorAll('button:not(:disabled),a,input,select,textarea,[tabindex="0"]')].filter(x=>x.offsetParent!==null);
      const first=nodes[0],last=nodes[nodes.length-1];
      if(event.shiftKey&&(document.activeElement===first||document.activeElement.classList.contains('modal'))){last?.focus();event.preventDefault();}
      else if(!event.shiftKey&&document.activeElement===last){first?.focus();event.preventDefault();}
    }
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&currentModal){readAt=performance.now();readingVisibleAt=readAt;}});
  window.addEventListener('beforeunload',()=>{if(state.started)save();});
  window.EnergyRescue=Object.freeze({inspect:()=>E.clone(state),version:'1.0.0',storageKey:KEY});
  render();
})();
