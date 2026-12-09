import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import pg from 'pg';
import {databaseOptions, type DatabaseOptions} from '../src/server/database-config.js';
import {ACCOUNT_QUOTAS_SQL, ACCOUNT_QUOTAS_CHECKSUM, DATABASE_SCHEMA_VERSION} from '../src/server/database-migrations.js';

// Frozen schema-2 admission contract, not derived from the admitted database.
// verifyExistingDatabase owns BEGIN/COMMIT and accepts only schema 3: calling
// it inside this transaction could commit guarded work prematurely.
const SCHEMA_2 = [
  {version:1, checksum:'81b18091fdc6334ab7575065ed381514e12ebc8168cf28b97ec7460ded1daf44'},
  {version:2, checksum:'8c4815bd06aa9bdf84db1a3eda893a3773871b0520db16aa6a8f6b4c63dd1962'},
];
const DATA = [
  {version:1, checksum:createHash('sha256').update('kanvas-0.20.0-visualizer-data-v1').digest('hex')},
  {version:2, checksum:'kanvas-0.25.0-agent-guidance-v1'},
  {version:3, checksum:'kanvas-0.32.0-report-context-v1'},
];

/** Only additive quota DDL and its ledger row. No Store/service construction,
 * historical data migrations, application timers, listeners or runtime recovery.
 * Stop all writers and take a coherent backup before invoking this runner. */
export async function migrateSchemaPrestart(options:DatabaseOptions, expected:2|3) {
  if(expected!==2 && expected!==3)throw new Error('Exact expected schema must be 2 or 3.');
  if(DATABASE_SCHEMA_VERSION!==3)throw new Error('This runner supports only schema 2 to 3.');
  const {schema='public', ...connection}=options;
  if(!/^[a-z][a-z0-9_]{0,62}$/.test(schema))throw new Error('Invalid PostgreSQL schema name.');
  const client=new pg.Client({...connection, application_name:'kanvas-schema-prestart',
    connectionTimeoutMillis:5000, statement_timeout:15000,
    options:`-c search_path=${schema},pg_catalog`});
  // pg can emit a second asynchronous error after a rejected query when a
  // backend dies. Observe it without allowing an uncaught EventEmitter error;
  // the same dead connection cannot successfully commit.
  let connectionError:Error|undefined;
  client.on('error',error=>{connectionError=error;});
  try {
    await client.connect();
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout='5s'");
    // Ownership and transaction share one connection: loss rolls back DDL and
    // releases every lock; ownership cannot be lost independently.
    for(const kind of ['runtime','schema','write']) {
      const result=await client.query<{locked:boolean}>(
        'SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked', [`kanvas:${kind}:${schema}`]);
      if(!result.rows[0].locked)throw new Error(`Prestart refused: ${kind} lock is held by another database owner/writer.`);
    }
    // Qualification prevents fallback for absent schemas; table locks also
    // exclude non-cooperating ledger writes/DDL until commit.
    await client.query(`LOCK TABLE "${schema}".schema_migrations, "${schema}".data_migrations IN SHARE ROW EXCLUSIVE MODE`);
    const actual=(await client.query(`SELECT version,checksum FROM "${schema}".schema_migrations ORDER BY version`)).rows;
    const data=(await client.query(`SELECT version,checksum FROM "${schema}".data_migrations ORDER BY version`)).rows;
    const wanted=expected===2?SCHEMA_2:[...SCHEMA_2,{version:3,checksum:ACCOUNT_QUOTAS_CHECKSUM}];
    if(JSON.stringify(actual)!==JSON.stringify(wanted)||JSON.stringify(data)!==JSON.stringify(DATA))
      throw new Error('Prestart requires the exact expected schema/data migration ledgers.');
    if(expected===2) {
      await client.query(ACCOUNT_QUOTAS_SQL);
      await client.query(`INSERT INTO "${schema}".schema_migrations(version,checksum) VALUES(3,$1)`, [ACCOUNT_QUOTAS_CHECKSUM]);
    }
    if(connectionError)throw connectionError;
    const committed=await client.query('COMMIT');
    if(committed.command!=='COMMIT')throw new Error('Schema migration transaction was not committed.');
    return {mode:'schema-only', expected, from:expected, to:3, migrated:expected===2, timersStarted:false, listenersStarted:false};
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally {await client.end();}
}

export function parseSchemaPrestartArguments(args:string[]):2|3 {
  if(args.length!==3||args[0]!=='--apply'||args[1]!=='--expected'||!['2','3'].includes(args[2]))
    throw new Error('Usage: migrate-schema --apply --expected 2|3; stop application/writers and take a coherent backup first.');
  return Number(args[2]) as 2|3;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const expected=parseSchemaPrestartArguments(process.argv.slice(2));
    console.log(JSON.stringify(await migrateSchemaPrestart(databaseOptions(),expected)));
  } catch {
    console.error('Schema-only prestart migration refused or failed. Usage: migrate-schema --apply --expected 2|3; stop writers and take a coherent backup first. Inspect guarded evidence before retrying.');
    process.exitCode=1;
  }
}
