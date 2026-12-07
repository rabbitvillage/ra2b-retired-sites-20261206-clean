import {makeSchedule,partsAt,offsetMinutes,offsetLabel,stateAt,MINUTE,DAY} from './engine.mjs';
import {buildRelay,relayAt,advanceRelay} from './relay.mjs';
import {liveContext} from './realtime.mjs';
import {routeDisplayState} from './focus.mjs';
import {experimentView,money,readExperiment,heldCost,openCount,fillSummary,restingBids,orderSummary,ageText,groupRows,logSummary,sourceRows,sourceSummary,reasonRows,eventMarks,cityInsight,trackWindow,compoundView,compoundPresets} from './dry-run.mjs';
const $=id=>document.getElementById(id);
const pad=n=>String(n).padStart(2,'0');
const time=(epoch,zone='UTC',date=false)=>{const p=partsAt(epoch,zone);return `${date?`${pad(p.month)}/${pad(p.day)} `:''}${pad(p.hour)}:${pad(p.minute)}`;};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const countries=new Intl.DisplayNames(['zh-Hant'],{type:'region'});
let data,cities,schedule,relayPlan,playback,globe,selectedCity='tokyo',elapsed=0,playing=false,lastFrame=null,lastDisplay=null;
let realTime=false,live=null,liveAsOf=0;
let experiment=null,experimentMode=false,experimentFocusKey='',experimentEnabledOnce=false,logKey='';
const routeElements=new Map(),blockElements=new Map();
function showError(message){$('error').hidden=false;$('error').textContent=message;}
function setPlay(value){if(!value)leaveRealTime();playing=value;$('play').textContent=value?'Ⅱ 暫停動畫':'▶ 播放接力';$('play').setAttribute('aria-label',value?'暫停動畫':'播放動畫');}
function setClockMode(value){realTime=value;document.body.classList.toggle('real-time',value);$('now').setAttribute('aria-pressed',String(value));$('loop').disabled=value;$('clock-label').textContent=value?'即時 · 世界協調時間':'模擬時鐘 · 世界協調時間';$('city-clock-label').textContent=value?'當地目前時間':'當地模擬時間';$('reset-view').textContent=value?'定位城市':'東京';$('active-legend').textContent=value?'聚焦時區':'接手中';lastDisplay=null;}
function filterCityOptions(group){const ids=group?new Set(group.cities.map(c=>c.id)):null;for(const option of $('city-select').options){option.hidden=option.disabled=!!ids&&!ids.has(option.value);}}
function setLog(open){document.body.classList.toggle('show-log',open);if(open&&matchMedia('(max-width:700px)').matches){document.body.classList.remove('show-city');$('toggle-city').setAttribute('aria-expanded','false');}$('open-log').setAttribute('aria-expanded',String(open));if(experimentMode)$('toggle-route').setAttribute('aria-expanded',String(open));}
// The dry-run view replaces the model's assumptions with what the host is actually doing.
function setExperimentChrome(on){document.body.classList.toggle('experiment-mode',on);$('dry-run').setAttribute('aria-pressed',String(on));$('assumption-label').textContent=on?'乾跑買入':'預期兌換';$('assumption-value').textContent=on?(restingBids(experiment)?'溫度一到就掛 99.9':'確認排除後 · 關盤前'):'當地隔日 01:00';$('toggle-route').textContent=on?'梯次紀錄':'接力順序';document.body.classList.remove('show-route','show-log');$('toggle-route').setAttribute('aria-expanded','false');$('open-log').setAttribute('aria-expanded','false');}
function leaveExperiment(){if(!experimentMode)return;experimentMode=false;experimentFocusKey='';setExperimentChrome(false);}
function leaveRealTime(){leaveExperiment();if(!realTime)return;setClockMode(false);live=null;filterCityOptions(null);playback.handoff=null;relayPlan=buildRelay(schedule);globe?.setRoute(relayPlan);renderCityStatic();}
function syncRealTime(now,force=false){
  const previousGroup=live?.nearest?.id;
  if(force||!live||now<liveAsOf||now<schedule.start||now>=schedule.end||now>=live.nearest?.settle){
    const crossing=realTime?relayPlan?.legs.find(leg=>leg.kind==='handoff'&&leg.start===leg.end&&now>=leg.start&&now<leg.start+1200):null;
    live=liveContext(cities,now,{lead:Number($('lead').value),buffer:Number($('buffer').value)});liveAsOf=now;
    schedule=live.schedule;relayPlan=buildRelay(live.routeSchedule);$('date').value=schedule.date;
    if(crossing&&!relayPlan.legs.some(leg=>leg.id===crossing.id))relayPlan.legs.unshift(crossing);
    drawSchedule();globe?.setRoute(relayPlan);lastDisplay=null;
  }
  playback={now,handoff:null};elapsed=(now-schedule.start)/MINUTE;
  const ev=experimentMode?experimentView(experiment,cities,now):null;
  const visibleGroup=experimentMode?(ev&&!ev.stale?ev.group:null):live.nearest;
  const nearestCity=ev&&!ev.stale?ev.focus:visibleGroup?.cities[0],changed=previousGroup!==live.nearest?.id||(experimentMode&&experimentFocusKey!==visibleGroup?.id);
  if(experimentMode)experimentFocusKey=visibleGroup?.id||'';
  if(nearestCity){
    if(force||!visibleGroup.cities.some(c=>c.id===selectedCity)){selectedCity=nearestCity.id;$('city-select').value=selectedCity;lastDisplay=null;}
    if(force||changed)filterCityOptions(visibleGroup);
    if($('follow').checked){globe?.focus(nearestCity);if((force||changed)&&globe)globe.target.distance=3.85;}
  }
  if(force||lastDisplay===null)renderCityStatic();
}
function goToNow(){leaveExperiment();try{setClockMode(true);$('speed').value='1';$('follow').checked=true;syncRealTime(Date.now(),true);$('error').hidden=true;setPlay(true);update(true);}catch(error){leaveRealTime();showError(error.message);}}
function goToExperiment(){goToNow();experimentMode=true;setExperimentChrome(true);syncRealTime(Date.now(),true);update(true);}
function setValue(id,text){const el=$(id);if(el.textContent===text)return;const first=el.textContent==='—';el.textContent=text;if(first)return;el.classList.add('changed');setTimeout(()=>el.classList.remove('changed'),1200);}
function renderExperiment(now){
 const view=experimentView(experiment,cities,now);$('experiment-state').textContent=view.label;
 setValue('experiment-cash',money(experiment?.cash));setValue('experiment-held',money(heldCost(experiment)));setValue('experiment-pnl',money(experiment?.realized_net));
 const fills=experiment?.fills??0,open=openCount(experiment),watch=experiment?.watch,bids=orderSummary(experiment);
 if(experimentMode)$('assumption-value').textContent=restingBids(experiment)?'溫度一到就掛 99.9':'確認排除後 · 關盤前';
 $('experiment-count').textContent=fillSummary(experiment);$('exit-rule').hidden=!(experiment?.rules_version>=7);
 const mins=Math.ceil(view.remaining/60000);$('experiment-time').textContent=experiment?.phase==='preflight'?'驗證中 · 尚未起算':experiment?.end_ms?(view.remaining>0?`剩餘 ${Math.floor(mins/60)} 小時 ${mins%60} 分`:'已停止新增買入'):'72 小時 · 本金 5,000 美元';
 $('experiment-age').textContent=ageText(view.age);
 const names=view.group?`${view.group.cities.slice(0,3).map(c=>c.nameZh).join('、')}${view.group.cities.length>3?`等 ${view.group.cities.length} 城`:''}`:'';
 $('experiment-focus').textContent=view.stale?'主機資料暫未更新':names?`${open?'資金所在':'最接近裁決'}：${names}`:'等待主機確認交易時區';
 const pending=watch?.pending_markets?`；另有 ${watch.pending_markets} 盤確認中`:'';
 $('experiment-scan').textContent=view.stale?'畫面停在最後一次收到的狀態，不代表目前情況。':bids?`${bids}；正在看 ${watch?.markets??0} 盤 · ${watch?.cities??0} 城`:watch?(watch.markets?`正在讀取 ${watch.markets} 盤 · ${watch.cities} 城的訂單簿，等待 99.99 美分以下的賣單${pending}`:`目前沒有已確認排除的盤口，持續讀取官方觀測${pending}`):view.phase;
 const panel=$('experiment-panel');panel.classList.toggle('stale',!!view.stale);panel.dataset.tone=view.stale?'stale':open?'holding':watch?.markets?'scanning':'idle';
 if(experimentMode){
  $('active-legend').textContent='乾跑觀察區';
  $('clock-label').textContent='乾跑 · 世界協調時間';
  $('compact-stats').textContent=view.stale?'乾跑資料暫未更新':names?`${names} · ${view.phase}`:'等待主機確認交易時區';
  $('flow-caption').textContent=`${view.label} · 所有成交與資金均為模擬`;
  $('completed').textContent=`${Math.max(0,fills-open)} / ${fills} 筆`;
  $('pool-state').textContent=view.phase;$('pool-detail').textContent=`可用 ${money(experiment?.cash)} · 已實現 ${money(experiment?.realized_net)}`;
 }
 return view;
}
// The compound block is a what-if on the visitor's own numbers; it reads the dry run only when asked to.
function renderCompound(){
 const view=compoundView({capital:$('compound-capital').value,ratePercent:$('compound-rate').value,days:$('compound-days').value,cap:$('compound-cap').value});
 $('compound-panel').classList.toggle('invalid',!view);
 for(const [id,key] of [['compound-final','final'],['compound-profit','profit'],['compound-total','total'],['compound-simple','simple']])$(id).textContent=view?view[key]:'—';
 $('compound-profit').classList.toggle('gain',!!view?.gained);$('compound-total').classList.toggle('gain',!!view?.gained);
 $('compound-line').setAttribute('points',view?view.chart.compound:'');$('compound-simple-line').setAttribute('points',view?view.chart.simple:'');
 $('compound-svg').setAttribute('aria-label',view?view.label:'複利與不複利的資金走勢');
 $('compound-axis-start').textContent=view?view.axis.start:'第 0 天';$('compound-axis-end').textContent=view?view.axis.end:'—';
 const marks=$('compound-marks');marks.replaceChildren();
 for(const mark of view?.marks||[]){const li=textItem('li','',mark.label);li.append(textItem('strong','',mark.value));marks.append(li);}
 $('compound-note').textContent=view?view.note:'請填入大於 0 的本金、介於 −100 與 100 之間的每日報酬率；每日獲利上限可留空，或填不小於 0 的金額。';
}
function setCompound(open){
 const panel=$('compound-panel');panel.hidden=!open;if(!open)return;
 renderCompound();panel.classList.add('entering');requestAnimationFrame(()=>requestAnimationFrame(()=>panel.classList.remove('entering')));
 panel.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest'});
}
function applyCompoundPreset(kind){const preset=compoundPresets(experiment)[kind];$('compound-preset-note').textContent=preset.text;if(preset.rate===null)return;$('compound-rate').value=preset.rate;renderCompound();}
function textItem(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;el.textContent=text;return el;}
// Everything from the host is written as text; nothing it sends is parsed as markup.
function renderLog(){
 if(!experiment)return;
 const key=`${experiment.updated_at_ms}:${experiment.stale}`;if(key===logKey)return;logKey=key;
 $('log-summary').textContent=logSummary(experiment);
 const rows=groupRows(experiment,cities),list=$('log-list');list.replaceChildren();
 for(const row of rows){
  const li=textItem('li',`log-item ${['scanning','confirming'].includes(row.state)?row.state:''}${row.ask.seen?' has-ask':''}${row.fill.any||row.bought?' has-fill':''}`,''),head=textItem('div','log-head','');
  head.append(textItem('strong','',row.name),textItem('span','',row.date),textItem('em','',row.chip));li.append(head);
  const book=textItem('p','book','');if(row.ask.text)book.append(textItem('span','ask',row.ask.text));if(row.queue)book.append(textItem('span','queue',row.queue));
  li.append(textItem('p','facts',row.facts),book);if(row.order)li.append(textItem('p',row.bought?'order bought':'order',row.order));if(row.early)li.append(textItem('p','early',row.early));if(row.fill.text)li.append(textItem('p','fill',row.fill.text));
  list.append(li);
 }
 if(!rows.length)list.append(textItem('li','log-empty','主機確認某個區間已被排除、開始讀取訂單簿後，紀錄會出現在這裡。'));
 $('source-summary').textContent=sourceSummary(experiment);
 const sources=$('source-list');sources.replaceChildren();
 for(const row of sourceRows(experiment)){const li=textItem('li',row.confirmed?'':'broken','');li.append(textItem('strong','',`${row.name} ${row.date}`),textItem('span','',row.text));sources.append(li);}
 if(!sources.children.length)sources.append(textItem('li','log-empty','目前沒有讀取失敗的來源頁面。'));
 const reasonList=$('reason-list');reasonList.replaceChildren();
 for(const row of reasonRows(experiment)){const li=textItem('li','','');li.append(textItem('em','',row.kind),textItem('span','',row.text),textItem('b','',row.n));reasonList.append(li);}
 if(!reasonList.children.length)reasonList.append(textItem('li','log-empty','尚無判斷紀錄。'));
 drawTrack();
}
function drawTrack(){
 const track=$('experiment-track');track.replaceChildren();if(!experiment)return;
 const frame=trackWindow(experiment);
 for(const tick of frame.ticks){const el=textItem('span','track-tick',tick.label);el.style.left=tick.left+'%';track.append(el);}
 const here=textItem('span','track-now','現在');here.style.left=frame.now+'%';track.append(here);
 for(const m of eventMarks(experiment,frame.start,frame.end,cities)){const el=textItem('i',`track-mark ${m.tone}${m.open?' open':''}`,'');el.style.left=m.left+'%';el.title=m.title;el.setAttribute('role','img');el.setAttribute('aria-label',m.title.replaceAll('\n','；'));if(m.count>1)el.dataset.count=m.count;track.append(el);}
 // On a narrow screen the strip scrolls; keep the present in view until the visitor scrolls it.
 const scroller=track.closest('.timeline-scroll');if(experimentMode&&!scroller.dataset.touched&&scroller.scrollWidth>scroller.clientWidth)scroller.scrollLeft=scroller.scrollWidth*frame.now/100-scroller.clientWidth*.7;
}
async function pollExperiment(){
 try{experiment=await readExperiment(AbortSignal.timeout(8000));$('experiment-panel').hidden=false;
  if(!experimentEnabledOnce&&['running','settlement_only'].includes(experiment.phase)){experimentEnabledOnce=true;goToExperiment();}
  if(experimentMode)syncRealTime(Date.now());lastDisplay=null;renderLog();
 }catch{if(experiment)experiment={...experiment,stale:true};$('experiment-state').textContent='乾跑資料暫未更新';}
 finally{setTimeout(pollExperiment,15000);}
}
function seekTo(minutes){elapsed=Math.max(0,Math.min(1440,minutes));playback={now:schedule.start+elapsed*MINUTE,handoff:null};lastDisplay=null;}
function selectCity(id,focus=true){selectedCity=id;$('city-select').value=id;if(focus)globe?.focus(cities.find(c=>c.id===id));renderCityStatic();update(true);}
function occurrenceFor(id){if(realTime&&live){const upcoming=[...schedule.groups,...live.nextSchedule.groups].flatMap(g=>g.cities).filter(c=>c.id===id&&c.settle>playback.now).sort((a,b)=>a.settle-b.settle)[0];if(upcoming)return upcoming;}return schedule.groups.flatMap(g=>g.cities).find(c=>c.id===id&&c.buy>=schedule.start&&c.release<=schedule.end)||schedule.groups.flatMap(g=>g.cities).find(c=>c.id===id);}
function renderCityStatic(){
  const city=cities.find(c=>c.id===selectedCity);if(!city)return;
  const occurrence=occurrenceFor(city.id);const sourceEvent=city.events?.find(e=>e.date===occurrence?.marketDate);
  $('city-title').textContent=city.nameZh;$('city-country').textContent=countries.of(city.countryCode);
  $('city-badge').textContent=city.tradable?'近期盤口':'僅舊紀錄';
  $('settle-label').textContent='預期兌換';$('buy-label').textContent='預計接手';
  $('market-date').textContent=occurrence?.marketDate||'不列入接力';
  $('settle-time').textContent=occurrence?`${time(occurrence.settle,city.timezone,true)} 當地`: '—';
  $('buy-time').textContent=occurrence?`${time(occurrence.buy,city.timezone,true)} 當地`:'—';
  $('city-station').textContent=city.station?.code?`${city.station.code}『測站代碼』`:'香港天文台';
  $('city-station').title=city.station?.name||'';
  $('source-date').textContent=sourceEvent?.date||city.sourceEventDate;
  $('market-link').href=sourceEvent?.sourceURL||city.sourceURL;
  $('market-link').textContent='查看官方盤口 ↗';
  const special=city.ruleVariant==='hko-daily-extract';
  const rule=city.tradable?(special?'香港以每日天氣摘要定稿；這裡仍套用 01:00 假設。':city.ruleVariant.startsWith('wunderground')?'官方以氣象觀測網站隔日第一筆資料作為定稿依據。':'官方以美國氣象觀測隔日第一筆資料作為定稿依據。'):'目前只查到舊事件，未接受委託；地圖保留標記，排程排除。';
  $('city-rule').textContent=rule+(occurrence?.timeNote?' '+occurrence.timeNote+'。':'')+(!sourceEvent&&occurrence?' 此模擬日期尚無對應來源盤口。':'');
  $('city-rule').classList.toggle('special',special||!city.tradable);
  if(experimentMode){
    const current=experiment?.cities?.find(c=>c.id===city.id),held=experiment?.open_positions?.some(p=>p.city===city.id);
    $('city-badge').textContent=held?'模擬持倉':'乾跑觀察';
    const insight=cityInsight(experiment,city);
    $('settle-label').textContent='上次實測裁決';$('settle-time').textContent=insight.measured;
    $('buy-label').textContent='訂單簿掃描';$('buy-time').textContent=insight.scan;
    if(current){
      $('market-date').textContent=current.market_date;
      $('source-date').textContent=current.observed_at_ms?time(current.observed_at_ms,city.timezone,true)+' 擷取':'尚未取得';
      if(/^https:\/\//.test(current.source))$('market-link').href=current.source;$('market-link').textContent='查看指定結算資料 ↗';
      const value=current.observed_max&&!current.source_error?`合格觀測最高 ${current.observed_max} 度${current.unit==='F'?'（華氏）':'（攝氏）'}`:'指定來源暫無有效觀測';
      const how=current.kind==='wunderground'?'採指定每日觀測表':current.hourly?'只採指定每小時觀測':current.kind==='noaa'?'採指定測站的全部觀測':'採指定每日觀測';
      $('city-rule').textContent=`${how}；${value}。${current.source_failures>0&&!current.source_error?'最近一次讀取失敗，沿用十分鐘內的成功觀測。':''}${restingBids(experiment)?'掛單仍須通過完整規則比對與訂單簿檢查。':'買入仍須通過完整規則、兩小時確認與可成交深度檢查。'}`;
    }else{
      $('city-rule').textContent=held?'模擬部位仍待裁決；詳情以主機保存的成交與規則證據為準。':'等待主機提供這座城市的觀測資料。';
      $('market-link').textContent='查看歷史參考盤口 ↗';
    }
  }
}
function groupTitle(g){return `${g.cities[0].nameZh}${g.cities.length>1?`等 ${g.cities.length} 城`:''}`;}
function drawSchedule(){
  routeElements.clear();blockElements.clear();$('route-list').replaceChildren();$('time-blocks').replaceChildren();$('time-ticks').replaceChildren();
  let index=0;
  for(const g of schedule.groups){
    const number=g.selected?++index:'—';
    const button=document.createElement('button');button.className='route-item'+(g.selected?'':' skipped');button.dataset.group=g.id;
    button.innerHTML=`<span class="route-number">${typeof number==='number'?pad(number):number}</span><span><strong>${esc(groupTitle(g))}</strong><small>世界時差 ${offsetLabel(g.offset)} · ${time(g.settle)} 兌換</small>${!g.selected?`<small>${esc(g.reason)}</small>`:''}</span>`;
    button.title=`${g.cities.map(c=>c.nameZh).join('、')}；${g.reason}；兌換時間為世界協調時間`;
    button.setAttribute('aria-label',`${groupTitle(g)}，世界時差${offsetLabel(g.offset)}，${g.reason}`);
    button.addEventListener('click',()=>{setPlay(false);seekTo((g.buy-schedule.start)/MINUTE);selectCity(g.cities[0].id);});
    $('route-list').append(button);routeElements.set(g.id,button);
    const block=document.createElement('button');block.className='time-block'+(g.selected?'':' skipped');const left=Math.max(0,(g.buy-schedule.start)/DAY*100),right=Math.min(100,(g.release-schedule.start)/DAY*100);
    if(right<=0||left>=100)continue;
    block.style.left=left+'%';block.style.width=Math.max(.2,right-left)+'%';block.title=`第 ${number} 輪：${groupTitle(g)}；${time(g.buy)}～${time(g.release)} 世界協調時間`;
    block.dataset.label=g.selected?String(number):'';block.setAttribute('aria-label',block.title);block.addEventListener('click',()=>button.click());$('time-blocks').append(block);blockElements.set(g.id,block);
  }
  for(let h=0;h<=24;h+=2){const el=document.createElement('div');el.className='time-tick';el.style.left=h/24*100+'%';el.innerHTML=`<span>${h===24?'24 小時':time(schedule.start+h*60*MINUTE)}</span>`;if(h===24)el.firstChild.style.transform='translateX(-100%)';$('time-ticks').append(el);}
  $('city-count').textContent=cities.filter(c=>c.tradable).length;$('turn-count').textContent=schedule.selected.length+' 輪';$('utilization').textContent=Math.round(schedule.occupied/DAY*100)+'%';
  $('group-count').textContent=schedule.groups.length+' 梯次';
  $('window-label').textContent=`世界時間 ${time(schedule.start,'UTC',true)} ～ ${time(schedule.end,'UTC',true)}`;
}
function recalculate(){
  leaveRealTime();
  try{schedule=makeSchedule(cities,{date:$('date').value,lead:$('lead').value,buffer:$('buffer').value});relayPlan=buildRelay(schedule);$('error').hidden=true;seekTo(0);setPlay(false);drawSchedule();globe?.setRoute(relayPlan);renderCityStatic();update(true);}catch(error){showError(error.message);}
}
function update(force=false){
  if(!schedule)return;
  const now=playback.now,active=schedule.selected.find(g=>now>=g.buy&&now<g.release),next=relayPlan.schedule.selected.find(g=>g.buy>now),done=schedule.selected.filter(g=>g.release<=now).length;
  const instant=realTime?relayPlan.legs.find(leg=>leg.kind==='handoff'&&leg.start===leg.end&&now>=leg.start&&now<leg.start+1200):null;
  const handoff=instant?{leg:instant,progress:(now-instant.start)/1200}:playback.handoff;
  const relay=relayAt(relayPlan,now,{loop:!realTime&&$('loop').checked,handoff});
  if(!realTime&&playing&&$('follow').checked&&relay.city&&relay.city.id!==selectedCity){selectedCity=relay.city.id;$('city-select').value=selectedCity;renderCityStatic();}
  const ex=experimentMode?experimentView(experiment,cities,now):null;
  const exGroup=ex&&!ex.stale?ex.group:null;
  const exRelay=exGroup?{kind:ex.held.length?'holding':'waiting',leg:null,progress:0,group:ex.held.length?exGroup:null,city:ex.focus}:null;
  globe?.render(now,selectedCity,experimentMode?exGroup:active,experimentMode?(exRelay||{kind:'empty',leg:null,progress:0,city:null}):relay,!realTime&&playing&&$('follow').checked,experimentMode?exGroup:realTime?live.nearest:null);
  const displayKey=`${realTime?Math.floor(now/1000):Math.floor(elapsed)}:${relay.kind}:${relay.leg?.id}`;
  if(!force&&displayKey===lastDisplay)return;lastDisplay=displayKey;
  const clock=(zone)=>time(now,zone,true)+(realTime?`:${pad(partsAt(now,zone).second)}`:'');
  $('utc-clock').textContent=clock('UTC');$('tokyo-clock').textContent=`東京 ${clock('Asia/Tokyo')}`;
  const city=cities.find(c=>c.id===selectedCity);$('city-clock').textContent=clock(city.timezone);$('city-offset').textContent=`世界時差 ${offsetLabel(offsetMinutes(now,city.timezone))}`;
  $('elapsed').textContent=`${pad(Math.floor(elapsed/60))}:${pad(Math.floor(elapsed%60))}`;$('scrub').value=elapsed;$('time-cursor').style.left=elapsed/1440*100+'%';$('completed').textContent=`${done} / ${schedule.selected.length} 輪`;
  for(const g of schedule.groups){const state=stateAt(g,now),row=routeElements.get(g.id),block=blockElements.get(g.id);row?.classList.toggle('selected',g.cities.some(c=>c.id===selectedCity));row?.classList.toggle('done',state==='done');row?.classList.toggle('focus-group',realTime&&g.id===live.nearest?.id);if(block){block.classList.toggle('done',state==='done');block.classList.toggle('holding',state==='holding'||state==='releasing');block.classList.toggle('focus-group',realTime&&g.id===live.nearest?.id);}}
  if(active){const left=Math.max(0,Math.ceil((active.release-now)/MINUTE));$('pool-state').textContent=now<active.settle?'已接手，等待預期兌換':'兌換後緩衝中';$('pool-detail').textContent=`${groupTitle(active)} · 約 ${left} 分鐘後可再用`;}else if(next){$('pool-state').textContent='本金可用，等待下一梯次';$('pool-detail').textContent=`${Math.ceil((next.buy-now)/MINUTE)} 分鐘後接手${groupTitle(next)}`;}else{$('pool-state').textContent='本圈接力已完成';$('pool-detail').textContent=`共完成 ${done} 輪，等待下一個 24 小時視窗。`;}
  const bridge=relay.kind==='handoff'||relay.kind==='loop';
  $('flow-caption').textContent=bridge?`${relay.kind==='loop'?'返回起點重播':handoff?'零等待接力':'時區接力'} · ${relay.leg.from.city.nameZh} → ${relay.leg.to.city.nameZh}`:active?`第 ${schedule.selected.indexOf(active)+1} 輪 · ${active.cities.map(c=>c.nameZh).join(' → ')}`:next?`等待接手 · ${groupTitle(next)}`:'本圈完成 · 最後梯次';
  if(realTime&&live.nearest){
    const visibleProgress=relay.leg&&routeDisplayState(relay.leg,relay,live.nearest).current;
    const idle=now<live.nearest.buy?'等待接手':live.nearest.selected?'等待預期兌換':'未納入本輪接力';
    $('flow-caption').textContent=`世界時差 ${offsetLabel(live.nearest.offset)} · ${visibleProgress?`接力 ${relay.leg.from.city.nameZh} → ${relay.leg.to.city.nameZh}`:`${live.nearest.cities.length} 城 · ${idle}`}`;
  }
  $('globe').setAttribute('aria-label',`可拖曳旋轉的三維地球；${$('flow-caption').textContent}`);
  if(realTime&&live.nearest){const seconds=Math.max(0,Math.ceil((live.nearest.settle-now)/1000));$('compact-stats').textContent=`最近結算 · ${groupTitle(live.nearest)} · 還有 ${pad(Math.floor(seconds/3600))}:${pad(Math.floor(seconds/60)%60)}:${pad(seconds%60)}`;}else $('compact-stats').textContent=`${cities.filter(c=>c.tradable).length} 城市 · ${schedule.selected.length} 輪 / 24 小時`;
  renderExperiment(Date.now());
  if(experimentMode)$('globe').setAttribute('aria-label',`可拖曳旋轉的三維地球；${$('compact-stats').textContent}；${$('flow-caption').textContent}`);
}
function frame(timestamp){if(playing&&realTime)syncRealTime(Date.now());else if(lastFrame!==null&&playing){playback=advanceRelay(relayPlan,playback,Math.min(250,timestamp-lastFrame),{speed:Number($('speed').value),loop:$('loop').checked});elapsed=(playback.now-schedule.start)/MINUTE;if(playback.ended)setPlay(false);}lastFrame=timestamp;update();requestAnimationFrame(frame);}
async function init(){
  const response=await fetch('./assets/cities.json');if(!response.ok)throw new Error('城市資料未載入，請確認本機服務仍在運行。');data=await response.json();cities=data.cities;
  for(const city of [...cities].sort((a,b)=>a.nameZh.localeCompare(b.nameZh,'zh-Hant'))){const option=document.createElement('option');option.value=city.id;option.textContent=city.nameZh+(!city.tradable?'（僅舊紀錄）':'');$('city-select').append(option);}
  $('city-select').value=selectedCity;
  $('snapshot-label').textContent=`官方快照 ${time(Date.parse(data.snapshotUtc),'Asia/Tokyo',true)} 日本時間 · ${cities.length} 城／${cities.filter(c=>c.tradable).length} 城接受委託`;
  $('coverage-note').textContent=`涵蓋官方三個天氣標籤下活動中且未關閉的 ${data.counts.dailyHighEvents} 個日高溫事件。這是本次快照範圍，並非所有歷史城市。城市中心座標來自全球地名資料庫，採創用授權 4.0；結算測站另列。`;
  const query=document.createElement('li');const a=document.createElement('a');a.href=data.sourceQueries[0].url;a.textContent='官方公開市場資料查詢';a.target='_blank';a.rel='noopener noreferrer';query.append(a);$('source-links').prepend(query);
  const geonames=document.createElement('li');geonames.innerHTML='<a href="https://www.geonames.org/export/" target="_blank" rel="noopener noreferrer">城市座標與時區資料來源（創用授權 4.0）</a>';$('source-links').append(geonames);
  recalculate();
  try{const [{EarthGlobe},land]=await Promise.all([import('./globe.mjs'),fetch('./assets/land.geojson').then(r=>{if(!r.ok)throw new Error('底圖載入失敗');return r.json();})]);globe=new EarthGlobe($('globe'),$('globe-stage'),$('globe-labels'),cities,land,id=>{selectCity(id);document.body.classList.add('show-city');});globe.setRoute(relayPlan);globe.focus(cities.find(c=>c.id===selectedCity));}catch(error){$('globe-fallback').hidden=false;console.error(error);}
  $('date').addEventListener('change',recalculate);$('lead').addEventListener('change',recalculate);$('buffer').addEventListener('change',recalculate);
  $('now').addEventListener('click',goToNow);$('speed').addEventListener('change',()=>{leaveRealTime();update(true);});
  $('dry-run').addEventListener('click',()=>experimentMode?goToNow():goToExperiment());
  $('open-log').addEventListener('click',()=>setLog(!document.body.classList.contains('show-log')));$('close-log').addEventListener('click',()=>setLog(false));
  for(const type of ['pointerdown','wheel','touchstart'])document.querySelector('.timeline-scroll').addEventListener(type,e=>{e.currentTarget.dataset.touched='1';},{passive:true});
  $('play').addEventListener('click',()=>{if(!playing&&elapsed>=1440&&!playback.handoff)seekTo(0);setPlay(!playing);});$('restart').addEventListener('click',()=>{setPlay(false);seekTo(0);selectCity('tokyo');});
  $('scrub').addEventListener('input',()=>{setPlay(false);seekTo(Number($('scrub').value));update(true);});
  $('loop').addEventListener('change',()=>{if(playback.handoff?.leg.kind==='loop')playback.handoff=null;update(true);});
  $('city-select').addEventListener('change',e=>{if(realTime)$('follow').checked=false;else setPlay(false);selectCity(e.target.value);});$('reset-view').addEventListener('click',()=>experimentMode?goToExperiment():realTime?goToNow():selectCity('tokyo'));
  $('toggle-settings').addEventListener('click',()=>{const open=document.body.classList.toggle('show-settings');$('toggle-settings').setAttribute('aria-expanded',open);});
  $('toggle-route').addEventListener('click',()=>{if(experimentMode){setLog(!document.body.classList.contains('show-log'));return;}const open=document.body.classList.toggle('show-route');$('toggle-route').setAttribute('aria-expanded',open);});
  $('toggle-city').addEventListener('click',()=>{const open=document.body.classList.toggle('show-city');$('toggle-city').setAttribute('aria-expanded',open);if(open&&matchMedia('(max-width:700px)').matches)setLog(false);});
  $('globe').addEventListener('globe-interaction',()=>{$('follow').checked=false;});
  $('globe').addEventListener('pointerdown',()=>{$('follow').checked=false;});
  $('zoom-in').addEventListener('click',()=>globe?.zoom(-.35));$('zoom-out').addEventListener('click',()=>globe?.zoom(.35));
  $('compound-toggle').checked=false;$('compound-toggle').addEventListener('change',e=>setCompound(e.target.checked));
  for(const id of ['compound-capital','compound-rate','compound-days','compound-cap'])$(id).addEventListener('input',renderCompound);
  $('compound-measured').addEventListener('click',()=>applyCompoundPreset('measured'));$('compound-ceiling').addEventListener('click',()=>applyCompoundPreset('ceiling'));
  document.documentElement.dataset.ready='true';if(!matchMedia('(prefers-reduced-motion: reduce)').matches)setPlay(true);requestAnimationFrame(frame);pollExperiment();
}
$('open-rules').addEventListener('click',()=>$('rules-dialog').showModal());$('close-rules').addEventListener('click',()=>$('rules-dialog').close());
init().catch(error=>showError(error.message));
