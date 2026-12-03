import postgres from 'postgres';
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const [t] = await sql`select to_regclass('public.data_erasure') is not null as erasure, (select count(*)::int from pg_indexes where indexname in ('error_log_project_idx','error_log_organization_idx')) as idx`;
const e = await sql`select left(message,160) message from error_log where created_at > now() - interval '30 minutes' order by created_at desc limit 3`;
console.log(JSON.stringify({ ...t, errors: e }));
await sql.end();
