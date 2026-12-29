(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let letters = [];
    let particles = [];
    let mouse = { x: -1000, y: -1000, active: false };
    
    // Configuration
    const windSpeed = 0.5;
    const particleCount = 350; // Increased for richer triangulation
    const triangulateDist = 80; // Distance for geometric lines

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
            this.vx = Math.random() * windSpeed + 0.3;
            this.vy = (Math.random() - 0.5) * 0.4;
            this.size = Math.random() * 1.5 + 0.5;
            this.hue = [190, 210, 250][Math.floor(Math.random() * 3)];
            this.opacity = Math.random() * 0.5 + 0.1;
        }

        update() {
            this.x += this.vx;
            this.y += this.vy;

            if (mouse.active) {
                let dx = mouse.x - this.x;
                let dy = mouse.y - this.y;
                let dist = Math.sqrt(dx * dx + dy * dy);
                
                if (dist < 300) {
                    let force = (300 - dist) / 300;
                    let angle = Math.atan2(dy, dx);
                    // Tornado spiral
                    this.x += Math.cos(angle + 1.6) * force * 7; 
                    this.y += Math.sin(angle + 1.6) * force * 7;
                    this.x += (dx / dist) * force * 1.5;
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
        constructor(char, x, y, size, weight, color, isCita) {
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
            this.isCita = isCita;
            this.angle = 0;
        }

        update() {
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 250) {
                let force = (250 - dist) / 250;
                let rotateAngle = Math.atan2(dy, dx) + 1.5;
                this.vx += Math.cos(rotateAngle) * force * 3;
                this.vy += Math.sin(rotateAngle) * force * 3;
                this.angle = force * (dx > 0 ? -0.15 : 0.15);
            }

            this.vx += (this.baseX - this.x) * 0.05;
            this.vy += (this.baseY - this.y) * 0.05;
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

    function drawTriangulation() {
        ctx.lineWidth = 0.5;
        particles.forEach(p => {
            letters.forEach(l => {
                // Only triangulate for the word "CITA"
                if (l.isCita) {
                    let dx = p.x - l.x;
                    let dy = p.y - l.y;
                    let dist = Math.sqrt(dx * dx + dy * dy);

                    if (dist < triangulateDist) {
                        let opacity = (1 - dist / triangulateDist) * 0.25;
                        ctx.strokeStyle = `hsla(${p.hue}, 70%, 50%, ${opacity})`;
                        ctx.beginPath();
                        ctx.moveTo(p.x, p.y);
                        ctx.lineTo(l.x, l.y - (l.size/3)); // Connect toward top of letter
                        ctx.stroke();
                    }
                }
            });
        });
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
            letters.push(new Letter(char, curX + w/2, canvas.height/2, mainSize, 900, '#1e293b', true));
            curX += w;
        }

        const sub = "Centre for Innovation and Technology Adoption";
        const subSize = isMobile ? 12 : 20;
        ctx.font = `400 ${subSize}px sans-serif`;
        let sx = (canvas.width - ctx.measureText(sub).width) / 2;
        for (let char of sub) {
            let w = ctx.measureText(char).width;
            letters.push(new Letter(char, sx + w/2, canvas.height/2 + (mainSize/2) + 30, subSize, 400, '#475569', false));
            sx += w;
        }

        for (let i = 0; i < (isMobile ? 100 : particleCount); i++) {
            particles.push(new Particle(true));
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Update all
        particles.forEach(p => p.update());
        letters.forEach(l => l.update());

        // Draw geometric web (Triangulation) FIRST so it is behind text
        drawTriangulation();

        // Draw particles and letters
        particles.forEach(p => p.draw());
        letters.forEach(l => l.draw());

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
