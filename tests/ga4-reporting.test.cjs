const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync('apps-script/ga4-reporting/Code.gs','utf8');
const widths = {'Briefing':8,'Daily':13,'Traffic':7,'Pages':5,'Events':5,
  'Painting clicks':4,'Comparisons':5,'Run log':4,'Notes':2};
const cells = {};
let triggers = [];
let apiCalls = 0;
let failApi = false;
let includeQuiz = false;
const now = new Date();
const iso = now.toISOString().slice(0,10);
const yesterday = new Date(Date.parse(iso+'T12:00:00Z')-86400000).toISOString().slice(0,10);
const key = yesterday.replaceAll('-','');
function sheet(name) {
  return {getLastColumn:()=>widths[name]+1,getLastRow:()=>5+(cells[name]?.length||0),
    getMaxRows:()=>1000,insertRowsAfter(){},insertRowAfter(){},appendRow(){},
    getRange(...args){return {getValues:()=>cells[name]||[],
      clearContent(){cells[name]=[];return this;},
      setValues(rows){if(typeof args[0]==='number'&&args[0]>=6)cells[name]=rows;return this;},
      setFontFamily(){return this;},setFontSize(){return this;},setNumberFormat(){return this;},setWrap(){return this;}};}};
}
const book = {getSheetByName:sheet,setSpreadsheetTimeZone(){},getUrl:()=> 'https://example.test/report'};
const ctx={Date,console,LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  SpreadsheetApp:{openById:()=>book,flush(){}},
  Utilities:{formatDate:(d,tz,format)=>format==='yyyy-MM-dd'?d.toISOString().slice(0,10):d.toISOString()},
  ScriptApp:{getProjectTriggers:()=>triggers,newTrigger:handler=>{
    const b={timeBased:()=>b,everyDays:n=>{assert.equal(n,1);return b;},
      atHour:h=>{assert.equal(h,7);return b;},nearMinute:m=>{assert.equal(m,0);return b;},
      inTimezone:tz=>{assert.equal(tz,'Asia/Jakarta');return b;},
      create:()=>triggers.push({getHandlerFunction:()=>handler})};return b;}},
  AnalyticsData:{Properties:{getMetadata:()=>({dimensions:[{apiName:'customEvent:painting_name'}]}),
    runReport:req=>{
      apiCalls++;
      if(failApi)throw new Error('Synthetic API failure');
      assert.ok(req.dateRanges.length<=4);
      assert.ok(JSON.stringify(req.dimensionFilter).includes('creativeintelligence.world'));
      const dims=req.dimensions.map(d=>d.name);
      let records=[];
      if(!dims.length) {
        records=req.dateRanges.map((r,i)=>({dimensionValues:req.dateRanges.length>1?[{value:r.name}]:[],
          metricValues:req.metrics.map((m,j)=>({value:String((i+1)*7+j)}))}));
      } else {
        const values=dims.map(d=>({date:key,pagePath:'/art-of-seeing.html',eventName:'stripe_purchase_click',
          sessionSource:'www.pinterest.com',sessionMedium:'referral','customEvent:painting_name':'The Encounter'}[d]));
        records=[{dimensionValues:values.map(value=>({value})),metricValues:req.metrics.map(()=>({value:'2'}))}];
        if(includeQuiz&&dims.includes('pagePath'))records.push({dimensionValues:values.map((v,i)=>({value:
          dims[i]==='pagePath'?'/self-coaching-quiz.html':dims[i]==='eventName'?'quiz_complete':v})),
          metricValues:req.metrics.map(()=>({value:'1'}))});
      }
      return {rowCount:records.length,rows:records,metadata:{timeZone:'Asia/Jakarta'}};
    }}}};
vm.createContext(ctx);vm.runInContext(source,ctx);
assert.equal(ctx.ciDay_('2026-03-01',-1),'2026-02-28');
assert.equal(ctx.ciDay_('2024-03-01',-1),'2024-02-29');
assert.equal(ctx.ciDay_('2026-01-01',-1),'2025-12-31');
for(const [alias,expected] of [['l.instagram.com','Instagram'],['pin.it','Pinterest'],['youtu.be','YouTube'],
  ['lnkd.in','LinkedIn'],['(direct)','Other']])assert.equal(ctx.ciPlatform_(alias),expected);
ctx.setupDailyReporting();
assert.equal(triggers.length,1);
assert.equal(cells.Daily.length,60);
assert.equal(cells.Daily.at(-1)[0].toISOString().slice(0,10),yesterday);
assert.equal(cells.Briefing.find(r=>r[0]==='Quiz visitors')[1],'Not tracked');
assert.equal(cells.Briefing.find(r=>r[0]==='Quiz completions')[1],'Not tracked');
assert.ok(cells.Briefing.find(r=>r[0]==='Visitors')[1].startsWith('=Comparisons!F'));
assert.ok(cells.Briefing.find(r=>r[0]==='Visitors')[4].includes('IFERROR'));
assert.equal(cells['Painting clicks'][0][2],'The Encounter');
ctx.setupDailyReporting();
assert.equal(triggers.length,1,'Setup must not install duplicate daily triggers');
assert.equal(cells.Daily.length,60,'Refresh must not duplicate date rows');
const old = [new Date('2020-01-01T12:00:00Z'),...Array(12).fill(1)];
cells.Daily.unshift(old);
ctx.refreshAnalyticsReport();
assert.equal(cells.Daily.length,61,'Refresh must preserve older history');
assert.equal(cells.Daily[0][0].getUTCFullYear(),2020);
includeQuiz=true;ctx.refreshAnalyticsReport();
assert.notEqual(cells.Briefing.find(r=>r[0]==='Quiz visitors')[1],'Not tracked');
assert.notEqual(cells.Briefing.find(r=>r[0]==='Quiz completions')[1],'Not tracked');
const lastGood=cells.Briefing;
failApi=true;
assert.throws(()=>ctx.refreshAnalyticsReport(),/Synthetic API failure/);
assert.equal(cells.Briefing,lastGood,'API failures must retain the last good briefing');
assert.equal(cells['Run log'][0][1],'Failed','Newest run status must appear first');
assert.ok(apiCalls>0);
console.log('Passed GA4 date windows, period requests, missing tracking, source aliases, history retention, idempotent scheduling and failure-preservation tests.');
