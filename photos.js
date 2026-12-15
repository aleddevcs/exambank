/*
 * Photos of a handwritten answer, for AI marking. Everything happens in the browser: photos are
 * read, rotated, shrunk and stacked into a JPEG (a new image starts at about one page tall) that the
 * student downloads or shares, then attaches in any AI assistant along with the copied prompt.
 * Nothing is uploaded. Re-encoding through a canvas also drops the photo's metadata (GPS location).
 */
(function () {
  "use strict";

  var WIDTH = 1400;        // width of the combined image, in pixels
  var MAX_HEIGHT = 3000;   // about one phone photo of a page: start another image beyond this, because AI tools
                           // shrink large images (often to 1,500-2,000 pixels on the longest side) and small
                           // handwriting would become unreadable in a tall stack
  var MAX_PHOTOS = 8;
  var MAX_FILE = 30 * 1024 * 1024;
  var LABEL = 44;          // height of the label band above each part

  /** Read an image file. Resolves to { image, width, height } with phone orientation applied. */
  function loadFile(file) {
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name)) {
      return Promise.reject(new Error(file.name + " is not a photo."));
    }
    if (file.size > MAX_FILE) return Promise.reject(new Error(file.name + " is too large."));
    var fail = new Error(file.name + " could not be opened. If it is an iPhone HEIC photo, take it again with the " +
      "camera button here, or save it as a JPEG.");
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: "from-image" }).then(function (b) {
        return { image: b, width: b.width, height: b.height };
      }, function () { return loadWithImg(file).catch(function () { throw fail; }); });
    }
    return loadWithImg(file).catch(function () { throw fail; });
  }

  function loadWithImg(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = typeof src === "string" ? src : URL.createObjectURL(src);
      img.onload = function () {
        if (typeof src !== "string") URL.revokeObjectURL(url);
        resolve({ image: img, width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = function () { if (typeof src !== "string") URL.revokeObjectURL(url); reject(new Error("load")); };
      img.src = url;
    });
  }

  /** Size of a picture after rotating by `rot` degrees (0, 90, 180 or 270). */
  function rotatedSize(p) {
    return p.rot % 180 ? { w: p.height, h: p.width } : { w: p.width, h: p.height };
  }

  /** Draw a picture rotated into the box (x, y, w, h) of a canvas context. */
  function drawRotated(ctx, p, x, y, w, h) {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(p.rot * Math.PI / 180);
    var dw = p.rot % 180 ? h : w, dh = p.rot % 180 ? w : h;
    ctx.drawImage(p.image, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  }

  /** A small preview canvas for the photo list. */
  function thumbnail(p, size) {
    var s = rotatedSize(p), k = Math.min(size / s.w, size / s.h);
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(s.w * k)); c.height = Math.max(1, Math.round(s.h * k));
    drawRotated(c.getContext("2d"), p, 0, 0, c.width, c.height);
    return c;
  }

  /**
   * Stack the parts (each { picture, label, maxWidth? }) into one or more JPEG blobs, top to bottom.
   * Resolves to [{ blob, parts: [labels] }].
   */
  function combine(parts) {
    // Lay out each part at the common width (never enlarged beyond 1.5x, never taller than a page).
    var blocks = parts.map(function (part) {
      var s = rotatedSize(part.picture);
      var k = Math.min((part.maxWidth || WIDTH) / s.w, 1.5);
      var w = Math.round(s.w * k), h = Math.round(s.h * k);
      var room = MAX_HEIGHT - LABEL;
      if (h > room) { w = Math.round(w * room / h); h = room; }
      return { part: part, w: w, h: h, total: h + LABEL };
    });
    var pages = [], page = null;
    blocks.forEach(function (b) {
      if (!page || page.height + b.total > MAX_HEIGHT) { page = { blocks: [], height: 0 }; pages.push(page); }
      page.blocks.push(b); page.height += b.total;
    });
    return Promise.all(pages.map(function (pg) {
      var c = document.createElement("canvas");
      c.width = WIDTH; c.height = pg.height;
      var ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      var y = 0;
      pg.blocks.forEach(function (b) {
        ctx.fillStyle = "#1d2433"; ctx.fillRect(0, y, WIDTH, LABEL);
        ctx.fillStyle = "#fff"; ctx.font = "bold 26px system-ui, sans-serif"; ctx.textBaseline = "middle";
        ctx.fillText(b.part.label, 16, y + LABEL / 2);
        drawRotated(ctx, b.part.picture, Math.round((WIDTH - b.w) / 2), y + LABEL, b.w, b.h);
        y += b.total;
      });
      return new Promise(function (resolve, reject) {
        c.toBlob(function (blob) {
          if (blob) resolve({ blob: blob, parts: pg.blocks.map(function (b) { return b.part.label; }) });
          else reject(new Error("Your browser could not make the image."));
        }, "image/jpeg", 0.85);
      });
    }));
  }

  /** One photo, rotated and shrunk to at most WIDTH pixels wide, as a JPEG data URL (for answer files). */
  function toDataUrl(p) {
    var s = rotatedSize(p), k = Math.min(1, WIDTH / s.w);
    var c = document.createElement("canvas");
    c.width = Math.round(s.w * k); c.height = Math.round(s.h * k);
    var ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    drawRotated(ctx, p, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  }

  window.ExamPhotos = {
    MAX_PHOTOS: MAX_PHOTOS, loadFile: loadFile, loadUrl: loadWithImg,
    thumbnail: thumbnail, combine: combine, toDataUrl: toDataUrl
  };
})();
