const canvas = document.getElementById('dotCanvas');
const ctx = canvas.getContext('2d');
let particles = [];
let interaction = { x: -1000, y: -1000, radius: 150 };

const isMobile = window.innerWidth < 768;

const handleMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
    const clientY = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
    interaction.x = clientX;
    interaction.y = clientY;
};

window.addEventListener('mousemove', handleMove);
window.addEventListener('touchmove', handleMove, { passive: false });

class Node {
    constructor(x, y, isMainTitle) {
        this.x = Math.random() * canvas.width;
        this.y = Math.random() * canvas.height;
        this.baseX = x;
        this.baseY = y;
        this.vx = 0;
        this.vy = 0;
        this.size = isMainTitle ? (isMobile ? 1.5 : 2) : 1;
        this.ease = 0.03;
        this.friction = 0.85;
        // Random drift offset for organic feel
        this.offset = Math.random() * 100;
    }

    update() {
        // 1. Organic Drift
        const time = Date.now() * 0.001;
        const driftX = Math.sin(time + this.offset) * 0.5;
        const driftY = Math.cos(time + this.offset) * 0.5;

        // 2. Interaction
        let dx = interaction.x - this.x;
        let dy = interaction.y - this.y;
        let distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < interaction.radius) {
            let force = (interaction.radius - distance) / interaction.radius;
            this.vx -= (dx / distance) * force * 5;
            this.vy -= (dy / distance) * force * 5;
        }

        // 3. Physics
        this.vx += (this.baseX - this.x) * this.ease + driftX;
        this.vy += (this.baseY - this.y) * this.ease + driftY;
        this.vx *= this.friction;
        this.vy *= this.friction;
        this.x += this.vx;
        this.y += this.vy;
    }

    draw() {
        ctx.fillStyle = '#2c3e50';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
    }
}

function init() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    particles = [];

    ctx.fillStyle = 'black';
    ctx.textAlign = 'center';
    
    // Main Title
    const mainFontSize = isMobile ? 80 : 160;
    ctx.font = `bold ${mainFontSize}px "Helvetica Neue", Arial, sans-serif`;
    ctx.fillText('CITA', canvas.width / 2, canvas.height / 2);

    // Subtitle
    const subFontSize = isMobile ? 14 : 20;
    ctx.font = `300 ${subFontSize}px "Helvetica Neue", Arial, sans-serif`;
    ctx.fillText('Centre for Innovation and Technology Adoption', canvas.width / 2, canvas.height / 2 + (mainFontSize/2) + 20);

    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const step = isMobile ? 7 : 9; 
    for (let y = 0; y < canvas.height; y += step) {
        for (let x = 0; x < canvas.width; x += step) {
            const index = (y * canvas.width + x) * 4;
            if (data[index + 3] > 128) {
                const isMainTitle = y < canvas.height / 2 + 30; // Rough split
                particles.push(new Node(x, y, isMainTitle));
            }
        }
    }
}

function drawConnections() {
    ctx.lineWidth = 0.4;
    for (let a = 0; a < particles.length; a++) {
        // Optimize: only check a few neighbors to keep mobile performance high
        for (let b = a + 1; b < a + (isMobile ? 10 : 25); b++) {
            if (!particles[b]) continue;
            let dx = particles[a].x - particles[b].x;
            let dy = particles[a].y - particles[b].y;
            let dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < (isMobile ? 35 : 45)) {
                // Connection glows when close to mouse
                let mouseDist = Math.sqrt(Math.pow(interaction.x - particles[a].x, 2) + Math.pow(interaction.y - particles[a].y, 2));
                let opacity = (1 - dist/45) * 0.3;
                
                ctx.strokeStyle = mouseDist < 100 ? `rgba(67, 97, 238, ${opacity * 2})` : `rgba(0, 0, 0, ${opacity})`;
                ctx.beginPath();
                ctx.moveTo(particles[a].x, particles[a].y);
                ctx.lineTo(particles[b].x, particles[b].y);
                ctx.stroke();
            }
        }
    }
}

function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawConnections();
    particles.forEach(p => {
        p.update();
        p.draw();
    });
    requestAnimationFrame(animate);
}

window.addEventListener('resize', init);
init();
animate();
