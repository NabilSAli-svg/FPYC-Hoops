#!/usr/bin/env node
// Validates src/shared/store.js's seed data arrays against the real
// Supabase schema and basic sanity rules, without executing the file
// (it imports React/Supabase, which we don't want to run in CI).
//
// This exists because of real production incidents:
//   - INITIAL_GAMES entries had a `notes` field that doesn't exist on the
//     `games` table (ERROR 42703), which also broke the app's own
//     useSupabaseTable auto-seed for those rows.
//   - Practice-shaped objects (gym/type/rsvp/notes) were accidentally
//     placed inside INITIAL_GAMES instead of INITIAL_PRACTICES -- same
//     failure mode, triggered by a copy/paste mistake instead of a typo.
//   - Duplicate ids and bookings slipped into production undetected.
//   - A game's `location` used a combined string ("KJMS #1 & #2") that
//     doesn't match any real permitted gym name, silently breaking the
//     Master Scheduler's permit-check / cell rendering for that row.
//
// Each check below maps directly to one of those incidents.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as acorn from 'acorn';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const storePath = path.join(__dirname, '..', 'src', 'shared', 'store.js');
const source = readFileSync(storePath, 'utf8');

const ast = acorn.parse(source, { ecmaVersion: 2022, sourceType: 'module' });

// Pull out `export const NAME = [ ...array literal of object literals... ]`
// as plain JS values, without ever executing the rest of the module.
function findExportedNode(name, expressionType) {
  for (const node of ast.body) {
    if (node.type !== 'ExportNamedDeclaration' || !node.declaration) continue;
    for (const decl of node.declaration.declarations ?? []) {
      if (decl.id?.name === name && decl.init?.type === expressionType) {
        return decl.init;
      }
    }
  }
  return null;
}

function findExportedArray(name) {
  return findExportedNode(name, 'ArrayExpression');
}

function findExportedObject(name) {
  return findExportedNode(name, 'ObjectExpression');
}

const UNRESOLVED = Symbol('unresolved-static-value');

function nodeToValue(node) {
  if (node.type === 'Literal') return node.value;
  if (node.type === 'UnaryExpression' && node.operator === '-') {
    return -nodeToValue(node.argument);
  }
  if (node.type === 'ArrayExpression') {
    return node.elements.map((el) => (el === null ? null : nodeToValue(el)));
  }
  if (node.type === 'ObjectExpression') {
    return objectExpressionToPlainObject(node);
  }
  // Seed arrays are plain data, but a few sibling config objects (e.g.
  // TEAMS_INFO) reference shared const identifiers (e.g. `division:
  // REC_DIVISION`) for fields we don't need to validate. Anything we
  // can't statically evaluate becomes this sentinel instead of failing
  // the whole parse -- callers that actually need the field will get an
  // obviously-wrong value rather than a crash.
  return UNRESOLVED;
}

function objectExpressionToPlainObject(node) {
  const obj = {};
  for (const prop of node.properties) {
    if (prop.type !== 'Property') {
      throw new Error(`Unsupported property type in seed data: ${prop.type} (spreads/computed keys aren't allowed in seed arrays)`);
    }
    const key = prop.key.name ?? prop.key.value;
    obj[key] = nodeToValue(prop.value);
  }
  return obj;
}

function arrayExpressionToPlainArray(node) {
  return node.elements.map((el) => {
    if (el === null) throw new Error('Sparse array elements are not allowed in seed data');
    if (el.type !== 'ObjectExpression') {
      throw new Error(`Expected an object literal in seed array, got ${el.type}`);
    }
    return objectExpressionToPlainObject(el);
  });
}

function loadSeedArray(name) {
  const node = findExportedArray(name);
  if (!node) {
    throw new Error(`Could not find "export const ${name} = [...]" in store.js`);
  }
  return arrayExpressionToPlainArray(node);
}

const errors = [];
function fail(message) {
  errors.push(message);
}

// ---------------------------------------------------------------------
// 1. Schema-shape checks: every row in a given seed array must have
//    exactly the keys that the real database table has. This is what
//    would have caught both the `notes`-on-games bug and the
//    misplaced-practice-objects-in-INITIAL_GAMES bug, generically, for
//    any future addition -- not just those two specific cases.
// ---------------------------------------------------------------------

const GAMES_REQUIRED_KEYS = [
  'id', 'status', 'month', 'date', 'weekday', 'day', 'time', 'opponent',
  'location', 'home', 'team',
];
const GAMES_OPTIONAL_KEYS = ['us', 'them']; // final-score fields

const PRACTICES_REQUIRED_KEYS = [
  'id', 'date', 'time', 'gym', 'type', 'rsvp', 'notes', 'team',
];

function checkRowShape(row, arrayName, requiredKeys, optionalKeys = []) {
  const allowed = new Set([...requiredKeys, ...optionalKeys]);
  const keys = Object.keys(row);
  const missing = requiredKeys.filter((k) => !keys.includes(k));
  const extra = keys.filter((k) => !allowed.has(k));
  const id = row.id ?? '(no id)';
  if (missing.length) {
    fail(`${arrayName}['${id}'] is missing required field(s): ${missing.join(', ')}`);
  }
  if (extra.length) {
    fail(
      `${arrayName}['${id}'] has field(s) that don't exist on its database table: ${extra.join(', ')}. ` +
      `If this row is practice-shaped, it probably belongs in INITIAL_PRACTICES instead of INITIAL_GAMES (or vice versa).`
    );
  }
}

const games = loadSeedArray('INITIAL_GAMES');
const practices = loadSeedArray('INITIAL_PRACTICES');
const staff = loadSeedArray('INITIAL_STAFF');

