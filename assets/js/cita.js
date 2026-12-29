/* CITA site behaviour: menu, scroll motion, reveals, the ambient network behind every page.
   Every block checks that its elements exist, because not every page has all of them. */
document.documentElement.classList.add("js");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const coarse = matchMedia("(pointer: coarse)").matches;

/* ---- menu ---- */
(function () {
  const sheet = document.getElementById("sheet"), openBtn = document.getElementById("menu-open"), closeBtn = document.getElementById("menu-close");
  if (!sheet || !openBtn || !closeBtn) return;
  const setMenu = open => { sheet.hidden = !open; openBtn.setAttribute("aria-expanded", String(open)); document.body.style.overflow = open ? "hidden" : ""; };
  openBtn.addEventListener("click", () => setMenu(true));
  closeBtn.addEventListener("click", () => setMenu(false));
  addEventListener("keydown", e => { if (e.key === "Escape" && !sheet.hidden) setMenu(false); });
  sheet.querySelectorAll("a").forEach(a => a.addEventListener("click", () => setMenu(false)));
})();

/* ---- copy email ---- */
(function () {
  const btn = document.getElementById("copy"), el = document.getElementById("email");
  if (!btn || !el) return;
  btn.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(el.textContent.trim()); btn.textContent = "Copied ✓"; }
    catch { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); btn.textContent = "Selected"; }
    setTimeout(() => (btn.textContent = "Copy email"), 2200);
  });
})();

/* ---- news archive filter ---- */
(function () {
  const bar = document.querySelector(".filters");
  if (!bar) return;
  const btns = bar.querySelectorAll("button"), items = document.querySelectorAll("[data-cat]");
  btns.forEach(b => b.addEventListener("click", () => {
    btns.forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    items.forEach(it => { it.hidden = b.dataset.f !== "all" && it.dataset.cat !== b.dataset.f; });
  }));
})();

/* ---- post: "On this page" list from the section headings, marks the one you are reading ---- */
(function () {
  const toc = document.querySelector(".toc"), art = document.querySelector(".article");
  if (!toc || !art) return;
  const hs = [...art.querySelectorAll("h2[id], h3[id]")];
  if (hs.length < 2) return;
  const list = toc.querySelector("ol");
  const links = hs.map(h => {
    const li = document.createElement("li"), a = document.createElement("a");
    a.href = "#" + h.id; a.textContent = h.textContent.replace(/^\d+\.\s*/, "");
    li.append(a); list.append(li); return a;
  });
  toc.hidden = false;
  const mark = () => {
    let k = 0;
    hs.forEach((h, i) => { if (h.getBoundingClientRect().top < innerHeight * .3) k = i; });
    links.forEach((a, i) => a.classList.toggle("on", i === k));
  };
  addEventListener("scroll", mark, { passive: true }); mark();
})();

/* ---- post: copy link ---- */
document.querySelectorAll(".copy-link").forEach(b => b.addEventListener("click", async () => {
  const url = b.dataset.url || location.href;
  try {
    if (navigator.share && coarse) { await navigator.share({ title: document.title, url }); return; }
    await navigator.clipboard.writeText(url); b.textContent = "Copied ✓";
  } catch { b.textContent = "Copy failed"; }
  setTimeout(() => (b.textContent = "Copy link"), 2200);
}));

