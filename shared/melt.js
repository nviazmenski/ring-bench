"use strict";
// Live spot price fetching (strictly free, no API key), melt value, -5%..+5% price grid,
// and custom asking-price implied premium calculator. Shared by both Lite and Pro.
const TROY_OZ_G=31.1034768;
const SPOT_CACHE_KEY="ringbench.spot.v1";
const SPOT_ENDPOINTS={Au:"https://api.gold-api.com/price/XAU",Ag:"https://api.gold-api.com/price/XAG"};
const PREMIUM_STEPS=[-5,-4,-3,-2,-1,0,1,2,3,4,5];

function fineMetal(massG,alloy){
  const f=alloy?.f||{},auFrac=Number(f.Au)||0,agFrac=Number(f.Ag)||0;
  const m=Number.isFinite(massG)&&massG>0?massG:0;
  return {auFrac,agFrac,agw:m*auFrac/TROY_OZ_G,asw:m*agFrac/TROY_OZ_G,isPrecious:auFrac>0||agFrac>0};
}

function coinMelt(massG,alloy,spot){
  const fm=fineMetal(massG,alloy);
  if(!fm.isPrecious)return {...fm,ready:false,melt:null,missing:[]};
  const missing=[];
  const au=Number(spot?.au),ag=Number(spot?.ag);
  if(fm.auFrac>0&&!(Number.isFinite(au)&&au>0))missing.push("gold");
  if(fm.agFrac>0&&!(Number.isFinite(ag)&&ag>0))missing.push("silver");
  if(missing.length)return {...fm,ready:false,melt:null,missing};
  return {...fm,ready:true,melt:fm.agw*(fm.auFrac>0?au:0)+fm.asw*(fm.agFrac>0?ag:0),missing:[]};
}

function priceAtPremium(melt,pct){
  return Number.isFinite(melt)&&melt>0&&Number.isFinite(pct)?melt*(1+pct/100):null;
}

function premiumGrid(melt,steps=PREMIUM_STEPS){
  if(!Number.isFinite(melt)||melt<=0)return [];
  return steps.map(pct=>{const price=priceAtPremium(melt,pct);return {pct,price,diff:price-melt};});
}

function impliedPremium(askPrice,melt){
  if(!Number.isFinite(askPrice)||askPrice<=0||!Number.isFinite(melt)||melt<=0)return null;
  return {pct:(askPrice/melt-1)*100,diff:askPrice-melt};
}

function fmtUsd(n){
  if(!Number.isFinite(n))return "—";
  return (n<0?"-":"")+"$"+Math.abs(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
}

function fmtSignedUsd(n){
  if(!Number.isFinite(n))return "—";
  const rounded=Math.round(n*100)/100;
  return (rounded>0?"+":rounded<0?"-":"")+"$"+Math.abs(rounded).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
}

function fmtPct(n){
  if(!Number.isFinite(n))return "—";
  const rounded=Math.round(n*100)/100||0;
  return (rounded>0?"+":"")+rounded.toFixed(2)+"%";
}

function fmtOz(n){
  return Number.isFinite(n)?n.toFixed(5)+" oz":"—";
}

function loadCachedSpot(storage){
  try{
    const raw=storage?.getItem(SPOT_CACHE_KEY);
    if(!raw)return null;
    const d=JSON.parse(raw);
    const au=Number(d?.au),ag=Number(d?.ag);
    if(!(Number.isFinite(au)&&au>0)&&!(Number.isFinite(ag)&&ag>0))return null;
    return {
      au:Number.isFinite(au)&&au>0?au:null,
      ag:Number.isFinite(ag)&&ag>0?ag:null,
      updatedAt:typeof d.updatedAt==="string"?d.updatedAt:null,
      source:typeof d.source==="string"?d.source:"cached",
      manual:Boolean(d.manual)
    };
  }catch{return null;}
}

function saveCachedSpot(storage,spot){
  try{storage?.setItem(SPOT_CACHE_KEY,JSON.stringify(spot));return true;}
  catch{return false;}
}

async function fetchLiveSpot(fetchImpl){
  const fn=fetchImpl||(typeof fetch==="function"?fetch:null);
  if(!fn)throw Error("Live spot fetch unavailable.");
  const get=async url=>{
    const ctrl=typeof AbortController==="function"?new AbortController():null;
    const timer=ctrl?setTimeout(()=>ctrl.abort(),8000):null;
    try{
      const res=await fn(url,{cache:"no-store",signal:ctrl?.signal});
      if(!res.ok)throw Error("HTTP "+res.status);
      const data=await res.json();
      const price=Number(data?.price);
      if(!Number.isFinite(price)||price<=0)throw Error("Invalid spot payload");
      return {price:Math.round(price*100)/100,updatedAt:typeof data.updatedAt==="string"?data.updatedAt:null};
    }finally{if(timer)clearTimeout(timer);}
  };
  const [xau,xag]=await Promise.all([get(SPOT_ENDPOINTS.Au),get(SPOT_ENDPOINTS.Ag)]);
  return {au:xau.price,ag:xag.price,updatedAt:xau.updatedAt||xag.updatedAt||new Date().toISOString(),source:"gold-api.com",manual:false};
}
