// Pavé de signature (doigt, stylet ou souris) sur un <canvas> : fond blanc, trait bleu foncé.
export function mountPad(cv, { onDraw } = {}) {
  const ctx = cv.getContext('2d');
  let drawing = false, empty = true, last = null;
  const clear = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); empty = true; };
  clear();
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; };
  const dot = (p) => { ctx.fillStyle = '#0b2a6f'; ctx.beginPath(); ctx.arc(p[0], p[1], 1.4, 0, Math.PI * 2); ctx.fill(); };
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); drawing = true; last = pos(e); dot(last); empty = false; cv.setPointerCapture?.(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = pos(e);
    ctx.strokeStyle = '#0b2a6f'; ctx.lineWidth = 2.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke();
    last = p; empty = false;
  });
  const stop = () => { if (drawing) { drawing = false; onDraw?.(); } };
  cv.addEventListener('pointerup', stop); cv.addEventListener('pointercancel', stop); cv.addEventListener('pointerleave', stop);
  return {
    clear, isEmpty: () => empty,
    // image PNG, réduite si elle dépasse `max` caractères
    toDataURL(max = 140000) {
      let url = cv.toDataURL('image/png');
      for (let k = 0.8; url.length > max && k > 0.3; k -= 0.15) {
        const c = document.createElement('canvas');
        c.width = Math.round(cv.width * k); c.height = Math.round(cv.height * k);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(cv, 0, 0, c.width, c.height);
        url = c.toDataURL('image/png');
      }
      return url.length > max ? null : url;
    },
  };
}
