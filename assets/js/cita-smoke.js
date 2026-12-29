(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let particles = [];
    let smokeTrails = [];
    let subtitleLetters = [];
    let mouse = { x: -1000, y: -1000, active: false };
    
    // Responsive Speed Control
    let screenScale = window.innerWidth / 1920;
    let windSpeed = 2.5 * screenScale + 0.5; 

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        screenScale = canvas.width / 1920;
        windSpeed = 2.5 * screenScale + 0.5;
        init();
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        mouse.active = true;
    });

    class Smoke {
        constructor(isInitial) {
            this.reset(isInitial);
        }
        reset(isInitial) {
            this.x = isInitial ? Math.random() * canvas.width : -50;
            this.y = Math.random() * canvas.height;
            this.w = Math.random() * 40 + 20; // Width of the smoke wisp
            this.h = Math.random() * 2 + 1;   // Height of the wisp
            this.opacity = Math.random() * 0.2 + 0.05;
            this.vx = (Math.random() * 2 + 2) * screenScale + windSpeed;
        }
        update(citaDots) {
            this.x += this.vx;
            
            // Flow around CITA dots (Wake effect)
            citaDots.forEach(d => {
                let dx = d.x - this.x;
                let dy = d.y - this.y;
                let dist = Math.sqrt(dx*dx + dy*dy);
                if (dist < 50) {
                    this.y += (this.y < d.y ? -0.8 : 0.8) * screenScale;
                }
            });

            if (this.x > canvas.width + 50) this.reset(false);
        }
        draw() {
            ctx.fillStyle = `rgba(100, 150, 255, ${this.opacity})`;
            ctx.beginPath();
            // Drawing smoke as elongated ellipses
            ctx.ellipse(this.x, this.y, this.w, this.h, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    class CitaDot {
        constructor(x, y) {
            this.homeX = x;
            this.homeY = y;
            this.x = x;
            this.y = y;
            this.vx = 0;
            this.vy = 0;
            this.size = Math.random() * 2 + 1.5;
            this.hue = Math.random() * 360; // Random colorful dots
        }
        update() {
            let dx = this.homeX - this.x;
            let dy = this.homeY - this.y;
            this.vx += dx * 0.05;
            this.vy += dy * 0.05;

            if (mouse.active) {
                let mDx = mouse.x - this.x;
                let mDy = mouse.y - this.y;
                let dist = Math.sqrt(mDx*mDx + mDy*mDy);
                if (dist < 200 * screenScale) {
                    let force = (200 * screenScale - dist) / (200 * screenScale);
                    let angle = Math.atan2(mDy, mDx) + 1.6; // Tornado spin
                    this.vx += Math.cos(angle) * force * 12;
                    this.vy += Math.sin(angle) * force * 12;
                }
            }
            this.vx *= 0.85; this.vy *= 0.85;
            this.x += this.vx; this.y += this.vy;
        }
        draw() {
            ctx.fillStyle = `hsla(${this.hue}, 75%, 60%, 0.9)`;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    class Subtitle {
        constructor(char, x, y) {
            this.char = char;
            this.baseX = x; this.baseY = y;
            this.x = x; this.y = y;
            this.vx = 0; this.vy = 0;
        }
        update() {
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < 100) {
                this.vx -= (dx/dist) * 5;
                this.vy -= (dy/dist) * 5;
            }
            this.vx += (this.baseX - this.x) * 0.1;
            this.vy += (this.baseY - this.y) * 0.1;
            this.vx *= 0.8; this.vy *= 0.8;
            this.x += this.vx; this.y += this.vy;
        }
        draw() {
            ctx.fillStyle = '#1e293b';
            ctx.font = `bold ${14 * screenScale + 10}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(this.char, this.x, this.y);
        }
    }

    function init() {
        particles = []; smokeTrails = []; subtitleLetters = [];
        const isMobile = canvas.width < 768;

        const tCanvas = document.createElement('canvas');
        const tCtx = tCanvas.getContext('2d');
        tCanvas.width = canvas.width; tCanvas.height = canvas.height;
        
        const citaSize = isMobile ? 100 : 280;
        tCtx.font = `900 ${citaSize}px sans-serif`;
        tCtx.textAlign = 'center'; tCtx.textBaseline = 'middle';
        tCtx.fillText('CITA', canvas.width/2, canvas.height/2 - 20);

        const data = tCtx.getImageData(0,0, canvas.width, canvas.height).data;
        const step = isMobile ? 6 : 8; // Dense dots
        for (let y=0; y<canvas.height; y+=step) {
            for (let x=0; x<canvas.width; x+=step) {
                if (data[(y*canvas.width+x)*4+3] > 128) particles.push(new CitaDot(x, y));
            }
        }

        for (let i=0; i<(isMobile ? 40 : 100); i++) smokeTrails.push(new Smoke(true));

        const sub = "Centre for Innovation and Technology Adoption";
        tCtx.font = `bold 22px sans-serif`;
        let subWidth = tCtx.measureText(sub).width;
        let startX = (canvas.width - subWidth)/2;
        for (let char of sub) {
            let w = tCtx.measureText(char).width;
            subtitleLetters.push(new Subtitle(char, startX + w/2, canvas.height/2 + citaSize/2 + 20));
            startX += w;
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        smokeTrails.forEach(s => { s.update(particles); s.draw(); });
        particles.forEach(p => { p.update(); p.draw(); });
        subtitleLetters.forEach(l => { l.update(); l.draw(); });

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
