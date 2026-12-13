import { z } from 'zod';
import type {NetworkSnapshot} from '@sc/contracts';

// Initial operational manifest. Balances and custody are inputs. Fulfilment,
// reservations, quality decisions and events cannot be supplied by the importer.
const id=z.string().trim().min(1).max(96).regex(/^[a-zA-Z0-9_.:-]+$/);
const name=z.string().trim().min(1).max(180);
const at=z.string().datetime();
const count=z.number().int().nonnegative().max(2147483647);
const positive=count.min(1);
const temperature=z.number().min(-273.15).max(250);
const site=z.object({id,name,kind:z.enum(['farm','hub','cold_store','warehouse','retail','market','kitchen']),lat:z.number().min(-90).max(90),lon:z.number().min(-180).max(180),region:name,capacityKg:positive,docks:count}).strict();
const product=z.object({id,name,unit:name,category:z.enum(['fresh_produce','dairy','pharma','frozen','dry']),tempMinC:temperature,tempMaxC:temperature,shelfLifeHours:positive,unitValue:count}).strict();
const batch=z.object({id,locationId:id,productId:id,lot:name,qty:positive,producedAt:at,expiresAt:at,unitCost:count,state:z.enum(['available','quarantined','quality_hold'])}).strict();
const demand=z.object({id,customer:name,demandOwner:name,locationId:id,productId:id,qtyRequested:positive,earliestAt:at,latestAt:at,priority:z.enum(['life_safety','critical','essential','standard']),protected:z.boolean(),source:z.enum(['contract','order','emergency','forecast']),unitValue:count}).strict();
const vehicle=z.object({id,name,locationId:id,reefer:z.boolean(),capacityKg:positive,costPerKm:count,availableFrom:at,availableTo:at}).strict();
const shipment=z.object({id,vehicleId:id,originLocationId:id,destinationLocationId:id,departAt:at,etaAt:at,distanceKm:z.number().positive().finite(),driver:id,source:z.enum(['own','supplier','emergency']),cargo:z.array(z.object({batchId:id,qty:positive}).strict()).min(1)}).strict();
const schema=z.object({locations:z.array(site).min(1),products:z.array(product).min(1),batches:z.array(batch),requirements:z.array(demand),vehicles:z.array(vehicle),shipments:z.array(shipment)}).strict();
function requireValid(ok:unknown):asserts ok{if(!ok)throw Object.assign(new Error('Invalid manifest reference, interval or quantity'),{statusCode:400})}
export function operationalSnapshot(input:unknown,empty:NetworkSnapshot):NetworkSnapshot{
 const parsed=schema.safeParse(input);
 if(!parsed.success)throw Object.assign(new Error('Invalid manifest at '+parsed.error.issues[0].path.join('.')),{statusCode:400});
 const m=parsed.data;
 for(const list of Object.values(m))requireValid(new Set(list.map(x=>x.id)).size===list.length);
 const sites=new Set(m.locations.map(x=>x.id));
 const products=new Set(m.products.map(x=>x.id));
 for(const p of m.products)requireValid(p.tempMinC<=p.tempMaxC);
 for(const d of m.requirements)requireValid(sites.has(d.locationId)&&products.has(d.productId)&&Date.parse(d.earliestAt)<=Date.parse(d.latestAt));
 for(const v of m.vehicles)requireValid(sites.has(v.locationId)&&Date.parse(v.availableFrom)<Date.parse(v.availableTo));
 const batches=new Map(m.batches.map(b=>[b.id,b]));
 const balances=new Map(m.batches.map(b=>[b.id,b.qty]));
 const assigned=new Set<string>();
 const shipments=m.shipments.map(x=>{
 const v=m.vehicles.find(v=>v.id===x.vehicleId);
 requireValid(v&&!assigned.has(v.id)&&sites.has(x.destinationLocationId)&&x.originLocationId===v.locationId&&Date.parse(x.departAt)<=Date.parse(empty.now)&&Date.parse(x.departAt)<Date.parse(x.etaAt));
 assigned.add(v.id);
 requireValid(new Set(x.cargo.map(l=>l.batchId)).size===x.cargo.length);
 const cargo=x.cargo.map(l=>{
  const batch=batches.get(l.batchId);
  requireValid(batch&&batch.state==='available'&&batch.locationId===x.originLocationId&&Date.parse(batch.producedAt)<=Date.parse(x.departAt));
  const left=balances.get(l.batchId)!-l.qty;requireValid(left>=0);balances.set(l.batchId,left);
  return {...l,productId:batch.productId,verifiedQty:0};
 });
 return {...x,cargo,reefer:v.reefer,status:'in_transit' as const};
 });
 const holdings=m.batches.map(b=>{
 requireValid(sites.has(b.locationId)&&products.has(b.productId)&&Date.parse(b.producedAt)<=Date.parse(empty.now)&&Date.parse(b.producedAt)<Date.parse(b.expiresAt));
 const onHand=balances.get(b.id)!;
 return {batchId:b.id,locationId:b.locationId,onHand,reserved:0,encumbered:0,unavailable:b.state==='available'?0:onHand};
 });
 return {...empty,locations:m.locations,products:m.products.map(p=>({...p,substituteFor:[]})),batches:m.batches,holdings,shipments,
 resources:m.vehicles.map(v=>({...v,kind:'vehicle'})),requirements:m.requirements.map(d=>({...d,servedQty:0,lateServedQty:0,historicalMissQty:0,backlogQty:0,status:'open',allowedSubstituteProductIds:[]}))};
}
