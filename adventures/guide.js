'use strict'
const $ = id => document.getElementById(id)
const view = document.body.dataset.view
const root = '/adventures/'
const params = new URLSearchParams(location.search)
const html = str => String(str ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const fold = str => String(str).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
const unique = arr => [...new Set(arr)].sort()
const fmt = mins => [mins>=60? Math.floor(mins/60)+' hr':'',mins%60? mins%60+' min':''].filter(Boolean).join(' ')||'0 min'
const clock = mins => `${Math.floor(mins/60)%12||12}:${String(mins%60).padStart(2,'0')} ${mins%1440<720?'am':'pm'}${mins>=1440?' (+'+Math.floor(mins/1440)+'d)':''}`
const minutes = t => Number(t.slice(0,2))*60+Number(t.slice(3))
const validTime = t => typeof t==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
const home = {id:'home',lat:43.46385,lng:-80.52241,city:'Waterloo',address:'Waterloo Public Square, Waterloo'}
const eastern=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',hourCycle:'h23',timeZone:'America/Toronto'})
function now(){
  const t=Object.fromEntries(eastern.formatToParts().map(part=>[part.type,Number(part.value)]))
  return new Date(t.year,t.month-1,t.day,t.hour,t.minute)
}
const current = () => now().toTimeString().slice(0,5)
function notice(message) {
  $('toast').hidden=false
  $('toast').innerHTML=message
  clearTimeout(notice.timer)
  notice.timer=setTimeout(()=>$('toast').hidden=true,5000)
}
function read(key,fallback) {
  try { return JSON.parse(localStorage.getItem('adventures.'+key)) ?? fallback } catch { return fallback }
}
function store(key,value) {
  try { localStorage.setItem('adventures.'+key,JSON.stringify(value));return true }
  catch { alert('Browser storage is unavailable. Changes cannot be saved on this device.');return false }
}

const privateList=read('private.v1',[])
const all=[...catalog.places,...privateList]
const places=new Map(all.map(p=>[p.id,p]))
const outings=new Map(catalog.outings.map(o=>[o.id,o]))
const saved=new Set(read('saved.v1',[]))
const visits=read('visits.v1',{})
const trips=read('trips.v1',[])
const draft=read('draft.v1',{stops:[],leave:'',by:''})
const stages=['Want to go','Been there','Loved it']
const url = id => outings.has(id)?root+id+'/':root+'places/?place='+encodeURIComponent(id)
const row = id => ({id,min:places.get(id).minutes})
const rows = id => (outings.get(id)?.places||[id]).map(row)
const button = (label,action,id='',cls='soft') => `<button type="button" class="${cls}" data-act="${action}" data-key="${html(id)}">${label}</button>`
const option = (value,label,selected) => `<option value="${html(value)}" ${value===selected?'selected':''}>${html(label)}</option>`
const select = (id,label,items,value='',placeholder='') => `<label>${label}<select id="${id}" name="${id}">${placeholder?option('',placeholder,value):''}${items.map(i=>Array.isArray(i)?option(...i,value):option(i,i,value)).join('')}</select></label>`
const title = (name,text,actions='') => `<div class="heading"><div><h1>${html(name)}</h1><p>${text}</p></div><div class="actions">${actions}</div></div>`
const distance = (a,b) => {
  if(a.lat==null||b.lat==null) return Infinity
  const rad=Math.PI/180
  return 12742*Math.asin(Math.sqrt(Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lng-b.lng)*rad/2)**2))
}
const address = p => p.address+(p.address.includes('Québec')?'':', '+(p.province||'Ontario'))+', Canada'
function directions(path,mode='driving') {
  const q=new URLSearchParams({api:1,destination:address(path.at(-1)),travelmode:mode})
  if(path.length>1) q.set('origin',address(path[0]))
  if(path.length>2) q.set('waypoints',path.slice(1,-1).map(address).join('|'))
  return 'https://www.google.com/maps/dir/?'+q
}
// Typical road kilometres and minutes for the original pairs, in either direction.
const transfers={'camellia valley':[8,15],'falls phin':[12,20],'peach quarry':[7,15],'corner sulphur':[7,10],'coastal island':[42,35],'island light':[8,10],'coastal light':[34,30],'frog springwater':[4,10]}
function leg(a,b) {
  if(a===home||b===home) {
    const p=a===home?b:a
    return [p.km??NaN,p.drive??NaN]
  }
  const known=transfers[[a.id,b.id].sort().join(' ')]
  if(known)return known
  const km=Math.ceil(distance(a,b)*1.28)
  if(!Number.isFinite(km))return [NaN,NaN]
  return [Math.max(1,km),5*Math.ceil((4+km*60/(km<12?32:km<45?55:km<100?69:84))/5)]
}
function windows(p,date) {
  const day=date.getDay(), md=(date.getMonth()+1)*100+date.getDate()
  if(!p.hours?.length)return null
  if(p.id==='frog'&&(md<301||[1224,1225,1226,1231].includes(md)))return []
  if(p.id==='museum'&&(md>=1221||md<=105))return []
  if(p.id==='pies'&&[1225,1226,101,102].includes(md))return []
  const dateKey=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
  let hours=p.specialHours?.[dateKey]??p.hours[day]
  if(p.id==='diner'&&date.getFullYear()===2026&&md>=1201){
    if(day===6)hours='7-15'
    if(md>=1224&&md<=1226)hours='-'
    if(md>=1228)hours='9-14'
  }
  if(p.id==='diner'&&date.getFullYear()===2027&&md===101)hours='9-14'
  return hours==='-'?[]:hours.split(',').map(s=>s.split('-').map(h=>Number(h)*60))
}
function hoursAt(p,t,duration=0){
  if(!Number.isFinite(t))return null
  if(!p.hours?.length)return null
  const d=now()
  d.setDate(d.getDate()+Math.floor(t/1440))
  const slots=windows(p,d)
  if(!slots)return null
  return slots.some(([a,b])=>t%1440>=a&&t%1440<b&&t%1440+duration<=b)
}
function hoursText(p) {
  const slots=windows(p,now())
  if(!slots)return 'Check hours before you go'
  return slots.length?'Today · '+slots.map(([a,b])=>clock(a)+' to '+clock(b%1440)).join(' and '):'Usually closed today'
}
function route(stops,settings=draft){
  const start=minutes(settings.leave||current())
  const by=settings.by?minutes(settings.by):null
  const multi=stops.some(s=>places.get(s.id).city==='La Malbaie')
  let km=0,drive=0,walk=0,stay=0,previous=home
  const path=[home],walks=[],steps=[]
  for(const s of stops){
    const p=places.get(s.id)
    const pair=[previous.id,p.id].sort().join(' ')
    const foot=pair==='lola pier'?15:pair==='pebbles toronto'?5:0
    const [k,m]=foot?[0,foot]:leg(previous,p)
    if(foot){walks.push([previous,p]);walk+=foot}
    else {path.push(p);drive+=m;km+=k;previous=p}
    const arrival=start+drive+walk+stay
    const clash=!multi&&hoursAt(p,arrival,s.min)===false
    steps.push({p,k,m,arrival,clash,foot,min:s.min})
    stay+=s.min
    walk+=foot
  }
  const [backKm,back]=stops.length?leg(previous,home):[0,0]
  km+=backKm
  drive+=back
  path.push(home)
  const total=drive+walk+stay, end=start+total
  const known=Number.isFinite(total)&&Number.isFinite(km)
  return {km,drive,walk,stay,total,start,end,steps,path,walks,multi,backKm,back,known,
    fits:by===null||(!multi&&known&&end<=by), clash:steps.some(s=>s.clash)}
}
function mapLinks(r){
  const links=[]
  for(let i=0;i<r.path.length-1;i+=4){
    const part=r.path.slice(i,i+5)
    links.push(`<a class="action" target="_blank" rel="noopener" href="${html(directions(part))}">Google Maps${r.path.length>5?' · Part '+(i/4+1):' · Round trip'}</a>`)
  }
  for(const [a,b] of r.walks)links.push(`<a href="${html(directions([a,b,a],'walking'))}">Walk to ${html(b.name)} and back</a>`)
  return links.join('')
}
const timeSummary = r => !r.known?'Travel time unknown':r.multi?'Allow 4–5 days':fmt(r.total)+' total · Home '+clock(r.end)
const caveat='Estimates from Waterloo Public Square include your stops and return. Check traffic, parking, holiday hours and trail conditions before leaving.'
function totals(r){
  return `<div class="ribbon"><div class="area">Waterloo round trip</div><h2>${timeSummary(r)}</h2>
    <p>${r.known?'~'+r.km.toLocaleString('en-CA')+' km · '+fmt(r.drive)+' driving · ':''}${fmt(r.stay)} at stops${r.walk?' · '+fmt(r.walk)+' walking between stops':''}</p>
    ${r.multi?'<p>Allow overnight stays. Driving time excludes breaks and sleep.</p>':''}
    ${!r.known?'<p>Add coordinates or travel estimates to your private places to complete the route.</p>':''}
    ${!r.fits?'<p class="warn">This trip won’t fit your home-by time today.</p>':''}
    ${r.clash?'<p class="warn">Check the hours. Your visit falls outside regular hours at '+r.steps.filter(s=>s.clash).map(s=>html(s.p.name)).join(', ')+'.</p>':''}
    </div>`
}
function bookmark(id,name){
  return `<button class="save" data-save="${id}" aria-label="Save ${html(name)}" aria-pressed="${saved.has(id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18l-7-4-7 4Z"/></svg></button>`
}
const stage = id => `<label class="visit"><span>Visit</span><select data-visit="${id}" aria-label="Visit status">${option('','Mark visit',visits[id])}${stages.map(s=>option(s,s,visits[id])).join('')}</select></label>`
function addButton(id){
  return rows(id).every(s=>draft.stops.some(t=>t.id===s.id))?`<a class="soft" href="${root}planner/">In planner</a>`:button('+ Add to trip','add',id,'action')
}
function card(item,quick=false){
  const {id,photo}=item, isOuting=!!item.places
  const r=route(rows(id))
  const name=item.title||item.name
  const meta=isOuting?item.area:item.city+' · '+item.kind+(item.price?' · '+item.price:'')
  return `<article data-id="${id}"><a class="card" href="${url(id)}">
    ${photo?`<div class="cover"><img loading="lazy" alt="" src="${html(photo.url)}" referrerpolicy="no-referrer"></div>`:''}
    <div class="copy"><div class="area">${html(meta)}</div><h2>${html(name)}</h2>
    <div class="coffee">${html(item.subtitle||hoursText(item))}</div>
    <p>${html(item.vibe||item.blurb)}</p>
    <div class="stats">${isOuting||quick?`<span>${r.km.toLocaleString('en-CA')} km round trip · ${fmt(r.drive)} driving</span><span>${timeSummary(r)}</span>`:`<span>${item.drive!=null?item.km+' km · '+fmt(item.drive)+' drive · ':''}${fmt(item.minutes)} here</span>`}</div>
    ${isOuting&&r.clash?'<small class="clash">Outside regular hours at this departure</small>':''}
    </div></a>${bookmark(id,name)}<div class="cardbar">${addButton(id)}${stage(id)}</div></article>`
}

