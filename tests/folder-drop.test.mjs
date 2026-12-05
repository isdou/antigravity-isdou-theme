import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const runtime = fs.readFileSync(
  new URL('../core/runtime/80-folder-drop.js', import.meta.url),
  'utf8'
);

function createDropHarness({
  projects = [],
  componentName = 'X4d',
  useComposerPickerOnly = false
} = {}) {
  const listeners = new Map();
  const elementsById = new Map();
  const createdWorkspaces = [];
  const selectedProjects = [];
  const navigatedRoutes = [];
  const unhiddenIds = [];
  const updatedProjects = [];

  const addFolderFeature = {
    id: 'add-folder',
    async addWorkspace() {
      throw new Error('OS dialog should have been intercepted');
    }
  };

  const fkMap = {
    get(key) {
      if (key === 'addWorkspaceFeatures') return [addFolderFeature];
      return undefined;
    }
  };

  const pms = {
    projectsStateProvider: {
      getState: () => projects.map((project) => ({ project }))
    },
    richProjectsProvider: {
      getState: () => new Map(projects.map((project) => [project.id, { project }]))
    },
    async updateProject(next) {
      updatedProjects.push(next);
    }
  };

  const router = {
    buildLocation: () => ({}),
    navigate(opts) {
      navigatedRoutes.push(opts);
    }
  };

  // Minified Antigravity 2.0 hook shape (no Uvd name anywhere)
  const osFolderPickerFn = new Function(
    'addFolderFeature',
    'createdWorkspaces',
    `return async function () {
      const k = "addWorkspaceFeatures";
      const id = "add-folder";
      if (k && id) {
        const res = await addFolderFeature.addWorkspace();
        if (res && res.workspaceUri) createdWorkspaces.push(res.workspaceUri);
      }
    };`
  )(addFolderFeature, createdWorkspaces);

  const selectProjectFn = new Function(
    'selectedProjects',
    `return function (c) {
      const b = ({project: p}) => selectedProjects.push(p);
      b({project: c});
    };`
  )(selectedProjects);

  const pickerFiber = {
    elementType: { name: componentName },
    type: { name: componentName },
    dependencies: {
      firstContext: {
        memoizedValue: { core: { projectManagementService: pms } },
        next: {
          memoizedValue: fkMap,
          next: {
            memoizedValue: router,
            next: null
          }
        }
      }
    },
    memoizedState: {
      memoizedState: [osFolderPickerFn, []],
      next: {
        memoizedState: [selectProjectFn, []],
        next: null
      }
    },
    child: null,
    sibling: null,
    return: null
  };

  const rootFiber = {
    elementType: { name: 'AppRoot' },
    child: pickerFiber,
    sibling: null,
    return: null
  };
  pickerFiber.return = rootFiber;

  const addButtonEl = { __reactFiber$ag: pickerFiber };
  const rootEl = { __reactFiber$ag: rootFiber, firstElementChild: { __reactFiber$ag: rootFiber } };

  const body = {
    appendChild(el) {
      if (el.id) elementsById.set(el.id, el);
    }
  };

  const makeEl = (tag) => ({
    tagName: tag.toUpperCase(),
    id: '',
    dataset: {},
    textContent: '',
    innerHTML: '',
    attributes: new Map(),
    classList: {
      set: new Set(),
      add(c) { this.set.add(c); },
      remove(c) { this.set.delete(c); },
      toggle(c, force) {
        if (force) this.set.add(c);
        else this.set.delete(c);
      },
      contains(c) { return this.set.has(c); }
    },
    setAttribute(k, v) { this.attributes.set(k, v); },
    getAttribute(k) { return this.attributes.get(k) ?? null; },
    remove() {
      if (this.id) elementsById.delete(this.id);
    }
  });

  const window = {
    __ag_cleanup_fns: [],
    __isdouHiddenProjects: {
      async unhideProject(id) {
        unhiddenIds.push(id);
      }
    },
    electronNative: {
      getPathForFile: (f) => f.nativePath || f.path || ''
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener() {}
  };

  const document = {
    body,
    createElement: makeEl,
    getElementById: (id) => (id === 'root' ? rootEl : elementsById.get(id) || null),
    querySelector(sel) {
      if (!useComposerPickerOnly && sel === '[data-testid="sidebar-add-project-button"]') {
        return addButtonEl;
      }
      return null;
    },
    querySelectorAll: () => []
  };

  vm.runInNewContext(runtime, {
    window,
    document,
    URL,
    CSS: { escape: (s) => String(s) },
    Map,
    Set,
    console,
    ENABLED: true,
    IS_SWARM_PLUGIN_FRAME: false,
    MODULES: { folderDrop: true },
    findConversationSidebar: () => null,
    setTimeout,
    clearTimeout
  });

  async function dispatchDrop(items, target = {}) {
    let prevented = false;
    let stopped = false;
    const dt = {
      types: ['Files'],
      items,
      files: items.map((i) => i._file)
    };
    const ev = {
      dataTransfer: dt,
      target,
      preventDefault() { prevented = true; },
      stopImmediatePropagation() { stopped = true; }
    };
    for (const fn of listeners.get('drop') || []) {
      fn(ev);
    }
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    return { prevented, stopped, toast: elementsById.get('isdou-drop-toast')?.textContent || '' };
  }

  return {
    dispatchDrop,
    createdWorkspaces,
    selectedProjects,
    navigatedRoutes,
    unhiddenIds,
    updatedProjects,
    addFolderFeature
  };
}

function makeDropItem({ path, isDirectory }) {
  const file = { path, nativePath: path };
  return {
    kind: 'file',
    type: isDirectory ? '' : 'text/plain',
    _file: file,
    webkitGetAsEntry: () => ({ isDirectory }),
    getAsFile: () => file
  };
}

test('dropping a new folder creates an Antigravity project without relying on minified Uvd name', async () => {
  const h = createDropHarness({ componentName: 'Z9qMinified', useComposerPickerOnly: true });
  const res = await h.dispatchDrop([
    makeDropItem({ path: '/Users/suxiaohan/Desktop/Gemini/my new-app', isDirectory: true })
  ]);

  assert.equal(res.prevented, true);
  assert.equal(res.stopped, true);
  assert.deepEqual(h.createdWorkspaces, ['file:///Users/suxiaohan/Desktop/Gemini/my%20new-app']);
  // Original OS picker must be restored after interception
  await assert.rejects(() => h.addFolderFeature.addWorkspace(), /intercepted/);
});

test('dropping an existing gitFolder project unhides, unarchives, and switches directly to it', async () => {
  const h = createDropHarness({
    projects: [
      {
        id: 'proj-theme-1',
        name: 'antigravity-isdou-theme',
        archived: true,
        projectResources: {
          resources: [
            {
              type: {
                case: 'gitFolder',
                value: { folderUri: 'file:///Users/suxiaohan/Desktop/Gemini/antigravity-isdou-theme' }
              }
            }
          ]
        }
      }
    ]
  });

  const res = await h.dispatchDrop([
    makeDropItem({ path: '/Users/suxiaohan/Desktop/Gemini/antigravity-isdou-theme/', isDirectory: true })
  ]);

  assert.equal(res.prevented, true);
  assert.deepEqual(h.createdWorkspaces, []);
  assert.deepEqual(h.unhiddenIds, ['proj-theme-1']);
  assert.equal(h.updatedProjects.length, 1);
  assert.equal(h.updatedProjects[0].archived, false);
  assert.deepEqual(h.selectedProjects, ['proj-theme-1']);
  assert.match(res.toast, /已打开项目 · antigravity-isdou-theme/);
});

test('dropping plain files or images leaves native Antigravity composer upload untouched', async () => {
  const h = createDropHarness();
  const res = await h.dispatchDrop([
    makeDropItem({ path: '/Users/suxiaohan/Desktop/screenshot.png', isDirectory: false })
  ]);

  assert.equal(res.prevented, false);
  assert.equal(res.stopped, false);
  assert.deepEqual(h.createdWorkspaces, []);
});
