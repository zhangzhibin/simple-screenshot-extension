/* global chrome */

(function () {
  let overlay = null;
  let selectionRect = null;
  let toolbar = null;

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === 'startSelection') {
      startSelection();
      sendResponse({});
      return false;
    }
    if (msg.action === 'visibleAreaScreenshot') {
      runVisibleAreaScreenshot().then(sendResponse).catch((e) => sendResponse({ error: e.message }));
      return true;
    }
    if (msg.action === 'fullPageScreenshot') {
      runFullPageScreenshot().then(sendResponse).catch((e) => sendResponse({ error: e.message }));
      return true;
    }
    if (msg.action === 'captureRegion' && msg.rect) {
      runRegionScreenshot(msg.rect).then(sendResponse).catch((e) => sendResponse({ error: e.message }));
      return true;
    }
    if (msg.action === 'recordRegion' && msg.rect) {
      runRegionRecord(msg.rect).then(sendResponse).catch((e) => sendResponse({ error: e.message }));
      return true;
    }
    return false;
  });

  function startSelection() {
    removeOverlay();
    const wrap = document.createElement('div');
    wrap.id = 'simple-screenshot-overlay';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;cursor:crosshair;';
    let startX = 0, startY = 0;
    let box = null;

    wrap.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      startX = e.clientX;
      startY = e.clientY;
      box = document.createElement('div');
      box.style.cssText = 'position:fixed;border:2px solid #0d6efd;background:rgba(13,110,253,0.15);pointer-events:none;';
      box.style.left = startX + 'px';
      box.style.top = startY + 'px';
      box.style.width = '0';
      box.style.height = '0';
      wrap.appendChild(box);
    });

    wrap.addEventListener('mousemove', (e) => {
      if (!box) return;
      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const w = Math.abs(e.clientX - startX);
      const h = Math.abs(e.clientY - startY);
      box.style.left = x + 'px';
      box.style.top = y + 'px';
      box.style.width = w + 'px';
      box.style.height = h + 'px';
    });

    wrap.addEventListener('mouseup', (e) => {
      if (e.button !== 0 || !box) return;
      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const w = Math.abs(e.clientX - startX);
      const h = Math.abs(e.clientY - startY);
      if (w < 10 || h < 10) {
        box.remove();
        box = null;
        return;
      }
      selectionRect = { x, y, width: w, height: h };
      box.remove();
      box = null;
      showToolbar(x, y, w, h);
    });

    document.body.appendChild(wrap);
    overlay = wrap;
  }

  function showToolbar(x, y, w, h) {
    const bar = document.createElement('div');
    bar.id = 'simple-screenshot-toolbar';
    bar.style.cssText = 'position:fixed;z-index:2147483647;background:#333;color:#fff;padding:8px 12px;border-radius:8px;display:flex;gap:8px;box-shadow:0 4px 12px rgba(0,0,0,0.3);';
    bar.style.left = Math.max(0, x + w / 2 - 80) + 'px';
    bar.style.top = (y + h + 12) + 'px';
    if (bar.getBoundingClientRect().bottom > window.innerHeight) {
      bar.style.top = (y - 44) + 'px';
    }

    const btnScreenshot = document.createElement('button');
    btnScreenshot.textContent = '截图';
    btnScreenshot.style.cssText = 'padding:6px 14px;border:none;border-radius:6px;background:#0d6efd;color:#fff;cursor:pointer;font-size:13px;';
    const btnRecord = document.createElement('button');
    btnRecord.textContent = '录屏';
    btnRecord.style.cssText = 'padding:6px 14px;border:none;border-radius:6px;background:#198754;color:#fff;cursor:pointer;font-size:13px;';
    const btnCancel = document.createElement('button');
    btnCancel.textContent = '取消';
    btnCancel.style.cssText = 'padding:6px 14px;border:none;border-radius:6px;background:#555;color:#fff;cursor:pointer;font-size:13px;';

    btnScreenshot.onclick = () => {
      const rect = selectionRect;
      removeOverlay();
      chrome.runtime.sendMessage({ type: 'captureVisibleTab' }, (res) => {
        if (chrome.runtime.lastError) return;
        if (res?.ok && rect) cropAndFinish(res.dataUrl, rect, 'screenshot');
      });
    };
    btnRecord.onclick = () => {
      const rect = selectionRect;
      removeOverlay();
      if (rect) runRegionRecord(rect).catch(console.error);
    };
    btnCancel.onclick = removeOverlay;

    bar.appendChild(btnScreenshot);
    bar.appendChild(btnRecord);
    bar.appendChild(btnCancel);
    document.body.appendChild(bar);
    toolbar = bar;
  }

  function removeOverlay() {
    if (overlay) overlay.remove();
    overlay = null;
    if (toolbar) toolbar.remove();
    toolbar = null;
    selectionRect = null;
  }

  function cropAndFinish(dataUrl, rect, kind) {
    if (!rect) return;
    const img = new Image();
    img.onload = () => {
      const scale = img.width / window.innerWidth;
      const x = Math.round(rect.x * scale);
      const y = Math.round(rect.y * scale);
      const w = Math.round(rect.width * scale);
      const h = Math.round(rect.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
      canvas.toBlob((blob) => {
        const name = `screenshot-${Date.now()}.png`;
        downloadBlob(blob, name);
        copyBlobToClipboard(blob);
      }, 'image/png');
    };
    img.src = dataUrl;
  }

  function runVisibleAreaScreenshot() {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'captureVisibleTab' }, (res) => {
        if (!res?.ok) {
          reject(new Error(res?.error || 'capture failed'));
          return;
        }
        dataUrlToBlob(res.dataUrl).then((blob) => {
          const name = `screenshot-${Date.now()}.png`;
          downloadBlob(blob, name);
          copyBlobToClipboard(blob);
          resolve({});
        }).catch(reject);
      });
    });
  }

  function runRegionScreenshot(rect) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'captureVisibleTab' }, (res) => {
        if (!res?.ok) {
          reject(new Error(res?.error || 'capture failed'));
          return;
        }
        cropAndFinish(res.dataUrl, rect, 'screenshot');
        resolve({});
      });
    });
  }

  // 在 scrollTop=0 时测量 fixed/sticky 占用的页眉、页脚高度（CSS 像素），用于长图只保留一次
  function getFixedHeights() {
    const vh = window.innerHeight;
    let headerHeight = 0;
    let footerHeight = 0;
    const nodes = document.body.getElementsByTagName('*');
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      const pos = getComputedStyle(el).position;
      if (pos !== 'fixed' && pos !== 'sticky') continue;
      const r = el.getBoundingClientRect();
      const centerY = r.top + r.height / 2;
      if (centerY < vh / 2) {
        headerHeight = Math.max(headerHeight, Math.ceil(r.bottom));
      } else {
        footerHeight = Math.max(footerHeight, Math.ceil(vh - r.top));
      }
    }
    return { headerHeight, footerHeight };
  }

  function runFullPageScreenshot() {
    const totalHeight = Math.max(
      document.body.scrollHeight,
      document.documentElement.scrollHeight,
      document.body.offsetHeight,
      document.documentElement.offsetHeight
    );
    const viewportHeight = window.innerHeight;
    const scrollStep = viewportHeight;
    let captured = [];

    function captureOne() {
      return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ type: 'captureVisibleTab' }, (res) => {
          if (!res?.ok) {
            reject(new Error(res?.error || 'capture failed'));
            return;
          }
          captured.push(res.dataUrl);
          resolve();
        });
      });
    }

    function scrollAndCapture(scrolled) {
      return captureOne().then(() => {
        scrolled += scrollStep;
        if (scrolled < totalHeight) {
          window.scrollTo(0, scrolled);
          return new Promise((r) => setTimeout(r, 150)).then(() => scrollAndCapture(scrolled));
        }
        return Promise.resolve();
      });
    }

    window.scrollTo(0, 0);
    return new Promise((r) => setTimeout(r, 200))
      .then(() => {
        const fixed = getFixedHeights();
        return scrollAndCapture(0).then(() => fixed);
      })
      .then((fixed) => {
        window.scrollTo(0, 0);
        return stitchImages(captured, viewportHeight, totalHeight, fixed);
      })
      .then((blob) => {
        const name = `screenshot-full-${Date.now()}.png`;
        downloadBlob(blob, name);
        copyBlobToClipboard(blob);
      });
  }

  function stitchImages(dataUrls, viewportHeight, totalHeight, fixedHeights) {
    const { headerHeight = 0, footerHeight = 0 } = fixedHeights || {};
    return new Promise((resolve, reject) => {
      const imgs = [];
      let loaded = 0;
      dataUrls.forEach((src, i) => {
        const img = new Image();
        img.onload = () => {
          imgs[i] = img;
          loaded++;
          if (loaded === dataUrls.length) {
            const w = imgs[0].naturalWidth;
            const scale = w / window.innerWidth;
            const singleH = imgs[0].naturalHeight;
            const headerPx = Math.round(headerHeight * scale);
            const footerPx = Math.round(footerHeight * scale);
            const n = imgs.length;

            if (headerPx <= 0 && footerPx <= 0) {
              const fullH = Math.round(totalHeight * scale);
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = fullH;
              const ctx = canvas.getContext('2d');
              let dy = 0;
              imgs.forEach((image, idx) => {
                const isLast = idx === n - 1;
                const remain = fullH - dy;
                const sliceH = isLast ? Math.min(remain, singleH) : singleH;
                ctx.drawImage(image, 0, 0, w, sliceH, 0, dy, w, sliceH);
                dy += sliceH;
              });
              canvas.toBlob((blob) => resolve(blob), 'image/png');
              return;
            }

            const contentBandH = Math.max(0, singleH - headerPx - footerPx);
            const canvasH = n === 1
              ? singleH
              : singleH + (n - 2) * contentBandH + (singleH - headerPx);
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = canvasH;
            const ctx = canvas.getContext('2d');
            let dy = 0;

            ctx.drawImage(imgs[0], 0, 0, w, singleH, 0, 0, w, singleH);
            dy = singleH;

            for (let i = 1; i < n - 1; i++) {
              ctx.drawImage(imgs[i], 0, headerPx, w, contentBandH, 0, dy, w, contentBandH);
              dy += contentBandH;
            }

            if (n > 1) {
              ctx.drawImage(imgs[n - 1], 0, headerPx, w, contentBandH, 0, dy, w, contentBandH);
              dy += contentBandH;
              ctx.drawImage(imgs[n - 1], 0, singleH - footerPx, w, footerPx, 0, dy, w, footerPx);
            }

            canvas.toBlob((blob) => resolve(blob), 'image/png');
          }
        };
        img.onerror = () => reject(new Error('image load failed'));
        img.src = src;
      });
    });
  }

  function runRegionRecord(rect) {
    return navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false })
      .then((stream) => {
        const video = document.createElement('video');
        video.srcObject = stream;
        video.muted = true;
        video.play();
        const canvas = document.createElement('canvas');
        canvas.width = rect.width;
        canvas.height = rect.height;
        const ctx = canvas.getContext('2d');

        const outStream = canvas.captureStream(25);
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
        const recorder = new MediaRecorder(outStream, { mimeType: mime, videoBitsPerSecond: 2500000 });
        const chunks = [];

        recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: 'video/webm' });
          downloadBlob(blob, `record-${Date.now()}.webm`);
        };

        function draw() {
          if (video.readyState < 2) {
            requestAnimationFrame(draw);
            return;
          }
          const scale = video.videoWidth / window.innerWidth;
          const sx = rect.x * scale;
          const sy = rect.y * scale;
          const sw = rect.width * scale;
          const sh = rect.height * scale;
          ctx.drawImage(video, sx, sy, sw, sh, 0, 0, rect.width, rect.height);
          requestAnimationFrame(draw);
        }
        video.onloadedmetadata = () => {
          draw();
          recorder.start(200);
        };
        setTimeout(() => recorder.stop(), 10000);
      });
  }

  function dataUrlToBlob(dataUrl) {
    return fetch(dataUrl).then((r) => r.blob());
  }

  function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function copyBlobToClipboard(blob) {
    try {
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        .catch(() => { /* 无焦点或用户拒绝时仅下载，不报错 */ });
    } catch (_) {
      /* 非安全上下文等 */
    }
  }
})();