const cities=unique(all.map(p=>p.city))
const vibes=unique(all.flatMap(p=>p.vibes))
const kinds=unique(all.map(p=>p.kind))
const cost=['Free','$','$$','$$$']
const timeFields = () => `<label>Leave today<input id="leave" type="time" value="${draft.leave||current()}"></label><label>Home by<input id="by" type="time" value="${draft.by}"></label>${button('Leave now','now')}`
const filters=()=>`<div class="tools">
  <label class="wide">Search<input id="query" type="search" placeholder="${view?'Name, town or food':'Outing, town or café'}"></label>
  ${view?select('city','Town',cities,params.get('town'),'All towns'):select('budget','Time available',[['120','Up to 2 hours'],['180','Up to 3 hours'],['300','Half day · 5 hr'],['720','Full day · 12 hr'],['long','Multi-day']],'','Any length')}
  ${select('vibe','Vibe',vibes,'','Any vibe')}
  ${view?select('kind','Category',kinds,'','All places'):timeFields()}
  </div>
  <div class="toolrow">
  <details><summary>More filters</summary><div class="tools">
  ${view?select('price','Price',cost,'','Any price'):select('kind','Type',unique(catalog.outings.map(o=>o.kind)),'','All outings')+select('limit','First drive',[['30','Up to 30 min'],['60','Up to 1 hr'],['90','Up to 1½ hr'],['120','Up to 2 hr']],'','Any drive')}
  ${select('status','Visits',stages,'','Any status')}
  ${select('sort','Order',[['near','Closest first'],['far','Farthest first'],['time','Shortest first'],['name','Name']])}
  </div></details>
  ${view?`<label class="check"><input type="checkbox" id="open">Open now</label>${button('Near me','locate')}`:`<label class="check"><input type="checkbox" id="open">Fits listed hours</label>`}
  ${button('Reset','reset','','textbtn')}</div>`
