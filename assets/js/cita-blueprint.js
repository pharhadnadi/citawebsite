const canvas = document.getElementById('dotCanvas');
const ctx = canvas.getContext('2d');
let particles = [];
let interaction = { x: -1000, y: -1000, radius: 100 };

const isMobile = window.innerWidth < 768;

const handleMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
    const y = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
    interaction.x = x;
    interaction.y = y;
};

window.addEventListener('mousemove', handleMove);
window.addEventListener('touchstart', handleMove);
window.addEventListener('touchmove', handleMove);

class Node {
    constructor(x, y, color) {
        this.x = x + (Math.random() - 0.5) * 20;
        this.y = y + (Math.random() - 0.5) * 20;
        this.baseX = x;
        this.baseY = y;
        this.vx = 0;
        this.vy = 0;
        this.ease = 0.08;
        this.friction = 0.8;
        this.color = color;
    }

    update() {
        let dx = interaction.x - this.x;
        let dy = interaction.y - this.y;
        let distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < interaction.radius) {
            let force = (interaction.radius - distance) / interaction.radius;
            // Push away logic
            this.vx -= (dx / distance) * force * 12;
            this.vy -= (dy / distance) * force * 12;
        }

        // Return to home position
        this.vx += (this.baseX - this.x) * this.ease;
        this.vy += (this.baseY - this.y) * this.ease;
        this.vx *= this.friction;
        this.vy *= this.friction;
        this.x += this.vx;
        this.y += this.vy;
    }

    draw() {
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, 1.2, 0, Math.PI * 2);
        ctx.fill();
    }
}

function init() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    particles = [];

    // 1. Setup the Typography
    const mainFont = `bold ${isMobile ? 80 : 160}px sans-serif`;
    const subFont = `400 ${isMobile ? 12 : 20}px sans-serif`;
    
    // Create a temporary off-screen canvas to capture stroke data
    const tempCanvas = document.createElement('canvas');
    const tempCtx = tempCanvas.getContext('2d');
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;

    tempCtx.textAlign = 'center';
    tempCtx.textBaseline = 'middle';
    
    // Draw Main Title as STROKE only for crispness
    tempCtx.font = mainFont;
    tempCtx.strokeStyle = 'black';
    tempCtx.lineWidth = 1;
    tempCtx.strokeText('CITA', tempCanvas.width / 2, tempCanvas.height / 2 - 20);

    // Draw Subtitle as Fill
    tempCtx.font = subFont;
    tempCtx.fillStyle = 'black';
    tempCtx.fillText('Centre for Innovation and Technology Adoption', tempCanvas.width / 2, tempCanvas.height / 2 + (isMobile ? 40 : 80));

    // 2. Scan Pixels
    const data = tempCtx.getImageData(0, 0, tempCanvas.width, tempCanvas.height).data;
    
    // 3. Create Particles from path data
    const step = isMobile ? 3 : 5; // Tighter step for better readability
    for (let y = 0; y < tempCanvas.height; y += step) {
        for (let x = 0; x < tempCanvas.width; x += step) {
            const index = (y * tempCanvas.width + x) * 4;
            if (data[index + 3] > 100) {
                // Color mapping: Main text is Slate, Subtitle is Gray
                const color = y < tempCanvas.height / 2 + 20 ? '#2c3e50' : '#95a5a6';
                particles.push(new Node(x, y, color));
            }
        }
    }
}

function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // OPTIONAL: Draw a very faint "Ghost" text for 100% readability
    ctx.globalAlpha = 0.03;
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${isMobile ? 80 : 160}px sans-serif`;
    ctx.fillText('CITA', canvas.width / 2, canvas.height / 2 - 20);
    ctx.globalAlpha = 1.0;

    particles.forEach(p => {
        p.update();
        p.draw();
    });
    requestAnimationFrame(animate);
}

window.addEventListener('resize', init);
init();
animate();
