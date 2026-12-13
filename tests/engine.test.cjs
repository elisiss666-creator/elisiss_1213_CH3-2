const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');
const installed = (mode = 'normal', solar = 2) => {
  let s = E.create(mode); s.surveys.push('wind-coast');
  for (const id of ['roof-school', 'roof-clinic', 'roof-utility'].slice(0,solar).concat(['wind-coast','battery-pad'])) {
    const r = E.build(s,id); assert.equal(r.ok,true,r.error); s = r.state;
  }
  for (const id of ['school','homes','market']) s = E.upgrade(s,id).state;
  return s;
};
test('solar follows sunlight; a battery cannot create energy',()=>{
  const s=installed();s.turn=3;s.batteryMode='discharge';s.batteryRate=6;
  const r=E.preview(s);assert.equal(r.solar,0);assert.equal(r.discharge,0);assert.equal(r.storageAfter,0);
  assert.equal(E.preview(s,{sun:.4}).solar,4);
});
test('charging uses only surplus, respects capacity and records losses',()=>{
  const s=installed();s.batteryMode='charge';s.batteryRate=6;
  const r=E.preview(s);assert.equal(r.charge,6);assert.equal(r.storedGain,4);assert.equal(r.losses,2);
  assert.equal(r.shortage,0);assert.equal(r.generated+r.discharge,r.available+r.charge);
  s.storage=11;const near=E.preview(s);assert.equal(near.storageAfter,12);assert.equal(near.storedGain,1);
  s.turn=3;assert.equal(E.preview(s).charge,0);
});
test('discharging is limited by stored energy and power',()=>{
  const s=installed();s.storage=12;s.batteryMode='discharge';s.batteryRate=99;
  const r=E.preview(s);assert.equal(r.discharge,6);assert.equal(r.storageAfter,6);
  s.storage=2;assert.equal(E.preview(s).discharge,2);
});
test('important services get priority and budget never goes negative',()=>{
  const s=E.create();s.budget=3;s.gas=12;
  const r=E.preview(s);assert.equal(r.gas,1);assert.equal(r.budgetAfter,1);assert.equal(r.served.clinic,1);
  assert.equal(r.served.homes,0);assert.equal(r.served.market,0);
  assert.equal(r.gasLimited,true);assert.equal(s.budget,3,'preview must not mutate the state');
});
test('building needs a survey, checks funds, and ecology cannot be bought away with carbon',()=>{
  let s=E.create();assert.equal(E.build(s,'wind-hill').ok,false);
  s.surveys.push('wind-hill');s=E.build(s,'wind-hill').state;
  assert.equal(E.ecology(s),4);s=E.mitigate(s).state;assert.equal(E.ecology(s),1);
  s.carbon=0;assert.equal(E.ecology(s),1);
  s.budget=0;assert.equal(E.build(s,'roof-school').ok,false);
});
test('efficiency lowers demand without turning off the clinic',()=>{
  const s=E.create(),before=E.preview(s);
  let n=s;for(const id of ['school','homes','market'])n=E.upgrade(n,id).state;
  const after=E.preview(n);assert.equal(before.demand-after.demand,5);
  assert.equal(after.loads.clinic,before.loads.clinic);assert.equal(E.upgrade(n,'clinic').ok,false);
});
for(const mode of ['normal','cloudy','calm','festival']){
  test(mode+' has a complete feasible strategy within budget, carbon and ecology goals',()=>{
    let s=installed(mode,mode==='festival'?3:2);
    const route=[];
    for(let t=0;t<s.turns.length;t++){
      s.gas=0;s.batteryMode='idle';const p=E.preview(s);
      s.gas=Math.max(0,p.demand-p.renewable-Math.min(s.storage,E.batteryPower(s)));
      s.batteryMode='auto';s.batteryRate=E.batteryPower(s);
      const result=E.advance(s);assert.equal(result.ok,true);
      const r=result.result;assert.equal(r.shortage,0,JSON.stringify({mode,t,r}));
      assert.ok(r.storageAfter>=0&&r.storageAfter<=E.capacity(s));assert.ok(r.budgetAfter>=0);
      assert.equal(r.available,Object.values(r.served).reduce((a,b)=>a+b,0)+r.spill);
      route.push({time:r.time,gas:r.gas,charge:r.charge,discharge:r.discharge});s=result.state;
    }
    assert.equal(E.summary(s).success,true,JSON.stringify(E.summary(s)));
  });
}
test('replaying a turn is deterministic and scenario setup is isolated',()=>{
  const s=installed();s.gas=4;s.batteryMode='auto';
  const before=E.clone(s);assert.deepEqual(E.advance(s),E.advance(before));assert.deepEqual(s,before);
  const a=E.create('cloudy'),b=E.create('normal');a.turns[0].loads.clinic=99;assert.equal(b.turns[0].loads.clinic,3);
});
