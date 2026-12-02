import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createThemeProjectBoardEngine } from '../core/daemon/project-board.mjs';
import { BUILTIN_MODULES_CATALOG } from '../core/shared.mjs';

test('projectBoard module is registered in BUILTIN_MODULES_CATALOG and daemon bridge works', async () => {
  assert.ok(
    BUILTIN_MODULES_CATALOG.some((m) => m.id === 'projectBoard'),
    'projectBoard should exist in BUILTIN_MODULES_CATALOG'
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-pb-test-'));
  try {
    const pb = createThemeProjectBoardEngine({ dataDir: tmpDir });
    const summary = await pb.handleRequest({ action: 'summary' });
    assert.equal(summary.ok, true);
    assert.equal(typeof summary.visibleCount, 'number');

    const iconRes = await pb.handleRequest({
      action: 'syncIcons',
      icons: {
        'demo-id': { dataUrl: 'data:image/png;base64,iVBORw0KGgo=', opaque: true },
        'bad-id': { dataUrl: 'javascript:alert(1)', opaque: false }
      }
    });
    assert.equal(iconRes.ok, true);
    assert.equal(iconRes.count, 1);

    const htmlRes = await pb.handleRequest({ action: 'getAppHtml' });
    assert.equal(htmlRes.ok, true);
    assert.match(htmlRes.html, /<!doctype html>/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
