import {checkBff} from "./bff.mjs";
import {Kafka,logLevel} from 'kafkajs';
import {MongoClient} from 'mongodb';
import pg from 'pg';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {setTimeout as pause} from 'node:timers/promises';

const id='proof'+randomUUID().replaceAll('-','').slice(0,12);
const topic=id+'-device';
const captured=id+'.public.'+id;
const api='http://127.0.0.1:28083/connectors/'+id;
const kafka=new Kafka({brokers:['127.0.0.1:29092'], logLevel:logLevel.ERROR});
const admin=kafka.admin();
const db=new pg.Client({host:'127.0.0.1',port:25432,user:'postgres',database:'postgres'});
const mongo=new MongoClient('mongodb://127.0.0.1:27087',{serverSelectionTimeoutMS:10000});
const history=mongo.db('proof').collection(id);
const conflicts=mongo.db('proof').collection(id+'_conflicts');
async function waitFor(test, description){
  for(let attempt=0;attempt<80;attempt++){
    if(await test()) return;
    await pause(500);
  }
  throw Error('timeout: '+description);
}
async function consume(topicName,group,handler,done){
  const consumer=kafka.consumer({groupId:group});
  await consumer.connect();
  try{
    await consumer.subscribe({topic:topicName,fromBeginning:true});
    await consumer.run({eachMessage:async ({message})=>handler(JSON.parse(message.value.toString()))});
    await waitFor(done,topicName);
  } finally {await consumer.disconnect();}
}
await db.connect();await mongo.connect();await admin.connect();
try{
  await db.query('create table '+id+'(id text primary key,qty int,version int default 1); create table '+id+'_balance(qty int); insert into '+id+'_balance values (0)');
  const config={'connector.class':'io.debezium.connector.postgresql.PostgresConnector','database.hostname':'pg','database.port':'5432','database.user':'postgres','database.password':'','database.dbname':'postgres','topic.prefix':id,'plugin.name':'pgoutput','slot.name':id,'publication.autocreate.mode':'filtered','publication.name':id,'table.include.list':'public.'+id,'snapshot.mode':'no_data'};
  const installed=await fetch(api+'/config',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(config)});
  assert.ok(installed.ok,await installed.text());
  await waitFor(async()=> (await (await fetch(api+'/status')).json()).tasks?.[0]?.state==='RUNNING','connector');
  await waitFor(async()=> (await db.query('select active from pg_replication_slots where slot_name=$1',[id])).rows[0]?.active,'WAL slot');
  await admin.createTopics({topics:[{topic,numPartitions:1,replicationFactor:1}]});
  const producer=kafka.producer();await producer.connect();
  for(const qty of [40,40,99]){
    await producer.send({topic,acks:-1,messages:[{key:'d1',value:JSON.stringify({id:'d1',qty})}]});
  }
  await producer.disconnect();
  execFileSync('docker',['compose','restart','broker','connect'],{stdio:'inherit'});
  await waitFor(async()=>{try{return (await (await fetch(api+'/status')).json()).tasks?.[0]?.state==='RUNNING';}catch{return false;}},'connector restart');
  for(let pass=0;pass<2;pass++){
    let count=0;
    await consume(topic,id+'history'+pass,async msg=>{
      const old=await history.findOneAndUpdate({_id:msg.id},{$setOnInsert:{qty:msg.qty}},{upsert:true,returnDocument:'after'});
      if(old.qty!==msg.qty) await conflicts.updateOne({_id:msg.id},{$setOnInsert:{qty:msg.qty}},{upsert:true});
      else {
        // One committed operational delta and its durable outbox fact.
        await db.query('with new_event as (insert into '+id+'(id,qty) values($1,$2) on conflict do nothing returning qty) update '+id+'_balance set qty=qty+new_event.qty from new_event',[msg.id,msg.qty]);
      }
      count++;
    },()=>count===3);
  }
  await db.query("begin; insert into "+id+" values('rolledback',0); rollback");
  await db.query("insert into "+id+" values('fence',0)");
  const ids=[];
  await waitFor(async()=> (await admin.listTopics()).includes(captured),'cdc topic');
  await consume(captured,id+'wal',msg=>ids.push((msg.payload??msg).after.id),()=>ids.includes('fence'));
  assert.deepEqual([...new Set(ids)],['d1','fence']);
  assert.equal((await db.query('select qty from '+id+'_balance')).rows[0].qty,40);
  assert.equal(await history.countDocuments(),1);assert.equal(await conflicts.countDocuments(),1);
  assert.deepEqual((await db.query('select qty from '+id+" where id='d1'")).rows,[{qty:40}]);
  console.log(JSON.stringify({topic:captured,ids,history:1,quarantined:1,offsets:await admin.fetchTopicOffsets(captured)}));
  if(process.argv.includes("--bff")) await checkBff({id,captured,kafka,db});
} finally {
  await fetch(api,{method:'DELETE'}).catch(()=>{});
  await admin.disconnect();await mongo.close();await db.end();
}
