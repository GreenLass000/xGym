// The circular cloud from the design study. Four travelling waves deform one
// continuous outline. The gradient and avatar never need separate moving discs.
const rays = Array.from({length: 64}, (_, i) => {
  const angle = i * Math.PI * 2 / 64;
  return {angle, x: Math.cos(angle), y: Math.sin(angle)};
});

function contour(time) {
  const a = -time * 1.15 + .2 * Math.sin(time * .27);
  const b = time * .96 + .8 + .18 * Math.sin(time * .31);
  const c = -time * 1.35 + 2.1 + .2 * Math.sin(time * .22);
  const points = rays.map(({angle, x, y}) => {
    const radius = 218 * (1 + .055 * Math.sin(3 * angle + a)
      + .075 * Math.sin(4 * angle + b) + .058 * Math.sin(6 * angle + c)
      + .032 * Math.sin(5 * angle + time * .49));
    return [300 + x * radius, 300 + y * radius];
  });

  // Convert the closed Catmull–Rom spline to smooth SVG cubic curves.
  const point = i => points[(i + points.length) % points.length];
  const pair = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  let path = 'M' + pair(...point(0));
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = point(i - 1), [x1, y1] = point(i);
    const [x2, y2] = point(i + 1), [x3, y3] = point(i + 2);
    path += 'C' + pair(x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6)
      + ' ' + pair(x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6) + ' ' + pair(x2, y2);
  }
  return path + 'Z';
}

export function registerCloud(win) {
  if (!win?.customElements || win.customElements.get('xgym-cloud')) return;
  const {document} = win;
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  // Keep the user's choice through shell re-renders in this document.
  const controls = new win.EventTarget();
  let paused = false, instance = 0;

  win.customElements.define('xgym-cloud', class extends win.HTMLElement {
    connectedCallback() {
      const gradient = `xgym-cloud-color-${++instance}`;
      this.innerHTML = `
        <div class="cloud-drift">
          <svg viewBox="0 0 600 600" aria-hidden="true" focusable="false">
            <defs>
              <linearGradient id="${gradient}" x1="0" y1="0" x2="1" y2="1">
                <stop stop-color="#d9f0ff"/><stop offset=".3" stop-color="#a8c9fa"/>
                <stop offset=".62" stop-color="#c6b7ed"/><stop offset="1" stop-color="#a087d9"/>
              </linearGradient>
            </defs>
            <path fill="url(#${gradient})" d="${contour(0)}"/>
          </svg>
        </div>
        <button type="button" class="cloud-toggle" hidden></button>`;
      const path = this.querySelector('path');
      const button = this.querySelector('button');
      let inView = false, frame = null, previous = null, elapsed = 0;
      const animate = time => {
        if (previous !== null) {
          elapsed += Math.min(time - previous, 50) / 1000;
          path.setAttribute('d', contour(elapsed));
        }
        previous = time;
        frame = win.requestAnimationFrame(animate);
      };
      const sync = () => {
        const playing = inView && !document.hidden && !paused && !reduced?.matches;
        this.toggleAttribute('data-playing', playing);
        button.hidden = !observer || Boolean(reduced?.matches);
        button.toggleAttribute('data-paused', paused);
        button.title = paused ? 'Reanudar animación de la nube' : 'Pausar animación de la nube';
        button.setAttribute('aria-label', button.title);
        if (playing && frame === null) frame = win.requestAnimationFrame(animate);
        if (!playing && frame !== null) {
          win.cancelAnimationFrame(frame);
          previous = frame = null;
        }
      };
      const toggle = () => {
        paused = !paused;
        controls.dispatchEvent(new win.Event('change'));
      };
      // Without a viewport observer, leave the first painted frame in place.
      const observer = win.IntersectionObserver && win.requestAnimationFrame
        ? new win.IntersectionObserver(entries => {
          if (!this.isConnected) return;
          inView = entries.at(-1).isIntersecting;
          sync();
        }) : null;
      observer?.observe(this);
      reduced?.addEventListener('change', sync);
      document.addEventListener('visibilitychange', sync);
      controls.addEventListener('change', sync);
      button.addEventListener('click', toggle);
      sync();
      this.disconnect = () => {
        inView = false;
        sync();
        observer?.disconnect();
        reduced?.removeEventListener('change', sync);
        document.removeEventListener('visibilitychange', sync);
        controls.removeEventListener('change', sync);
        button.removeEventListener('click', toggle);
      };
    }

    disconnectedCallback() {
      this.disconnect();
    }
  });
}
