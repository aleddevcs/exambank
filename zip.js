/*
 * Minimal zip reader for the class page: returns the .json files inside a zip (for example the
 * "Student Work" folder downloaded from the class team's SharePoint site). Handles stored and
 * deflated entries, using the browser's DecompressionStream. No external libraries.
 */
/* global DecompressionStream, Response, TextDecoder */
(function (root) {
  'use strict';
  
  var MAX_FILES = 500;
  var MAX_SIZE = 40 * 1024 * 1024; // answer files with photos are a few MB

  function u16(d, o) { return d.getUint16(o, true); }
  function u32(d, o) { return d.getUint32(o, true); }

  function inflate(bytes) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('This browser cannot open zip files. Unzip the folder and choose the files inside instead.'));
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  /** Resolve to [{ name, text }] for every .json file in the zip (folders included). */
  function readJsonFiles(buffer) {
    var bytes = new Uint8Array(buffer);
    var d = new DataView(buffer);
    // Find the end-of-central-directory record (it is at the end, after an optional comment).
    var eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
      if (u32(d, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return Promise.reject(new Error('This is not a zip file.'));
    var count = u16(d, eocd + 10);
    var p = u32(d, eocd + 16);
    var entries = [];
    for (var n = 0; n < count && n < MAX_FILES; n++) {
      if (p + 46 > bytes.length || u32(d, p) !== 0x02014b50) return Promise.reject(new Error('The zip file is damaged.'));
      var method = u16(d, p + 10), csize = u32(d, p + 20), usize = u32(d, p + 24);
      var nameLen = u16(d, p + 28), extra = u16(d, p + 30), comment = u16(d, p + 32);
      var local = u32(d, p + 42);
      var name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extra + comment;
      if (!/\.json$/i.test(name) || /(^|\/)__MACOSX\//.test(name) || usize > MAX_SIZE || csize > MAX_SIZE) continue;
      if (local + 30 > bytes.length || u32(d, local) !== 0x04034b50) continue;
      var start = local + 30 + u16(d, local + 26) + u16(d, local + 28);
      entries.push({ name: name, method: method, data: bytes.subarray(start, start + csize) });
    }
    return Promise.all(entries.map(function (e) {
      var got = e.method === 0 ? Promise.resolve(e.data) : e.method === 8 ? inflate(e.data) : Promise.reject(new Error(e.name + ' uses an unsupported compression method.'));
      return got.then(function (b) { return { name: e.name.split('/').pop(), text: new TextDecoder().decode(b) }; },
        function (err) { return { name: e.name.split('/').pop(), error: err.message }; });
    }));
  }

  root.ExamZip = { readJsonFiles: readJsonFiles };
})(window);