/* ---- photo viewer for post galleries: arrows, Escape, swipe ---- */
(function () {
  const items = [...document.querySelectorAll(".mosaic a")];
  if (!items.length || !window.HTMLDialogElement) return;
  const dlg = document.createElement("dialog");
  dlg.className = "viewer"; dlg.setAttribute("aria-label", "Photo viewer");
  dlg.innerHTML = '<div class="bar"><span class="count"></span><button type="button" class="x" aria-label="Close">✕</button></div>' +
    '<img alt="">' +
    '<button type="button" class="nav l" aria-label="Previous photo">←</button><button type="button" class="nav r" aria-label="Next photo">→</button>';
  document.body.append(dlg);
  const img = dlg.querySelector("img"), count = dlg.querySelector(".count");
  let i = 0;
  const show = n => { i = (n + items.length) % items.length; img.src = items[i].href; count.textContent = `${i + 1} / ${items.length}`; };
  if (items.length < 2) dlg.querySelectorAll(".nav").forEach(b => (b.hidden = true));
  items.forEach((a, n) => a.addEventListener("click", e => { e.preventDefault(); show(n); dlg.showModal(); document.body.style.overflow = "hidden"; }));
  dlg.addEventListener("close", () => { document.body.style.overflow = ""; img.removeAttribute("src"); });
  dlg.querySelector(".x").addEventListener("click", () => dlg.close());
  dlg.querySelector(".l").addEventListener("click", () => show(i - 1));
  dlg.querySelector(".r").addEventListener("click", () => show(i + 1));
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("keydown", e => { if (e.key === "ArrowLeft") show(i - 1); if (e.key === "ArrowRight") show(i + 1); });
  let x0 = null;
  img.addEventListener("pointerdown", e => (x0 = e.clientX));
  img.addEventListener("pointerup", e => { if (x0 !== null && Math.abs(e.clientX - x0) > 40) show(i + (e.clientX < x0 ? 1 : -1)); x0 = null; });
})();

/* ---- project cards: links in descriptions, "More" only when the text is cut off ---- */
document.querySelectorAll(".pcard").forEach(card => {
  const p = card.querySelector(".pdesc"), btn = card.querySelector(".pmore");
  if (!p) return;
  const parts = p.textContent.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)'])/);
  if (parts.length > 1) {
    p.textContent = "";
    parts.forEach((t, i) => {
      if (i % 2) { const a = document.createElement("a"); a.href = t; a.textContent = t.replace(/^https?:\/\/(www\.)?/, ""); a.target = "_blank"; a.rel = "noopener"; p.append(a); }
      else p.append(t);
    });
  }
  if (!btn) return;
  const check = () => { if (!card.classList.contains("open")) btn.hidden = p.scrollHeight <= p.clientHeight + 2; };
  btn.addEventListener("click", () => { const open = card.classList.toggle("open"); btn.textContent = open ? "Less" : "More"; btn.hidden = false; });
  check(); addEventListener("resize", check);
});

/* ---- glow panels follow the pointer / finger ---- */
document.querySelectorAll(".panel").forEach(p => {
  const move = ev => { const r = p.getBoundingClientRect(); p.style.setProperty("--mx", (ev.clientX - r.left) + "px"); p.style.setProperty("--my", (ev.clientY - r.top) + "px"); };
  p.addEventListener("pointermove", move);
  p.addEventListener("pointerdown", ev => { move(ev); p.classList.add("touch"); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(t => p.addEventListener(t, () => setTimeout(() => p.classList.remove("touch"), 350)));
});

/* ---- cards in a group pop in one after another ---- */
document.querySelectorAll(".more").forEach(b => b.addEventListener("click", () => b.parentElement.classList.add("open")));
document.querySelectorAll(".caps, .numbers, .cards, .people, .pgrid").forEach(g => [...g.children].forEach((el, i) => {
  el.classList.remove("rise"); el.classList.add("pop"); el.style.setProperty("--i", i % 6);
}));
if (!reduce && "IntersectionObserver" in window) {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.remove("pending"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -4% 0px" });
  document.querySelectorAll(".pop").forEach(el => { if (el.getBoundingClientRect().top > innerHeight) { el.classList.add("pending"); io.observe(el); } });
}

/* ---- scroll: progress line + photo drift ---- */
(function () {
  const bar = document.querySelector(".progress");
  if (!bar) return;
  const imgs = new Set();
  if (!reduce && "IntersectionObserver" in window) {
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? imgs.add(e.target) : imgs.delete(e.target)));
    document.querySelectorAll(".portrait > img, .story .img img").forEach(el => io.observe(el.parentElement));
  }
  let queued = false;
  const tick = () => {
    queued = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty("--sp", max > 0 ? (scrollY / max).toFixed(4) : 0);
    imgs.forEach(box => {
      const r = box.getBoundingClientRect();
      const k = ((r.top + r.height / 2) - innerHeight / 2) / innerHeight;  // -1 … 1 across the screen
      box.firstElementChild.style.setProperty("--py", (k * -18).toFixed(1) + "px");
    });
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(tick); } }, { passive: true });
  addEventListener("resize", tick); tick();
})();

