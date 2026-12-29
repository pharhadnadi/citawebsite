(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let letters = [];
    let particles = [];
    let mouse = { x: -1000, y: -1000 };
    const particleCount = 120; // Enough for a rich field, low enough for mobile

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        init();
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
    });

    class Particle {
        constructor(isInitial) {
            this.reset(isInitial);
        }

        reset(isInitial) {
            // Start from the left or random if initial load
            this.x = isInitial ? Math.random() * canvas.width : -10;
            this.y = Math.random() * canvas.height;
            this.size = Math.random() * 1.5 + 0.5;
            this.speed = Math.random() * 0.5 + 0.2; // The "Very Slow" wind speed
            this.hue = [190, 220, 280, 320][Math.floor(Math.random() * 4)]; // Cyan, Blue, Purple, Pink
            this.opacity = Math.random() * 0.5 + 0.2;
            this.wobble = Math.random() * 0.02; // Vertical drift
        }

        update(letters) {
            this.x += this.speed;
            this.y += Math.sin(this.x * this.wobble) * 0.5;

            // Interaction with Mouse
            let mDx = mouse.x - this.x;
            let mDy = mouse.y - this.y;
            let mDist = Math.sqrt(mDx * mDx + mDy * mDy);
            if (mDist < 150) {
                this.y += mDy * 0.01; // Gently pull toward/away from mouse
            }

            // Interaction with Letters (The "Wake" effect)
            letters.forEach(l => {
                let lDx = l.x - this.x;
                let lDy = l.y - this.y;
                let lDist = Math.sqrt(lDx * lDx + lDy * lDy);
                if (lDist < 60) {
                    this.y += (this.y < l.y ? -1 : 1) * 0.5; // Curve around the letters
                }
            });

            if (this.x > canvas.width) this.reset(false);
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
            this.x = x;
            this.y = y;
            this.baseX = x;
            this.baseY = y;
            this.size = size;
            this.weight = weight;
            this.color = color;
            this.vx = 0;
            this.vy = 0;
        }

        update() {
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 100) {
                let force = (100 - dist) / 100;
                this.vx -= (dx / dist) * force * 5;
                this.vy -= (dy / dist) * force * 5;
            }

            this.vx += (this.baseX - this.x) * 0.05;
            this.vy += (this.baseY - this.y) * 0.05;
            this.vx *= 0.9;
            this.vy *= 0.9;
            this.x += this.vx;
            this.y += this.vy;
        }

        draw() {
            ctx.fillStyle = this.color;
            ctx.font = `${this.weight} ${this.size}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(this.char, this.x, this.y);
        }
    }

    function init() {
        letters = [];
        particles = [];
        const isMobile = window.innerWidth < 768;

        // Typography Setup
        const main = "CITA";
        const mainSize = isMobile ? 80 : 150;
        ctx.font = `900 ${mainSize}px sans-serif`;
        let curX = (canvas.width - ctx.measureText(main).width) / 2;
        for (let char of main) {
            let w = ctx.measureText(char).width;
            letters.push(new Letter(char, curX + w/2, canvas.height/2, mainSize, 900, '#1e293b'));
            curX += w;
        }

        const sub = "Centre for Innovation and Technology Adoption";
        const subSize = isMobile ? 12 : 20;
        ctx.font = `400 ${subSize}px sans-serif`;
        let sx = (canvas.width - ctx.measureText(sub).width) / 2;
        for (let char of sub) {
            let w = ctx.measureText(char).width;
            letters.push(new Letter(char, sx + w/2, canvas.height/2 + (mainSize/2) + 25, subSize, 400, '#475569'));
            sx += w;
        }

        // Particle Setup
        for (let i = 0; i < (isMobile ? 50 : particleCount); i++) {
            particles.push(new Particle(true));
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Slow Wind Particles
        particles.forEach(p => {
            p.update(letters);
            p.draw();
        });

        // Kinetic Letters
        letters.forEach(l => {
            l.update();
            l.draw();
        });

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
