// Footer year
document.getElementById("year").textContent = new Date().getFullYear();

const root = document.documentElement;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
const motionOn = () => !reduceMotion.matches && !root.classList.contains("motion-off");

// Theme toggle: dark by default, remembers the visitor's choice
(() => {
  const btn = document.getElementById("theme-toggle");
  const current = () => root.dataset.theme || "dark";

  const apply = (next) => {
    root.dataset.theme = next;
    // keep the phone status bar in step with the theme
    document.querySelector('meta[name="theme-color"]').content = next === "light" ? "#eceef3" : "#05060f";
    try { localStorage.setItem("theme", next); } catch (e) {}
  };

  btn.addEventListener("click", () => {
    const next = current() === "dark" ? "light" : "dark";

    // Plain swap where View Transitions aren't supported or motion is reduced
    if (!document.startViewTransition || reduceMotion.matches) {
      apply(next);
      return;
    }

    // Circular reveal of the new theme, growing out of the toggle
    const r = btn.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

    root.classList.add("theme-switching");
    const vt = document.startViewTransition(() => apply(next));
    vt.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 600, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" }
      );
    });
    vt.finished.finally(() => root.classList.remove("theme-switching"));
  });
})();

// Starfield behind the hero: slow drift with a little parallax toward the mouse.
// Pauses off-screen, stops with the Motion button, and draws once (static) for reduced motion.
const stars = (() => {
  const canvas = document.getElementById("stars");
  const ctx = canvas.getContext("2d");
  const hero = canvas.parentElement;
  let w = 0, h = 0, dpr = 1, field = [], raf = 0, visible = true;
  let px = 0, py = 0, tx = 0, ty = 0;

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = hero.clientWidth; h = hero.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round((w * h) / 9000);
    field = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      z: Math.random() * 0.8 + 0.2,          // depth: nearer stars are bigger, brighter, faster
      t: Math.random() * Math.PI * 2,        // twinkle phase
    }));
    draw(0);
  };

  const draw = (time) => {
    const rgb = getComputedStyle(root).getPropertyValue("--star").trim();
    ctx.clearRect(0, 0, w, h);
    for (const s of field) {
      const twinkle = 0.6 + 0.4 * Math.sin(s.t + time * 0.0015 * s.z);
      const x = (s.x + px * s.z * 18 + w) % w;
      const y = (s.y + py * s.z * 18 + h) % h;
      ctx.fillStyle = `rgba(${rgb}, ${(0.25 + s.z * 0.6) * twinkle})`;
      ctx.beginPath();
      ctx.arc(x, y, s.z * 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const tick = (time) => {
    for (const s of field) {                    // gentle upward drift, wrapping at the top
      s.y -= 0.04 * s.z;
      if (s.y < 0) s.y += h;
    }
    px += (tx - px) * 0.04; py += (ty - py) * 0.04;
    draw(time);
    raf = requestAnimationFrame(tick);
  };

  const sync = () => {
    cancelAnimationFrame(raf); raf = 0;
    if (visible && motionOn()) raf = requestAnimationFrame(tick);
    else draw(0);
  };

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }).observe(hero);
  window.addEventListener("resize", resize);
  hero.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    tx = e.clientX / w - 0.5; ty = e.clientY / h - 0.5;
  });
  reduceMotion.addEventListener("change", sync);
  resize();
  return { sync, redraw: () => draw(0) };
})();

// Redraw stars in the new colour when the theme changes
new MutationObserver(() => stars.redraw()).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

// Motion button: pauses the ambient loops (starfield, orbit, pulses) for anyone who finds them distracting
(() => {
  const btn = document.getElementById("motion-toggle");
  const label = document.getElementById("motion-state");
  const render = () => {
    const on = !root.classList.contains("motion-off");
    btn.setAttribute("aria-pressed", String(on));
    label.textContent = on ? "On" : "Off";
  };
  btn.addEventListener("click", () => {
    root.classList.toggle("motion-off");
    try { localStorage.setItem("motion", root.classList.contains("motion-off") ? "off" : "on"); } catch (e) {}
    render();
    stars.sync();
  });
  render();
})();

// Cursor spotlight: a soft glow that follows the mouse (mouse users only)
(() => {
  const glow = document.querySelector(".spotlight");
  if (!finePointer.matches) return;
  let x = 0, y = 0, queued = false;
  window.addEventListener("pointermove", (e) => {
    x = e.clientX; y = e.clientY;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      glow.style.transform = `translate(${x}px, ${y}px)`;
      glow.classList.toggle("is-on", motionOn());
      queued = false;
    });
  });
  document.addEventListener("pointerleave", () => glow.classList.remove("is-on"));
})();

// Calculator illustration: types "4 * 9", then shows 36
const playCalc = (() => {
  const input = document.getElementById("calc-input");
  const out = document.getElementById("calc-out");
  const expr = "4 * 9";
  let running = false;

  return () => {
    if (running || reduceMotion.matches) return;
    running = true;
    input.textContent = "";
    out.style.visibility = "hidden";
    [...expr].forEach((ch, i) => {
      setTimeout(() => { input.textContent += ch; }, 400 + i * 110);
    });
    setTimeout(() => {
      out.style.visibility = "";
      running = false;
    }, 400 + expr.length * 110 + 250);
  };
})();

// Project illustrations play once when they scroll into view; content is never hidden
(() => {
  const visuals = document.querySelectorAll(".project__visual");
  if (!("IntersectionObserver" in window)) return;

  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add("is-playing");
      if (e.target.querySelector(".calc")) playCalc();
      io.unobserve(e.target);
    });
  }, { threshold: 0.5 });
  visuals.forEach((v) => io.observe(v));

  // Replay the calculator on hover for mouse users
  const calcCard = document.querySelector(".calc")?.closest(".project");
  if (calcCard && finePointer.matches) calcCard.addEventListener("mouseenter", playCalc);
})();
