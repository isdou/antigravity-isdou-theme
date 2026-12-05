import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { ownsWorkbenchEndpoint } from '../core/daemon/host-endpoint.mjs';
import { createCdpManager } from '../core/daemon/cdp-bridge.mjs';
import { DEFAULT_ALLOWED_ORIGINS, isAllowedOrigin } from '../core/shared.mjs';

test('origin rules match parsed hosts, optional fixed ports and whole path segments', () => {
  assert.ok(isAllowedOrigin('http://localhost:46321/workbench'));
  assert.ok(isAllowedOrigin('vscode-file://vscode-app/workbench'));
  assert.ok(isAllowedOrigin('plugin://swarm--studio/view'));
  assert.equal(isAllowedOrigin('https://example.invalid/workbench'), false);
  assert.equal(isAllowedOrigin('http://localhost.example.invalid/'), false);
  const origins = ['https://example.invalid:8000/work'];
  assert.ok(isAllowedOrigin('https://example.invalid:8000/work/project', origins));
  assert.equal(isAllowedOrigin('https://example.invalid:8001/work/project', origins), false);
  assert.equal(isAllowedOrigin('https://example.invalid:8000/worker', origins), false);
});

test('CDP binds and evaluates only in the current main world and re-verifies each document', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-protocol-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let page, rootFrame, generation = 1;
  const server = http.createServer((_request, response) => response.end(JSON.stringify([page])));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const port = server.address().port;
  const origin = 'http://127.0.0.1:' + port;
  assert.equal(await ownsWorkbenchEndpoint(port, origin), false, 'an unrelated local listener must not identify as Antigravity');
  const portFile = path.join(root, 'DevToolsActivePort');
  fs.writeFileSync(portFile, String(port));
  page = { id: 'page', type: 'page', url: origin + '/workbench', webSocketDebuggerUrl: 'ws://127.0.0.1:' + port + '/fixture' };
  rootFrame = { id: 'root', url: page.url };
  const sockets = [];
  class ProtocolFixture extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    commands = [];
    constructor() {
      super(); sockets.push(this);
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }
    event(method, params) { this.message({ method, params }); }
    message(msg) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(msg) })); }
    send(raw) {
      const msg = JSON.parse(raw); this.commands.push(msg);
      queueMicrotask(() => {
        let result = {};
        if (msg.method === 'Page.getFrameTree') result = { frameTree: { frame: rootFrame } };
        if (msg.method === 'Runtime.enable') {
          for (const [id, fid, isDefault] of [[10, 'child', true], [20, 'root', false], [generation, 'root', true]]) {
            this.event('Runtime.executionContextCreated', { context: { id, uniqueId: 'context-' + id, origin, auxData: { frameId: fid, isDefault } } });
          }
        }
        if (msg.method === 'Runtime.evaluate') result = { result: { value: true } };
        this.message({ id: msg.id, result });
      });
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      queueMicrotask(() => this.dispatchEvent(new Event('close')));
    }
  }
  const prior = globalThis.WebSocket;
  globalThis.WebSocket = ProtocolFixture;
  t.after(() => { globalThis.WebSocket = prior; });
  const state = { activeConfig: { enabled: true, modules: {}, allowedOrigins: DEFAULT_ALLOWED_ORIGINS, endpoints: [{ portFile }] },
    cachedInjectScript: 'void 0', cachedPatchVersion: 'fixture' };
  const manager = createCdpManager({ bundleCtrl: { getState: () => state, rebuildBundleIfNeeded: () => false }, hasSqlite: () => false, runOnce: true, verifyEndpoint: async () => true });
  t.after(() => manager.closeAll());
  function checkSession(socket, id) {
    const bindings = socket.commands.filter(m => m.method === 'Runtime.addBinding');
    assert.ok(bindings.some(m => m.params.name === '__agProjectBoardRequest'));
    assert.ok(bindings.some(m => m.params.name === '__agHiddenProjectsRequest'));
    assert.ok(bindings.some(m => m.params.name === '__agMagpieQuotaRequest'));
    assert.ok(bindings.every(m => m.params.executionContextId === id));
    const evaluations = socket.commands.filter(m => m.method === 'Runtime.evaluate');
    assert.ok(evaluations.length > 0);
    assert.ok(evaluations.every(m => m.params.uniqueContextId === 'context-' + id));
    assert.ok(socket.commands.every(m => m.method !== 'Page.addScriptToEvaluateOnNewDocument'));
  }
  await manager.sync();
  checkSession(sockets[0], 1);
  sockets[0].event('Runtime.executionContextDestroyed', { executionContextId: 1 });
  assert.equal(sockets[0].readyState, 3);
  await new Promise(resolve => setImmediate(resolve));
  generation = 2;
  await manager.sync();
  checkSession(sockets[1], 2);
  sockets[1].event('Page.frameNavigated', { frame: { id: 'root', url: origin + '/new' } });
  assert.equal(sockets[1].readyState, 3);
  await new Promise(resolve => setImmediate(resolve));
  rootFrame = { id: 'root', url: 'https://example.invalid/' };
  await manager.sync();
  assert.ok(sockets[2].commands.every(m => m.method !== 'Runtime.addBinding' && m.method !== 'Runtime.evaluate'));
});
