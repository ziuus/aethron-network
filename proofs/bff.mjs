import {createServer} from 'node:http';
import {WebSocketServer,WebSocket} from 'ws';
import {once} from 'node:events';
import {createClient} from 'redis';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

// Executed inside the CDC fixture while its table, connector and stream are live.
export async function checkBff({id,captured,kafka,db}) {
  const cache=createClient({url:'redis://127.0.0.1:26379',socket:{reconnectStrategy:false}});
  cache.on('error',()=>{});
  await cache.connect();
  const sockets=new WebSocketServer({noServer:true});
  const authorized=req=>req.headers.authorization==='Fixture operator-SH1';
  const latest=async()=> (await db.query('select version,qty from '+id+" where id='d1'")).rows[0];
  const server=createServer(async(req,res)=>{
    if(!authorized(req)){res.writeHead(403).end();return;}
    const cached=cache.isReady && await cache.get(id);
    if(cached){res.setHeader('X-Cache','hit');res.end(cached);return;}
    const data=JSON.stringify(await latest());
    if(cache.isReady) await cache.set(id,data);
    res.end(data);
  });
  function push(socket,row){
    if(socket.readyState===WebSocket.OPEN && row.version>(socket.lastVersion??0)){
      socket.lastVersion=row.version;socket.send(JSON.stringify(row));
    }
  }
  server.on('upgrade',(req,socket,head)=>{
    if(!authorized(req)){socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;}
    sockets.handleUpgrade(req,socket,head,async ws=>push(ws,await latest()));
  });
  const consumer=kafka.consumer({groupId:id+'bff'});
  await consumer.connect();await consumer.subscribe({topic:captured,fromBeginning:true});
  await consumer.run({eachMessage:async({message})=>{
    const msg=JSON.parse(message.value);const row=(msg.payload??msg).after;
    if(row.id!=='d1')return;
    if(cache.isReady) await cache.del(id);
    for(const ws of sockets.clients)push(ws,{version:row.version,qty:row.qty});
  }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='127.0.0.1:'+server.address().port;
  const headers={authorization:'Fixture operator-SH1'};
  const update=qty=>db.query('update '+id+" set qty=$1,version=version+1 where id='d1'",[qty]);
  const versions=[];
  function subscribe(){
    const ws=new WebSocket('ws://'+base,{headers});
    ws.on('message',bytes=>versions.push(JSON.parse(bytes).version));
    return ws;
  }
  async function wait(v){
    for(let i=0;i<200 && !versions.includes(v);i++) await new Promise(r=>setTimeout(r,50));
    assert.ok(versions.includes(v),'missing version '+v);
  }
  try{
    assert.equal((await fetch('http://'+base)).status,403);
    const forbidden=new WebSocket('ws://'+base);
    const [err]=await once(forbidden,'error');assert.match(err.message,/403/);
    await fetch('http://'+base,{headers});
    assert.equal((await fetch('http://'+base,{headers})).headers.get('x-cache'),'hit');
    const first=subscribe();await wait(1);
    await update(41);await wait(2);
    first.close();await once(first,'close');
    await update(42);await update(43);
    const second=subscribe();await update(44);await wait(5);
    assert.deepEqual(versions,[...versions].sort((a,b)=>a-b));
    second.close();await once(second,'close');
    execFileSync('docker',['compose','stop','redis']);
    const fresh=await (await fetch('http://'+base,{headers})).json();
    assert.deepEqual(fresh,{version:5,qty:44});
    console.log('BFF PASS',JSON.stringify({versions,fresh,denied:['REST','WebSocket'],cacheHit:true}));
  }finally{
    execFileSync('docker',['compose','start','redis']);
    await consumer.disconnect();if(cache.isOpen)cache.destroy();
    sockets.close();server.close();
  }
}
