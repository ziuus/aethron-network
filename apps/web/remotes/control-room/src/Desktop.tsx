import {useState,useEffect,type ReactNode} from 'react';
import {motion,MotionConfig,useSpring,useReducedMotion,useTransform} from 'motion/react';
import * as Sheet from '@radix-ui/react-dialog';
import {LayoutDashboard,PackageCheck,Truck,Map,Boxes,Workflow,Bell,FlaskConical,ShieldCheck,PanelLeft,ArrowUpRight,LogOut,X,TriangleAlert,Thermometer,ArrowRight,RefreshCw,Activity,Menu} from 'lucide-react';
import {stock,titleCase,utc,type Workspace} from '@sc/ui';
import {Tools} from './Tools';

const icons={overview:LayoutDashboard,requirements:PackageCheck,shipments:Truck,studio:Map,inventory:Boxes,plans:Workflow,alerts:Bell,simulation:FlaskConical,assurance:ShieldCheck};
const spring={type:'spring',stiffness:410,damping:36} as const;
// Magic UI Number Ticker, adapted for live changes and reduced motion (magicui.LICENSE)
function Count({n}:{n:number}){
 const reduced=useReducedMotion(),v=useSpring(reduced?n:0,{stiffness:155,damping:24}),label=useTransform(v,x=>Math.round(x).toLocaleString());
 useEffect(()=>{if(reduced)v.jump(n);else v.set(n)},[n,reduced,v]);
 return <motion.span aria-label={String(n)}>{label}</motion.span>
}
// Radix composition adapted from shadcn/ui Sheet (ui.LICENSE)
function Drawer({name,trigger,children}:{name:string;trigger:ReactNode;children:ReactNode}){
 return <Sheet.Root><Sheet.Trigger className="orb" aria-label={name}>{trigger}</Sheet.Trigger><Sheet.Portal><Sheet.Overlay className="veil"/><Sheet.Content aria-describedby={undefined} className="drawer"><Sheet.Title>{name}</Sheet.Title><Sheet.Close className="orb" aria-label="Close"><X/></Sheet.Close>{children}</Sheet.Content></Sheet.Portal></Sheet.Root>
}
export function Desktop(w:Workspace){
 const {tabs,tab,role,connected,snapshot:s}=w;
 const [fold,set]=useState(localStorage.getItem('rail')==='closed'),[menu,toggle]=useState(false);
 const nav=[...tabs,{key:'assurance' as const,label:'Assurance',open:()=>location.search='?remote=assurance'}];
 const alerts=s?.incidents.filter(i=>!['resolved','closed_unverified'].includes(i.status)).sort((a,b)=>b.detectedAt.localeCompare(a.detectedAt))??[];
 const go=(key:Workspace['tab'])=>()=>tabs.find(t=>t.key===key)?.open();
 const activity=alerts.map(i=><motion.button layout initial={{opacity:0,y:6}} animate={{opacity:1,y:0}} className="notice" key={i.id} onClick={go('alerts')} title={i.summary}><i data-level={i.severity}><TriangleAlert size={17}/></i><span>{titleCase(i.kind)}<small>{i.shipmentId||i.locationId||i.productId} · {i.severity}</small></span><time>{utc(i.detectedAt)}</time></motion.button>);
 return <MotionConfig reducedMotion="user" transition={spring}><div className="desk" data-menu={menu} onKeyDown={e=>{if(e.key==='Escape')toggle(false)}}>
 {menu&&<button className="veil" aria-label="Close navigation" onClick={()=>toggle(false)}/>}
 <motion.nav aria-label="Workspaces" initial={false} animate={{width:fold?82:210}} data-fold={fold}>
 <div className="wordmark"><b>///</b> Sentinel</div>
 {nav.map(({label,key,open})=>{const Icon=icons[key];return <button aria-current={tab===key?'page':undefined} title={label} aria-label={label} key={key} onClick={()=>{toggle(false);open()}}>{tab===key&&<motion.i layoutId="selected" transition={spring}/>}<Icon/>{label}</button>})}
 <button title={fold?'Expand sidebar':'Collapse sidebar'} onClick={()=>{set(!fold);localStorage.setItem('rail',fold?'open':'closed')}}><PanelLeft/>Collapse</button></motion.nav>
 <main><header><button className="hamb" aria-label="Navigation" onClick={()=>toggle(true)}><Menu/></button>
 <h1>{nav.find(t=>t.key===tab)?.label}</h1>
 <span className="context" title={connected?'Connected':'Polling'}><i data-live={connected}/>Simulation · {s?utc(s.now):'—'} UTC</span>
 <Tools tabs={nav}/>
 <Drawer key={tab} name="Notifications" trigger={<><Bell/>{alerts.length>0&&<em/>}</>}>{activity.length?activity:'No open alerts'}</Drawer>
 <Drawer name="Profile" trigger={<b>{role.slice(0,2).toUpperCase()}</b>}><p>{titleCase(role)}</p><button className="action" onClick={w.logout}><LogOut/>Sign out</button></Drawer></header>
 <motion.div key={tab} className="work" data-tab={tab} initial={{opacity:0,y:6}} animate={{opacity:1,y:0}}>
 {!s?<div className="skeleton" role="status">Synchronising ledger</div>:tab==='overview'?<Overview {...w} snapshot={s} activity={activity} go={go}/>:w.children}
 </motion.div></main></div></MotionConfig>
}

