import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool, { schema });

async function ensureLocalSchema() {
  await pool.query(`
    create table if not exists sessions (
      id serial primary key,
      title text not null,
      source_type text not null default 'text',
      source_text text,
      source_url text,
      status text not null default 'pending',
      candidate_count integer not null default 0,
      accepted_count integer not null default 0,
      rejected_count integer not null default 0,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
  `);

  await pool.query(`
    alter table sessions add column if not exists source_type text not null default 'text';
    alter table sessions add column if not exists source_text text;
    alter table sessions add column if not exists source_url text;
    alter table sessions add column if not exists status text not null default 'pending';
    alter table sessions add column if not exists candidate_count integer not null default 0;
    alter table sessions add column if not exists accepted_count integer not null default 0;
    alter table sessions add column if not exists rejected_count integer not null default 0;
    alter table sessions add column if not exists created_at timestamptz not null default now();
    alter table sessions add column if not exists updated_at timestamptz not null default now();
  `);

  await pool.query(`
    create table if not exists candidates (
      id serial primary key,
      session_id integer not null references sessions(id) on delete cascade,
      kind text not null default 'node',
      node_type text,
      relationship_type text,
      title text not null,
      summary text,
      source_fragment text,
      confidence real not null default 0.8,
      status text not null default 'pending',
      review_note text,
      from_candidate_id integer,
      to_candidate_id integer,
      created_at timestamptz not null default now()
    );
  `);

  await pool.query(`
    alter table candidates add column if not exists kind text not null default 'node';
    alter table candidates add column if not exists node_type text;
    alter table candidates add column if not exists relationship_type text;
    alter table candidates add column if not exists summary text;
    alter table candidates add column if not exists source_fragment text;
    alter table candidates add column if not exists confidence real not null default 0.8;
    alter table candidates add column if not exists status text not null default 'pending';
    alter table candidates add column if not exists review_note text;
    alter table candidates add column if not exists from_candidate_id integer;
    alter table candidates add column if not exists to_candidate_id integer;
    alter table candidates add column if not exists created_at timestamptz not null default now();
  `);

  await pool.query(`
    create table if not exists conversations (
      id serial primary key,
      title text not null,
      created_at timestamptz not null default now()
    );
  `);

  await pool.query(`
    create table if not exists messages (
      id serial primary key,
      conversation_id integer not null references conversations(id) on delete cascade,
      role text not null,
      content text not null,
      created_at timestamptz not null default now()
    );
  `);
}

export const dbReady = ensureLocalSchema();

export * from "./schema";
