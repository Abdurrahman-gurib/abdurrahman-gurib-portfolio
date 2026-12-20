'use strict';

/*
 * PostgreSQL layer.
 *
 * Projects are kept in the database as JSONB so the site can be filtered and
 * updated without a redeploy. The JSON files in /data are the seed and also
 * the fallback: if the database cannot be reached, pages still render from
 * the files and only the enquiry form is affected.
 */

const { Pool } = require('pg');
const content = require('./content');

const url = process.env.DATABASE_URL || '';
const schema = (process.env.DB_SCHEMA || 'portfolio').replace(/[^a-z0-9_]/gi, '');

let pool = null;
let ready = false;
let lastError = null;

if (url) {
  const local = /localhost|127\.0\.0\.1/.test(url);
  pool = new Pool({
    connectionString: url,
    ssl: local || process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 8000,
    options: `-c search_path=${schema},public`
  });
  pool.on('error', (err) => {
    lastError = err.message;
  });
}

const DDL = `
  create schema if not exists ${schema};

  create table if not exists ${schema}.projects (
    slug        text primary key,
    position    integer not null default 0,
    category    text not null,
    featured    boolean not null default false,
    data        jsonb not null,
    updated_at  timestamptz not null default now()
  );
  create index if not exists projects_category_idx on ${schema}.projects (category, position);

  create table if not exists ${schema}.enquiries (
    id            bigserial primary key,
    name          text not null,
    email         text not null,
    company       text,
    phone         text,
    business_type text,
    need          text,
    message       text not null,
    project_slug  text,
    handled       boolean not null default false,
    created_at    timestamptz not null default now()
  );

  create table if not exists ${schema}.visits (
    day   date not null,
    path  text not null,
    hits  integer not null default 0,
    primary key (day, path)
  );
`;

async function init() {
  if (!pool) {
    lastError = 'DATABASE_URL is not set';
    return false;
  }
  try {
    await pool.query(DDL);
    await seed();
    ready = true;
    lastError = null;
  } catch (err) {
    ready = false;
    lastError = err.message;
    console.error('[db] not available, serving from data files:', err.message);
  }
  return ready;
}

async function seed() {
  const projects = content.projects();
  const client = await pool.connect();
  try {
    await client.query('begin');
    for (const p of projects) {
      await client.query(
        `insert into ${schema}.projects (slug, position, category, featured, data, updated_at)
         values ($1, $2, $3, $4, $5, now())
         on conflict (slug) do update
           set position = excluded.position,
               category = excluded.category,
               featured = excluded.featured,
               data     = excluded.data,
               updated_at = now()`,
        [p.slug, p.position, p.category, !!p.featured, JSON.stringify(p)]
      );
    }
    await client.query(`delete from ${schema}.projects where not (slug = any($1::text[]))`, [
      projects.map((p) => p.slug)
    ]);
    await client.query('commit');
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}

function matches(p, f) {
  if (f.category && p.category !== f.category) return false;
  if (f.sector && !(p.sectors || []).includes(f.sector)) return false;
  return true;
}

async function listProjects(filter = {}) {
  if (ready) {
    try {
      const { rows } = await pool.query(
        `select data from ${schema}.projects
          where ($1::text is null or category = $1)
            and ($2::text is null or data->'sectors' ? $2)
          order by position`,
        [filter.category || null, filter.sector || null]
      );
      return rows.map((r) => r.data);
    } catch (err) {
      lastError = err.message;
    }
  }
  return content.projects().filter((p) => matches(p, filter));
}

async function getProject(slug) {
  if (ready) {
    try {
      const { rows } = await pool.query(`select data from ${schema}.projects where slug = $1`, [slug]);
      if (rows[0]) return rows[0].data;
      return null;
    } catch (err) {
      lastError = err.message;
    }
  }
  return content.projects().find((p) => p.slug === slug) || null;
}

async function saveEnquiry(e) {
  if (!ready) throw new Error('database unavailable');
  const { rows } = await pool.query(
    `insert into ${schema}.enquiries (name, email, company, phone, business_type, need, message, project_slug)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id, created_at`,
    [e.name, e.email, e.company, e.phone, e.business_type, e.need, e.message, e.project_slug]
  );
  return rows[0];
}

async function listEnquiries() {
  if (!ready) return [];
  const { rows } = await pool.query(
    `select * from ${schema}.enquiries order by created_at desc limit 500`
  );
  return rows;
}

async function setHandled(id, handled) {
  if (!ready) return;
  await pool.query(`update ${schema}.enquiries set handled = $2 where id = $1`, [id, handled]);
}

function countVisit(path) {
  if (!ready) return;
  pool
    .query(
      `insert into ${schema}.visits (day, path, hits) values (current_date, $1, 1)
       on conflict (day, path) do update set hits = ${schema}.visits.hits + 1`,
      [path.slice(0, 200)]
    )
    .catch(() => {});
}

async function visitSummary() {
  if (!ready) return [];
  const { rows } = await pool.query(
    `select path, sum(hits)::int as hits, max(day) as last_day
       from ${schema}.visits
      where day > current_date - 90
      group by path order by hits desc limit 60`
  );
  return rows;
}

function status() {
  return { configured: !!pool, ready, error: lastError };
}

module.exports = {
  init,
  listProjects,
  getProject,
  saveEnquiry,
  listEnquiries,
  setHandled,
  countVisit,
  visitSummary,
  status
};
