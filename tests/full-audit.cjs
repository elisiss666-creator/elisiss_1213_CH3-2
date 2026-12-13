const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const {chromium}=require('C:/Users/elisi/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..'),base=JSON.parse(fs.readFileSync(path.join(root,'tmp/full-test-fixture.json'),'utf8'));
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'content.js'),'utf8'),sandbox);const C=sandbox.window.EnergyContent;
const appSource=fs.readFileSync(path.join(root,'app.js'),'utf8'),start=appSource.indexOf('const qs=['),end=appSource.indexOf('\n    ];',start);
const questions=vm.runInNewContext(appSource.slice(start,end+7).replace('const qs=',''));
const url=process.env.AUDIT_URL||pathToFileURL(path.join(root,process.env.GAME_FILE||'index.html')).href;
const report={url,lessons:[],audits:[],quiz:[],certificates:[],errors:[]};
const clone=x=>JSON.parse(JSON.stringify(x));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  const page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));
  await page.addInitScript(()=>{if(window.name.startsWith('audit:'))localStorage.setItem('energy-town-rescue-v1',window.name.slice(6));});
  await page.clock.install();await page.clock.resume();
  const act=async(action,id)=>page.locator('[data-action="'+action+'"]'+(id===undefined?'':'[data-id="'+id+'"]')).click();
  const next=async()=>{await page.clock.fastForward(2200);await page.locator('[data-action="modal-button"]').last().click();};
  const inspect=()=>page.evaluate(()=>EnergyRescue.inspect());
  async function load(state,seed){
    await page.goto(url);
    await page.evaluate(({state,seed})=>{window.name='audit:'+JSON.stringify(state);sessionStorage.setItem('auditSeed',String(seed));},{state,seed});
    await page.addInitScript(()=>{
      let seed=Number(sessionStorage.getItem('auditSeed'))||1;
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    });
    await page.reload();await act('continue');
  }
  for(let chapter=0;chapter<5;chapter++){
    const step=C.guide[chapter].findIndex(x=>x.mode==='question'),id=C.guide[chapter][step].question,q=C.questions[id],orders=new Set();
    for(let seed=1;seed<=12;seed++){
      const s=clone(base);Object.assign(s,{chapter,step,screen:'play',pendingReview:false,rewardPending:false,done:Array(6).fill(false)});
      await load(s,seed*8191);
      const opts=await page.locator('[data-action="answer"]').evaluateAll(es=>es.map(e=>({id:e.dataset.id,text:e.textContent,cls:e.className})));
      assert.equal(opts.length,q.choices.length);assert.equal(new Set(opts.map(o=>o.text.length)).size,1);
      assert.equal(new Set(opts.map(o=>o.cls)).size,1);
      orders.add(opts.map(o=>o.id).join(','));
      const chosen=(seed-1)%3;await act('answer',chosen);
      assert.equal((await inspect()).answers.at(-1).correct,chosen===q.correct,JSON.stringify({chapter,seed,chosen,last:(await inspect()).answers.at(-1),modal:await page.locator('#modalTitle').allTextContents()}));
    }
    assert.ok(orders.size>1,id+' must shuffle');report.lessons.push({id,entries:12,orders:orders.size,allChoicesScored:true});
  }
  for(const id of ['school','homes','market']){
    const orders=new Set(),q=C.audits[id];assert.equal(q.good.length,q.bad.length);
    for(let seed=1;seed<=12;seed++){
      const s=clone(base);Object.assign(s,{chapter:4,step:['school','homes','market'].indexOf(id),screen:'play',pendingReview:false,rewardPending:false});s.board.upgrades=[];s.board.budget=110;
      await load(s,seed*8191);await act('building',id);
      orders.add((await page.locator('[data-action="audit-choice"]').evaluateAll(es=>es.map(e=>e.dataset.id))).join(','));
      const chosen=seed%2?'good':'bad';await act('audit-choice',id+':'+chosen);
      const after=await inspect();assert.equal(after.answers.at(-1).correct,chosen==='good');assert.equal(after.board.upgrades.includes(id),chosen==='good');
    }
    assert.equal(orders.size,2);report.audits.push({id,entries:12,bothOrders:true,bothChoicesScored:true});
  }
  const quizOrders=questions.map(()=>new Set());
  for(let run=0;run<12;run++){
    const s=clone(base);s.pendingReview=false;s.rewardPending=false;s.reflection.text='我發現白天先把多出的電存好再配合節電與備援就能讓小鎮在夜晚也有足夠的電力';
    await load(s,(run+1)*8191);await next();let expected=0;
    for(let i=0;i<questions.length;i++){
      const q=questions[i];assert.equal(await page.locator('.award,#awardName').count(),0);
      assert.ok((await page.locator('#modalTitle').textContent()).includes((i+1)+' / 10'));
      assert.ok(!(await page.locator('.modal-body').textContent()).includes(q.why));
      const selector=q.type==='multi'?'[name="energyChoice"]':q.type==='match'?'.match-card':'#quizOrder [data-item]';
      quizOrders[i].add(await page.locator(selector).evaluateAll(es=>es.map(e=>e.dataset.id||e.dataset.item||e.value).join(',')));
      let answer=Array.from(q.answer);
      const wrong=run===1||(run>=2&&i%3===run%3);
      if(wrong){if(q.type==='multi')answer=run%2?[0,1,2,3]:[q.answer[0]];else [answer[0],answer[1]]=[answer[1],answer[0]];}
      else expected++;
      if(q.type==='multi'){
        const styles=await page.locator('.quiz-row').evaluateAll(es=>es.map(e=>{const s=getComputedStyle(e);return [s.backgroundColor,s.borderColor,s.fontWeight].join('/');}));
        assert.equal(new Set(styles).size,1);
        for(const n of answer)await page.locator('[name="energyChoice"][value="'+n+'"]').check();
      }else if(q.type==='match'){
        if(i===1){await next();assert.ok((await page.locator('#modalTitle').textContent()).includes('2 / 10'),'incomplete matching blocked');}
        for(let n=0;n<3;n++){await act('quiz-link','left:'+n);await act('quiz-link','right:'+answer[n]);}
        assert.equal(await page.locator('.match-lines path').count(),3);
      }else{
        for(let n=0;n<3;n++){
          let order=await page.locator('#quizOrder [data-item]').evaluateAll(es=>es.map(e=>+e.dataset.item));
          while(order.indexOf(answer[n])>n){await act('quiz-move',answer[n]+':-1');order=await page.locator('#quizOrder [data-item]').evaluateAll(es=>es.map(e=>+e.dataset.item));}
        }
      }
      await next();
      assert.equal(await page.locator('#modalTitle').textContent(),'第 '+(i+1)+' 題已送出');
      assert.equal(await page.locator('.modal-body').textContent(),'答案已記錄，繼續完成能源挑戰。');
      const last=(await inspect()).reflection.quizAnswers.at(-1);assert.equal(last.correct,!wrong,'question '+i+' run '+run);
      await next();
    }
    assert.equal((await inspect()).reflection.quizScore,expected);report.quiz.push({run,score:expected,allTenScored:true,noAnswerHints:true});
    await next();await page.locator('#awardName').fill(run===0?'小晴':'測試學生');await next();
    assert.ok((await page.locator('.award-honor').textContent()).includes(expected+' / 10'));
    if(run===0){
      for(const text of ['我發現不同能源需要互相搭配才能讓小鎮整晚穩定供電也要考慮預算和環境','能源搭配儲電節能'.repeat(50)]){
        await page.locator('.award .words').evaluate((e,t)=>e.textContent=t,text);
        for(const viewport of [{width:1366,height:768},{width:1440,height:900},{width:1024,height:768},{width:768,height:1024},{width:1180,height:820},{width:820,height:1180}]){
          await page.setViewportSize(viewport);await page.waitForTimeout(50);
          for(const sel of ['.award','.award .words','.award-honor','.certificate-tip','.certificate-modal .modal-footer']){
            const b=await page.locator(sel).boundingBox();assert.ok(b&&b.x>=0&&b.y>=0&&b.x+b.width<=viewport.width+1&&b.y+b.height<=viewport.height+1,sel+' must fully fit');
          }
          assert.ok(await page.locator('.certificate-modal').evaluate(e=>e.scrollHeight<=e.clientHeight+1),'certificate modal does not clip');
          report.certificates.push({viewport,characters:text.length,fullyVisible:true});
          await page.screenshot({path:path.join(root,'驗證截圖','QA_證書_'+viewport.width+'x'+viewport.height+'_'+text.length+'.png'),fullPage:false});
        }
      }
      await page.setViewportSize({width:1440,height:900});
    }
  }
  assert.ok(quizOrders.every(o=>o.size>1));report.quizOrders=quizOrders.map((o,i)=>({question:i+1,distinctOrders:o.size}));
  assert.deepEqual(report.errors,[]);report.status='pass';
  fs.writeFileSync(path.join(root,'tmp/full-audit-result.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));await context.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
