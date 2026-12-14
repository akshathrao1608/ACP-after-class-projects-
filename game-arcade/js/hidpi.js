// Shared helper: render canvases at the device's pixel density so games stay sharp.
// Usage: const ctx = HiDPI.setup(canvas, logicalWidth, logicalHeight);
// After this, draw in logical units; the backing store is scaled automatically.
window.HiDPI = {
  ratio() { return Math.min(window.devicePixelRatio || 1, 3); },
  setup(canvas, w, h, opts) {
    const r = this.ratio() * ((opts && opts.extra) || 1);
    canvas.width = Math.round(w * r);
    canvas.height = Math.round(h * r);
    if (!canvas.style.width) canvas.style.aspectRatio = `${w} / ${h}`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    canvas._logical = { w, h, r };
    return ctx;
  },
};
