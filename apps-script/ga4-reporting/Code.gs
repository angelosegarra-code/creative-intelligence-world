/** Free, private reporting. No web deployment and no changes to site or quiz code. */
const CI_REPORT = {
  propertyId: '564253001',
  spreadsheetId: '1ZhyrUXErABl24zeH7o4J5e49TEcj9q4Nkgzpl33d66g',
  timezone: 'Asia/Jakarta',
  completionEvents: ['self_coaching_quiz_complete', 'self_coaching_quiz_completed',
    'self_coaching_complete', 'quiz_complete', 'quiz_completed', 'quiz_completion'],
  stripeEvent: 'stripe_purchase_click',
  faaEvent: 'fine_art_america_purchase_click'
};

function setupDailyReporting() {
  // Fetch and verify the first report before installing the schedule.
  refreshAnalyticsReport();
  const existing = ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'refreshAnalyticsReport');
  if (!existing.length) {
    ScriptApp.newTrigger('refreshAnalyticsReport').timeBased().everyDays(1)
      .atHour(7).nearMinute(0).inTimezone(CI_REPORT.timezone).create();
  }
  const book = SpreadsheetApp.openById(CI_REPORT.spreadsheetId);
  book.getSheetByName('Notes').appendRow(['', 'Schedule',
    'Daily around 07:00 Asia/Jakarta (approximately 06:45–07:15).']);
  console.log('REPORT READY: ' + book.getUrl());
  console.log('Daily reporting trigger count: ' + ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'refreshAnalyticsReport').length);
}

