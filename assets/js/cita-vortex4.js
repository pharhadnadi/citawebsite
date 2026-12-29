(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let particles = [];
    let subtitleLetters = [];
    let mouse = { x: -1000, y: -1000, active: false };
    
    // Configuration
    const windBaseSpeed = 4.5; // High speed wind
    const particleCount = 600; // Increased density
    const letterStep = 7;      // Higher density for the word CITA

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
            this.x = isLetterPart ? x : Math.random() * canvas.width;
            this.y = isLetterPart ? y : Math.random() * canvas.height;
            this.isLetterPart = isLetterPart;
            this.vx = isLetterPart ? 0 : Math.random() * 5 + 2;
            this.vy = 0;
            this.size = isLetterPart ? Math.random() * 2 + 1 : Math.random() * 1.5 + 0.5;
            
            // Random colors for CITA dots, branded blues for wind
            this.hue = isLetterPart ? Math.random() * 360 : [190, 200, 210][Math.floor(Math.random() * 3)];
            this.friction = isLetterPart ? 0.88 : 0.99;
            this.ease = 0.05;
        }

        update(letterParticles) {
            if (this.isLetterPart) {
                // Return to CITA shape (Anti-Gravity)
                let dx = this.homeX - this.x;
                let dy = this.homeY - this.y;
                this.vx += dx * this.ease;
                this.vy += dy * this.ease;

                // React to Mouse Tornado
                if (mouse.active) {
                    let mDx = mouse.x - this.x;
                    let mDy = mouse.y - this.y;
                    let mDist = Math.sqrt(mDx * mDx + mDy * mDy);
                    if (mDist < 200) {
                        let force = (200 - mDist) / 200;
                        let angle = Math.atan2(mDy, mDx) + 1.6;
                        this.vx += Math.cos(angle) * force * 15;
                        this.vy += Math.sin(angle) * force * 15;
                    }
                }
            } else {
                // High Speed Wind Physics
                this.vx = windBaseSpeed + Math.sin(this.y * 0.01) * 2;
                
                // Bending/Collision Logic: Particles curve around CITA
                letterParticles.forEach(lp => {
                    let pDx = lp.x - this.x;
                    let pDy = lp.y - this.y;
                    let pDistSq = pDx * pDx + pDy * pDy;
                    if (pDistSq < 1600) { // Collision radius
                        let pDist = Math.sqrt(pDistSq);
                        this.vy += (this.y < lp.y ? -1.5 : 1.5) * (1 - pDist/40);
                    }
                });

                if (this.x > canvas.width) {
                    this.x = -10;
                    this.y = Math.random() * canvas.height;
                }
            }

            this.vx *= this.friction;
            this.vy *= this.friction;
            this.x += this.vx;
            this.y += this.vy;
        }

        draw() {
            ctx.fillStyle = `hsla(${this.hue}, 80%, 60%, ${this.isLetterPart ? 0.9 : 0.4})`;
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
                this.vx -= (dx / dist) * force * 8;
                this.vy -= (dy / dist) * force * 8;
            }
            this.vx += (this.baseX - this.x) * 0.1;
            this.vy += (this.baseY - this.y) * 0.1;
            this.vx *= 0.8; this.vy *= 0.8;
            this.x += this.vx; this.y += this.vy;
        }
        draw() {
            ctx.fillStyle = '#1e293b';
            ctx.font = 'bold 22px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(this.char, this.x, this.y);
        }
    }

    function init() {
        particles = [];
        subtitleLetters = [];
        const isMobile = window.innerWidth < 768;

        const tempCanvas = document.createElement('canvas');
        const tCtx = tempCanvas.getContext('2d');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        
        // Render CITA MUCH LARGER
        const citaSize = isMobile ? 120 : 300;
        tCtx.textAlign = 'center';
        tCtx.textBaseline = 'middle';
        tCtx.font = `900 ${citaSize}px sans-serif`;
        tCtx.fillText('CITA', canvas.width / 2, canvas.height / 2 - 40);

        const imgData = tCtx.getImageData(0, 0, canvas.width, canvas.height).data;

        // Populate CITA Particles
        for (let y = 0; y < canvas.height; y += letterStep) {
            for (let x = 0; x < canvas.width; x += letterStep) {
                if (imgData[(y * canvas.width + x) * 4 + 3] > 128) {
                    particles.push(new Particle(x, y, true));
                }
            }
        }

        // Populate High-Speed Wind Particles
        for (let i = 0; i < particleCount; i++) {
            particles.push(new Particle(0, 0, false));
        }

        // Subtitle Setup
        const sub = "Centre for Innovation and Technology Adoption";
        tCtx.font = 'bold 22px sans-serif';
        let subWidth = tCtx.measureText(sub).width;
        let subX = (canvas.width - subWidth) / 2;
        for (let char of sub) {
            let w = tCtx.measureText(char).width;
            subtitleLetters.push(new SubtitleLetter(char, subX + w / 2, canvas.height / 2 + (citaSize/2) + 20));
            subX += w;
        }
    }

    function drawTriangulation(letterParts) {
        ctx.lineWidth = 0.6;
        for (let i = 0; i < letterParts.length; i += 4) { // Sample subset for performance
            for (let j = i + 1; j < i + 12; j++) {
                if (letterParts[j]) {
                    let dx = letterParts[i].x - letterParts[j].x;
                    let dy = letterParts[i].y - letterParts[j].y;
                    let distSq = dx * dx + dy * dy;
                    if (distSq < 1600) {
                        ctx.strokeStyle = `rgba(100, 100, 255, ${0.15})`;
                        ctx.beginPath();
                        ctx.moveTo(letterParts[i].x, letterParts[i].y);
                        ctx.lineTo(letterParts[j].x, letterParts[j].y);
                        ctx.stroke();
                    }
                }
            }
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const letterParts = particles.filter(p => p.isLetterPart);
        const windParts = particles.filter(p => !p.isLetterPart);

        drawTriangulation(letterParts);

        particles.forEach(p => p.update(letterParts));
        particles.forEach(p => p.draw());
        subtitleLetters.forEach(l => { l.update(); l.draw(); });

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