function Overview({snapshot:s,go,busy,replan,openPlan,activity}:Workspace & {snapshot:NonNullable<Workspace['snapshot']>;go:(key:Workspace['tab'])=>()=>void;activity:ReactNode[]}){
 const demand=s.requirements.filter(r=>!['cancelled','fulfilled'].includes(r.status)).sort((a,b)=>a.latestAt.localeCompare(b.latestAt));
 const risk=demand.filter(r=>(s.outlook?.[r.id]?.gapAtDeadline??0)>0).length;
 const plan=s.plans.find(p=>p.recommended&&p.validation?.passed&&p.snapshotVersion===s.version&&['validated','reserved','authorized','dispatched'].includes(p.status)&&!p.actions.some(a=>a.kind==='acquire'));
 const cold=s.shipments.find(x=>x.reefer&&x.qualityHold)??s.shipments.find(x=>x.reefer);
 const readings=(cold?s.readings?.[cold.id]??[]:[]).slice(-16);
 const inv=stock(s);
 const critical=s.incidents.filter(i=>i.severity==='critical'&&!['resolved','closed_unverified'].includes(i.status)).length;
 const [expanded,expand]=useState('');
 return <div className="bento">
 <button className="tile risk" onClick={go('requirements')}><h2><TriangleAlert/>At risk<ArrowUpRight/></h2>
 <div className="big"><Count n={risk}/><small> / {demand.length}</small></div><small>Open requirements</small>
 <svg className="gauge" viewBox="0 0 120 120" aria-hidden>{Array.from({length:48},(_,i)=><motion.path key={i} d="M60 5v14" transform={'rotate('+i*7.5+' 60 60)'} strokeWidth="4" strokeLinecap="round" initial={{opacity:0}} animate={{opacity:1}} transition={{delay:i*.009}} stroke={i<Math.round(48*risk/(demand.length||1))?'#ff7037':'var(--borderSoft)'}/>)}</svg></button>
 <button className="tile fleet" onClick={go('shipments')}><h2><Truck/>In transit<ArrowUpRight/></h2><div className="big"><Count n={s.shipments.filter(x=>x.status==='in_transit').length}/></div><small>{s.shipments.filter(x=>x.qualityHold).length} on hold</small></button>
 <button className="tile cold" onClick={()=>{if(cold)sessionStorage.setItem("sensor",cold.id);go("studio")()}}><h2><Thermometer/>Cold chain<ArrowUpRight/></h2><div className="big">{cold?.temperatureC??'—'}<small> °C</small></div><small>{cold?cold.id+(cold.qualityHold?' · Quality hold':''):'No reefer'}</small>
 <div className="samples">{readings.map((r,i)=>r.tempC==null?<span key={i}/>:<i key={i} title={utc(r.observedAt)+' · '+r.tempC+' °C'} style={{height:Math.max(5,100*Math.abs(r.tempC)/Math.max(1,...readings.map(a=>Math.abs(a.tempC??0))))+'%'}}/>)}</div></button>
 <section className="tile deliveries"><h2><span>Deliveries</span><button onClick={go('requirements')}>Demand <ArrowUpRight/></button></h2>
 {demand.length===0&&'No open requirements'}
 {demand.slice(0,6).map(r=>{const p=s.products.find(x=>x.id===r.productId),gap=s.outlook?.[r.id]?.gapAtDeadline;return <button key={r.id} className="delivery" aria-expanded={expanded===r.id} onClick={()=>expand(expanded===r.id?'':r.id)}><span>{p?.name??r.productId}<small>{r.customer}</small></span>
 <span>{r.servedQty} / {r.qtyRequested} {p?.unit}<small>Verified on time</small></span>
 <span className="track"><motion.i initial={{width:0}} animate={{width:Math.min(100,100*r.servedQty/Math.max(1,r.qtyRequested))+'%'}}/></span>
 <span>Due {utc(r.latestAt)}</span><strong data-gap={gap==null?"unknown":!!gap}>{gap==null?'Unknown':gap?gap+' short':'On track'}</strong>
 {expanded===r.id&&<small>{r.id} · {s.outlook?.[r.id]?.onTimeQty??'—'} expected · {r.lateServedQty} late</small>}</button>})}</section>
 <section className="tile events"><h2><Activity/>Recent alerts<button onClick={go('alerts')}>{critical} critical <ArrowUpRight/></button></h2>{activity.length?activity.slice(0,5):'No open alerts'}</section>
 <section className="tile inventory"><h2><Boxes/>Available stock<button onClick={go("inventory")} aria-label="Open inventory"><ArrowUpRight/></button></h2>{inv.slice(0,3).map(h=>{const p=s.products.find(x=>x.id===h.product);return <button key={h.batchId+h.locationId} onClick={go('inventory')}><span>{p?.name} · {h.locationId}</span>{h.free} {p?.unit}</button>})}{!inv.length&&'No stock'}</section>
 <button className="tile mini" onClick={go('studio')}><h2><Map/>Network<ArrowUpRight/></h2><small>{s.locations.length} locations · Schematic</small>
 <svg viewBox="0 0 300 90">{s.locations.filter(l=>Number.isFinite(l.lat)&&Number.isFinite(l.lon)).map(l=>{const coord=(k:'lon'|'lat',length:number)=>{const values=s.locations.map(a=>a[k]).filter(Number.isFinite);return length*(l[k]-Math.min(...values))/(Math.max(...values)-Math.min(...values)||1)};return <g key={l.id} transform={'translate('+(10+coord('lon',280))+' '+(78-coord('lat',68))+')'}><title>{l.name}</title><circle r="9" fill="#ff702f44"/><circle r="5" fill="#fa6222" stroke="white" strokeWidth="2"/></g>})}</svg></button>
 <section className="tile recover" onPointerMove={e=>{
 // Local pointer spotlight adapted from React Bits SpotlightCard (react-bits.LICENSE).
 const node=e.currentTarget,bounds=node.getBoundingClientRect();
 node.style.setProperty('--x',e.clientX-bounds.left+'px');
 node.style.setProperty('--y',e.clientY-bounds.top+'px')
 }}><h2><Workflow/>Recovery</h2><button disabled={busy} className="action" onClick={replan}><RefreshCw/>{busy?'Checking…':'Run recovery'}</button><button onClick={plan?()=>openPlan(plan.id):go('plans')}>{plan?'Review recommendation':'Review plans'}<ArrowRight/></button></section>
 </div>
}