function refreshAnalyticsReport() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) throw new Error('Another reporting refresh is running.');
  const book = SpreadsheetApp.openById(CI_REPORT.spreadsheetId);
  const runTime = Utilities.formatDate(new Date(), CI_REPORT.timezone, 'yyyy-MM-dd HH:mm:ss');
  const warnings = [];
  try {
    const property = 'properties/' + CI_REPORT.propertyId;
    const metadata = AnalyticsData.Properties.getMetadata(property + '/metadata');
    const bootstrap = ciReport_(['date'], ['totalUsers', 'sessions', 'screenPageViews'],
      [{startDate: '60daysAgo', endDate: 'yesterday'}], null, warnings);
    const propertyTimezone = bootstrap.metadata && bootstrap.metadata.timeZone;
    if (!propertyTimezone) throw new Error('GA4 did not return the property reporting timezone.');
    const today = Utilities.formatDate(new Date(), propertyTimezone, 'yyyy-MM-dd');
    const end = ciDay_(today, -1);
    const start = ciDay_(today, -60);
    const range = [{startDate: start, endDate: end}];
    const periods = [
      ['Yesterday', ciDay_(today, -1), end],
      ['Last 7 days', ciDay_(today, -7), end],
      ['Prior 7 days', ciDay_(today, -14), ciDay_(today, -8)],
      ['Last 30 days', ciDay_(today, -30), end],
      ['Prior 30 days', start, ciDay_(today, -31)]
    ];
    const dateRanges = periods.map((p,i) => ({name: 'period' + i, startDate: p[1], endDate: p[2]}));
    // GA4 permits at most four date ranges per request. Keep yesterday separate.
    const mainPeriods = dateRanges.slice(1);
    const base = ciRows_(bootstrap);
    const pages = ciRows_(ciReport_(['date','pagePath'], ['totalUsers','sessions','screenPageViews'], range, null, warnings));
    const traffic = ciRows_(ciReport_(['date','sessionSource','sessionMedium'],
      ['totalUsers','sessions','screenPageViews'], range, null, warnings));
    const events = ciRows_(ciReport_(['date','eventName','pagePath'], ['eventCount','totalUsers'], range, null, warnings));
    const quizFilter = ciExact_('pagePath', '/self-coaching-quiz.html');
    const quizViewsObserved = pages.some(r => r[1] === '/self-coaching-quiz.html');
    const galleryFilter = ciExact_('pagePath', '/art-of-seeing.html');
    const observedCompletions = events.filter(r => r[2] === '/self-coaching-quiz.html' &&
      CI_REPORT.completionEvents.includes(r[1])).map(r => r[1]);
    const completionNames = [...new Set(observedCompletions)];
    const completionFilter = completionNames.length ? ciAnd_(quizFilter,
      {filter: {fieldName:'eventName',inListFilter:{values:completionNames}}}) : null;
    const comparisonRows = [];
    const addComparison = (labels, metrics, filter) => {
      const result = ciRows_(ciReport_([], metrics, mainPeriods, filter, warnings));
      const yesterday = ciRows_(ciReport_([], metrics, [dateRanges[0]], filter, warnings));
      labels.forEach((label,j) => {
        periods.forEach((p,i) => {
          const row = i === 0 ? yesterday[0] : result.find(r => r[0] === 'period' + i);
          const value = row ? Number(row[i === 0 ? j : j + 1]) : 0;
          comparisonRows.push([label,p[0],ciDate_(p[1]),ciDate_(p[2]),value]);
        });
      });
    };
    addComparison(['Visitors','Sessions','Page views'], ['totalUsers','sessions','screenPageViews'], null);
    addComparison(['Gallery visitors','Gallery sessions','Gallery page views'],
      ['totalUsers','sessions','screenPageViews'],galleryFilter);
    if (quizViewsObserved) addComparison(['Quiz visitors','Quiz sessions','Quiz page views'],
      ['totalUsers','sessions','screenPageViews'],quizFilter);
    addComparison(['Stripe purchase-link clicks'],['eventCount'],ciExact_('eventName',CI_REPORT.stripeEvent));
    addComparison(['Fine Art America purchase-link clicks'],['eventCount'],ciExact_('eventName',CI_REPORT.faaEvent));
    if (completionFilter) addComparison(['Quiz completions'],['eventCount'],completionFilter);
    // Query each platform independently, rather than summing non-additive user counts.
    for (const [platform,pattern] of [['Pinterest','.*(pinterest|pin\\.it).*'],
      ['Instagram','.*instagram.*'],['YouTube','.*(youtube|youtu\\.be).*'],['LinkedIn','.*(linkedin|lnkd\\.in).*']]) {
      addComparison([platform + ' visitors',platform + ' sessions',platform + ' page views'],
        ['totalUsers','sessions','screenPageViews'],
        {filter:{fieldName:'sessionSource',stringFilter:{matchType:'FULL_REGEXP',value:pattern,caseSensitive:false}}});
    }
    const paintingDimension = (metadata.dimensions || []).find(d => d.apiName === 'customEvent:painting_name');
    let paintingRows = [];
    if (paintingDimension) {
      paintingRows = ciRows_(ciReport_(['date','eventName',paintingDimension.apiName],['eventCount'],range,
        {filter:{fieldName:'eventName',inListFilter:{values:[CI_REPORT.stripeEvent,CI_REPORT.faaEvent]}}},warnings));
    } else warnings.push('Painting breakdown unavailable: painting_name is not registered as an event-scoped GA4 custom dimension. Existing historical parameters cannot be recovered through this API.');
    if (!quizViewsObserved) warnings.push('Quiz visits unavailable: no quiz page views observed. The website audit found no GA4 tag on self-coaching-quiz.html. This is not evidence of zero visits.');
    if (!completionNames.length) warnings.push('Quiz completions unavailable: no recognized completion event observed on the quiz page. Visits and email requests are not completions.');
    const pageByDay = {};
    pages.forEach(r => { pageByDay[r[0] + '|' + r[1]] = r.slice(2).map(Number); });
    const baseByDay = {};
    base.forEach(r => {baseByDay[ciIso_(r[0])] = r.slice(1).map(Number);});
    const daily = [];
    for (let day=start; day<=end; day=ciDay_(day,1)) {
      const key = day.replace(/-/g,'');
      const e = events.filter(r => r[0] === key);
      const count = names => e.filter(r => names.includes(r[1])).reduce((s,r) => s+Number(r[3]),0);
      const complete = completionNames.length ? e.filter(r => r[2] === '/self-coaching-quiz.html' &&
        completionNames.includes(r[1])).reduce((s,r) => s+Number(r[3]),0) : 'Not tracked';
      daily.push([ciDate_(day), ...(baseByDay[day] || [0,0,0]),
        ...(pageByDay[key+'|/art-of-seeing.html'] || [0,0,0]),
        ...(quizViewsObserved ? (pageByDay[key+'|/self-coaching-quiz.html'] || [0,0,0]) : ['Not tracked','Not tracked','Not tracked']), complete,
        count([CI_REPORT.stripeEvent]),count([CI_REPORT.faaEvent])]);
    }
    // All API requests above must succeed before replacing the report data.
    ciWrite_(book,'Daily',daily,start,true);
    ciWrite_(book,'Traffic',traffic.map(r => [ciDate_(ciIso_(r[0])),...r.slice(1,3),...r.slice(3).map(Number),ciPlatform_(r[1])]),start,true);
    ciWrite_(book,'Pages',pages.map(r => [ciDate_(ciIso_(r[0])),r[1],...r.slice(2).map(Number)]),start,true);
    ciWrite_(book,'Events',events.map(r => [ciDate_(ciIso_(r[0])),r[1],r[2],Number(r[3]),Number(r[4])]),start,true);
    ciWrite_(book,'Painting clicks',paintingRows.map(r => [ciDate_(ciIso_(r[0])),r[1],r[2],Number(r[3])]),start,true);
    ciWrite_(book,'Comparisons',comparisonRows,null,false);
    book.getSheetByName('Comparisons').getRange(6,4,Math.max(comparisonRows.length,1),2).setNumberFormat('yyyy-mm-dd');
    const briefing = book.getSheetByName('Briefing');
    const labels = ['Visitors','Sessions','Page views','Gallery visitors','Gallery sessions','Gallery page views',
      'Quiz visitors','Quiz sessions','Quiz page views','Quiz completions','Stripe purchase-link clicks',
      'Fine Art America purchase-link clicks', ...['Pinterest','Instagram','YouTube','LinkedIn'].flatMap(p =>
        [p+' visitors',p+' sessions',p+' page views'])];
    ciWrite_(book,'Briefing',labels.map((label,i) => {
      const sheetRow = i+6;
      const c = n => comparisonRows.find(r => r[0]===label && r[1]===periods[n][0]);
      const reference = n => {
        const item=c(n);
        return item ? '=Comparisons!F'+(comparisonRows.indexOf(item)+6) : 'Not tracked';
      };
      return [label,reference(0),reference(1),reference(2),
        !c(1)?'n.a.':`=IFERROR((D${sheetRow}-E${sheetRow})/E${sheetRow},"n.a.")`,
        reference(3),reference(4),!c(3)?'n.a.':
        `=IFERROR((G${sheetRow}-H${sheetRow})/H${sheetRow},"n.a.")`];
    }),null,false);
    briefing.getRange(6,6,labels.length,1).setNumberFormat('0.0%');
    briefing.getRange(6,9,labels.length,1).setNumberFormat('0.0%');
    briefing.getRange('B32:C35').setValues([
      ['Last successful refresh (Jakarta)',runTime],['Data through (property date)',end],
      ['Property reporting timezone',propertyTimezone],['Latest dates','GA4 data may be revised for 24–48 hours or longer.']]);
    const notes = [
      ['GA4 property',CI_REPORT.propertyId],['Measurement ID','G-2J1TQTP4RN'],
      ['Website','https://creativeintelligence.world'],['Data source','Google Analytics Data API v1 via Apps Script AnalyticsData service'],
      ['Property timezone',propertyTimezone],['Refresh timezone',CI_REPORT.timezone],
      ['Scheduled refresh','Around 07:00 daily, approximately 06:45–07:15 Jakarta time'],
      ['Rolling refresh','Re-fetch last 60 complete property days daily; preserve older extracted rows.'],
      ['History','Last 30 days plus preceding 30 days for a true 30-day comparison. Empty earlier periods can predate tracking.'],
      ['Visitors','GA4 totalUsers. Period visitors are queried as distinct users, never summed from daily users.'],
      ['Sessions','GA4 sessions. Source/medium is session attribution, not first-user attribution.'],
      ['Page views','GA4 screenPageViews, filtered to creativeintelligence.world and www.creativeintelligence.world.'],
      ['Gallery visits','Exact page path /art-of-seeing.html; visitors, sessions and views are separate.'],
      ['Quiz visits',quizViewsObserved ? 'Exact page path /self-coaching-quiz.html; visits do not prove completion.' : 'Not tracked: no page views observed, and the website audit found no GA4 tag on this quiz page.'],
      ['Quiz completion events',completionNames.join(', ') || 'Not tracked / not observed. Existing quiz code has no completion event.'],
      ['Stripe event',CI_REPORT.stripeEvent],['Fine Art America event',CI_REPORT.faaEvent],
      ['Painting breakdown',paintingDimension ? paintingDimension.apiName : 'Unavailable: painting_name custom dimension not registered.'],
      ['Click interpretation','Purchase-link clicks show intent. They are not completed sales, payments or revenue.'],
      ['Social platforms','Session source aliases normalized for Pinterest, Instagram, YouTube and LinkedIn. Raw source and medium retained.'],
      ['Attribution limits','Apps, missing UTM tags, privacy controls and unreported referrers may appear as direct or unassigned.'],
      ['Zero baseline','Percentage change is n.a. when the prior period is zero. Zero is not proof that tracking existed.'],
      ['GA4 processing','Recent days may be incomplete or revised. Source subtotals of users need not equal distinct site users.'],
      ['Quality warnings',[...new Set(warnings)].join(' | ') || 'No API quality flags returned.'],
      ['Privacy','Private spreadsheet. No visitor-level personal data, email addresses or quiz answers are exported.'],
      ['Refresh project','https://script.google.com/home/projects/1KVdrw3CTiqs-inZFWRWsehWMdVUzk4uKt1naKUBAxPr3usLUHpj-Xj6I/edit'],
      ['Website and quiz systems','Existing tracking, handlers, deployments and pricing links are untouched.']
    ];
    ciWrite_(book,'Notes',notes,null,false);
    book.setSpreadsheetTimeZone(CI_REPORT.timezone);
    SpreadsheetApp.flush();
    ciLog_(book,runTime,'Success',end,[...new Set(warnings)].join(' | ') || 'All requested API reports completed.');
    console.log(JSON.stringify({status:'Success',spreadsheet:book.getUrl(),dataThrough:end,
      propertyTimezone:propertyTimezone,dailyRows:daily.length,trafficRows:traffic.length,
      eventRows:events.length,paintingRows:paintingRows.length,completionEvents:completionNames,warnings:warnings}));
  } catch(error) {
    ciLog_(book,runTime,'Failed','',String(error.message).slice(0,1500));
    throw error;
  } finally { lock.releaseLock(); }
}

