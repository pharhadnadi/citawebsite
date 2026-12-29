(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let citaDots = [];
    let smokeRibbons = [];
    let subtitleLetters = [];
    let mouse = { x: -1000, y: -1000, active: false };
    
    // Scale everything based on screen width
    let scale = window.innerWidth / 1600;

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        scale = canvas.width / 1600;
        init();
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true;
    });

    class SmokeRibbon {
        constructor() {
            this.reset();
        }
        reset() {
            this.x = Math.random() * canvas.width * 0.3; // Start mostly from left
            this.y = Math.random() * canvas.height;
            this.segments = [];
            this.maxSegments = 30 + Math.random() * 20;
            this.life = 1.0;
            this.decay = 0.005 + Math.random() * 0.01;
            this.vY = (Math.random() - 0.5) * 1.5;
            this.vX = (2 + Math.random() * 3) * scale;
            this.hue = Math.random() > 0.8 ? 210 : 0; // Blue tint or Greyscale
        }
        update() {
            this.x += this.vX;
            this.y += this.vY + Math.sin(this.x * 0.01) * 2;
            this.life -= this.decay;

            // Add new segment
            this.segments.unshift({ x: this.x, y: this.y });
            if (this.segments.length > this.maxSegments) this.segments.pop();

            if (this.life <= 0) this.reset();
        }
        draw() {
            if (this.segments.length < 2) return;

            ctx.beginPath();
            ctx.moveTo(this.segments[0].x, this.segments[0].y);

            for (let i = 1; i < this.segments.length; i++) {
                // "Serrated" effect: Add small random jitter to the line
                let jitterX = (Math.random() - 0.5) * 2;
                let jitterY = (Math.random() - 0.5) * 2;
                
                // Curve the smoke
                let xc = (this.segments[i].x + this.segments[i - 1].x) / 2;
                let yc = (this.segments[i].y + this.segments[i - 1].y) / 2;
                ctx.quadraticCurveTo(this.segments[i-1].x + jitterX, this.segments[i-1].y + jitterY, xc, yc);
            }

            // "Pigment thinning": Width and Opacity decrease over length
            ctx.lineWidth = (20 * this.life) * scale;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            
            // Temperature of Color: Milky White to Cool Blue
            let alpha = this.life * 0.15;
            ctx.strokeStyle = `hsla(${this.hue}, 20%, 90%, ${alpha})`;
            
            // Bloom Effect: Shadow blur for "fuzzy" cotton wool feel
            ctx.shadowBlur = 10 * this.life;
            ctx.shadowColor = 'rgba(200, 200, 255, 0.2)';
            
            ctx.stroke();
            ctx.shadowBlur = 0; // Reset for performance
        }
    }

    class CitaDot {
        constructor(x, y) {
            this.homeX = x; this.homeY = y;
            this.x = x; this.y = y;
            this.vx = 0; this.vy = 0;
            this.size = (Math.random() * 2 + 1.5) * scale;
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
                let dist = Math.sqrt(mDx*mDx + mDy*mDy);
                if (dist < 300 * scale) {
                    let force = (300 * scale - dist) / (300 * scale);
                    let angle = Math.atan2(mDy, mDx) + 1.6;
                    this.vx += Math.cos(angle) * force * 25;
                    this.vy += Math.sin(angle) * force * 25;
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

    class SubtitleLetter {
        constructor(char, x, y, fontSize) {
            this.char = char; this.baseX = x; this.baseY = y;
            this.x = x; this.y = y;
            this.fontSize = fontSize;
            this.vx = 0; this.vy = 0;
        }
        update() {
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < 150 * scale) {
                this.vx -= (dx/dist) * 8;
                this.vy -= (dy/dist) * 8;
            }
            this.vx += (this.baseX - this.x) * 0.12;
            this.vy += (this.baseY - this.y) * 0.12;
            this.vx *= 0.8; this.vy *= 0.8;
            this.x += this.vx; this.y += this.vy;
        }
        draw() {
            ctx.fillStyle = '#1e293b';
            ctx.font = `bold ${this.fontSize}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(this.char, this.x, this.y);
        }
    }

    function init() {
        citaDots = []; smokeRibbons = []; subtitleLetters = [];
        
        const tCanvas = document.createElement('canvas');
        const tCtx = tCanvas.getContext('2d');
        tCanvas.width = canvas.width; tCanvas.height = canvas.height;
        
        // RELATIVE SIZING: CITA scales with screen
        const citaSize = Math.max(80, 400 * scale);
        tCtx.font = `900 ${citaSize}px sans-serif`;
        tCtx.textAlign = 'center'; tCtx.textBaseline = 'middle';
        tCtx.fillText('CITA', canvas.width/2, canvas.height/2 - 50 * scale);

        const data = tCtx.getImageData(0,0, canvas.width, canvas.height).data;
        const step = Math.max(6, Math.floor(10 * scale)); 
        for (let y=0; y<canvas.height; y+=step) {
            for (let x=0; x<canvas.width; x+=step) {
                if (data[(y*canvas.width+x)*4+3] > 128) citaDots.push(new CitaDot(x, y));
            }
        }

        // Generate Smoke Swarms
        for (let i=0; i<40; i++) smokeRibbons.push(new SmokeRibbon());

        // RELATIVE SIZING: Subtitle scales with screen
        const sub = "Centre for Innovation and Technology Adoption";
        const subFontSize = Math.max(10, 24 * scale);
        tCtx.font = `bold ${subFontSize}px sans-serif`;
        let subWidth = tCtx.measureText(sub).width;
        let startX = (canvas.width - subWidth) / 2;
        for (let char of sub) {
            let w = tCtx.measureText(char).width;
            subtitleLetters.push(new SubtitleLetter(char, startX + w/2, canvas.height/2 + citaSize/2 + 20 * scale, subFontSize));
            startX += w;
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        smokeRibbons.forEach(s => { s.update(); s.draw(); });
        citaDots.forEach(p => { p.update(); p.draw(); });
        subtitleLetters.forEach(l => { l.update(); l.draw(); });

        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
