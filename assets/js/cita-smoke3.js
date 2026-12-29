(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let citaParticles = [];
    let smokeMolecules = [];
    let subtitleLetters = [];
    let mouse = { x: -1000, y: -1000, active: false };
    
    let screenScale = window.innerWidth / 1920;
    // Speed is relative to screen width to keep it graceful
    let windSpeed = 3.0 * screenScale;

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        screenScale = canvas.width / 1920;
        windSpeed = 3.0 * screenScale;
        init();
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        mouse.active = true;
    });

    class SmokeMolecule {
        constructor(isInitial) {
            this.reset(isInitial);
        }
        reset(isInitial) {
            this.x = isInitial ? Math.random() * canvas.width : -10;
            this.y = Math.random() * canvas.height;
            // Extremely small size for "Molecular" look
            this.size = Math.random() * 1.2 + 0.2;
            this.vx = (Math.random() * 2 + windSpeed);
            this.vy = (Math.random() - 0.5) * 1.5;
            this.opacity = Math.random() * 0.4 + 0.1;
            this.drift = Math.random() * 0.05;
        }
        update(obstacles) {
            this.x += this.vx;
            // Turbulent drift
            this.y += Math.sin(this.x * 0.01 + this.drift) * 0.8;

            // Physical Avoidance (The "Bending" effect)
            obstacles.forEach(obs => {
                let dx = obs.x - this.x;
                let dy = obs.y - this.y;
                let distSq = dx*dx + dy*dy;
                // Only react if very close to a CITA particle
                if (distSq < 2500 * screenScale) {
                    let dist = Math.sqrt(distSq);
                    let push = (1 - dist / (50 * screenScale));
                    this.y += (this.y < obs.y ? -2 : 2) * push;
                    this.vx *= 0.99; // Drag
                }
            });

            if (this.x > canvas.width) this.reset(false);
        }
        draw() {
            ctx.fillStyle = `rgba(180, 200, 240, ${this.opacity})`;
            ctx.fillRect(this.x, this.y, this.size, this.size); // Rects are faster for high counts
        }
    }

    class CitaDot {
        constructor(x, y) {
            this.homeX = x; this.homeY = y;
            this.x = x; this.y = y;
            this.vx = 0; this.vy = 0;
            this.size = Math.random() * 2.5 + 1.5;
            this.hue = Math.random() * 360;
        }
        update() {
            let dx = this.homeX - this.x;
            let dy = this.homeY - this.y;
            this.vx += dx * 0.08;
            this.vy += dy * 0.08;

            if (mouse.active) {
                let mDx = mouse.x - this.x;
                let mDy = mouse.y - this.y;
                let mDist = Math.sqrt(mDx*mDx + mDy*mDy);
                if (mDist < 300 * screenScale) {
                    let force = (300 * screenScale - mDist) / (300 * screenScale);
                    let angle = Math.atan2(mDy, mDx) + 1.6; // Tornado Vortex
                    this.vx += Math.cos(angle) * force * 20;
                    this.vy += Math.sin(angle) * force * 20;
                }
            }
            this.vx *= 0.82; this.vy *= 0.82;
            this.x += this.vx; this.y += this.vy;
        }
        draw() {
            ctx.fillStyle = `hsla(${this.hue}, 80%, 60%, 1)`;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    class Subtitle {
        constructor(char, x, y) {
            this.char = char; this.baseX = x; this.baseY = y;
            this.x = x; this.y = y;
            this.vx = 0; this.vy = 0;
        }
        update() {
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < 150 * screenScale) {
                this.vx -= (dx/dist) * 6;
                this.vy -= (dy/dist) * 6;
            }
            this.vx += (this.baseX - this.x) * 0.15;
            this.vy += (this.baseY - this.y) * 0.15;
            this.vx *= 0.8; this.vy *= 0.8;
            this.x += this.vx; this.y += this.vy;
        }
        draw() {
            ctx.fillStyle = '#1e293b';
            ctx.font = `bold ${Math.max(12, 24 * screenScale)}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(this.char, this.x, this.y);
        }
    }

    function init() {
        citaParticles = []; smokeMolecules = []; subtitleLetters = [];
        const isMobile = canvas.width < 768;

        const tCanvas = document.createElement('canvas');
        const tCtx = tCanvas.getContext('2d');
        tCanvas.width = canvas.width; tCanvas.height = canvas.height;
        
        const citaSize = isMobile ? 140 : 380;
        tCtx.font = `900 ${citaSize}px sans-serif`;
        tCtx.textAlign = 'center'; tCtx.textBaseline = 'middle';
        tCtx.fillText('CITA', canvas.width/2, canvas.height/2 - 60);

        const data = tCtx.getImageData(0,0, canvas.width, canvas.height).data;
        const step = isMobile ? 8 : 10;
        for (let y=0; y<canvas.height; y+=step) {
            for (let x=0; x<canvas.width; x+=step) {
                if (data[(y*canvas.width+x)*4+3] > 128) citaParticles.push(new CitaDot(x, y));
            }
        }

        // Create the "Molecular" Swarm (1000+ molecules)
        const density = isMobile ? 400 : 1200;
        for (let i=0; i < density; i++) smokeMolecules.push(new SmokeMolecule(true));

        const sub = "Centre for Innovation and Technology Adoption";
        tCtx.font = `bold 24px sans-serif`;
        let subX = (canvas.width - tCtx.measureText(sub).width) / 2;
        for (let char of sub) {
            let w = tCtx.measureText(char).width;
            subtitleLetters.push(new Subtitle(char, subX + w/2, canvas.height/2 + citaSize/2 + 20));
            subX += w;
        }
    }

    function animate() {
        // Clearing with a very slight fade for "motion trails"
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'; 
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        smokeMolecules.forEach(m => { 
            m.update(citaParticles); 
            m.draw(); 
        });

        citaParticles.forEach(p => { 
            p.update(); 
            p.draw(); 
        });

        subtitleLetters.forEach(l => { 
            l.update(); 
            l.draw(); 
        });

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
