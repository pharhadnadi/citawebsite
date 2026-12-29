const canvas = document.getElementById('flowCanvas');
const ctx = canvas.getContext('2d');
let particles = [];
const mouse = { x: -1000, y: -1000 };

window.addEventListener('mousemove', e => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
});

class Agent {
    constructor() {
        this.reset();
    }

    reset() {
        this.x = Math.random() * canvas.width;
        this.y = Math.random() * canvas.height;
        this.oldX = this.x;
        this.oldY = this.y;
        this.v = Math.random() * 2 + 1;
        this.a = Math.random() * Math.PI * 2;
        this.color = `hsla(${200 + Math.random() * 40}, 70%, 50%, 0.2)`;
    }

    update() {
        this.oldX = this.x;
        this.oldY = this.y;

        // Steering logic
        let dx = mouse.x - this.x;
        let dy = mouse.y - this.y;
        let dist = Math.sqrt(dx*dx + dy*dy);
        
        if (dist < 200) {
            let angle = Math.atan2(dy, dx);
            this.a += (angle - this.a) * 0.1; // Follow mouse
        }

        this.x += Math.cos(this.a) * this.v;
        this.y += Math.sin(this.a) * this.v;

        if (this.x < 0 || this.x > canvas.width || this.y < 0 || this.y > canvas.height) {
            this.reset();
        }
    }

    draw() {
        ctx.beginPath();
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 2;
        ctx.moveTo(this.oldX, this.oldY);
        ctx.lineTo(this.x, this.y);
        ctx.stroke();
    }
}

function init() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    particles = Array.from({ length: 80 }, () => new Agent());
}

function animate() {
    // This creates the "ink flow" effect by not fully clearing the canvas
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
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
