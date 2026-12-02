import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';

function startBackend(file, signature) {
  const worker = new Worker(new URL('./extension-worker.mjs', import.meta.url), { workerData: file, execArgv: [] });
  const pending = new Map();
  let failure = null;
  let sequence = 0;
  function unavailable(error) {
    failure = error;
    for (const call of pending.values()) call.reject(error);
    pending.clear();
  }
  worker.on('error', unavailable);
  worker.on('exit', () => unavailable(failure || new Error('扩展后端已停止')));
  worker.on('message', ({ id, result, error }) => {
    const call = pending.get(id);
    if (!call) return;
    pending.delete(id);
    if (error) call.reject(new Error(error));
    else call.resolve(result);
  });
  return {
    signature,
    handleRequest(request) {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        pending.set(id, { resolve, reject });
        try { worker.postMessage({ id, request }); }
        catch (error) { pending.delete(id); reject(error); }
      });
    },
    stop() {
      unavailable(new Error('扩展后端已停用'));
      return worker.terminate();
    }
  };
}

export function createExtensionRegistry(directory) {
  const active = new Map();
  let generation = 0;
  let terminated = Promise.resolve();
  async function sync(config) {
    const current = ++generation;
    const wanted = new Map();
    if (config.enabled) {
      const disabled = new Set(config.disabledExtensions || []);
      let entries = [];
      try { entries = fs.readdirSync(directory, { withFileTypes: true }); }
      catch (error) { if (error.code !== 'ENOENT') console.warn('[Extensions]', error.message); }
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.') || disabled.has(entry.name)) continue;
        const file = path.join(directory, entry.name, 'daemon.mjs');
        try {
          const stat = fs.statSync(file, { throwIfNoEntry: false });
          if (stat?.isFile()) wanted.set(entry.name, { file, signature: `${stat.mtimeMs}:${stat.size}` });
        } catch (error) { console.warn('[Extensions]', entry.name, error.message); }
      }
    }
    const stopping = [];
    for (const [id, backend] of active) {
      if (wanted.get(id)?.signature === backend.signature) continue;
      active.delete(id);
      stopping.push(backend.stop());
    }
    if (stopping.length) terminated = Promise.all([terminated, ...stopping]);
    await terminated;
    if (current !== generation) return;
    for (const [id, item] of wanted) {
      if (!active.has(id)) active.set(id, startBackend(item.file, item.signature));
    }
  }
  return {
    sync,
    async handleRequest(id, request) {
      const backend = active.get(id);
      if (!backend) throw new Error('扩展后端未启用');
      return backend.handleRequest(request);
    }
  };
}
