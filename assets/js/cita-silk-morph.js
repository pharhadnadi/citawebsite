// assets/js/silk-morph.js
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
let width, height, dots = [];
let mouse = { x: -1000, y: -1000 };
let time = 0;

const CONFIG = {
    fonts: ["900 sans-serif", "900 serif", "900 monospace"],
    text: "CITA",
    switchInterval: 10000,
    elasticity: 0.015,
    friction: 0.94,
    colors: [
        [140, 20, 20], // C: Garnet
        [20, 60, 150], // I: Navy
        [15, 100, 60], // T: Forest
        [150, 90, 0]   // A: Ochre
    ]
};

let currentFontIndex = 0;

function getPointsForFont(fontStyle) {
    const tCtx = document.createElement('canvas').getContext('2d');
    tCtx.canvas.width = window.innerWidth;
    tCtx.canvas.height = window.innerHeight;
    let fontSize = (window.innerWidth / 4.5); 
    tCtx.font = `900 ${fontSize}px ${fontStyle.split(' ')[1]}`;
    tCtx.textAlign = "center";
    tCtx.textBaseline = "middle";
    tCtx.fillText(CONFIG.text, tCtx.canvas.width / 2, tCtx.canvas.height / 2);

    const data = tCtx.getImageData(0, 0, tCtx.canvas.width, tCtx.canvas.height).data;
    const points = [];
    for (let y = 0; y < tCtx.canvas.height; y += 9) {
        for (let x = 0; x < tCtx.canvas.width; x += 9) {
            if (data[(y * tCtx.canvas.width + x) * 4 + 3] > 128) points.push({x, y});
        }
    }
    return points.sort((a, b) => a.y - b.y || a.x - b.x);
}

function init() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    const initialPoints = getPointsForFont(CONFIG.fonts[0]);
    
    const minX = Math.min(...initialPoints.map(p => p.x));
    const maxX = Math.max(...initialPoints.map(p => p.x));
    const textWidth = maxX - minX;

    dots = initialPoints.map(pt => {
        const relX = (pt.x - minX) / textWidth;
        let cIdx = relX < 0.3 ? 0 : relX < 0.48 ? 1 : relX < 0.72 ? 2 : 3;

        return {
            ox: pt.x, oy: pt.y,
            x: pt.x, y: pt.y, z: Math.random() * 60 - 30,
            vx: 0, vy: 0, vz: 0,
            r: Math.random() * 2 + 1,
            phase: Math.random() * Math.PI * 2,
            baseColor: CONFIG.colors[cIdx],
            mass: 1.0 + Math.random() * 0.5 
        };
    });
}

function morph() {
    currentFontIndex = (currentFontIndex + 1) % CONFIG.fonts.length;
    const targetPoints = getPointsForFont(CONFIG.fonts[currentFontIndex]);
    dots.sort((a, b) => a.oy - b.oy || a.ox - b.ox);

    dots.forEach((dot, i) => {
        const target = targetPoints[i % targetPoints.length];
        if(target) {
            dot.ox = target.x;
            dot.oy = target.y;
        }
    });
}

setInterval(morph, CONFIG.switchInterval);

function draw() {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(0, 0, width, height);
    time += 0.005;

    dots.sort((a, b) => a.z - b.z);

    dots.forEach(p => {
        const dx = mouse.x - p.x;
        const dy = mouse.y - p.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        const influence = Math.max(0, 1 - dist / 300);

        const orbitRadius = 15 + influence * 50;
        const targetX = p.ox + Math.cos(time + p.phase) * orbitRadius;
        const targetY = p.oy + Math.sin(time + p.phase) * (orbitRadius * 0.5);
        const targetZ = Math.sin(time * 0.8 + p.phase) * 50 + (influence * 100);

        const ax = (targetX - p.x) * (CONFIG.elasticity / p.mass);
        const ay = (targetY - p.y) * (CONFIG.elasticity / p.mass);
        const az = (targetZ - p.z) * (CONFIG.elasticity / p.mass);

        p.vx = (p.vx + ax) * CONFIG.friction;
        p.vy = (p.vy + ay) * CONFIG.friction;
        p.vz = (p.vz + az) * CONFIG.friction;

        p.x += p.vx;
        p.y += p.vy;
        p.z += p.vz;

        const depth = (p.z + 100) / 200; 
        const size = p.r * (0.5 + depth * 2);
        const [r, g, b] = p.baseColor;

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.25 + depth * 0.75})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.fill();

        if (depth > 0.6) {
            ctx.fillStyle = `rgba(0, 0, 0, ${0.04 * depth})`;
            ctx.beginPath();
            ctx.arc(p.x + 3, p.y + 4, size * 0.8, 0, Math.PI * 2);
            ctx.fill();
        }
    });

    ctx.strokeStyle = '#e0e0e0';
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 18, 0, Math.PI * 2);
    ctx.stroke();

    requestAnimationFrame(draw);
}

window.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
window.addEventListener('resize', init);
init();
draw();
