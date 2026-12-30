const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),assert=require("node:assert/strict"),{test}=require("node:test");

function loadMelt(){
  const ctx=vm.createContext({console,setTimeout,clearTimeout,AbortController});
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../shared/coins.js"),"utf8"),ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../shared/melt.js"),"utf8"),ctx);
  return ctx;
}

test("AGW, melt value, and -3%..+5% premium match spreadsheet math",()=>{
  const ctx=loadMelt();
  // US $2.50 Quarter Eagle: 4.1795 g (or 4.180 g in sheet), .900 Au, gold spot $3,581.00
  const m=vm.runInContext("coinMelt(4.180, ALLOYS.au900cu, {au: 3581, ag: 40})",ctx);
  assert.equal(m.ready,true);
  assert.ok(Math.abs(m.agw-0.12095)<1e-5);
  assert.ok(Math.abs(m.melt-433.13)<0.02);
  assert.ok(Math.abs(vm.runInContext("priceAtPremium(433.126, 5)",ctx)-454.78)<0.02);
  assert.ok(Math.abs(vm.runInContext("priceAtPremium(433.126, -3)",ctx)-420.13)<0.02);
});

test("impliedPremium calculates positive, zero, and negative premiums accurately",()=>{
  const ctx=loadMelt();
  const pos=vm.runInContext("impliedPremium(454.78, 433.126)",ctx);
  assert.ok(Math.abs(pos.pct-5)<0.01);
  assert.ok(Math.abs(pos.diff-21.654)<0.01);
  const neg=vm.runInContext("impliedPremium(420.13, 433.126)",ctx);
  assert.ok(Math.abs(neg.pct-(-3))<0.01);
  assert.equal(vm.runInContext("impliedPremium(0, 433.126)",ctx),null);
  assert.equal(vm.runInContext("impliedPremium(-50, 433.126)",ctx),null);
});

test("base-metal alloys report non-precious and missing spot is detected",()=>{
  const ctx=loadMelt();
  const base=vm.runInContext("coinMelt(11.34, ALLOYS.usclad, {au: 3581, ag: 40})",ctx);
  assert.equal(base.isPrecious,false);
  assert.equal(base.ready,false);
  const missing=vm.runInContext("coinMelt(26.7296, ALLOYS.ag900, {au: 3581, ag: 0})",ctx);
  assert.equal(missing.isPrecious,true);
  assert.equal(missing.ready,false);
  assert.deepEqual(Array.from(missing.missing),["silver"]);
});

test("fetchLiveSpot parses gold-api.com payloads and rejects bad responses",async()=>{
  const ctx=loadMelt();
  ctx.mockFetch=async url=>({
    ok:true,
    json:async()=>url.endsWith("/XAU")
      ?{price:3638.100098,updatedAt:"2026-12-27T16:35:46Z"}
      :{price:42.75,updatedAt:"2026-12-27T16:35:45Z"}
  });
  const live=await vm.runInContext("fetchLiveSpot(mockFetch)",ctx);
  assert.equal(live.au,3638.1);
  assert.equal(live.ag,42.75);
  assert.equal(live.source,"gold-api.com");
  assert.equal(live.manual,false);

  ctx.badFetch=async()=>({ok:false,status:503});
  await assert.rejects(()=>vm.runInContext("fetchLiveSpot(badFetch)",ctx),/HTTP 503/);
});

test("premiumGrid spans -5%..+5% in 1% steps with exact 0% midpoint",()=>{
  const ctx=loadMelt();
  const rows=vm.runInContext("premiumGrid(433.126)",ctx);
  assert.equal(rows.length,11);
  assert.deepEqual(Array.from(rows,r=>r.pct),[-5,-4,-3,-2,-1,0,1,2,3,4,5]);
  assert.equal(rows[5].pct,0);
  assert.equal(rows[5].price,433.126);
  assert.equal(rows[5].diff,0);
  assert.ok(Math.abs(rows[0].price-433.126*0.95)<1e-6);
  assert.ok(Math.abs(rows[10].price-433.126*1.05)<1e-6);
  assert.deepEqual(Array.from(vm.runInContext("premiumGrid(0)",ctx)),[]);
  assert.deepEqual(Array.from(vm.runInContext("premiumGrid(-10)",ctx)),[]);
  assert.deepEqual(Array.from(vm.runInContext("premiumGrid(NaN)",ctx)),[]);
});

test("fmtPct normalizes near-zero negative values without -0.00%",()=>{
  const ctx=loadMelt();
  assert.equal(vm.runInContext("fmtPct(-0.001)",ctx),"0.00%");
  assert.equal(vm.runInContext("fmtPct(-0.004)",ctx),"0.00%");
  assert.equal(vm.runInContext("fmtPct(0)",ctx),"0.00%");
  assert.equal(vm.runInContext("fmtPct(0.01)",ctx),"+0.01%");
  assert.equal(vm.runInContext("fmtPct(-0.01)",ctx),"-0.01%");
});

test("both Lite and Pro include Melt & premium UI wired to live spot, price grid, and ask price",()=>{
  for(const edition of ["lite","pro"]){
    const html=fs.readFileSync(path.join(__dirname,"../"+edition+"/index.html"),"utf8");
    for(const id of ["meltCard","spotStatus","refreshSpot","spotAu","spotAg","meltValue","meltFine","meltControls","premiumGrid","askPrice","askPremium"]){
      assert.ok(html.includes('id="'+id+'"'),edition+" missing #"+id);
    }
    assert.ok(!html.includes('id="premiumSlider"'),edition+" must not retain #premiumSlider");
    assert.ok(html.includes("−5% to +5%"),edition+" should label -5% to +5% price grid");
  }
});
