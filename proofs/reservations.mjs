import pg from 'pg';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

const schema = 'race_' + randomUUID().replaceAll('-', '');
const clients = [0,1].map(() => new pg.Client({host:process.env.PGHOST || '127.0.0.1', port:Number(process.env.PGPORT || 25432), user:'postgres',database:'postgres'}));
await Promise.all(clients.map(c => c.connect()));
const [db] = clients;
try {
  await db.query('create schema ' + schema);
  for (const c of clients) await c.query('set search_path to ' + schema);
  console.log((await db.query('select version() as server')).rows);
  await db.query('create table stock (stock_id int generated always as identity primary key, free int check(free>=0), held boolean); create table claims(id text primary key, slot int4range, exclude using gist (slot with &&)); create table intents(id text primary key)');
  async function reserve(c,id,qty,slot) {
    await c.query('begin');
    try {
      await c.query('select stock_id from stock for update');
      const inserted = await c.query('insert into claims values ($1,$2) on conflict(id) do nothing returning id',[id,slot]);
      if (inserted.rowCount && !(await c.query('update stock set free=free-$1 where free >= $1 and not held',[qty])).rowCount) throw Error('stock');
      await c.query('commit');
      return inserted.rowCount ? 'won' : 'replayed';
    } catch (e) {
      await c.query('rollback');
      if (e.message==='stock' || e.code==='23P01') return 'conflict';
      throw e;
    }
  }
  for (const [qty,slot] of [[100,null],[0,'[10,11)'],[100,'[10,11)']]) {
    await db.query('truncate claims,stock; insert into stock(free,held) values (150,false)');
    const results=await Promise.all(clients.map((c,i)=>reserve(c,String(i),qty,slot)));
    assert.deepEqual([...results].sort(),['conflict','won']);
    const winner=String(results.indexOf('won'));
    assert.equal(await reserve(db,winner,qty,slot),'replayed');
    const ledger=(await db.query('select free,(select count(*)::int from claims) claims from stock')).rows[0];
    assert.deepEqual(ledger,{free:150-qty,claims:1});
    assert.equal(await reserve(db,'adjacent',0,'[11,12)'),'won');
    await db.query('update stock set held=true');
    const intent=await db.query('insert into intents select id from claims,stock where id=$1 and not held returning id',[winner]);
    assert.equal(intent.rowCount,0);
    console.log({qty,slot,results,ledger,adjacent:true,blockedDispatch:true});
  }
} finally {
  await db.query('drop schema ' + schema + ' cascade');
  await Promise.all(clients.map(c => c.end()));
}