let near=null, map, pins, matches=[], quickStops=[]
function renderMap(list){
  if(!window.L){
    $('map').hidden=true
    $('mapNote').textContent='The map could not load. Browse the list below for individual directions.'
    return
  }
  if(!map){
    map=L.map('map',{scrollWheelZoom:false}).setView([43.55,-80.5],9)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map)
    pins=L.layerGroup().addTo(map)
  }
  pins.clearLayers()
  const points=[]
  for(const p of list){
    if(p.lat==null)continue
    const point=[p.lat,p.lng]
    if($('city').value||$('allPins').checked||p.city!=='La Malbaie')points.push(point)
    const icon=L.divIcon({className:'pin',html:'',iconSize:[22,22],iconAnchor:[11,11]})
    L.marker(point,{icon,title:p.name,alt:p.name}).addTo(pins)
      .bindPopup(`<a href="${url(p.id)}"><b>${html(p.name)}</b></a><p>${html(p.city)} · ${fmt(p.minutes)}</p>${addButton(p.id)}`)
  }
  if(!points.length)points.push(...list.filter(p=>p.lat!=null).map(p=>[p.lat,p.lng]))
  if(points.length)map.fitBounds(points,{padding:[32,32],maxZoom:15})
  $('mapNote').textContent='Approximate pins. Private places without coordinates use a town estimate when available, otherwise they appear only in the list.'
}
function browse(){
  if(view){
    $('app').innerHTML=title(view==='map'?'Map':'Places','Find a stop for right now or add one to a trip.',button('+ Add a place','new','','action')+button('Surprise me','surprise'))+
      `<div id="controls"></div>${view==='map'?'<label class="check"><input id="allPins" type="checkbox">Include Québec in the initial view</label><div id="map" aria-label="Map of places"></div><p id="mapNote" class="fine"></p>':''}
      <div class="summary"><strong role="status" id="result"></strong><span id="hint"></span></div><div id="grid"></div>`
  }
  $('controls').innerHTML=filters()
  if(!view)$('surprise').dataset.act='surprise'
  if(view==='map')$('map').addEventListener('click',e=>{
    const btn=e.target.closest('[data-act="add"]')
    if(btn){e.stopPropagation();add(rows(btn.dataset.key))}
  },true)
  $('controls').oninput=e=>{
    if(['leave','by'].includes(e.target.id))return
    filterList()
  }
  if($('allPins'))$('allPins').onchange=filterList
  filterList()
}
function filterList(){
  const value=id=>$(id)?.value||''
  const q=fold(value('query')),kind=value('kind'),limit=+value('limit'),budget=value('budget')
  const sort=value('sort'), open=$('open').checked
  const ref=near||home
  const dist=i=>view?(near?distance(ref,i):i.km??Infinity):i.km
  const duration=i=>view?i.minutes:route(rows(i.id)).total
  matches=(view?all:catalog.outings).filter(i=>{
    if(kind&&kind!==i.kind||value('status')&&value('status')!==visits[i.id])return false
    const ps=view?[i]:i.places.map(id=>places.get(id))
    if(value('vibe')&&!ps.some(p=>p.vibes.includes(value('vibe'))))return false
    if(q&&!fold([i.title,i.area,i.subtitle,i.vibe,i.kind,...ps.flatMap(p=>[p.city,p.name,p.blurb,p.address,p.notes,p.kind])].join(' ')).includes(q))return false
    if(view)return (!value('city')||i.city===value('city'))&&(!value('price')||i.price===value('price'))&&(!open||hoursAt(i,minutes(current()))===true)&&(!near||dist(i)<=25)
    const r=route(rows(i.id))
    return (!limit||i.minutes<=limit)&&r.fits&&(!open||!r.clash)&&(!budget||(budget==='long'?r.multi:!r.multi&&r.total<=Number(budget)))
  }).sort((a,b)=>sort==='name'?(a.title||a.name).localeCompare(b.title||b.name):sort==='time'?duration(a)-duration(b):(dist(a)-dist(b))*(sort==='far'?-1:1))
  $('result').textContent=matches.length+(view?' place':' outing')+(matches.length===1?'':'s')
  $('hint').textContent=view?(near?'Within 25 km as the crow flies. ':'')+'Drives from Waterloo · Typical hours only. Open now excludes unknown hours.':'Estimated round trip from Waterloo including stops · Eastern time'
  $('grid').innerHTML=matches.length?matches.map(i=>card(i)).join(''):`<div id="empty"><h2>No matches</h2><p>Try fewer filters${view?'.':' or look for a single stop.'}</p>${button('Clear filters','reset')}${view?'':'<a href="places/">Explore places</a>'}</div>`
  quickStops=[]
  if(!view&&!matches.length&&!kind&&!q&&budget!=='long'&&(budget||draft.by)){
    quickStops=all.filter(p=>{
      const r=route(rows(p.id))
      return r.known&&!r.multi&&r.fits&&!r.clash&&(!budget||r.total<=+budget)&&
        (!limit||p.drive<=limit)&&(!value('vibe')||p.vibes.includes(value('vibe')))&&
        (!value('status')||visits[p.id]===value('status'))
    }).sort((a,b)=>route(rows(a.id)).total-route(rows(b.id)).total).slice(0,6)
    if(quickStops.length){
      $('result').textContent='Short stops that fit'
      $('hint').textContent='No full outings fit. These single stops include the drive back to Waterloo.'
      $('grid').innerHTML=quickStops.map(p=>card(p,true)).join('')
    }
  }
  if(view==='map')renderMap(matches)
}
function surprise(){
  const options=quickStops.length?quickStops:matches.filter(i=>view?hoursAt(i,minutes(current()))!==false:!route(rows(i.id)).clash&&(i.kind!=='Road trips'||$('budget').value==='long'))
  if(!options.length)return notice('Nothing fits right now. Try another departure time or change the filters.')
  location.href=url(options[Math.floor(Math.random()*options.length)].id)
}
function nearby(stops){
  const base=route(stops), results=[]
  for(const p of all){
    if(stops.some(s=>s.id===p.id)||p.lat==null)continue
    const nearest=Math.min(...base.steps.map(s=>distance(p,s.p)))
    const close=nearest<26
    let best
    for(let i=stops.length;i>=0;i--){
      if(i>0&&base.steps[i]?.foot)continue
      const next=[...stops.slice(0,i),row(p.id),...stops.slice(i)]
      const r=route(next)
      const extra=r.total-base.total
      if(!Number.isFinite(extra)||(!close&&(extra-p.minutes>30||distance(p,home)<8||base.multi)))continue
      const candidate={p,next,r,close,extra:Math.max(p.minutes,extra),clash:r.steps[i].clash,i}
      if(!best||Number(candidate.clash)<Number(best.clash)||candidate.clash===best.clash&&candidate.extra<best.extra)best=candidate
    }
    if(best)results.push(best)
  }
  return results.sort((a,b)=>Number(a.clash)-Number(b.clash)||a.extra-b.extra)
}
function recommendations(stops,planning=false){
  const list=nearby(stops)
  const group=(isClose,heading)=>{
    const groupItems=list.filter(c=>c.close===isClose).slice(0,3)
    if(!groupItems.length)return ''
    return `<h2 class="section">${heading}</h2><div class="picks">${groupItems.map(({p,extra,r,clash})=>`<section>
    <div class="area">${html(p.city)} · ${html(p.kind)}</div>
    <h3><a href="${url(p.id)}">${html(p.name)}</a></h3><p>${html(p.blurb)}</p>
    <b>+${fmt(extra)} including travel</b>
    ${clash?'<small class="clash">Outside regular hours</small>':''}${!r.fits?'<small class="clash">Past your home-by time</small>':''}
    ${button(planning?'Add stop':'Plan together','suggest',p.id)}</section>`).join('')}</div>`
  }
  return group(true,'While you’re there')+group(false,'Along the way')
}
function detail(id){
  const p=places.get(id)
  const stops=rows(id), r=route(stops)
  if(p){
    document.title=p.name+' | Places'
    $('app').innerHTML=`<div class="detail"><a class="back" href="${root}places/">All places</a>
      <div class="intro ${p.photo?'':'no-photo'}">
      ${p.photo?`<img class="scene" src="${html(p.photo.url)}" referrerpolicy="no-referrer" alt="${html(p.photo.alt)}">`:''}
      <div><div class="area">${html([p.city,p.kind,p.price].filter(Boolean).join(' · '))}</div><h1>${html(p.name)}</h1>
      <address>${html(p.address)}</address><div class="coffee">${hoursText(p)}</div>
      <p>${html(p.blurb)}</p><div class="actions"><a class="action" href="${html(directions([p]))}">Directions</a>
      ${p.private?button('Edit','edit',id)+button('Delete','delete',id):`<a href="${html(p.url)}">Check details</a>`}
      ${bookmark(id,p.name).replace('class="save"','class="save action"')}</div></div></div>
      <div id="estimate"></div>
      ${p.notes?`<aside><h2>Field notes</h2><p>${html(p.notes)}</p></aside>`:''}
      <div id="nearby"></div>${p.photo?`<p class="fine">Photo via <a href="${html(p.photo.source)}">${html(p.photo.credit)}</a></p>`:'<p>Private place on this device</p>'}</div>`
  } else {
    document.querySelectorAll('.stop').forEach((el,i)=>{
      const place=stops[id==='la-malbaie'?i-1:i]
      if(place)el.querySelector('.links').insertAdjacentHTML('beforeend',`<a href="${url(place.id)}">View place</a>`)
    })
  }
  $('estimate').innerHTML=totals(r)+`<div class="actions">${addButton(id)}${button('Make a day of it','extend',id)}${stage(id)}${mapLinks(r)}</div><p class="fine">${caveat}</p>`
  $('nearby').innerHTML=recommendations(stops)
  sync()
}


