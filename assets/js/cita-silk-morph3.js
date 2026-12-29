const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
let width, height, dots = [];
let mouse = { x: -1000, y: -1000 };
let time = 0;

const CONFIG = {
    fonts: ["900 sans-serif", "900 serif", "900 monospace"],
    text: "CITA",
    subtitle: "Center for Innovation and Technology Adoption",
    switchInterval: 10000, 
    elasticity: 0.015,     
    friction: 0.94,        
    colors: [
        [140, 20, 20], [20, 60, 150], [15, 100, 60], [150, 90, 0]
    ]
};

let currentFontIndex = 0;

function getPoints(mainFont, isSubtitle = false) {
    const tCtx = document.createElement('canvas').getContext('2d');
    tCtx.canvas.width = window.innerWidth;
    tCtx.canvas.height = window.innerHeight;
    const centerX = tCtx.canvas.width / 2;
    const centerY = tCtx.canvas.height / 2;
    const isSmall = window.innerWidth < 600;

    if (!isSubtitle) {
        // Increase font size relative to screen width on mobile to use more space
        let fontSize = isSmall ? (window.innerWidth / 3.2) : (window.innerWidth / 4.5); 
        tCtx.font = `900 ${fontSize}px ${mainFont.split(' ')[1]}`;
        tCtx.textAlign = "center";
        tCtx.textBaseline = "middle";
        tCtx.fillText(CONFIG.text, centerX, centerY - (isSmall ? 20 : 40));
    } else {
        // Subtitle scaling for better legibility
        let subSize = Math.max(10, isSmall ? window.innerWidth / 35 : window.innerWidth / 55); 
        tCtx.font = `700 ${subSize}px sans-serif`;
        tCtx.textAlign = "center";
        tCtx.textBaseline = "middle";
        tCtx.fillText(CONFIG.subtitle, centerX, centerY + (isSmall ? 60 : window.innerWidth / 10));
    }

    const data = tCtx.getImageData(0, 0, tCtx.canvas.width, tCtx.canvas.height).data;
    const points = [];
    
    // RADICAL DENSITY CHANGE: 
    // On small screens, we use a much smaller step (2-3) to capture fine detail
    const step = isSmall ? (isSubtitle ? 2 : 3) : (isSubtitle ? 3 : 8);

    for (let y = 0; y < tCtx.canvas.height; y += step) {
        for (let x = 0; x < tCtx.canvas.width; x += step) {
            if (data[(y * tCtx.canvas.width + x) * 4 + 3] > 120) {
                points.push({x, y});
            }
        }
    }
    return points;
}

function init() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    const isSmall = window.innerWidth < 600;
    
    const mainPts = getPoints(CONFIG.fonts[0], false);
    const subPts = getPoints(CONFIG.fonts[0], true);
    
    const minX = Math.min(...mainPts.map(p => p.x));
    const maxX = Math.max(...mainPts.map(p => p.x));
    const textWidth = maxX - minX;

    // Adjust individual particle radius for small screens
    const baseR = isSmall ? 0.6 : 1.2;

    dots = mainPts.map(pt => {
        const relX = (pt.x - minX) / textWidth;
        let cIdx = relX < 0.3 ? 0 : relX < 0.48 ? 1 : relX < 0.72 ? 2 : 3;
        return {
            ox: pt.x, oy: pt.y, x: pt.x, y: pt.y, z: Math.random() * 40 - 20,
            vx: 0, vy: 0, vz: 0, 
            r: (Math.random() * 1.5 + 0.5) * baseR,
            phase: Math.random() * Math.PI * 2, baseColor: CONFIG.colors[cIdx],
            mass: 1.0 + Math.random() * 0.5, isSubtitle: false
        };
    });

    subPts.forEach(pt => {
        dots.push({
            ox: pt.x, oy: pt.y, x: pt.x, y: pt.y, z: 0,
            vx: 0, vy: 0, vz: 0, 
            r: baseR * 0.7,
            phase: Math.random() * Math.PI * 2, baseColor: [40, 40, 40],
            isSubtitle: true
        });
    });
}

function morph() {
    currentFontIndex = (currentFontIndex + 1) % CONFIG.fonts.length;
    const targetMain = getPoints(CONFIG.fonts[currentFontIndex], false);
    const mainDots = dots.filter(d => !d.isSubtitle);
    mainDots.sort((a, b) => a.oy - b.oy || a.ox - b.ox);
    mainDots.forEach((dot, i) => {
        const t = targetMain[i % targetMain.length];
        if(t) { dot.ox = t.x; dot.oy = t.y; }
    });
}

setInterval(morph, CONFIG.switchInterval);

function draw() {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fillRect(0, 0, width, height);
    time += 0.005;

    const isSmall = window.innerWidth < 600;
    dots.sort((a, b) => a.z - b.z);

    dots.forEach(p => {
        const dx = mouse.x - p.x;
        const dy = mouse.y - p.y;
        const dist = Math.sqrt(dx*dx + dy*dy);

        if (p.isSubtitle) {
            const rippleRadius = isSmall ? 50 : 120;
            const highlight = Math.max(0, (rippleRadius - dist) / rippleRadius);
            const shimmer = 0.5 + Math.sin(time * 8 + p.phase) * 0.2;
            
            ctx.fillStyle = `rgba(40, 40, 40, ${Math.min(1, shimmer + highlight)})`;
            ctx.beginPath();
            ctx.arc(p.ox, p.oy, p.r + (highlight * 0.5), 0, Math.PI * 2);
            ctx.fill();
        } else {
            // REDUCED ORBIT FOR READABILITY
            // On mobile, the "jitter" needs to be much smaller or the letters look like mush
            const influence = Math.max(0, 1 - dist / (isSmall ? 120 : 300));
            const orbitBase = isSmall ? 3 : 15;
            const orbitRadius = orbitBase + influence * (isSmall ? 15 : 50);
            
            const targetX = p.ox + Math.cos(time + p.phase) * orbitRadius;
            const targetY = p.oy + Math.sin(time + p.phase) * (orbitRadius * 0.5);
            const targetZ = Math.sin(time * 0.8 + p.phase) * 50 + (influence * 100);

            p.vx = (p.vx + (targetX - p.x) * (CONFIG.elasticity / p.mass)) * CONFIG.friction;
            p.vy = (p.vy + (targetY - p.y) * (CONFIG.elasticity / p.mass)) * CONFIG.friction;
            p.vz = (p.vz + (targetZ - p.z) * (CONFIG.elasticity / p.mass)) * CONFIG.friction;

            p.x += p.vx; p.y += p.vy; p.z += p.vz;

            const depth = (p.z + 100) / 200; 
            const size = p.r * (0.5 + depth * 2);
            const [r, g, b] = p.baseColor;

            // Higher opacity on mobile for crispness
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${isSmall ? 0.8 : (0.25 + depth * 0.75)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
            ctx.fill();
        }
    });

    requestAnimationFrame(draw);
}

const handlePointer = (e) => {
    mouse.x = e.clientX || (e.touches ? e.touches[0].clientX : -1000);
    mouse.y = e.clientY || (e.touches ? e.touches[0].clientY : -1000);
};

window.addEventListener('mousemove', handlePointer);
window.addEventListener('touchstart', handlePointer);
window.addEventListener('touchmove', (e) => { handlePointer(e); e.preventDefault(); }, {passive: false});
window.addEventListener('resize', () => { init(); });

init();
draw();
