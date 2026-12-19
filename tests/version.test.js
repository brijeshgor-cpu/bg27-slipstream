// Version shown in the footer matches package.json, and the release date is a real date.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_VERSION, APP_UPDATED, updatedLabel } from '../src/version.js';

test('APP_VERSION matches package.json and APP_UPDATED is a valid date', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  assert.equal(APP_VERSION, pkg.version);
  assert.match(APP_UPDATED, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(!Number.isNaN(Date.parse(APP_UPDATED)));
  assert.equal(updatedLabel('2026-01-05'), '5 Jan 2026');
});