function add(stops,go=false){
  for(const s of stops)if(!draft.stops.some(t=>t.id===s.id))draft.stops.push(s)
  if(!store('draft.v1',draft))return
  if(go){location.href=root+'planner/';return}
  sync()
  if(view==='planner')planner()
  else notice('Added to trip · <a href="'+root+'planner/">View planner</a>')
}
function extend(stops){
  const choice=nearby(stops).find(c=>c.close&&!c.clash&&!c.r.clash&&c.r.fits&&c.extra<=120&&!c.p.private&&!stops.some(s=>places.get(s.id).kind===c.p.kind))
  if(!choice)return notice('No extra stop fits nearby. Try changing your times or pick a stop yourself.')
  if(view==='planner'){
    draft.stops=choice.next
    store('draft.v1',draft)
    planner()
    notice('Added '+html(choice.p.name))
  } else add(choice.next,true)
}
function shareUrl(){
  if(draft.stops.some(s=>places.get(s.id).private))return null
  const link=new URL(root+'planner/',location.origin)
  link.searchParams.set('stops',draft.stops.map(s=>s.id+':'+s.min).join(','))
  link.searchParams.set('leave',draft.leave||current())
  if(draft.by)link.searchParams.set('by',draft.by)
  return link.href
}
function preview(){
  const list=params.get('stops').split(',').map(v=>{
    const [id,n]=v.split(':')
    return {id,min:Number(n)}
  })
  if(!list.length||unique(list.map(s=>s.id)).length!==list.length||list.some(s=>!places.has(s.id)||places.get(s.id).private||!Number.isInteger(s.min)||s.min<1||s.min>1440)){
    $('app').innerHTML=title('Invalid trip','<a href="./">Go to my planner</a>')
    return
  }
  const shared={stops:list,leave:validTime(params.get('leave'))?params.get('leave'):'',by:validTime(params.get('by'))?params.get('by'):''}
  const r=route(list,shared)
  $('app').innerHTML=title('Shared trip','Preview for today · Leave Waterloo at '+clock(r.start)+(shared.by?' · Home by '+clock(minutes(shared.by)):'') )+
    totals(r)+list.map(s=>`<p class="line"><a href="${url(s.id)}">${html(places.get(s.id).name)}</a> · ${fmt(s.min)}</p>`).join('')+
    `<div class="actions">${mapLinks(r)}<button class="soft" id="import">Use this trip</button><a href="./">My planner</a></div><p class="fine">${caveat}</p>`
  $('import').onclick=()=>restore(shared)
}
function restore(data){
  if(draft.stops.length&&!confirm('Replace the current draft? Saved trips will stay in Saved.'))return
  if(store('draft.v1',data))location.href=root+'planner/'
}
async function weather(){
  const box=$('forecast'),r=route(draft.stops),s=r.steps.find(s=>s.p.vibes.includes('Outdoors'))||r.steps[0]
  const p=s.p
  if(p.lat==null||s.arrival>=48*60||r.multi||!Number.isFinite(s.arrival))return notice('Choose a day trip with a known destination and arrival time.')
  box.textContent='Checking the forecast…'
  try {
    const q=new URLSearchParams({latitude:p.lat.toFixed(2),longitude:p.lng.toFixed(2),hourly:'temperature_2m,precipitation_probability',timezone:'America/Toronto',forecast_days:2})
    const res=await fetch('https://api.open-meteo.com/v1/forecast?'+q,{signal:AbortSignal.timeout(9000)})
    const data=(await res.json()).hourly
    const idx=Math.floor(s.arrival/60)
    const rain=data.precipitation_probability[idx],temp=data.temperature_2m[idx]
    if(!Number.isFinite(rain)||!Number.isFinite(temp))throw Error()
    const indoors=all.filter(i=>i.vibes.includes('Indoors')&&distance(i,p)<26&&hoursAt(i,s.arrival)!==false&&i.id!==p.id).sort((a,b)=>distance(a,p)-distance(b,p))
    box.innerHTML=`<b>${html(p.city)} around ${clock(s.arrival)}</b> · ${temp}°C · ${rain}% chance of precipitation. ${rain>=40?(indoors.length?'Try '+indoors.slice(0,2).map(i=>`<a href="${url(i.id)}">${html(i.name)}</a>`).join(' or ')+' indoors.':'Bring a rain layer.'):'A good time to check trail conditions.'} Forecast by <a href="https://open-meteo.com/">Open-Meteo</a>.`
  }catch{box.textContent='Forecast unavailable. Check local conditions before you leave.'}
}
function planner(){
  if(params.has('stops'))return preview()
  const stops=draft.stops,r=route(stops)
  const options=all.filter(p=>!stops.some(s=>s.id===p.id)).sort((a,b)=>a.city.localeCompare(b.city))
  const picker=`<div class="tools">${select('pick','Add another stop',options.map(p=>[p.id,p.city+' · '+p.name]),'','Choose a place') }${button('Add','pick') }<a class="soft" href="../places/">Browse places</a>${button('New place','new')}</div>`
  const header=title('Trip planner','Leave from Waterloo Public Square and loop back home.',stops.length?button('Clear trip','clear','','textbtn'):'')+
    `<div class="tools">${timeFields()}${button('Clear deadline','deadline','','textbtn')}</div>`
  if(!stops.length){
    $('app').innerHTML=header+picker+'<h2 class="section">Start with an outing</h2><div id="grid">'+catalog.outings.slice(0,3).map(card).join('')+'</div>'
    return
  }
  const legText=(k,m)=>Number.isFinite(m)?fmt(m)+' drive · '+k+' km':'Travel unknown'
  const steps=r.steps.map(({p,k,m,min,arrival,foot,clash},i)=>`<li>
    <div class="area">${foot?fmt(foot)+' walk each way':legText(k,m)}${r.multi||!Number.isFinite(arrival)?'':' · Arrive '+clock(arrival)}</div>
    <div class="line"><div><h3><a href="${url(p.id)}">${html(p.name)}</a></h3><div>${html(p.address)}</div></div>
    <label>Minutes here<input type="number" min="1" max="1440" data-index="${i}" value="${min}"></label></div>
    <div class="${clash?'clash':'fine'}">${hoursText(p)}${clash?' · Check visit time':''}</div>
    <div class="actions">${i?button('Move up','up',i,'textbtn'):''}${i<stops.length-1?button('Move down','down',i,'textbtn'):''}${button('Remove','remove',i,'textbtn')}</div></li>`).join('')
  $('app').innerHTML=header+`<div class="plan"><div class="itinerary"><ol>${steps}</ol>
    <b>Back to Waterloo · ${legText(r.backKm,r.back)}</b>${picker}</div>
    <div class="bill">${totals(r)}<div class="actions">${mapLinks(r)}</div>
    <div class="actions">${button('Save trip','savePlan')}${shareUrl()?button('Copy trip link','share'):'<small>Remove private places to share a link.</small>'}
    ${button('Make a day of it','extend') }${r.multi?'':button('Check weather','weather')}</div>
    <p id="forecast" role="status"></p><p class="fine">${caveat} Pins and drive times between stops are approximate. Times are Eastern. Your draft is saved in this browser.</p></div></div>
    <div id="nearby">${recommendations(stops,true)}</div>`
}
function savedPage(){
  const list=[...unique([...saved,...Object.keys(visits)])].map(id=>places.get(id)||outings.get(id)).filter(Boolean)
  $('app').innerHTML=title('Saved','Bookmarks, visits and private trips stay in this browser.')+
    trips.map((t,i)=>`<section class="line"><div><h2>${html(t.name)}</h2><p>${t.stops.map(s=>html(places.get(s.id).name)).join(' · ')}</p></div><div class="actions">${button('Open trip','restore',i,'action') }${button('Delete','forget',i)}</div></section>`).join('')+
    `<h2 class="section">Outings &amp; places</h2><div id="grid">${list.length?list.map(i=>card(i)).join(''):'<p>Tap a bookmark or mark a visit to keep it here.</p>'}</div>`
}
function editor(p={}){
  const input=(name,label,required=false,type='text',extra='')=>`<label>${label}<input name="${name}" type="${type}" ${required?'required':''} value="${html(p[name])}" ${extra}></label>`
  const dialog=document.createElement('dialog')
  dialog.setAttribute('aria-labelledby','editorHeading')
  dialog.innerHTML=`<form><h2 id="editorHeading">${p.id?'Edit':'Add'} a place</h2><p>Private to this browser. A new town needs coordinates or a drive estimate for trip totals.</p>
  <div class="fields">${input('name','Name',true)}${input('city','Town or city',true,'text','list="towns"')}<datalist id="towns">${cities.map(c=>option(c,c)).join('')}</datalist>
  ${input('address','Street address or landmark',true)}${select('province','Province',['Ontario','Québec'],p.province)}
  ${select('kind','Category',unique([...kinds,'Shop','Other']),p.kind||'Café') }${select('price','Price',cost,p.price,'Unknown')}
  ${select('mood','Vibe',vibes,p.vibes?.[0],'Any') }<label>Time here (min)<input name="minutes" type="number" required min="1" max="1440" value="${p.minutes||30}"></label></div>
  <label>Notes<textarea name="blurb">${html(p.blurb)}</textarea></label>
  <details><summary>Location &amp; travel estimates</summary><div class="fields">
  ${input('lat','Latitude',false,'number','step="any" min="40" max="63"') }${input('lng','Longitude',false,'number','step="any" min="-96" max="-56"')}
  ${input('km','One-way km',false,'number','min="0" max="5000"') }${input('drive','One-way minutes',false,'number','min="0" max="5000"')}</div></details>
  <div class="actions"><button class="action">Save place</button><button class="soft" type="button" id="cancel">Cancel</button></div></form>`
  document.body.append(dialog)
  $('cancel').onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  dialog.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    const data=Object.fromEntries(new FormData(e.target))
    const {name,city,address,province,price,kind,mood,blurb}=data
    if(!name.trim()||!city.trim()||!address.trim())return alert('Enter a name, town and address.')
    if((!data.lat!==!data.lng)||(!data.km!==!data.drive))return alert('Enter both values for coordinates or drive estimates.')
    const id=p.id||'local-'+crypto.randomUUID()
    const item={id,name:name.trim(),city:city.trim(),address:address.trim(),province,kind,price,blurb,vibes:mood?[mood]:[],minutes:+data.minutes,private:true}
    for(const key of ['lat','lng','km','drive'])item[key]=data[key]===''?null:+data[key]
    if(store('private.v1',[...privateList.filter(v=>v.id!==id),item]))location.href=url(id)
  }
  dialog.showModal()
}

