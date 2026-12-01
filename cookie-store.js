(() => {
  'use strict';

  const chunkSize = 3000;
  const limits = new Map([['abyss_save_v2', 6], ['abyss_run_v1', 16]]);
  const maxJsonLength = 1500000;
  const maxAge = 365 * 24 * 60 * 60;

  // LZSS groups eight tokens under one flag byte. Repeated JSON keys and map rows
  // can reference the preceding 64 KiB without changing the saved game format.
  function pack(input, capacity) {
    const heads = new Int32Array(65536);
    const previous = new Int32Array(Math.min(input.length, 65536));
    const output = new Uint8Array(Math.min(capacity, input.length + Math.ceil(input.length / 8)));
    let pos = 0, used = 0;
    function bucket(i) {
      return ((input[i] * 251 + input[i + 1]) * 251 + input[i + 2]) & 65535;
    }
    while (pos < input.length) {
      const flags = used++;
      for (let bit = 1; bit <= 128 && pos < input.length; bit *= 2) {
        const limit = Math.min(258, input.length - pos);
        let length = 1, distance = 0;
        if (limit >= 4) {
          let candidate = heads[bucket(pos)] - 1;
          for (let tries = 0; tries < 24 && candidate >= 0 && pos - candidate <= 65535; tries++) {
            let n = 0;
            while (n < limit && input[candidate + n] === input[pos + n]) n++;
            if (n >= 4 && n > length) {
              length = n;
              distance = pos - candidate;
              if (n === limit) break;
            }
            candidate = previous[candidate & 65535] - 1;
          }
        }
        if (distance) {
          output[flags] |= bit;
          output[used++] = distance & 255;
          output[used++] = distance >> 8;
          output[used++] = length - 3;
        } else {
          output[used++] = input[pos];
        }
        if (used > output.length) throw Error('쿠키 저장 용량 초과');
        const end = pos + length;
        for (; pos < end && pos + 2 < input.length; pos++) {
          const h = bucket(pos);
          previous[pos & 65535] = heads[h];
          heads[h] = pos + 1;
        }
        pos = end;
      }
    }
    return output.subarray(0, used);
  }

  function unpack(input, length) {
    const output = new Uint8Array(length);
    let pos = 0, used = 0;
    while (pos < input.length && used < length) {
      const flags = input[pos++];
      for (let bit = 1; bit <= 128 && used < length; bit *= 2) {
        if (pos >= input.length) throw Error('불완전한 저장 쿠키');
        if (flags & bit) {
          if (pos + 3 > input.length) throw Error('불완전한 저장 쿠키');
          const distance = input[pos] + (input[pos + 1] << 8), n = input[pos + 2] + 3;
          pos += 3;
          if (!distance || distance > used || used + n > length) throw Error('잘못된 저장 쿠키');
          for (let i = 0; i < n; i++, used++) output[used] = output[used - distance];
        } else {
          output[used++] = input[pos++];
        }
      }
    }
    if (pos !== input.length || used !== length) throw Error('불완전한 저장 쿠키');
    return output;
  }

  function checksum(bytes) {
    let hash = 2166136261;
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
    return (hash >>> 0).toString(36);
  }

  function toBase64(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return btoa(binary);
  }

  function cookies(key) {
    const jar = new Map();
    for (const part of document.cookie.split(';')) {
      const entry = part.trimStart(), eq = entry.indexOf('=');
      if (eq > 0 && entry.startsWith(key + '_')) jar.set(entry.slice(0, eq), entry.slice(eq + 1));
    }
    return jar;
  }

  function set(name, value, age = maxAge) {
    // Omitting Path scopes every piece to the directory containing the game.
    const secure = globalThis.location?.protocol === 'https:' ? '; Secure' : '';
    document.cookie = name + '=' + value + '; Max-Age=' + age + '; SameSite=Strict' + secure;
  }

  function manifest(value, key) {
    const parts = /^1\.([a-z0-9]+-[a-z0-9]+)\.(\d{1,2})\.(\d{1,7})\.([a-z0-9]{1,7})$/.exec(value);
    if (!parts) throw Error('잘못된 저장 쿠키');
    const count = Number(parts[2]), length = Number(parts[3]);
    if (count < 1 || count > limits.get(key) || length < 1 || length > maxJsonLength * 3) throw Error('잘못된 저장 쿠키');
    return {id: parts[1], count, length, check: parts[4]};
  }

  function cleanup(key, jar, activeId) {
    // A tab closed mid-write can leave unreferenced chunks. Allow another tab
    // time to commit its own new generation before collecting old fragments.
    const cutoff = Date.now() - 300000;
    for (const name of jar.keys()) {
      const parts = /^([a-z0-9]+)-([a-z0-9]+)_(\d+)$/.exec(name.slice(key.length + 1));
      if (parts && parts[1] + '-' + parts[2] !== activeId && parseInt(parts[1], 36) < cutoff) set(name, '', 0);
    }
  }

  function read(key) {
    if (!limits.has(key)) return null;
    const jar = cookies(key), head = jar.get(key + '_head');
    if (head === undefined) return null;
    const {id, count, length, check} = manifest(head, key);
    let payload = '';
    for (let i = 0; i < count; i++) {
      const piece = jar.get(key + '_' + id + '_' + i);
      if (!piece || piece.length > chunkSize || (i < count - 1 && piece.length !== chunkSize)) throw Error('불완전한 저장 쿠키');
      payload += piece;
    }
    const packed = Uint8Array.from(atob(payload), c => c.charCodeAt(0));
    const bytes = unpack(packed, length);
    if (checksum(bytes) !== check) throw Error('손상된 저장 쿠키');
    return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes);
  }

  function write(key, json) {
    if (!limits.has(key) || typeof json !== 'string' || !json.length || json.length > maxJsonLength) return false;
    const headName = key + '_head';
    let id, prefix, count = 0;
    try {
      const random = globalThis.crypto.getRandomValues(new Uint32Array(2));
      id = Date.now().toString(36) + '-' + Array.from(random, n => n.toString(36).padStart(7, '0')).join('');
      prefix = key + '_' + id + '_';
      const bytes = new TextEncoder().encode(json);
      const payload = toBase64(pack(bytes, limits.get(key) * chunkSize * 3 / 4));
      count = Math.ceil(payload.length / chunkSize);
      const head = ['1', id, count, bytes.length, checksum(bytes)].join('.');
      const old = cookies(key), oldHead = old.get(headName);
      let oldId;
      if (oldHead) {
        try { oldId = manifest(oldHead, key).id; } catch { /* A new valid save can replace a damaged manifest. */ }
      }
      cleanup(key, old, oldId);
      for (let i = 0; i < count; i++) set(prefix + i, payload.slice(i * chunkSize, (i + 1) * chunkSize));
      const staged = cookies(key);
      if (staged.get(headName) !== oldHead) return false;
      for (let i = 0; i < count; i++) {
        if (staged.get(prefix + i) !== payload.slice(i * chunkSize, (i + 1) * chunkSize)) return false;
      }
      set(headName, head);
      if (cookies(key).get(headName) !== head) return false;
      try {
        if (oldId) for (const name of old.keys()) if (name.startsWith(key + '_' + oldId + '_')) set(name, '', 0);
      } catch { /* The new generation is already committed. */ }
      return true;
    } catch {
      return false;
    } finally {
      try {
        const current = cookies(key).get(headName);
        if (count && !current?.startsWith('1.' + id + '.')) {
          for (let i = 0; i < count; i++) set(prefix + i, '', 0);
        }
      } catch { /* A later save will collect abandoned chunks. */ }
    }
  }

  function remove(key) {
    if (!limits.has(key)) return false;
    try {
      const old = cookies(key), headName = key + '_head', head = old.get(headName);
      let activeId;
      if (head !== undefined) {
        try { activeId = manifest(head, key).id; } catch { /* Also allow deletion of an invalid manifest. */ }
        set(headName, '', 0);
      }
      if (cookies(key).has(headName)) return false;
      try {
        if (activeId) for (const name of old.keys()) if (name.startsWith(key + '_' + activeId + '_')) set(name, '', 0);
        cleanup(key, old);
      } catch { /* The save is gone once its manifest has been removed. */ }
      return true;
    } catch {
      return false;
    }
  }

  globalThis.AbyssCookies = Object.freeze({read, write, remove});
})();
