import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

const mod = await import(pathToFileURL(workerData).href);
const instance = typeof mod.createExtension === 'function' ? await mod.createExtension() : mod;
parentPort.on('message', async ({ id, request }) => {
  try {
    if (typeof instance?.handleRequest !== 'function') throw new Error('扩展未提供请求处理函数');
    const result = await instance.handleRequest(request);
    parentPort.postMessage({ id, result });
  } catch (error) {
    parentPort.postMessage({ id, error: error?.message || String(error) });
  }
});