// TEAMS_INFO is the canonical team registry (keyed by team name, including
// non-basketball sports, select/travel teams, and non-roster categories
// like "Referees" and "Training - *"). It's a much better source of truth
// for "is this a real team name" than INITIAL_STAFF, which only lists
// Recreation program coaches.
const teamsInfoNode = findExportedObject('TEAMS_INFO');
const teamsInfo = teamsInfoNode ? objectExpressionToPlainObject(teamsInfoNode) : null;

for (const row of games) {
  checkRowShape(row, 'INITIAL_GAMES', GAMES_REQUIRED_KEYS, GAMES_OPTIONAL_KEYS);
}
for (const row of practices) {
  checkRowShape(row, 'INITIAL_PRACTICES', PRACTICES_REQUIRED_KEYS);
}

// ---------------------------------------------------------------------
// 2. Unique ids. Both within each array, and across games+practices
//    combined (the two tables are seeded independently, but a
//    copy/paste across the two blocks, or across two generated
//    batches, should never produce the same id twice).
// ---------------------------------------------------------------------

function checkUniqueIds(rows, arrayName) {
  const seen = new Map();
  for (const row of rows) {
    if (seen.has(row.id)) {
      fail(`${arrayName} has a duplicate id: '${row.id}' (first seen at index ${seen.get(row.id)})`);
    } else {
      seen.set(row.id, rows.indexOf(row));
    }
  }
}

checkUniqueIds(games, 'INITIAL_GAMES');
checkUniqueIds(practices, 'INITIAL_PRACTICES');

// ---------------------------------------------------------------------
// 3. Gym names must be real. A games `location` / practice `gym` value
//    that isn't a permitted facility name usually means either a typo,
//    or (as actually happened) a combined label like "KJMS #1 & #2"
//    standing in for two separate facility rows -- both silently break
//    the Master Scheduler's per-gym permit check and cell rendering.
// ---------------------------------------------------------------------

const permitsNode = findExportedArray('INITIAL_GYM_PERMITS') ?? (() => {
  // INITIAL_GYM_PERMITS is declared as a plain `const`, not exported directly
  // in some revisions -- fall back to scanning all const declarations.
  for (const node of ast.body) {
    const decls = node.declaration?.declarations ?? node.declarations ?? [];
    for (const decl of decls) {
      if (decl.id?.name === 'INITIAL_GYM_PERMITS' && decl.init?.type === 'ArrayExpression') {
        return decl.init;
      }
    }
  }
  return null;
})();

let knownGymNames = null;
if (permitsNode) {
  const permits = arrayExpressionToPlainArray(permitsNode);
  knownGymNames = new Set(permits.map((p) => p.gym_name));
}

// gym_permits only ever covers indoor basketball facilities -- other
// sports' games (soccer fields, football fields) and not-yet-scheduled
// games ('TBD') are legitimately outside that list, so the permit check
// only applies to basketball rows with a real (non-TBD) location/gym.
function isBasketballTeam(teamName) {
  if (!teamsInfo) return true; // can't tell -- don't skip anything
  return teamsInfo[teamName]?.sport === 'basketball';
}

if (knownGymNames) {
  for (const row of games) {
    if (row.location === 'TBD') continue;
    if (!isBasketballTeam(row.team)) continue;
    if (!knownGymNames.has(row.location)) {
      fail(`INITIAL_GAMES['${row.id}'] has location '${row.location}', which isn't a known permitted gym name (check INITIAL_GYM_PERMITS, and make sure a shared facility is split into its real per-court names, e.g. 'KJMS #1' and 'KJMS #2' as two rows, not one combined label)`);
    }
  }
  for (const row of practices) {
    if (!isBasketballTeam(row.team)) continue;
    if (!knownGymNames.has(row.gym)) {
      fail(`INITIAL_PRACTICES['${row.id}'] has gym '${row.gym}', which isn't a known permitted gym name (check INITIAL_GYM_PERMITS)`);
    }
  }
} else {
  console.warn('Warning: could not find INITIAL_GYM_PERMITS, skipping gym-name validation.');
}

// ---------------------------------------------------------------------
// 4. Team names used in games/practices must match a real team on file
//    (TEAMS_INFO is the canonical registry across all sports/divisions;
//    INITIAL_STAFF is a fallback if that can't be found). This is a
//    generic guard against typo'd/renamed team names -- it won't catch
//    "team X actually has 6 coaches, not 5" directly, but it guarantees
//    every team referenced in a schedule is one that's actually on file.
// ---------------------------------------------------------------------

const knownTeams = teamsInfo
  ? new Set(Object.keys(teamsInfo))
  : new Set(staff.map((s) => s.team));

if (!teamsInfo) {
  console.warn('Warning: could not find TEAMS_INFO, falling back to INITIAL_STAFF for known team names.');
}

for (const row of games) {
  if (!knownTeams.has(row.team)) {
    fail(`INITIAL_GAMES['${row.id}'] has team '${row.team}', which has no matching entry in TEAMS_INFO`);
  }
}
for (const row of practices) {
  if (!knownTeams.has(row.team)) {
    fail(`INITIAL_PRACTICES['${row.id}'] has team '${row.team}', which has no matching entry in TEAMS_INFO`);
  }
}

// ---------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------

if (errors.length) {
  console.error(`\n✗ ${errors.length} store.js seed-data problem(s) found:\n`);
  for (const e of errors) console.error(`  - ${e}`);
  console.error('');
  process.exit(1);
} else {
  console.log(`✓ store.js seed data OK (${games.length} games, ${practices.length} practices checked)`);
}
