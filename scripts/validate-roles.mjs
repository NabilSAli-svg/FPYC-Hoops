#!/usr/bin/env node
// Regression guard for src/shared/roles.js.
//
// Real incident: `league_director`'s `views` array was missing
// 'scheduler', so league directors could only see their own team on the
// Master Scheduler instead of the full calendar admins and coaches see.
// Nothing enforced that the two "scoped, can-edit" console roles
// (coach, league_director) stay in sync on views that both clearly need.
//
// roles.js has no side-effecting imports, so it's safe to import directly
// instead of statically parsing it.

import { ROLES } from '../src/shared/roles.js';

const errors = [];
const fail = (msg) => errors.push(msg);

const VALID_VIEWS = new Set([
  'dashboard', 'roster', 'schedule', 'scheduler', 'lineup', 'attendance',
  'messages', 'stats', 'evaluations', 'draftboard', 'staff', 'settings',
  'announcements', 'signups', 'budget', 'payments', 'inventory', 'season',
  'officials',
]);

for (const [key, def] of Object.entries(ROLES)) {
  if (def.id !== key) fail(`ROLES.${key}.id ('${def.id}') doesn't match its own key`);
  if (def.views !== '*' && !Array.isArray(def.views)) {
    fail(`ROLES.${key}.views must be '*' or an array, got ${typeof def.views}`);
    continue;
  }
  if (Array.isArray(def.views)) {
    for (const v of def.views) {
      if (!VALID_VIEWS.has(v)) {
        fail(`ROLES.${key}.views includes '${v}', which isn't in the known view list (typo, or VALID_VIEWS in this script needs updating)`);
      }
    }
  }
}

// The actual regression: every role that can edit a scoped set of teams
// (currently coach and league_director) must be able to see the Master
// Scheduler. If a new scoped/can-edit role is added without 'scheduler',
// this will catch it immediately instead of waiting for a user to notice
// their calendar is missing events.
for (const [key, def] of Object.entries(ROLES)) {
  if (def.teamScope === 'scoped' && def.canEdit && def.views !== '*') {
    if (!def.views.includes('scheduler')) {
      fail(`ROLES.${key} can edit a scoped set of teams but is missing the 'scheduler' view -- this is exactly the bug that broke the Master Scheduler for league directors (PR #426). Add 'scheduler' to its views.`);
    }
  }
}

if (errors.length) {
  console.error(`\n✗ ${errors.length} roles.js problem(s) found:\n`);
  for (const e of errors) console.error(`  - ${e}`);
  console.error('');
  process.exit(1);
} else {
  console.log(`✓ roles.js OK (${Object.keys(ROLES).length} roles checked)`);
}
