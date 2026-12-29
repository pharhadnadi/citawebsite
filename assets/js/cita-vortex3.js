(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let particles = [];
    let subtitleLetters = [];
    let mouse = { x: -1000, y: -1000, active: false };
    
    const windSpeed = 0.4;
    const particleCount = 450; // High density for letter formation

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
        constructor(x, y, isLetterPart) {
            this.homeX = x;
            this.homeY = y;
            this.x = Math.random() * canvas.width;
            this.y = Math.random() * canvas.height;
            this.isLetterPart = isLetterPart;
            this.vx = (Math.random() - 0.5) * 2;
            this.vy = (Math.random() - 0.5) * 2;
            this.size = isLetterPart ? 1.5 : 1;
            this.hue = isLetterPart ? 210 : [190, 250, 280][Math.floor(Math.random() * 3)];
            this.ease = 0.06;
            this.friction = 0.85;
        }

        update() {
            // 1. Return to "CITA" shape if it's a letter particle
            if (this.isLetterPart) {
                this.vx += (this.homeX - this.x) * this.ease;
                this.vy += (this.homeY - this.y) * this.ease;
            } else {
                // Background Wind for non-letter particles
                this.vx += windSpeed * 0.1;
                if (this.x > canvas.width) this.x = -10;
            }

            // 2. Tornado Vortex Interaction
            if (mouse.active) {
                let dx = mouse.x - this.x;
                let dy = mouse.y - this.y;
                let dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 250) {
                    let force = (250 - dist) / 250;
                    let angle = Math.atan2(dy, dx) + 1.6;
                    this.vx += Math.cos(angle) * force * 5;
                    this.vy += Math.sin(angle) * force * 5;
                }
            }

            this.vx *= this.friction;
            this.vy *= this.friction;
            this.x += this.vx;
            this.y += this.vy;
        }

        draw() {
            ctx.fillStyle = `hsla(${this.hue}, 80%, 55%, ${this.isLetterPart ? 0.8 : 0.3})`;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    class SubtitleLetter {
        constructor(char, x, y) {
            this.char = char;
            this.baseX = x;
            this.baseY = y;
            this.x = x;
            this.y = y;
            this.vx = 0;
            this.vy = 0;
        }
        update() {
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 150) {
                let force = (150 - dist) / 150;
                this.vx -= (dx / dist) * force * 5;
                this.vy -= (dy / dist) * force * 5;
            }
            this.vx += (this.baseX - this.x) * 0.1;
            this.vy += (this.baseY - this.y) * 0.1;
            this.vx *= 0.8; this.vy *= 0.8;
            this.x += this.vx; this.y += this.vy;
        }
        draw() {
            ctx.fillStyle = '#475569';
            ctx.font = '400 20px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(this.char, this.x, this.y);
        }
    }

    function init() {
        particles = [];
        subtitleLetters = [];
        const isMobile = window.innerWidth < 768;

        // 1. Create Hidden Canvas to scan "CITA"
        const tempCanvas = document.createElement('canvas');
        const tCtx = tempCanvas.getContext('2d');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        tCtx.textAlign = 'center';
        tCtx.textBaseline = 'middle';
        tCtx.font = `bold ${isMobile ? 100 : 200}px sans-serif`;
        tCtx.fillText('CITA', canvas.width / 2, canvas.height / 2);

        const imgData = tCtx.getImageData(0, 0, canvas.width, canvas.height).data;

        // 2. Sample Particles for CITA
        const step = isMobile ? 6 : 10;
        for (let y = 0; y < canvas.height; y += step) {
            for (let x = 0; x < canvas.width; x += step) {
                if (imgData[(y * canvas.width + x) * 4 + 3] > 128) {
                    particles.push(new Particle(x, y, true));
                }
            }
        }

        // 3. Add Background Floating Particles
        for (let i = 0; i < 150; i++) {
            particles.push(new Particle(0, 0, false));
        }

        // 4. Setup Subtitle Font
        const sub = "Centre for Innovation and Technology Adoption";
        tCtx.font = '400 20px sans-serif';
        let subWidth = tCtx.measureText(sub).width;
        let subX = (canvas.width - subWidth) / 2;
        for (let char of sub) {
            let w = tCtx.measureText(char).width;
            subtitleLetters.push(new SubtitleLetter(char, subX + w / 2, canvas.height / 2 + 100));
            subX += w;
        }
    }

    function drawTriangulation() {
        ctx.lineWidth = 0.5;
        // Optimization: Only triangulate letter particles close to each other
        for (let i = 0; i < particles.length; i++) {
            if (!particles[i].isLetterPart) continue;
            for (let j = i + 1; j < i + 15; j++) {
                if (particles[j] && particles[j].isLetterPart) {
                    let dx = particles[i].x - particles[j].x;
                    let dy = particles[i].y - particles[j].y;
                    let dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist < 40) {
                        ctx.strokeStyle = `rgba(30, 144, 255, ${0.3 * (1 - dist / 40)})`;
                        ctx.beginPath();
                        ctx.moveTo(particles[i].x, particles[i].y);
                        ctx.lineTo(particles[j].x, particles[j].y);
                        ctx.stroke();
                    }
                }
            }
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        drawTriangulation();

        particles.forEach(p => { p.update(); p.draw(); });
        subtitleLetters.forEach(l => { l.update(); l.draw(); });

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
