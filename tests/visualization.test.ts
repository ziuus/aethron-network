import {expect,it} from 'vitest';
import {demoSnapshot} from '@sc/domain';
import {trail,stock,allocation} from '../apps/web/remotes/control-room/src/model';
it('plots recorded positions in longitude first order and omits missing coordinates',()=>{
 const s=demoSnapshot();
 s.readings={'SH-1':[{observedAt:s.now,tempC:4},{observedAt:s.now,tempC:5,lon:76,lat:10}]};
 expect(trail(s,'SH-1')).toEqual([{xy:[76,10],at:s.now,temp:5}]);
});
it('reconciles free, reserved, committed and blocked quantities',()=>{
 const s=structuredClone(demoSnapshot());
 Object.assign(s.holdings[0],{onHand:100,encumbered:20,reserved:15,unavailable:5});
 expect(stock(s)[0]).toMatchObject({free:60,blocked:5});
 s.batches[0].state='quality_hold';
 expect(stock(s)[0]).toMatchObject({free:0,blocked:65});
});
it('separates hypothetical service from a partial receipt',()=>{
 const r={...demoSnapshot().requirements[0],servedQty:48,qtyRequested:120};
 expect(allocation(r)).toEqual({verified:48,outstanding:72,proposed:0,uncovered:72});
});
