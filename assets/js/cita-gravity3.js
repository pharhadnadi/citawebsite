(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let letters = [];
    let dust = [];
    let mouse = { x: -1000, y: -1000 };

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

    // Particle Class (The "Gravity Sand")
    class Dust {
        constructor(x, y) {
            this.x = x;
            this.y = y;
            this.vx = (Math.random() - 0.5) * 2;
            this.vy = Math.random() * 2; // Initial downward gravity
            this.life = 1.0;
            this.decay = Math.random() * 0.02 + 0.01;
            this.hue = Math.random() < 0.5 ? 200 : 280; // Blue or Purple
        }
        update() {
            this.x += this.vx;
            this.y += this.vy;
            this.vy += 0.1; // Gravity force
            this.life -= this.decay;
        }
        draw() {
            ctx.fillStyle = `hsla(${this.hue}, 80%, 60%, ${this.life})`;
            ctx.beginPath();
            ctx.arc(this.x, this.y, 1.2, 0, Math.PI * 2);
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
        }

        update() {
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 150) {
                let force = (150 - dist) / 150;
                this.vx -= (dx / dist) * force * 10;
                this.vy -= (dy / dist) * force * 10;
                
                // When moving, emit dust particles
                if (Math.random() > 0.5) {
                    dust.push(new Dust(this.x, this.y));
                }
            }

            this.vx += (this.baseX - this.x) * 0.08;
            this.vy += (this.baseY - this.y) * 0.08;
            this.vx *= 0.85;
            this.vy *= 0.85;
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
        dust = [];
        const isMobile = window.innerWidth < 768;
        
        // CITA Text Setup
        const main = "CITA";
        const mainSize = isMobile ? 80 : 150;
        ctx.font = `900 ${mainSize}px sans-serif`;
        let curX = (canvas.width - ctx.measureText(main).width) / 2;

        for (let char of main) {
            let w = ctx.measureText(char).width;
            letters.push(new Letter(char, curX + w/2, canvas.height/2, mainSize, 900, '#1e293b'));
            curX += w;
        }

        // Subtitle Setup
        const sub = "Centre for Innovation and Technology Adoption";
        const subSize = isMobile ? 12 : 20;
        ctx.font = `400 ${subSize}px sans-serif`;
        let sx = (canvas.width - ctx.measureText(sub).width) / 2;

        for (let char of sub) {
            let w = ctx.measureText(char).width;
            letters.push(new Letter(char, sx + w/2, canvas.height/2 + (mainSize/2) + 25, subSize, 400, '#475569'));
            sx += w;
        }
    }

    function animate() {
        // Pure white background - no messy shadows
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Update and draw the "Gravity Sand"
        for (let i = dust.length - 1; i >= 0; i--) {
            dust[i].update();
            dust[i].draw();
            if (dust[i].life <= 0) dust.splice(i, 1);
        }

        // Update and draw Letters
        letters.forEach(l => {
            l.update();
            l.draw();
        });

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