for(const p of privateList){
  // Keep entered fields separate from inferred town estimates.
  const item={...p}
  places.set(item.id,item)
  all[all.indexOf(p)]=item
  if(!fold(item.address).includes(fold(item.city)))item.address+=', '+item.city
  if(item.lat==null){
    const match=catalog.places.find(q=>fold(q.city)===fold(item.city))
    if(match){
      item.lat=match.lat;item.lng=match.lng
      item.notes='Location estimated from another stop in '+item.city+'. Add coordinates to refine the pin.'
      if(item.km==null){item.km=match.km;item.drive=match.drive}
    }
  }
  if(item.km==null&&item.lat!=null){
    const km=distance(home,item)*1.28
    item.km=Math.ceil(km)
    item.drive=Math.ceil((5+km*60/(km>60?75:45))/5)*5
  }
}
function sync(){
  $('count').textContent=draft.stops.length||''
  for(const btn of document.querySelectorAll('[data-save]')){
    const active=saved.has(btn.dataset.save)
    btn.hidden=false
    btn.setAttribute('aria-pressed',active)
    if(btn.querySelector('span'))btn.querySelector('span').textContent=active?'Saved':'Save'
  }
  for(const btn of document.querySelectorAll('[data-act="add"]')){
    if(rows(btn.dataset.key).every(s=>draft.stops.some(t=>t.id===s.id)))btn.outerHTML=addButton(btn.dataset.key)
  }
}
const detailId=outings.has(view)?view:params.get('place')
function changeTime(){
  store('draft.v1',draft)
  if(view==='planner')planner()
  else{
    $('leave').value=draft.leave||current()
    $('by').value=draft.by
    filterList()
  }
}
document.addEventListener('change',e=>{
  const el=e.target
  if(el.dataset.visit){
    if(el.value)visits[el.dataset.visit]=el.value
    else delete visits[el.dataset.visit]
    store('visits.v1',visits)
    if(view==='saved')savedPage()
    else if($('status')?.value)filterList()
  }else if(el.id==='leave'||el.id==='by'){
    draft[el.id]=el.value
    changeTime()
  }else if(el.hasAttribute('data-index')){
    if(!el.checkValidity()||!el.value){el.value=draft.stops[el.dataset.index].min;return}
    draft.stops[el.dataset.index].min=Number(el.value)
    changeTime()
  }
})
document.addEventListener('click',async e=>{
  const el=e.target.closest('button')
  if(!el)return
  const {act,key,save}=el.dataset
  const index=Number(key)
  if(save){
    if(saved.has(save))saved.delete(save)
    else saved.add(save)
    store('saved.v1',[...saved])
    if(view==='saved')savedPage()
    sync()
  }
  switch(act){
    case 'reset':
      near=null
      if(params.has('town'))params.delete('town')
      if(!view){draft.leave='';draft.by='';store('draft.v1',draft)}
      if(map){map.remove();map=null}
      browse();$('query').focus();break
    case 'locate':
      if(near){near=null;el.textContent='Near me';filterList();break}
      if(!navigator.geolocation)return notice('Location unavailable. Pick a town instead.')
      navigator.geolocation.getCurrentPosition(pos=>{
        near={lat:pos.coords.latitude,lng:pos.coords.longitude}
        $('city').value=''
        $('sort').value='near'
        el.textContent='Clear location'
        filterList()
      },()=>notice('Location unavailable. Pick a town instead.'),{timeout:10000})
      break
    case 'surprise':surprise();break
    case 'now':draft.leave='';changeTime();break
    case 'deadline':draft.by='';changeTime();break
    case 'add':add(rows(key));break
    case 'pick':if($('pick').value)add([row($('pick').value)]);else $('pick').focus();break
    case 'extend':extend(key?rows(key):draft.stops);break
    case 'suggest':{
      const candidate=nearby(view==='planner'?draft.stops:rows(detailId)).find(c=>c.p.id===key)
      if(!candidate)break
      if(view==='planner'){draft.stops=candidate.next;changeTime();sync();window.scrollTo(0,0)}
      else add(candidate.next,true)
      break
    }
    case 'up':case 'down':case 'remove':case 'clear':{
      if(act==='clear'){
        if(!confirm('Clear the current stops?'))break
        draft.stops=[]
      }else{
        const [s]=draft.stops.splice(index,1)
        if(act!=='remove')draft.stops.splice(index+(act==='up'?-1:1),0,s)
      }
      changeTime();sync();break
    }
    case 'weather':weather();break
    case 'savePlan':{
      const name=prompt('Name this trip',unique(draft.stops.map(s=>places.get(s.id).city)).join(' & '))
      if(!name?.trim())break
      trips.push(structuredClone({...draft,name:name.trim(),leave:draft.leave||current()}))
      if(store('trips.v1',trips))notice('Trip saved · <a href="../saved/">View saved trips</a>')
      break
    }
    case 'restore':restore(trips[index]);break
    case 'forget':
      if(confirm('Delete this saved trip?')){trips.splice(index,1);store('trips.v1',trips);savedPage()}
      break
    case 'share':{
      const link=shareUrl()
      if(!link)break
      try{await navigator.clipboard.writeText(link);notice('Trip link copied')}
      catch{prompt('Copy this trip link',link)}
      break
    }
    case 'new':editor();break
    case 'edit':editor(privateList.find(p=>p.id===key));break
    case 'delete':
      if(!confirm('Delete this private place and remove it from all your trips?'))break
      for(const t of [draft,...trips])t.stops=t.stops.filter(s=>s.id!==key)
      saved.delete(key);delete visits[key]
      store('saved.v1',[...saved]);store('visits.v1',visits)
      store('draft.v1',draft);store('trips.v1',trips.filter(t=>t.stops.length))
      if(store('private.v1',privateList.filter(p=>p.id!==key)))location.href=root+'places/'
  }
})
function unavailable(img){
  if(img.classList.contains('scene')){img.hidden=true;img.closest('.intro').classList.add('no-photo')}
  else if(img.closest('.cover'))img.closest('.cover').hidden=true
}
document.addEventListener('error',e=>{if(e.target instanceof HTMLImageElement)unavailable(e.target)},true)
if(!view&&location.hash==='#saved')location.replace(root+'saved/')
else if(view==='planner')planner()
else if(view==='saved')savedPage()
else if(outings.has(view)||view==='places'&&places.has(detailId))detail(detailId)
else browse()
sync()
document.querySelectorAll('img').forEach(img=>{if(img.complete&&!img.naturalWidth)unavailable(img)})
window.addEventListener('storage',e=>{if(e.key?.startsWith('adventures.'))location.reload()})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
setInterval(()=>{
  if(document.hidden||document.activeElement?.matches('input,select,textarea,button')||document.querySelector('dialog'))return
  if($('controls')&&view!=='map'){
    if(!view&&!draft.leave)$('leave').value=current()
    filterList()
  }else if(view==='planner'&&!draft.leave&&!$('forecast')?.textContent&&!params.has('stops'))planner()
},60000)

