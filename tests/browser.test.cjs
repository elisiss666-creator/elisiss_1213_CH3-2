const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/elisi/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..'),shots=path.join(root,'驗證截圖');
fs.mkdirSync(shots,{recursive:true});fs.mkdirSync(path.join(root,'tmp','downloads'),{recursive:true});
const url=process.env.GAME_URL||pathToFileURL(path.join(root,process.env.GAME_FILE||'index.html')).href;
const errors=[];
(async()=>{
 const browser=await chromium.launch({headless:true,downloadsPath:path.join(root,'tmp','downloads'),executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',acceptDownloads:true});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-13T06:00:00Z')});
  await page.clock.pauseAt(new Date('2026-12-13T06:00:01Z'));await page.goto(url);
  const state=()=>page.evaluate(()=>window.EnergyRescue.inspect());
  const act=async(action,id)=>{const query='[data-action="'+action+'"]'+(id===undefined?'':'[data-id="'+id+'"]');await page.locator(query).first().click();};
  const waitRead=()=>page.clock.fastForward(3100);
  const next=async(index)=>{await waitRead();const buttons=page.locator('[data-action="modal-button"]');const count=await buttons.count();if(!count){await page.screenshot({path:path.join(shots,'failure.png'),fullPage:true});throw new Error('Expected modal; state='+JSON.stringify(await state())+'; toast='+await page.locator('#toast').textContent());}await buttons.nth(index===undefined?count-1:index).click();};
  const range=async(id,n)=>{const el=page.locator('#'+id);await el.focus();await el.press('Home');for(let i=0;i<n;i++)await el.press('ArrowRight');};
  const completeQuestion=async(n)=>{await act('answer',n);await next();await next();};
  await page.screenshot({path:path.join(shots,'01_故事封面.png'),fullPage:true});
  await act('start');await page.locator('[data-action="story-next"]').evaluate(el=>el.click());assert.equal((await state()).storyIndex,0);assert.equal(await page.locator('#readFeedback').textContent(),'請再仔細閱讀');
  await page.clock.fastForward(1999);await page.locator('[data-action="story-next"]').evaluate(el=>el.click());assert.equal((await state()).storyIndex,0);
  await page.clock.fastForward(1);await page.locator('[data-action="story-next"]').evaluate(el=>el.click());assert.equal((await state()).storyIndex,1);await page.clock.resume();
  await waitRead();await act('story-next');await waitRead();await act('story-next');
  for(let i=0;i<2;i++){await waitRead();await act('story-next');}assert.equal((await state()).chapter,0);await act('chapter',5);assert.equal((await state()).chapter,0);
  for(const id of ['clinic','homes','market']){
    await act('building',id);await act('modal-button',0);assert.equal((await state()).step,['clinic','homes','market'].indexOf(id));await next();
  }
  await act('answer',1);assert.equal((await state()).done[0],false);assert.ok((await page.locator('.feedback').textContent()).length);
  await completeQuestion(0);assert.equal((await state()).chapter,1);
  await act('choose-build','solar');await act('site','roof-school');await next();assert.equal((await state()).board.assets['roof-school'],1);
  await act('lab-sun',0);await completeQuestion(1);assert.equal((await state()).chapter,2);
  await act('choose-build','battery');await act('site','battery-pad');await next();
  await act('advance');assert.equal((await state()).board.turn,0,'must charge before advancing');
  await act('battery-mode','charge');await act('advance');assert.equal((await state()).board.storage,4);
  await page.screenshot({path:path.join(shots,'02_先存電再到夜晚.png'),fullPage:true});
  await page.reload();await act('continue');assert.equal((await state()).board.storage,4);assert.ok(await page.locator('[role="dialog"]').count());
  await next();assert.equal((await state()).step,3);await act('battery-mode','discharge');await range('batteryRange',4);await act('advance');
  assert.equal((await state()).board.storage,0);await next();await completeQuestion(2);assert.equal((await state()).chapter,3);
  await act('site','wind-coast');await next();await act('site','wind-hill');await next();
  await act('site','wind-coast');await next();await act('lab-wind',1);await completeQuestion(1);assert.equal((await state()).chapter,4);
  for(const id of ['school','homes','market']){
    await act('building',id);
    if(id==='school'){await act('audit-choice',id+':bad');assert.equal((await state()).board.upgrades.length,0);assert.ok(await page.locator('#auditFeedback').textContent());}
    await act('audit-choice',id+':good');
  }
  assert.equal((await state()).board.upgrades.length,3);await completeQuestion(0);assert.equal((await state()).chapter,5);
  await page.screenshot({path:path.join(shots,'03_獨立規劃.png'),fullPage:true});
  await act('begin-dispatch');assert.equal((await state()).finalPhase,'plan');
  async function build(kind,id,survey=false){await act('choose-build',kind);await act('site',id);if(survey)await next();await next();}
  await build('solar','roof-school');await build('solar','roof-clinic');
  const budget=(await state()).board.budget;await build('solar','roof-utility');await act('undo-plan');assert.equal((await state()).board.budget,budget);
  await build('wind','wind-coast',true);await build('battery','battery-pad');
  await act('panel','audit');for(const id of ['school','homes','market']){await act('audit',id);await act('audit-choice',id+':good');}
  await act('panel','dispatch');await act('forecast');await next();await act('begin-dispatch');
  let viewState;
  for(let i=0;i<6;i++){
    const gas=await page.evaluate(()=>{const s=window.EnergyRescue.inspect().board;s.gas=0;s.batteryMode='idle';const p=EnergyEngine.preview(s);return Math.max(0,p.demand-p.renewable-Math.min(s.storage,EnergyEngine.batteryPower(s)));});
    await range('gasRange',gas);await act('battery-mode','auto');await range('batteryRange',6);
    await act('advance');assert.equal((await state()).board.history[i].shortage,0);
    if(i===0){await act('modal-button',1);assert.equal((await state()).pendingReview,true);assert.equal(await page.locator('#readFeedback').textContent(),'請再仔細閱讀');}
    await next();
    if(i===2)viewState=await state();
  }
  assert.equal((await state()).done[5],false);assert.equal((await state()).board.history.length,6);
  await page.screenshot({path:path.join(shots,'04_守住小鎮的光.png'),fullPage:true});
  await page.locator('#reflectionStrategy').selectOption({label:'白天存電，夜晚使用'});
  await page.locator('[data-bind="reflection.text"]').fill('光'.repeat(29)+' ！');await act('modal-button',0);assert.equal(await page.locator('#wordCount').textContent(),'29');await page.locator('[data-bind="reflection.text"]').fill('我發現先存電很有用，白天把太陽能多發的電留下來，就能讓診所在夜晚繼續照顧病人。<script>不能執行</script>');
  const downloadPromise=page.waitForEvent('download');await act('modal-button',0);const download=await downloadPromise;const downloadPath=await download.path();
  const report=fs.readFileSync(downloadPath,'utf8');assert.ok(report.includes('&lt;script&gt;'));assert.ok(!report.includes('<script>不能執行'));
  fs.writeFileSync(path.join(root,'tmp','full-test-fixture.json'),JSON.stringify(await state()));
  await next();await next();
  const quizPlan=[
    ['multi',[1,2]],['match',[2,0,1]],['order',[1,2,0]],
    ['multi',[0,2]],['match',[1,2,0]],['multi',[1,3]],
    ['order',[1,0,2]],['match',[2,0,1]],['multi',[0]],['order',[1,2,0]]
  ];
  for(let qi=0;qi<10;qi++){
    assert.equal(await page.locator('.award,#awardName').count(),0,'certificate locked during quiz');
    assert.ok((await page.locator('#modalTitle').textContent()).includes((qi+1)+' / 10'));
    const [type,values]=quizPlan[qi];
    if(qi===0){await next();assert.ok((await page.locator('#modalTitle').textContent()).includes('1 / 10'),'empty answer blocked');}
    if(type==='multi')for(const v of values)await page.locator('[name="energyChoice"][value="'+v+'"]').check();
    if(type==='match'){
      for(let j=0;j<3;j++){await act('quiz-link','left:'+j);await act('quiz-link','right:'+values[j]);}
      assert.equal(await page.locator('.match-lines path').count(),3);
      if(qi===1)await page.screenshot({path:path.join(shots,'06_點選連線.png'),fullPage:true});
    }
    if(type==='order')for(let j=0;j<3;j++){
      const order=await page.locator('#quizOrder [data-item]').evaluateAll(es=>es.map(e=>+e.dataset.item));
      if(order.indexOf(values[j])>j){
        const from=await page.locator('#quizOrder [data-item="'+values[j]+'"]').boundingBox(),to=await page.locator('#quizOrder [data-item]').nth(j).boundingBox();
        if(qi===6){
          const touch=await context.newCDPSession(page);
          await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true});
          await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:from.x+60,y:from.y+from.height/2}]});
          for(let step=1;step<=12;step++)await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:to.x+60,y:from.y+from.height/2+(to.y+to.height/2-from.y-from.height/2)*step/12}]});
          await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          await touch.send('Emulation.setTouchEmulationEnabled',{enabled:false});await touch.detach();
        }else{
          await page.mouse.move(from.x+60,from.y+from.height/2);await page.mouse.down();await page.mouse.move(to.x+60,to.y+to.height/2,{steps:12});await page.mouse.up();
        }
      }
    }
    await next();await next();
  }
  assert.equal((await state()).reflection.quizScore,9);
  await next();assert.ok(await page.locator('#awardName').isVisible());await page.locator('#awardName').fill('小晴');await next();assert.ok((await page.locator('.award').textContent()).includes('小晴'));assert.ok((await page.locator('.award-honor').textContent()).includes('9 / 10'));assert.ok((await page.locator('.modal-body').textContent()).includes('請截圖繳交'));
  for(const viewport of [{width:1440,height:900},{width:1024,height:768},{width:768,height:1024},{width:390,height:844}]){
    await page.setViewportSize(viewport);await page.waitForTimeout(100);
    const rect=await page.locator('.award').boundingBox();assert.ok(rect.x>=0&&rect.y>=0&&rect.y+rect.height<=viewport.height,'whole certificate fits viewport');
    await page.screenshot({path:path.join(shots,'07_證書_'+viewport.width+'.png'),fullPage:false});
  }
  await page.locator('.award .words').evaluate(el=>el.textContent='能源搭配儲電節能'.repeat(50));
  await page.setViewportSize({width:1024,height:768});await page.waitForTimeout(100);
  const longAward=await page.locator('.award').boundingBox();assert.ok(longAward.y+longAward.height<=768,'400-character reflection still fits');
  await page.screenshot({path:path.join(shots,'08_長心得完整證書.png'),fullPage:false});
  await page.setViewportSize({width:1440,height:1000});await next(1);await act('challenge','cloudy');assert.equal((await state()).board.mode,'cloudy');assert.equal((await state()).board.budget,210);
  for(const viewport of [{width:1024,height:768},{width:768,height:1024},{width:390,height:844}]){
    const ctx=await browser.newContext({viewport,reducedMotion:'reduce',hasTouch:true,isMobile:true});
    await ctx.addInitScript(s=>{localStorage.setItem('energy-town-rescue-v1',JSON.stringify(s));},viewState);
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.clock.install();await p.goto(url);await p.locator('[data-action="continue"]').click();await p.clock.fastForward(4000);
    if(viewport.width===1024){
      const before=await p.evaluate(()=>EnergyRescue.inspect().board);
      const cta=await p.locator('[data-action="advance"]').boundingBox();assert.ok(cta.y+cta.height<=viewport.height,'primary action remains in view');
      await p.locator('[data-action="advance"]').click();await p.locator('[data-action="modal-button"][data-id="0"]').click();
      assert.equal((await p.evaluate(()=>EnergyRescue.inspect().board)).turn,before.turn,'read guard protects shortage confirmation');
      await p.clock.fastForward(3100);await p.locator('[data-action="modal-button"][data-id="0"]').click();
      assert.ok((await p.evaluate(()=>EnergyRescue.inspect().board.history.at(-1).shortage))>0);
      await p.locator('[data-action="modal-button"][data-id="0"]').click();
      assert.deepEqual(await p.evaluate(()=>EnergyRescue.inspect().board),before,'retry restores budget, carbon, storage and history');await p.clock.fastForward(4000);
    }
    assert.ok(await p.locator('#mainContent h2').textContent());assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal viewport overflow');
    await p.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode().catch(()=>{}))));
    const broken=await p.locator('img').evaluateAll(imgs=>imgs.filter(x=>!x.complete||x.naturalWidth===0).map(x=>x.src));assert.deepEqual(broken,[]);
    const fonts=await p.locator('.task-copy,.btn.primary,.choice').evaluateAll(els=>els.filter(x=>x.offsetParent!==null).map(x=>parseFloat(getComputedStyle(x).fontSize)));assert.ok(fonts.every(n=>n>=18));
    await p.screenshot({path:path.join(shots,'05_'+viewport.width+'x'+viewport.height+'.png'),fullPage:true});await ctx.close();
  }
  const randomContext=await browser.newContext({viewport:{width:1024,height:768}});
  const questionState={...viewState,chapter:0,step:3,screen:'play',pendingReview:false,rewardPending:false};
  await randomContext.addInitScript(s=>localStorage.setItem('energy-town-rescue-v1',JSON.stringify(s)),questionState);
  const randomPage=await randomContext.newPage(),orders=new Set();
  for(let visit=0;visit<8;visit++){
    await randomPage.goto(url);await randomPage.locator('[data-action="continue"]').click();
    const options=await randomPage.locator('[data-action="answer"]').evaluateAll(es=>es.map(e=>({id:e.dataset.id,text:e.textContent})));
    assert.equal(options.length,3);assert.equal(new Set(options.map(x=>x.text.length)).size,1);
    assert.equal(options.find(x=>x.id==='0').text,'先保障診所必要設備用電');
    orders.add(options.map(x=>x.id).join(','));
  }
  assert.ok(orders.size>1,'re-entering game changes option order');await randomContext.close();
  assert.deepEqual(errors,[]);await context.close();
  console.log(JSON.stringify({status:'pass',checks:['two-second guard at 0, 1999 and 2000 ms','all six chapters','wrong-answer guidance','required tutorial actions','save and resume during round review','construction undo','six-round winning plan','escaped downloadable report','challenge unlock','1024x768, 768x1024, 390x844','large primary fonts','no broken images or horizontal overflow','no browser errors'],screenshots:shots},null,2));
 }catch(error){console.error('Browser errors:',errors);throw error;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