function ciReport_(dimensions,metrics,dateRanges,filter,warnings) {
  const host={filter:{fieldName:'hostName',inListFilter:{values:['creativeintelligence.world','www.creativeintelligence.world']}}};
  const request={dimensions:dimensions.map(name=>({name})),metrics:metrics.map(name=>({name})),
    dateRanges:dateRanges,dimensionFilter:filter?ciAnd_(host,filter):host,
    keepEmptyRows:false,limit:10000,offset:0,returnPropertyQuota:true};
  if(dimensions.length)request.orderBys=dimensions.map(name=>({dimension:{dimensionName:name}}));
  let first;
  const rows=[];
  do {
    const response=AnalyticsData.Properties.runReport(request,'properties/'+CI_REPORT.propertyId);
    if (!first) first=response;
    (response.rows||[]).forEach(row=>rows.push(row));
    const quality=response.metadata||{};
    if(quality.subjectToThresholding) warnings.push('GA4 report subject to privacy thresholding.');
    if(quality.dataLossFromOtherRow) warnings.push('GA4 high-cardinality data includes an (other) row.');
    if(quality.samplingMetadatas&&quality.samplingMetadatas.length) warnings.push('GA4 report includes sampled data.');
    request.offset+=10000;
    if(request.offset>=Number(response.rowCount||0)) break;
    if(!(response.rows||[]).length) throw new Error('GA4 pagination stopped before all rows were returned.');
  } while(true);
  first.rows=rows;
  return first;
}
function ciRows_(response) {
  return (response.rows||[]).map(row=>[...(row.dimensionValues||[]).map(v=>v.value),
    ...(row.metricValues||[]).map(v=>v.value)]);
}
function ciAnd_(a,b) {return {andGroup:{expressions:[a,b]}};}
function ciExact_(field,value) {return {filter:{fieldName:field,stringFilter:{matchType:'EXACT',value:value}}};}
function ciDay_(iso,delta) {const date=new Date(iso+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+delta);return date.toISOString().slice(0,10);}
function ciDate_(iso) {return new Date(iso+'T12:00:00Z');}
function ciIso_(value) {return value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6,8);}
function ciPlatform_(source) {
  if(/pinterest|pin\.it/i.test(source))return 'Pinterest';
  if(/instagram/i.test(source))return 'Instagram';
  if(/youtube|youtu\.be/i.test(source))return 'YouTube';
  if(/linkedin|lnkd\.in/i.test(source))return 'LinkedIn';
  return 'Other';
}
function ciWrite_(book,name,rows,start,preserve) {
  const sheet=book.getSheetByName(name);
  if(!sheet)throw new Error('Missing report tab: '+name);
  const width=sheet.getLastColumn()-1;
  let older=[];
  if(preserve&&sheet.getLastRow()>=6) {
    older=sheet.getRange(6,2,sheet.getLastRow()-5,width).getValues()
      .filter(r=>r[0] instanceof Date&&Utilities.formatDate(r[0],CI_REPORT.timezone,'yyyy-MM-dd')<start);
  }
  const all=older.concat(rows);
  if(all.some(r=>r.length!==width))throw new Error('Report width mismatch: '+name);
  if(all.length+5>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),all.length+5-sheet.getMaxRows());
  if(sheet.getLastRow()>5)sheet.getRange(6,2,sheet.getLastRow()-5,width).clearContent();
  if(all.length) {
    const safe=all.map(r=>r.map(v=>typeof v==='string'&&/^[=+@-]/.test(v)&&name!=='Briefing'?"'"+v:v));
    sheet.getRange(6,2,safe.length,width).setValues(safe).setFontFamily('Helvetica Neue').setFontSize(10);
    if(preserve)sheet.getRange(6,2,safe.length,1).setNumberFormat('yyyy-mm-dd');
  }
}
function ciLog_(book,time,status,end,detail) {
  const sheet=book.getSheetByName('Run log');
  const previous=sheet.getLastRow()>=6?sheet.getRange(6,2,sheet.getLastRow()-5,4).getValues():[];
  const rows=[[time,status,end,detail],...previous];
  if(rows.length+5>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),rows.length+5-sheet.getMaxRows());
  // Newest first keeps a small, fixed briefing read useful as the log grows.
  sheet.getRange(6,2,rows.length,4).setValues(rows).setFontFamily('Helvetica Neue').setFontSize(10);
  sheet.getRange(6,5,rows.length,1).setWrap(true);
}
