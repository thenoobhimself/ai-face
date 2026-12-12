import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const dir = await mkdtemp(path.join(tmpdir(), 'faceconnect-pg-'));
const server = new EmbeddedPostgres({databaseDir: path.join(dir,'db'), port: 55439, user:'postgres', password:'local-test-only', persistent:false, initdbFlags:['--encoding=UTF8','--locale=C'],onLog:()=>{},onError:()=>{}});
let client;
try {
 await server.initialise(); await server.start();
 client=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',password:'local-test-only',database:'postgres'});
 await client.connect();
 // Supabase auth contract shim; tests exercise real PostgreSQL roles, grants and RLS.
 await client.query(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key,email text);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role',true),'') $$;
 grant usage on schema auth to anon,authenticated,service_role;
 grant execute on all functions in schema auth to anon,authenticated,service_role;
 -- Deliberately hostile inherited defaults must be removed by our migrations.
 alter default privileges in schema public grant all on tables to public,anon,authenticated,service_role;`);
 for(const file of (await readdir('supabase/migrations')).sort()) {
  let sql=await readFile('supabase/migrations/'+file,'utf8');
  // The portable distribution lacks pg_cron. Execute the real cleanup body,
  // while verifying the scheduling statement separately in Supabase staging.
  if(file.endsWith('_cron.sql')) sql=sql.replace('create extension if not exists pg_cron;','').replace(/select cron\.schedule\([\s\S]*?;\s*$/,'');
  await client.query(sql); console.log('Applied',file);
 }
 const results=await client.query(await readFile('supabase/tests/rls_tests.sql','utf8'));
 let count=0;
 for(const result of Array.isArray(results)?results:[results]) for(const row of result.rows) for(const value of Object.values(row)) {
  if(typeof value==='string' && /^(ok \d+|1\.\.)/.test(value)) {console.log(value); if(value.startsWith('ok ')) count++;}
 }
 if(count<40) throw Error('Incomplete test execution');
 // Separate real connections race to consume the same bearer credentials.
 const owner='30000000-0000-0000-0000-000000000001';
 await client.query('insert into auth.users(id,email) values($1,$2)',[owner,'race@example.invalid']);
 await client.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
 const invitation=(await client.query('select public.create_invitation() j')).rows[0].j;
 const config={host:'127.0.0.1',port:55439,user:'postgres',password:'local-test-only',database:'postgres'};
 const peers=[new pg.Client(config),new pg.Client(config)];
 try {
  await Promise.all(peers.map(p=>p.connect()));
  await Promise.all(peers.map(p=>p.query('set role anon')));
  const accepts=await Promise.allSettled(peers.map(p=>p.query("select public.accept_invitation($1,'Race guest','','2026-12-12.v1',true,false) j",[invitation.token])));
  if(accepts.filter(r=>r.status==='fulfilled').length!==1) throw Error('Invitation race allowed duplicate consumption');
  const guest=accepts.find(r=>r.status==='fulfilled').value.rows[0].j;
  await Promise.all(peers.map(p=>p.query('reset role; set role service_role')));
  const validations=await Promise.allSettled(peers.map(p=>p.query('select public.validate_enrollment_ticket($1)',[guest.face_ticket])));
  if(validations.filter(r=>r.status==='fulfilled').length!==1) throw Error('Ticket race allowed duplicate consumption');
  await peers[1].query('reset role; set role anon');
  const finalRace=await Promise.allSettled([
   peers[0].query("select public.save_template($1,$2,false,'face','race',512,decode(repeat('ab',40),'hex'),'{}')",[owner,guest.member_id]),
   peers[1].query('select public.revoke_consent($1)',[guest.revoke_token]),
  ]);
  if(finalRace[1].status!=='fulfilled') throw finalRace[1].reason;
  if(finalRace[0].status==='rejected' && !['consent_required','validated_ticket_required'].includes(finalRace[0].reason.message)) throw finalRace[0].reason;
  const remaining=await client.query('select count(*)::int n from public.biometric_templates where owner_id=$1',[owner]);
  if(remaining.rows[0].n!==0) throw Error('Revocation race left a template');
  console.log('PASS: concurrent invitation consumption, ticket consumption, save versus revocation');
 } finally {await Promise.all(peers.map(p=>p.end()));}
 await client.query('delete from auth.users where id=$1',[owner]);
 await client.query(await readFile('supabase/seed.sql','utf8'));
 const seed = await client.query('select count(*)::int n from public.biometric_templates');
 if(seed.rows[0].n!==3) throw Error('Seed did not create 3 synthetic templates');
 console.log('PASS: synthetic seed');
 console.log(`PASS: ${count} PostgreSQL assertions + 3 concurrent scenarios. Not tested: real Supabase Auth/PostgREST, pg_cron scheduler.`);
} finally {
 if(client) await client.end();
 await server.stop().catch(()=>{});
 const target=path.resolve(dir);
 if(path.dirname(target)!==path.resolve(tmpdir()) || !path.basename(target).startsWith('faceconnect-pg-')) throw Error('Unexpected temporary directory');
 await rm(target,{recursive:true,force:true});
}
