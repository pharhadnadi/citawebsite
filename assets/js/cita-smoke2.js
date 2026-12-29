(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let particles = [];
    let smokeClouds = [];
    let subtitleLetters = [];
    let mouse = { x: -1000, y: -1000, active: false };
    
    // Scale speed to screen width (Desktop: ~3px/frame, Mobile: ~1px/frame)
    let screenScale = window.innerWidth / 1920;
    let windBase = 2.0 * screenScale;

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        screenScale = canvas.width / 1920;
        windBase = 2.0 * screenScale;
        init();
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        mouse.active = true;
    });

    class SmokeCloud {
        constructor(isInitial) {
            this.reset(isInitial);
        }
        reset(isInitial) {
            this.x = isInitial ? Math.random() * canvas.width : -100;
            this.y = Math.random() * canvas.height;
            this.size = Math.random() * 40 + 20;
            this.opacity = 0;
            this.maxOpacity = Math.random() * 0.15 + 0.05;
            this.vx = (Math.random() * 1.5 + 1.5) * screenScale + windBase;
            this.growth = Math.random() * 0.2 + 0.1;
            this.wobble = Math.random() * 0.005;
            this.wobbleOffset = Math.random() * 100;
        }
        update(citaDots) {
            this.x += this.vx;
            // Turbulent drift
            this.y += Math.sin(this.x * this.wobble + this.wobbleOffset) * 0.5;
            this.size += this.growth;

            // Fade in/out logic
            if (this.x < canvas.width * 0.2) this.opacity += 0.005;
            if (this.x > canvas.width * 0.7) this.opacity -= 0.005;

            // Fluid Avoidance: Curve around CITA
            citaDots.forEach(d => {
                let dx = d.x - this.x;
                let dy = d.y - this.y;
                let dist = Math.sqrt(dx*dx + dy*dy);
                if (dist < 100 * screenScale) {
                    this.y += (this.y < d.y ? -1 : 1) * screenScale;
                }
            });

            if (this.x > canvas.width + 100 || this.opacity <= 0 && this.x > canvas.width * 0.7) {
                this.reset(false);
            }
        }
        draw() {
            if (this.opacity <= 0) return;
            // Radial gradient for "Fuzzy" smoke look
            let grad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, this.size);
            grad.addColorStop(0, `rgba(180, 200, 255, ${this.opacity})`);
            grad.addColorStop(1, `rgba(180, 200, 255, 0)`);
            
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    class CitaDot {
        constructor(x, y) {
            this.homeX = x; this.homeY = y;
            this.x = x; this.y = y;
            this.vx = 0; this.vy = 0;
            this.size = Math.random() * 2 + 1.5;
            this.hue = Math.random() * 360;
        }
        update() {
            let dx = this.homeX - this.x;
            let dy = this.homeY - this.y;
            this.vx += dx * 0.06;
            this.vy += dy * 0.06;

            if (mouse.active) {
                let mDx = mouse.x - this.x;
                let mDy = mouse.y - this.y;
                let dist = Math.sqrt(mDx*mDx + mDy*mDy);
                if (dist < 250 * screenScale) {
                    let force = (250 * screenScale - dist) / (250 * screenScale);
                    let angle = Math.atan2(mDy, mDx) + 1.6;
                    this.vx += Math.cos(angle) * force * 15;
                    this.vy += Math.sin(angle) * force * 15;
                }
            }
            this.vx *= 0.85; this.vy *= 0.85;
            this.x += this.vx; this.y += this.vy;
        }
        draw() {
            ctx.fillStyle = `hsla(${this.hue}, 80%, 65%, 0.95)`;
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
            let dx = (mouse.x - this.x);
            let dy = (mouse.y - this.y);
            let dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < 120 * screenScale) {
                this.vx -= (dx/dist) * 4;
                this.vy -= (dy/dist) * 4;
            }
            this.vx += (this.baseX - this.x) * 0.1;
            this.vy += (this.baseY - this.y) * 0.1;
            this.vx *= 0.82; this.vy *= 0.82;
            this.x += this.vx; this.y += this.vy;
        }
        draw() {
            ctx.fillStyle = '#1e293b';
            ctx.font = `bold ${Math.max(12, 22 * screenScale)}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(this.char, this.x, this.y);
        }
    }

    function init() {
        particles = []; smokeClouds = []; subtitleLetters = [];
        const isMobile = canvas.width < 768;

        const tCanvas = document.createElement('canvas');
        const tCtx = tCanvas.getContext('2d');
        tCanvas.width = canvas.width; tCanvas.height = canvas.height;
        
        const citaSize = isMobile ? 120 : 320;
        tCtx.font = `900 ${citaSize}px sans-serif`;
        tCtx.textAlign = 'center'; tCtx.textBaseline = 'middle';
        tCtx.fillText('CITA', canvas.width/2, canvas.height/2 - 40);

        const data = tCtx.getImageData(0,0, canvas.width, canvas.height).data;
        const step = isMobile ? 7 : 9;
        for (let y=0; y<canvas.height; y+=step) {
            for (let x=0; x<canvas.width; x+=step) {
                if (data[(y*canvas.width+x)*4+3] > 128) particles.push(new CitaDot(x, y));
            }
        }

        for (let i=0; i<(isMobile ? 30 : 60); i++) smokeClouds.push(new SmokeCloud(true));

        const sub = "Centre for Innovation and Technology Adoption";
        let subX = (canvas.width - tCtx.measureText(sub).width) / 2;
        tCtx.font = `bold 22px sans-serif`;
        for (let char of sub) {
            let w = tCtx.measureText(char).width;
            subtitleLetters.push(new Subtitle(char, subX + w/2, canvas.height/2 + citaSize/2 + 20));
            subX += w;
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        smokeClouds.forEach(s => { s.update(particles); s.draw(); });
        particles.forEach(p => { p.update(); p.draw(); });
        subtitleLetters.forEach(l => { l.update(); l.draw(); });

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
