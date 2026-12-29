const canvas = document.getElementById('dotCanvas');
const ctx = canvas.getContext('2d');
let particles = [];
let interaction = { x: -1000, y: -1000, radius: 100 };

const isMobile = window.innerWidth < 768;

// Setup interaction events
const handleMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    interaction.x = clientX - rect.left;
    interaction.y = clientY - rect.top;
};
window.addEventListener('mousemove', handleMove);
window.addEventListener('touchmove', handleMove, { passive: false });

class Particle {
    constructor(x, y) {
        this.x = Math.random() * canvas.width; // Start from random
        this.y = Math.random() * canvas.height;
        this.baseX = x; // The target position (part of the word CITA)
        this.baseY = y;
        this.size = isMobile ? 1.2 : 2;
        this.vx = 0;
        this.vy = 0;
        this.friction = 0.9;
        this.ease = 0.05;
        this.hue = Math.random() * 360;
    }

    update() {
        let dx = interaction.x - this.x;
        let dy = interaction.y - this.y;
        let distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < interaction.radius) {
            let force = (interaction.radius - distance) / interaction.radius;
            this.vx -= (dx / distance) * force * 10;
            this.vy -= (dy / distance) * force * 10;
            // Shift color on interaction
            this.hue += 2;
        }

        this.vx += (this.baseX - this.x) * this.ease;
        this.vy += (this.baseY - this.y) * this.ease;
        this.vx *= this.friction;
        this.vy *= this.friction;
        this.x += this.vx;
        this.y += this.vy;
    }

    draw() {
        ctx.fillStyle = `hsl(${this.hue}, 70%, 70%)`;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
    }
}

function init() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    particles = [];

    // 1. Draw the word "CITA" invisibly to scan its pixels
    ctx.fillStyle = 'white';
    ctx.font = `bold ${isMobile ? 80 : 180}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('CITA', canvas.width / 2, canvas.height / 2);

    // 2. Scan the canvas for colored pixels
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 3. Create particles only where the text was drawn
    const step = isMobile ? 6 : 8; // Adjust density
    for (let y = 0; y < canvas.height; y += step) {
        for (let x = 0; x < canvas.width; x += step) {
            const index = (y * canvas.width + x) * 4;
            if (data[index + 3] > 128) { // If pixel is opaque
                particles.push(new Particle(x, y));
            }
        }
    }
}

function animate() {
    // Subtle trail effect
    ctx.fillStyle = 'rgba(10, 10, 20, 0.2)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    particles.forEach(p => {
        p.update();
        p.draw();
    });
    requestAnimationFrame(animate);
}

window.addEventListener('resize', init);
init();
animate();
