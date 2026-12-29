(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let letters = [];
    let particles = [];
    let mouse = { x: -1000, y: -1000, active: false };
    
    // Configuration
    const windSpeed = 0.8;
    const tornadoStrength = 40;
    const particleCount = 150;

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

    class Particle {
        constructor(isInitial) {
            this.reset(isInitial);
        }

        reset(isInitial) {
            this.x = isInitial ? Math.random() * canvas.width : -20;
            this.y = Math.random() * canvas.height;
            this.vx = Math.random() * windSpeed + 0.5;
            this.vy = (Math.random() - 0.5) * 0.5;
            this.size = Math.random() * 2 + 1;
            this.hue = [195, 220, 270][Math.floor(Math.random() * 3)];
            this.opacity = Math.random() * 0.6 + 0.2;
        }

        update() {
            // 1. Apply Global Wind
            this.x += this.vx;
            this.y += this.vy;

            // 2. Tornado Physics
            if (mouse.active) {
                let dx = mouse.x - this.x;
                let dy = mouse.y - this.y;
                let dist = Math.sqrt(dx * dx + dy * dy);
                
                if (dist < 300) {
                    let force = (300 - dist) / 300;
                    let angle = Math.atan2(dy, dx);
                    
                    // The Tornado "Spiral": Pull inward + Perpendicular rotation
                    this.x += Math.cos(angle + 1.6) * force * 8; 
                    this.y += Math.sin(angle + 1.6) * force * 8;
                    this.x += (dx / dist) * force * 2; // Pull to center
                    this.y += (dy / dist) * force * 2;
                }
            }

            if (this.x > canvas.width + 20) this.reset(false);
        }

        draw() {
            ctx.fillStyle = `hsla(${this.hue}, 80%, 60%, ${this.opacity})`;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    class Letter {
        constructor(char, x, y, size, weight, color) {
            this.char = char;
            this.baseX = x;
            this.baseY = y;
            this.x = x;
            this.y = y;
            this.vx = 0;
            this.vy = 0;
            this.size = size;
            this.weight = weight;
            this.color = color;
            this.angle = 0;
        }

        update() {
            // 1. Wind Sway (Passive)
            this.x += Math.sin(Date.now() * 0.001 + this.baseX) * 0.2;
            
            // 2. Tornado Interaction
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 250) {
                let force = (250 - dist) / 250;
                let rotateAngle = Math.atan2(dy, dx) + 1.5;
                
                this.vx += Math.cos(rotateAngle) * force * 3;
                this.vy += Math.sin(rotateAngle) * force * 3;
                this.angle = force * (dx > 0 ? -0.2 : 0.2); // Tilt letter
            }

            // 3. Return to Origin (Elasticity)
            this.vx += (this.baseX - this.x) * 0.04;
            this.vy += (this.baseY - this.y) * 0.04;
            
            this.vx *= 0.9;
            this.vy *= 0.9;
            this.x += this.vx;
            this.y += this.vy;
            this.angle *= 0.9;
        }

        draw() {
            ctx.save();
            ctx.translate(this.x, this.y);
            ctx.rotate(this.angle);
            ctx.fillStyle = this.color;
            ctx.font = `${this.weight} ${this.size}px "Inter", sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(this.char, 0, 0);
            ctx.restore();
        }
    }

    function init() {
        letters = [];
        particles = [];
        const isMobile = window.innerWidth < 768;

        const main = "CITA";
        const mainSize = isMobile ? 80 : 160;
        ctx.font = `900 ${mainSize}px sans-serif`;
        let curX = (canvas.width - ctx.measureText(main).width) / 2;
        for (let char of main) {
            let w = ctx.measureText(char).width;
            letters.push(new Letter(char, curX + w/2, canvas.height/2, mainSize, 900, '#1e293b'));
            curX += w;
        }

        const sub = "Centre for Innovation and Technology Adoption";
        const subSize = isMobile ? 12 : 22;
        ctx.font = `400 ${subSize}px sans-serif`;
        let sx = (canvas.width - ctx.measureText(sub).width) / 2;
        for (let char of sub) {
            let w = ctx.measureText(char).width;
            letters.push(new Letter(char, sx + w/2, canvas.height/2 + (mainSize/2) + 30, subSize, 400, '#475569'));
            sx += w;
        }

        for (let i = 0; i < (isMobile ? 60 : particleCount); i++) {
            particles.push(new Particle(true));
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        particles.forEach(p => {
            p.update();
            p.draw();
        });

        letters.forEach(l => {
            l.update();
            l.draw();
        });

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
