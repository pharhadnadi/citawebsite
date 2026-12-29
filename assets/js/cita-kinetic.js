const canvas = document.getElementById('dotCanvas');
const ctx = canvas.getContext('2d');

let letters = [];
const mouse = { x: -1000, y: -1000, radius: 150 };

const isMobile = window.innerWidth < 768;

window.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
});

window.addEventListener('touchmove', (e) => {
    mouse.x = e.touches[0].clientX;
    mouse.y = e.touches[0].clientY;
}, { passive: false });

class Letter {
    constructor(char, x, y, size, weight) {
        this.char = char;
        this.x = x;
        this.y = y;
        this.baseX = x;
        this.baseY = y;
        this.size = size;
        this.weight = weight; // 900 for CITA, 300 for subtitle
        this.vx = 0;
        this.vy = 0;
        this.friction = 0.9;
        this.ease = 0.05;
    }

    update() {
        let dx = mouse.x - this.x;
        let dy = mouse.y - this.y;
        let distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < mouse.radius) {
            let force = (mouse.radius - distance) / mouse.radius;
            // Letters gently drift away from mouse
            this.vx -= (dx / distance) * force * 5;
            this.vy -= (dy / distance) * force * 5;
        }

        // Spring back to home
        this.vx += (this.baseX - this.x) * this.ease;
        this.vy += (this.baseY - this.y) * this.ease;
        
        this.vx *= this.friction;
        this.vy *= this.friction;
        
        this.x += this.vx;
        this.y += this.vy;
    }

    draw() {
        ctx.fillStyle = '#1a1a2e';
        ctx.font = `${this.weight} ${this.size}px "Inter", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(this.char, this.x, this.y);
    }
}

function init() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    letters = [];

    const mainTitle = "CITA";
    const subTitle = "Centre for Innovation and Technology Adoption";
    
    // Setup Main Title
    const mainSize = isMobile ? 80 : 140;
    ctx.font = `900 ${mainSize}px "Inter", sans-serif`;
    let mainWidth = ctx.measureText(mainTitle).width;
    let startX = (canvas.width - mainWidth) / 2;

    for (let i = 0; i < mainTitle.length; i++) {
        let charWidth = ctx.measureText(mainTitle[i]).width;
        letters.push(new Letter(mainTitle[i], startX + charWidth/2, canvas.height/2, mainSize, 900));
        startX += charWidth;
    }

    // Setup Subtitle
    const subSize = isMobile ? 12 : 20;
    ctx.font = `300 ${subSize}px "Inter", sans-serif`;
    let subWidth = ctx.measureText(subTitle).width;
    let subStartX = (canvas.width - subWidth) / 2;

    for (let i = 0; i < subTitle.length; i++) {
        let charWidth = ctx.measureText(subTitle[i]).width;
        letters.push(new Letter(subTitle[i], subStartX + charWidth/2, canvas.height/2 + (mainSize/2) + 20, subSize, 300));
        subStartX += charWidth;
    }
}

function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    letters.forEach(l => {
        l.update();
        l.draw();
    });
    requestAnimationFrame(animate);
}

window.addEventListener('resize', init);
init();
animate();
