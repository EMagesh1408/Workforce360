import 'dotenv/config';
import mongoose from 'mongoose';
import {
  Attendance, Instruction, Leave, Notice, Notification, SecurityEvent, Shift, Team, User, WorkEntry,
} from '../models.js';

/**
 * One-off migration: export every table from the old Supabase (Postgres)
 * project over its REST API and upsert it into MongoDB with the SAME ids and
 * relations (ids are stored as string `_id`s — see models.ts). Password
 * hashes are copied as-is, so everyone keeps their current password.
 *
 * This script is the only place the old connection settings are read, and
 * only from the environment — the running app never sees them.
 *
 * Usage (from backend/, with SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and
 * MONGODB_URI set in backend/.env):
 *   npm run migrate:dry-run   # count rows, write nothing
 *   npm run migrate           # import (safe to re-run: upserts by id)
 */

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const MONGODB_URI = (process.env.MONGODB_URI || '').trim();
const dryRun = process.argv.includes('--dry-run');

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (the source project) in backend/.env first.');
  process.exit(1);
}
if (!MONGODB_URI) {
  console.error('Set MONGODB_URI (the MongoDB target) in backend/.env first.');
  process.exit(1);
}

const PAGE = 1000;
const DATE_FIELDS = ['created_at', 'updated_at', 'check_in', 'check_out', 'decided_at'];

type Row = Record<string, unknown>;

/** Page through a whole Supabase table via PostgREST. */
async function exportTable(table: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*&order=id.asc&limit=${PAGE}&offset=${offset}`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    });
    if (!res.ok) throw new Error(`Export of ${table} failed (${res.status}): ${await res.text()}`);
    const page = (await res.json()) as Row[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

/** Postgres row → Mongo document: id → _id, ISO date strings → Dates, numeric strings → numbers. */
function toDoc(row: Row): Row {
  const { id, ...rest } = row;
  const doc: Row = { _id: id, ...rest };
  for (const f of DATE_FIELDS) {
    if (typeof doc[f] === 'string') doc[f] = new Date(doc[f] as string);
  }
  if (typeof doc.days === 'string') doc.days = Number(doc.days);
  return doc;
}

const TABLES: { name: string; model: any }[] = [
  { name: 'shifts', model: Shift },
  { name: 'teams', model: Team },
  { name: 'users', model: User },
  { name: 'attendance', model: Attendance },
  { name: 'leaves', model: Leave },
  { name: 'work_entries', model: WorkEntry },
  { name: 'notifications', model: Notification },
  { name: 'instructions', model: Instruction },
  { name: 'notices', model: Notice },
  { name: 'security_events', model: SecurityEvent },
];

async function main() {
  await mongoose.connect(MONGODB_URI, { maxPoolSize: 10, serverSelectionTimeoutMS: 10000 });
  // Make sure unique/index definitions exist before inserting.
  await Promise.all(TABLES.map((t) => t.model.init()));
  console.log(`Connected to MongoDB.${dryRun ? ' DRY RUN — nothing will be written.' : ''}`);

  for (const { name, model } of TABLES) {
    const rows = await exportTable(name);
    if (dryRun) {
      const inMongo = await model.countDocuments({});
      console.log(`${name}: ${rows.length} row(s) in Supabase, ${inMongo} already in MongoDB`);
      continue;
    }
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500).map(toDoc);
      await model.bulkWrite(
        chunk.map((doc) => ({
          updateOne: { filter: { _id: doc._id }, update: { $set: doc }, upsert: true },
        })),
        { ordered: false },
      );
    }
    const inMongo = await model.countDocuments({});
    console.log(`${name}: imported ${rows.length} row(s); MongoDB now holds ${inMongo}`);
    if (inMongo < rows.length) {
      throw new Error(`Count mismatch for ${name}: expected at least ${rows.length}, found ${inMongo}`);
    }
  }
  console.log('Migration complete. Ids, relations and password hashes are preserved.');
}

main()
  .catch((err) => {
    console.error('Migration failed:', (err as Error).message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
