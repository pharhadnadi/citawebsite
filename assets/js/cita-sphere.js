/* Home page hero: WebGL neural sphere (three.js r128). It scatters as you scroll and follows the pointer. */
/* ---- hero: WebGL neural sphere ---- */
(function () {
  const canvas = document.getElementById("gl");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!canvas || !window.THREE) return;  // the CSS glow behind stays as a fallback
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "high-performance" }); }
  catch (e) { return; }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  const group = new THREE.Group(); scene.add(group);

  const small = innerWidth < 700;
  const N = small ? 900 : 1700;
  // Fibonacci sphere
  const pos = new Float32Array(N * 3), rnd = new Float32Array(N);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = golden * i;
    pos.set([Math.cos(th) * r, y, Math.sin(th) * r], i * 3); rnd[i] = Math.random();
  }
  // links between near neighbours (the "neural mesh")
  const linkPos = [], linkRnd = [], maxD = small ? 0.16 : 0.12;
  for (let i = 0; i < N; i++) {
    let k = 0;
    for (let j = i + 1; j < N && k < 3; j++) {
      const dx = pos[i*3] - pos[j*3], dy = pos[i*3+1] - pos[j*3+1], dz = pos[i*3+2] - pos[j*3+2];
      if (dx*dx + dy*dy + dz*dz < maxD * maxD && Math.random() < 0.55) {
        linkPos.push(pos[i*3], pos[i*3+1], pos[i*3+2], pos[j*3], pos[j*3+1], pos[j*3+2]); linkRnd.push(rnd[i], rnd[j]); k++;
      }
    }
  }
  const uniforms = {
    uTime: { value: 0 }, uScatter: { value: 0 }, uPixel: { value: Math.min(devicePixelRatio, 2) },
    uCyan: { value: new THREE.Color() }, uViolet: { value: new THREE.Color() }, uPink: { value: new THREE.Color() },
  };
  const displace = `
    uniform float uTime; uniform float uScatter;
    attribute float aRnd;
    vec3 displace(vec3 p) {
      float n = sin(p.x * 3.1 + uTime * 0.9) * sin(p.y * 2.7 + uTime * 0.7) * sin(p.z * 3.3 + uTime * 0.8);
      vec3 q = p * (1.0 + n * 0.11);
      q += normalize(p) * uScatter * (0.6 + aRnd * 2.4);
      return q;
    }
    uniform vec3 uCyan; uniform vec3 uViolet; uniform vec3 uPink;
    vec3 tint(vec3 p) { float t = clamp(p.y * 0.5 + 0.5, 0.0, 1.0); return t > 0.5 ? mix(uViolet, uCyan, (t - 0.5) * 2.0) : mix(uPink, uViolet, t * 2.0); }
  `;
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute("aRnd", new THREE.BufferAttribute(rnd, 1));
  const points = new THREE.Points(pGeo, new THREE.ShaderMaterial({
    uniforms: Object.assign({ uPixel: uniforms.uPixel }, uniforms), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: displace + `
      uniform float uPixel; varying vec3 vCol; varying float vA;
      void main() {
        vec3 p = displace(position);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.6 + 0.4 * sin(uTime * 2.0 + aRnd * 40.0);
        gl_PointSize = (2.2 + aRnd * 3.2) * uPixel * tw * (3.2 / -mv.z);
        vCol = tint(position); vA = (0.55 + 0.45 * tw) * (1.0 - uScatter * 0.35);
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vA;
      void main() { float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vCol * (0.7 + a), a * vA); }`,
  }));
  group.add(points);

  const lGeo = new THREE.BufferGeometry();
  lGeo.setAttribute("position", new THREE.Float32BufferAttribute(linkPos, 3));
  lGeo.setAttribute("aRnd", new THREE.Float32BufferAttribute(linkRnd, 1));
  const lines = new THREE.LineSegments(lGeo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: displace + `varying vec3 vCol; void main() { vec3 p = displace(position); vCol = tint(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uScatter; varying vec3 vCol; void main() { gl_FragColor = vec4(vCol, 0.16 * (1.0 - uScatter)); }`,
  }));
  group.add(lines);

  // orbit ring of small points
  const RN = small ? 160 : 260, ring = new Float32Array(RN * 3), rr = new Float32Array(RN);
  for (let i = 0; i < RN; i++) { const a = i / RN * Math.PI * 2; ring.set([Math.cos(a) * 1.55, (Math.random() - .5) * .03, Math.sin(a) * 1.55], i * 3); rr[i] = Math.random(); }
  const rGeo = new THREE.BufferGeometry(); rGeo.setAttribute("position", new THREE.BufferAttribute(ring, 3)); rGeo.setAttribute("aRnd", new THREE.BufferAttribute(rr, 1));
  const orbit = new THREE.Points(rGeo, points.material); orbit.rotation.set(1.15, 0, 0.35); group.add(orbit);

  // soft core glow
  const gc = document.createElement("canvas"); gc.width = gc.height = 128; const g2 = gc.getContext("2d");
  const grd = g2.createRadialGradient(64, 64, 0, 64, 64, 64); grd.addColorStop(0, "rgba(255,255,255,0.5)"); grd.addColorStop(.4, "rgba(255,255,255,0.12)"); grd.addColorStop(1, "rgba(0,0,0,0)");
  g2.fillStyle = grd; g2.fillRect(0, 0, 128, 128);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  glow.scale.set(3.4, 3.4, 1); group.add(glow);
  // sphere colours follow the CSS theme: top = c1, middle = c2, bottom = c3
  window.sphereColours = () => {
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    uniforms.uCyan.value.set(v("--c1")); uniforms.uViolet.value.set(v("--c2")); uniforms.uPink.value.set(v("--c3"));
    glow.material.color.set(v("--c2"));
    if (reduce) renderer.render(scene, camera);
  };
  window.sphereColours();

  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2)); renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // phones: sphere sits in the top half, above the headline
    const portrait = w / h < 0.9;
    camera.position.set(0, portrait ? -0.75 : 0, portrait ? 5.2 : 4.4);
    group.position.x = portrait ? 0 : 1.15;
    camera.updateProjectionMatrix();
  }
  size(); addEventListener("resize", size);

  // pointer / finger steering
  let tx = 0, ty = 0, rx = 0, ry = 0;
  const hero = canvas.parentElement;
  hero.addEventListener("pointermove", e => { const r = hero.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width - .5) * 1.2; ty = ((e.clientY - r.top) / r.height - .5) * 0.8; });
  hero.addEventListener("pointerleave", () => { tx = ty = 0; });

  let running = true, raf = 0, t0 = performance.now(), spin = 0;
  function frame(now) {
    const t = (now - t0) / 1000;
    uniforms.uTime.value = reduce ? 0 : t;
    // scroll bursts the sphere apart
    const sc = Math.min(1, Math.max(0, scrollY / (hero.offsetHeight * 0.8)));
    uniforms.uScatter.value = reduce ? 0 : sc * sc * 1.6;
    // intro: grows in over the first second
    const intro = reduce ? 1 : 1 - Math.pow(1 - Math.min(1, t / 1.6), 3);
    group.scale.setScalar(0.6 + 0.4 * intro + sc * 0.25);
    spin += reduce ? 0 : 0.0016;
    rx += (ty - rx) * 0.05; ry += (tx - ry) * 0.05;
    group.rotation.set(rx + 0.2, spin + ry, 0);
    orbit.rotation.z = 0.35 + spin * 1.8;
    renderer.render(scene, camera);
    if (running && !reduce) raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  const start = () => { if (!running) { running = true; raf = requestAnimationFrame(frame); } };
  const stop = () => { running = false; cancelAnimationFrame(raf); };
  if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => e.isIntersecting ? start() : stop()).observe(hero);
  document.addEventListener("visibilitychange", () => document.hidden ? stop() : start());
  const fallback = canvas.parentElement.querySelector(".fallback");
  if (fallback) fallback.style.opacity = ".5";
})();
