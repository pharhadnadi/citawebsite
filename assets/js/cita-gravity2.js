(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let particles = [];
    let mouse = { x: -1000, y: -1000, active: false };

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        init();
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        mouse.active = true;
    });

    class Letter {
        constructor(char, x, y, size, weight, baseColor) {
            this.char = char;
            this.baseX = x;
            this.baseY = y;
            this.x = x;
            this.y = y;
            this.vx = 0;
            this.vy = 0;
            this.size = size;
            this.weight = weight;
            this.baseColor = baseColor;
            this.rotation = 0;
        }

        update() {
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            let radius = 250;

            if (dist < radius) {
                let force = (radius - dist) / radius;
                this.vx -= (dx / dist) * force * 12;
                this.vy -= (dy / dist) * force * 12;
                // Add a slight rotation based on movement
                this.rotation = (dx / dist) * force * 0.5;
            }

            // Return to home (Spring physics)
            this.vx += (this.baseX - this.x) * 0.07;
            this.vy += (this.baseY - this.y) * 0.07;

            this.vx *= 0.88;
            this.vy *= 0.88;
            this.x += this.vx;
            this.y += this.vy;
            this.rotation *= 0.9; 
        }

        draw() {
            ctx.save();
            ctx.translate(this.x, this.y);
            ctx.rotate(this.rotation);

            // 1. Chromatic Aberration (The Depth Effect)
            // Draw a faint "Red" shift
            ctx.globalAlpha = 0.4;
            ctx.fillStyle = '#ff3f34';
            ctx.fillText(this.char, this.vx * 0.5, this.vy * 0.5);

            // Draw a faint "Cyan" shift
            ctx.fillStyle = '#0fbcf9';
            ctx.fillText(this.char, this.vx * -0.5, this.vy * -0.5);

            // 2. Main Letter
            ctx.globalAlpha = 1.0;
            ctx.fillStyle = this.baseColor;
            ctx.font = `${this.weight} ${this.size}px "Inter", sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(this.char, 0, 0);
            
            ctx.restore();
        }
    }

    function drawMouseGlow() {
        if (!mouse.active) return;
        let gradient = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 300);
        gradient.addColorStop(0, 'rgba(67, 97, 238, 0.08)');
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    function init() {
        particles = [];
        const isMobile = window.innerWidth < 768;
        
        // Setup CITA
        const mainTitle = "CITA";
        const mainSize = isMobile ? 70 : 150;
        ctx.font = `900 ${mainSize}px sans-serif`;
        let currentX = (canvas.width - ctx.measureText(mainTitle).width) / 2;

        for (let char of mainTitle) {
            let charW = ctx.measureText(char).width;
            particles.push(new Letter(char, currentX + charW / 2, canvas.height/2, mainSize, 900, '#1e293b'));
            currentX += charW;
        }

        // Setup Full Name
        const subTitle = "Centre for Innovation and Technology Adoption";
        const subSize = isMobile ? 12 : 22;
        ctx.font = `400 ${subSize}px sans-serif`;
        let subX = (canvas.width - ctx.measureText(subTitle).width) / 2;

        for (let char of subTitle) {
            let charW = ctx.measureText(char).width;
            particles.push(new Letter(char, subX + charW / 2, canvas.height/2 + (mainSize/2) + 30, subSize, 400, '#475569'));
            subX += charW;
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        drawMouseGlow();

        particles.forEach(p => {
            p.update();
            p.draw();
        });

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
