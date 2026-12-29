const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
let width, height, dots = [];
let mouse = { x: -1000, y: -1000 };
let time = 0;

// Screen Scaling Logic
const BASE_WIDTH = 1920;
let scaleRatio = Math.min(window.innerWidth / BASE_WIDTH, 1.5); // Cap at 1.5 for ultra-wide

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

    if (!isSubtitle) {
        let fontSize = (window.innerWidth / 4.5); 
        tCtx.font = `900 ${fontSize}px ${mainFont.split(' ')[1]}`;
        tCtx.textAlign = "center";
        tCtx.textBaseline = "middle";
        tCtx.fillText(CONFIG.text, centerX, centerY - (40 * scaleRatio));
    } else {
        let subSize = Math.max(14, window.innerWidth / 55); 
        tCtx.font = `700 ${subSize}px sans-serif`;
        tCtx.textAlign = "center";
        tCtx.textBaseline = "middle";
        tCtx.fillText(CONFIG.subtitle, centerX, centerY + (window.innerWidth / 10));
    }

    const data = tCtx.getImageData(0, 0, tCtx.canvas.width, tCtx.canvas.height).data;
    const points = [];
    
    /* DENSITY LOGIC: 
       On smaller screens (ratio < 1), we decrease 'step' to increase particle count.
       On larger screens, we increase 'step' to prevent performance lag.
    */
    let step;
    if (isSubtitle) {
        step = Math.max(2, Math.floor(4 * scaleRatio));
    } else {
        step = Math.max(5, Math.floor(10 * scaleRatio));
    }

    for (let y = 0; y < tCtx.canvas.height; y += step) {
        for (let x = 0; x < tCtx.canvas.width; x += step) {
            if (data[(y * tCtx.canvas.width + x) * 4 + 3] > 100) {
                points.push({x, y});
            }
        }
    }
    return points;
}

function init() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    
    // Recalculate scale on init
    scaleRatio = window.innerWidth / BASE_WIDTH;
    
    const mainPts = getPoints(CONFIG.fonts[0], false);
    const subPts = getPoints(CONFIG.fonts[0], true);
    
    const minX = Math.min(...mainPts.map(p => p.x));
    const maxX = Math.max(...mainPts.map(p => p.x));
    const textWidth = maxX - minX;

    dots = mainPts.map(pt => {
        const relX = (pt.x - minX) / textWidth;
        let cIdx = relX < 0.3 ? 0 : relX < 0.48 ? 1 : relX < 0.72 ? 2 : 3;
        
        // SIZE LOGIC: Scale radius with screen, but keep between 0.8 and 3
        let baseR = (Math.random() * 2 + 1) * scaleRatio;
        let clampedR = Math.max(0.8, Math.min(3, baseR));

        return {
            ox: pt.x, oy: pt.y, x: pt.x, y: pt.y, z: Math.random() * 40 - 20,
            vx: 0, vy: 0, vz: 0, r: clampedR,
            phase: Math.random() * Math.PI * 2, baseColor: CONFIG.colors[cIdx],
            mass: 1.0 + Math.random() * 0.5, isSubtitle: false
        };
    });

    subPts.forEach(pt => {
        // Subtitle dots: Scale size but clamp between 0.5 and 1.2
        let subR = 0.8 * scaleRatio;
        let clampedSubR = Math.max(0.5, Math.min(1.2, subR));

        dots.push({
            ox: pt.x, oy: pt.y, x: pt.x, y: pt.y, z: 0,
            vx: 0, vy: 0, vz: 0, r: clampedSubR,
            phase: Math.random() * Math.PI * 2, baseColor: [30, 30, 30],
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
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(0, 0, width, height);
    time += 0.005;

    dots.sort((a, b) => a.z - b.z);

    dots.forEach(p => {
        const dx = mouse.x - p.x;
        const dy = mouse.y - p.y;
        const dist = Math.sqrt(dx*dx + dy*dy);

        if (p.isSubtitle) {
            const rippleRadius = 120 * scaleRatio; // Scale interaction area
            const highlight = Math.max(0, (rippleRadius - dist) / rippleRadius);
            const shimmer = 0.4 + Math.sin(time * 8 + p.phase) * 0.2;
            
            p.x = p.ox;
            p.y = p.oy;
            
            const size = p.r + (highlight * 0.8);
            ctx.fillStyle = `rgba(30, 30, 30, ${Math.min(1, shimmer + highlight)})`;
            
            ctx.beginPath();
            ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
            ctx.fill();
        } else {
            const influence = Math.max(0, 1 - dist / (300 * scaleRatio));
            const orbitRadius = (15 + influence * 50) * scaleRatio;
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

            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.25 + depth * 0.75})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
            ctx.fill();
        }
    });

    requestAnimationFrame(draw);
}

window.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
window.addEventListener('resize', () => { 
    // Re-initialize instead of full reload for smoother experience
    init(); 
});
init();
draw();
