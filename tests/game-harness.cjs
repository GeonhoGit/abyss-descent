'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const saveKeys = ['abyss_save_v2', 'abyss_run_v1'];
const browserStores = new WeakMap();

function loadGame({ savedData, savedRun, sharedStorage, legacyStorage, cookies, storageError = false, rejectCookie,
  createCanvas, source, random, runSaveEnabled, url = 'http://127.0.0.1:49761/abyss/' } = {}) {
  const elements = new Map();
  const shared = browserStores.get(sharedStorage);
  cookies ??= shared?.cookies ?? new Map();
  legacyStorage ??= shared?.legacyStorage ?? sharedStorage ?? new Map();
  const location = new URL(url);
  const navigation = {};
  location.replace = next => { navigation.destination = new URL(next, location).href; };
  const history = { replaceState(_state, _unused, next) { location.href = new URL(next, location).href; } };

  function eventTarget(target = {}) {
    const listeners = new Map();
    target.addEventListener = (type, listener) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(listener);
    };
    target.dispatchEvent = event => {
      event.target ??= target;
      event.currentTarget = target;
      for (const listener of listeners.get(event.type) || []) listener(event);
      return !event.defaultPrevented;
    };
    return target;
  }

  function canvasContext() {
    const noop = () => {};
    const context = {
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      getImageData: (x, y, width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      measureText: text => ({ width: String(text).length * 6 }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop }),
    };
    for (const method of ['arc', 'beginPath', 'bezierCurveTo', 'quadraticCurveTo', 'closePath', 'drawImage', 'ellipse', 'fill',
      'fillRect', 'fillText', 'lineTo', 'moveTo', 'putImageData', 'restore', 'rotate',
      'save', 'scale', 'setTransform', 'stroke', 'strokeRect', 'translate', 'clearRect']) {
      context[method] = noop;
    }
    return context;
  }

  let document;
  function createElement(tagName = 'div') {
    const classes = new Set();
    const attributes = new Map();
    const canvas = tagName === 'canvas' && createCanvas ? createCanvas(480, 270) : null;
    const element = eventTarget(Object.assign(canvas || {}, {
      tagName: tagName.toUpperCase(), style: {}, children: [], innerHTML: '', textContent: '', dataset: {},
      value: '', disabled: false, width: 480, height: 270,
      classList: {
        add: name => classes.add(name), remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle(name, force) {
          const add = force === undefined ? !classes.has(name) : force;
          if (add) classes.add(name); else classes.delete(name);
          return add;
        },
      },
      appendChild(child) { this.children.push(child); return child; },
      setAttribute(name, value) { attributes.set(name, String(value)); },
      getAttribute(name) { return attributes.get(name) ?? null; },
      focus() {
        if (document.activeElement === this) return;
        document.activeElement = this;
        dispatch(this, 'focus');
      },
      click() { if (!this.disabled) dispatch(this, 'click'); },
      requestPointerLock() {
        document.pointerLockElement = this;
        dispatch(document, 'pointerlockchange');
      },
      requestFullscreen() { document.fullscreenElement = this; },
    }));
    let html = '';
    Object.defineProperty(element, 'innerHTML', {
      get() { return html; },
      set(value) { html = String(value); this.children.length = 0; },
    });
    if (!canvas) {
      const context = canvasContext();
      element.getContext = () => context;
    }
    return element;
  }

  function element(id) {
    if (!elements.has(id)) elements.set(id, createElement(id === 'c' ? 'canvas' : 'div'));
    return elements.get(id);
  }

  document = eventTarget({
    pointerLockElement: null, fullscreenElement: null,
    getElementById: element, createElement,
    exitPointerLock() {
      this.pointerLockElement = null;
      dispatch(document, 'pointerlockchange');
    },
    exitFullscreen() { this.fullscreenElement = null; },
  });
  document.documentElement = createElement('html');
  let injectFailures = false;
  Object.defineProperty(document, 'cookie', {
    get() {
      return location.protocol === 'file:' ? '' : [...cookies].map(([name, value]) => name + '=' + value).join('; ');
    },
    set(line) {
      const [pair, ...attrs] = line.split(/;\s*/);
      const split = pair.indexOf('=');
      if (split < 1 || Buffer.byteLength(line) > 4096 || location.protocol === 'file:') return;
      const name = pair.slice(0, split), value = pair.slice(split + 1);
      const deletion = attrs.some(x => /^max-age=0$/i.test(x) || /^expires=/i.test(x) && Date.parse(x.slice(8)) <= Date.now());
      const key = saveKeys.find(key => name.startsWith(key + '_'));
      if (injectFailures && (rejectCookie?.({name, value, deletion, line}) ||
        (typeof storageError === 'function' ? storageError(deletion ? 'remove' : 'set', key) : storageError))) return;
      if (deletion) cookies.delete(name);
      else cookies.set(name, value);
    },
  });
  const window = eventTarget({ innerWidth: 960, innerHeight: 540, location, history });

  function dispatch(target, type, payload = {}) {
    if (typeof target === 'string') target = target === 'document' ? document : target === 'window' ? window : element(target);
    const event = {
      type, defaultPrevented: false, repeat: false,
      preventDefault() { this.defaultPrevented = true; },
      ...payload,
    };
    target.dispatchEvent(event);
    return event;
  }

  // Rendering and audio are browser boundaries; the game script itself is unmodified.
  // AudioContext is deliberately absent, exercising the game's silent-audio fallback.
  let now = 1000;
  const context = vm.createContext({
    console, document, window, location, history, URL, URLSearchParams, TextEncoder, TextDecoder, btoa, atob, crypto: webcrypto,
    localStorage: {
      getItem: key => legacyStorage.get(key) ?? null,
      setItem: (key, value) => legacyStorage.set(key, String(value)),
      removeItem: key => legacyStorage.delete(key),
    },
    performance: { now: () => now },
    requestAnimationFrame() {}, setInterval() {}, setTimeout() {},
  });
  const filename = path.join(__dirname, '..', 'index.html');
  let html = source ?? fs.readFileSync(filename, 'utf8');
  if(runSaveEnabled===false)html=html.replace('const RUN_SAVE_ENABLED=true;','const RUN_SAVE_ENABLED=false;');
  const script = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!script) throw new Error('Game inline script not found');
  if (!source && !html.slice(0, script.index).includes('<script src="cookie-store.js"></script>')) {
    throw new Error('Game must load the cookie store before its inline script');
  }
  const cookieScript = path.join(__dirname, '..', 'cookie-store.js');
  vm.runInContext(fs.readFileSync(cookieScript, 'utf8'), context, { filename: cookieScript });
  const codec = vm.runInContext('AbyssCookies', context);
  // Existing game assertions inspect complete snapshots through the real cookie codec.
  // The cookie jar and the former localStorage are independently available for migration tests.
  const storage = {
    get: key => codec.read(key) ?? undefined,
    has: key => codec.read(key) !== null,
    set: (key, value) => codec.write(key, String(value)),
    *entries() {
      for (const key of saveKeys) {
        const value = this.get(key);
        if (value !== undefined) yield [key, value];
      }
    },
    [Symbol.iterator]() { return this.entries(); },
    get size() { return [...this].length; },
  };
  browserStores.set(storage, { cookies, legacyStorage });
  for (const [i, seed] of [savedData, savedRun].entries()) {
    if (seed !== undefined && !storage.set(saveKeys[i], typeof seed === 'string' ? seed : JSON.stringify(seed))) {
      throw Error('Cannot seed ' + saveKeys[i]);
    }
  }
  injectFailures = true;
  if (random) vm.runInContext('Math', context).random = random;
  vm.runInContext(script[1], context, { filename, timeout: 60000 });

  return {
    run: code => vm.runInContext(code, context, { timeout: 60000 }),
    dispatch, element, document, window, storage, cookies, legacyStorage, navigation,
    advanceTime: milliseconds => { now += milliseconds; },
  };
}

module.exports = { loadGame };
