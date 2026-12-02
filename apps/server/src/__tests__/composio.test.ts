import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createDatabase } from '../db/index.js';
import { getComposioCatalog, getComposioStatus, isExcludedNativeSlug } from '../services/composio.js';

test('isExcludedNativeSlug filters out native agy plugins and keeps Figma/Slack/GitHub', () => {
  for (const excluded of [
    'gmail',
    'googledrive',
    'google_docs',
    'google-sheets',
    'googlecalendar',
    'notion',
    'cloudflare',
    'clickup',
    'chrome-devtools',
  ]) {
    assert.equal(isExcludedNativeSlug(excluded), true, `Expected ${excluded} to be excluded`);
  }

  for (const allowed of ['figma', 'github', 'slack', 'linear', 'jira', 'hubspot', 'discord']) {
    assert.equal(isExcludedNativeSlug(allowed), false, `Expected ${allowed} to be allowed`);
  }
});

test('getComposioStatus and getComposioCatalog report unconfigured cleanly when no key is stored', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-composio-test-'));
  const { db, sqlite } = createDatabase(path.join(tmpDir, 'takt.db'));
  try {
    const status = await getComposioStatus(db, 'test-secret-1234567890');
    assert.equal(status.configured, false);
    assert.equal(status.apiKeyHint, null);

    const catalog = await getComposioCatalog(db, 'test-secret-1234567890');
    assert.equal(catalog.status.configured, false);
    assert.deepEqual(catalog.toolkits, []);
  } finally {
    sqlite.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
