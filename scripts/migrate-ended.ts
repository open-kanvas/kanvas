import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Store,id,now} from '../src/server/store.js';
import {databaseOptions,type DatabaseOptions} from '../src/server/database-config.js';
import {migrateEndedSessions} from '../src/server/archive.js';
import {Monitoring} from '../src/server/monitoring.js';

/** No KanvasService construction, initialization, listener, recoveries or scheduler. */
export async function migrateEndedPrestart(options:DatabaseOptions,expected:number){
 if(!Number.isSafeInteger(expected)||expected<0)throw new Error('A nonnegative exact expected count is required.');
 const store=new Store(options,undefined,true);
 try{
  await store.ready;await store.claimRuntime();
  const forbidden=async():Promise<never>=>{throw new Error('Prestart migration cannot perform runtime work.');};
  const monitoring=new Monitoring(store,{authorize:forbidden,inspect:forbidden,validate:forbidden,publish:forbidden},{automatic:false,fetcher:forbidden});
  const result=await store.atomic(async()=>{
   const rows=await store.query<{value:string}>('SELECT value FROM documents WHERE kind=$1',['session']);
   const count=rows.rows.filter(row=>Boolean(JSON.parse(row.value).endedAt)).length;
   if(count!==expected)throw new Error('Legacy-ended inventory changed; no migration applied.');
   return migrateEndedSessions(store,monitoring,{audit:async(type,input={})=>{const event={id:id(),at:now(),type,...input,details:input.details??{}};await store.put('audit-event',event);return event;}});
  });
  return {mode:'ended-to-archive-only',...result,expected,timersStarted:false,listenersStarted:false};
 }finally{await store.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const a=process.argv.slice(2);
 if(a.length!==3||a[0]!=='--apply'||a[1]!=='--expected'||!/^\d+$/.test(a[2])){console.error('Usage: migrate-ended --apply --expected COUNT; stop application/writers and take a coherent backup first.');process.exitCode=1;}
 else try{console.log(JSON.stringify(await migrateEndedPrestart(databaseOptions(),Number(a[2]))));}catch{console.error('Ended-session prestart migration refused or failed; inspect guarded evidence before retrying.');process.exitCode=1;}
}