/* ---- ambient field: drifting points that link up, and scatter while you scroll ---- */
(function () {
  const cv = document.getElementById("field");
  if (reduce || !cv || !cv.getContext) return;
  const cx = cv.getContext("2d"), hero = document.querySelector(".hero");
  const small = innerWidth < 700, N = small ? 38 : 70, LINK = small ? 110 : 150;
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  let W = 0, H = 0, pts = [], vel = 0, lastY = scrollY, running = false, raf = 0;
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim().split(/\s+/).join(",");
  const c1 = css("--c1-rgb"), c3 = css("--c3-rgb");
  const size = () => {
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size(); addEventListener("resize", size);
  for (let i = 0; i < N; i++) pts.push({ x: Math.random() * W, y: Math.random() * H * 1.4, z: .35 + Math.random() * .65,
    a: Math.random() * 6.28, s: .15 + Math.random() * .35, ox: 0 });
  const frame = t => {
    const dy = scrollY - lastY; lastY = scrollY;
    vel += (Math.min(60, Math.abs(dy)) - vel) * .12;               // smoothed scroll speed
    const spread = vel / 60;                                      // 0 still … 1 fast
    cx.clearRect(0, 0, W, H);
    const span = H * 1.4, P = [];
    for (const p of pts) {
      p.a += .004 * p.s;
      p.x += Math.cos(p.a) * p.s * .3; if (p.x < -20) p.x = W + 20; if (p.x > W + 20) p.x = -20;
      p.ox += ((p.x < W / 2 ? -1 : 1) * spread * 46 * p.z - p.ox) * .1;   // push outward while scrolling
      let y = ((p.y - scrollY * p.z * .35) % span + span) % span - H * .2; // nearer points move faster
      P.push([p.x + p.ox, y, p.z]);
    }
    const reach = LINK * (1 - spread * .55);                      // links let go as you scroll
    cx.lineWidth = 1;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const dx = P[i][0] - P[j][0], dy2 = P[i][1] - P[j][1], d = Math.hypot(dx, dy2);
      if (d < reach) { cx.strokeStyle = `rgba(${c1},${(1 - d / reach) * .26 * P[i][2]})`; cx.beginPath(); cx.moveTo(P[i][0], P[i][1]); cx.lineTo(P[j][0], P[j][1]); cx.stroke(); }
    }
    for (const [x, y, z] of P) { cx.fillStyle = `rgba(${z > .8 ? c3 : c1},${.25 + z * .45})`; cx.beginPath(); cx.arc(x, y, .6 + z * 1.4, 0, 6.28); cx.fill(); }
    if (running) raf = requestAnimationFrame(frame);
  };
  const update = () => {
    // on the home page it takes over from the sphere; elsewhere it is always on
    const show = (hero ? scrollY > hero.offsetHeight * .55 : true) && !document.hidden;
    cv.classList.toggle("on", show);
    if (show && !running) { running = true; lastY = scrollY; raf = requestAnimationFrame(frame); }
    if (!show && running) { running = false; cancelAnimationFrame(raf); }
  };
  addEventListener("scroll", update, { passive: true });
  document.addEventListener("visibilitychange", update);
  update();
})();

/* ---- reveals (only for things below the first screen) ---- */
if (!reduce && "IntersectionObserver" in window) {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.remove("pending"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -6% 0px" });
  document.querySelectorAll(".rise").forEach(el => { if (el.getBoundingClientRect().top > innerHeight) { el.classList.add("pending"); io.observe(el); } });
}

/* ---- count-up numbers ---- */
if (!reduce && "IntersectionObserver" in window) {
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; io.unobserve(e.target);
    const el = e.target, end = +el.dataset.count, t0 = performance.now();
    const step = now => { const k = Math.min(1, (now - t0) / 1400); el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    el.textContent = "0"; requestAnimationFrame(step);
  }), { threshold: .6 });
  document.querySelectorAll("[data-count]").forEach(el => io.observe(el));
}
