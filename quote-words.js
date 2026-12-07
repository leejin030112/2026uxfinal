(() => {
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const stages = document.querySelectorAll('[data-number="16"] .image-quote, [data-number="25"] .image-quote');

  for (const stage of stages) {
    const gravity = stage.parentElement.dataset.number === '16';
    const tokens = stage.textContent.trim().split(/\s+/);
    const layout = document.createElement('div');
    layout.className = 'quote-layout';
    layout.setAttribute('aria-hidden', 'true');
    stage.classList.add('word-stage');
    stage.replaceChildren(layout);
    let width = 0, height = 0, frame = 0, lastTime = 0;
    let inflated = null, drag = null;

    const pieces = tokens.map((text, index) => {
      const slot = document.createElement('span');
      slot.textContent = text;
      if (index) layout.append(' ');
      layout.append(slot);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'quote-piece';
      const ink = document.createElement('span');
      ink.textContent = text;
      button.append(ink);
      if (!gravity) button.setAttribute('aria-pressed', 'false');
      stage.append(button);
      return { slot, button, ink, x: 0, y: 0, w: 0, h: 0, vx: 0, vy: 0, loose: false, kickTime: -Infinity };
    });

    function contain(p) {
      p.x = clamp(p.x, 0, width - p.w);
      p.y = clamp(p.y, 0, height - p.h);
    }

    function paint(p) {
      let x = p.x, y = p.y, sx = 1, sy = 1;
      if (p === inflated) {
        // Stretch the glyphs themselves across the panel, leaving room for their soft edges.
        x = width * .04;
        y = height * .025;
        const natural = getComputedStyle(p.button);
        sx = width * .92 / parseFloat(natural.width);
        sy = height * .92 / parseFloat(natural.height);
      }
      p.button.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + sx + ',' + sy + ')';
    }

    function measure() {
      const box = stage.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const oldWidth = width, oldHeight = height;
      width = stage.clientWidth;
      height = stage.clientHeight;
      for (const p of pieces) {
        const slot = p.slot.getBoundingClientRect();
        p.w = slot.width;
        p.h = slot.height;
        if (!p.loose) {
          p.x = slot.left - box.left;
          p.y = slot.top - box.top;
        } else if (oldWidth && oldHeight) {
          p.x *= width / oldWidth;
          p.y *= height / oldHeight;
        }
        contain(p);
        paint(p);
      }
      if (gravity && pieces.some(p => p.loose)) wake();
    }

    // Resolve contact against the floor and other released words, starting at the bottom.
    function step(dt) {
      const bodies = pieces.filter(p => p.loose);
      const held = drag?.moved ? drag.p : null;
      let moving = false;
      for (const p of bodies) {
        if (p === held) continue;
        p.vy += 920 * dt;
        p.vx *= Math.exp(-2.8 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < 0 || p.x + p.w > width) p.vx *= -.36;
        if (p.y < 0) p.vy = Math.abs(p.vy) * .25;
        if (p.y + p.h >= height) p.vy = p.vy > 55 ? -p.vy * .24 : 0;
        contain(p);
      }
      bodies.sort((a, b) => b.y + b.h / 2 - a.y - a.h / 2);
      for (let i = 0; i < bodies.length; i++) {
        const upper = bodies[i];
        if (upper === held) continue;
        for (let j = 0; j < i; j++) {
          const lower = bodies[j];
          if (upper.x + upper.w <= lower.x || upper.x >= lower.x + lower.w) continue;
          if (upper.y + upper.h <= lower.y || upper.y >= lower.y + lower.h) continue;
          upper.y = Math.max(0, lower.y - upper.h);
          if (upper.vy > lower.vy) upper.vy = Math.min(0, lower.vy);
        }
        moving ||= Math.abs(upper.vx) > 1 || Math.abs(upper.vy) > 1;
      }
      return moving;
    }

    function tick(now) {
      const seconds = Math.min(.04, (now - lastTime) / 1000);
      lastTime = now;
      let moving = false;
      const steps = Math.max(1, Math.ceil(seconds * 120));
      for (let i = 0; i < steps; i++) moving = step(seconds / steps);
      pieces.filter(p => p.loose).forEach(paint);
      frame = moving ? requestAnimationFrame(tick) : 0;
    }
    function wake() {
      if (frame) return;
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    }

    function puff(next) {
      const previous = inflated;
      inflated = next;
      for (const p of new Set([previous, next])) {
        if (!p) continue;
        const start = getComputedStyle(p.button).transform;
        p.button.getAnimations().forEach(animation => animation.cancel());
        p.button.classList.toggle('puffed', p === next);
        p.button.setAttribute('aria-pressed', String(p === next));
        paint(p);
        if (!reducedMotion.matches) p.button.animate(
          [{ transform: start }, { transform: p.button.style.transform }],
          { duration: p === next ? 560 : 230, easing: 'cubic-bezier(.2,.8,.25,1)' }
        );
      }
    }

    for (const p of pieces) {
      const button = p.button;
      let suppressClick = false;
      button.addEventListener('click', event => {
        if (suppressClick && event.detail !== 0) return;
        if (gravity) {
          if (p.loose) p.vy = -140;
          p.loose = true;
          wake();
        } else puff(inflated === p ? null : p);
      });
      button.addEventListener('pointerdown', event => {
        if (event.button !== 0 || drag) return;
        suppressClick = false;
        drag = { p, id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
        button.setPointerCapture(event.pointerId);
      });
      button.addEventListener('pointermove', event => {
        if (drag?.p !== p || drag.id !== event.pointerId) return;
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (!drag.moved) {
          if (Math.hypot(dx, dy) < 4) return;
          drag.moved = true;
          suppressClick = true;
          if (inflated === p) {
            puff(null);
            button.getAnimations().forEach(animation => animation.cancel());
            const box = stage.getBoundingClientRect();
            p.x = drag.x - box.left - p.w / 2;
            p.y = drag.y - box.top - p.h / 2;
          }
          p.loose = true;
          drag.originX = p.x;
          drag.originY = p.y;
        }
        p.x = drag.originX + dx;
        p.y = drag.originY + dy;
        p.vx = p.vy = 0;
        contain(p);
        paint(p);
        if (gravity) wake();
      });
      const release = event => {
        if (drag?.p !== p || drag.id !== event.pointerId) return;
        drag = null;
        if (gravity && p.loose) wake();
      };
      button.addEventListener('pointerup', release);
      button.addEventListener('lostpointercapture', release);
      button.addEventListener('pointercancel', release);
    }

    if (gravity) stage.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' || drag || event.buttons || reducedMotion.matches) return;
      const box = stage.getBoundingClientRect();
      const x = event.clientX - box.left, y = event.clientY - box.top;
      for (const p of pieces) {
        if (x < p.x - 3 || x > p.x + p.w + 3 || y < p.y - 3 || y > p.y + p.h + 3) continue;
        if (event.timeStamp - p.kickTime < 220) continue;
        p.kickTime = event.timeStamp;
        if (!p.loose) {
          p.ink.animate([{ transform: 'none' }, { transform: 'translateY(-.48em) rotate(-3deg)' }, { transform: 'none' }], 240);
        } else {
          p.vx = Math.sign(p.x + p.w / 2 - x) * 72;
          p.vy = -Math.min(230, Math.sqrt(height * 520));
          wake();
        }
      }
    });
    measure();
    new ResizeObserver(measure).observe(stage);
    document.fonts.ready.then(measure);
  }
})();
