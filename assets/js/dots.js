const canvas = document.getElementById('dotCanvas');
const ctx = canvas.getContext('2d');

let particles = [];
let interaction = { x: -1000, y: -1000, radius: 120, active: false };

// Adaptive settings based on screen width
const isMobile = window.innerWidth < 768;
const spacing = isMobile ? 55 : 35; // Wider spacing on mobile = fewer dots = better FPS
const connectionDist = isMobile ? 70 : 60;

// Handle both Mouse and Touch
const handleMove = (e) => {
    interaction.active = true;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    interaction.x = clientX;
    interaction.y = clientY;
};

window.addEventListener('mousemove', handleMove);
window.addEventListener('touchstart', handleMove);
window.addEventListener('touchmove', handleMove);
window.addEventListener('touchend', () => interaction.active = false);

class Particle {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.baseX = x;
        this.baseY = y;
        this.vx = 0;
        this.vy = 0;
        this.friction = 0.85; // Slightly higher friction for stability
        this.ease = 0.03;
    }

    update() {
        let dx = interaction.x - this.x;
        let dy = interaction.y - this.y;
        let distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < interaction.radius) {
            let force = (interaction.radius - distance) / interaction.radius;
            // Push dots away from finger/mouse
            this.vx -= (dx / distance) * force * 4;
            this.vy -= (dy / distance) * force * 4;
        }

        this.vx += (this.baseX - this.x) * this.ease;
        this.vy += (this.baseY - this.y) * this.ease;
        this.vx *= this.friction;
        this.vy *= this.friction;
        this.x += this.vx;
        this.y += this.vy;
    }

    draw() {
        ctx.fillStyle = 'rgba(100, 150, 255, 0.6)';
        ctx.beginPath();
        ctx.arc(this.x, this.y, isMobile ? 1 : 1.5, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawLines() {
    ctx.lineWidth = 0.5;
    for (let a = 0; a < particles.length; a++) {
        for (let b = a + 1; b < particles.length; b++) {
            let dx = particles[a].x - particles[b].x;
            let dy = particles[a].y - particles[b].y;
            let dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < connectionDist) {
                // Lines fade based on distance
                ctx.strokeStyle = `rgba(100, 150, 255, ${1 - dist/connectionDist - 0.7})`;
                ctx.beginPath();
                ctx.moveTo(particles[a].x, particles[a].y);
                ctx.lineTo(particles[b].x, particles[b].y);
                ctx.stroke();
            }
        }
    }
}

function init() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    particles = [];
    for (let y = 0; y < canvas.height; y += spacing) {
        for (let x = 0; x < canvas.width; x += spacing) {
            particles.push(new Particle(x, y));
        }
    }
}

function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawLines();
    particles.forEach(p => {
        p.update();
        p.draw();
    });
    requestAnimationFrame(animate);
}

window.addEventListener('resize', () => {
    // Debounced resize for mobile orientation changes
    clearTimeout(window.resizeTimer);
    window.resizeTimer = setTimeout(init, 200);
});

init();
animate();
