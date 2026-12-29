(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let dots = [];
    let lasers = [];
    let mouse = { x: -1000, y: -1000, active: false };
    
    const lens = {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
        vx: 1.0,
        vy: 0.8,
        radius: 140
    };

    const SUBTITLE_TEXT = "Centre for Innovation and Technology Adoption";
    
    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        init();
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true;
    });

    const LASER_COLORS = [
        {r: 255, g: 30, b: 80}, {r: 30, g: 255, b: 150}, 
        {r: 30, g: 130, b: 255}, {r: 255, g: 255, b: 255}
    ];

    class LaserPulse {
        constructor() { this.reset(); }
        reset() {
            const side = Math.floor(Math.random() * 4);
            if(side === 0) { this.x1 = Math.random() * canvas.width; this.y1 = -50; }
            else if(side === 1) { this.x1 = Math.random() * canvas.width; this.y1 = canvas.height + 50; }
            else if(side === 2) { this.x1 = -50; this.y1 = Math.random() * canvas.height; }
            else { this.x1 = canvas.width + 50; this.y1 = Math.random() * canvas.height; }
            this.x2 = canvas.width - this.x1 + (Math.random() - 0.5) * 600;
            this.y2 = canvas.height - this.y1 + (Math.random() - 0.5) * 600;
            this.color = LASER_COLORS[Math.floor(Math.random() * LASER_COLORS.length)];
            this.interval = 40 + Math.random() * 40; 
            this.timer = 0;
        }
        fire() {
            dots.forEach(dot => {
                const d = this.distToSegment(dot.x, dot.y, this.x1, this.y1, this.x2, this.y2);
                if (d < 1.6) dot.ignite(this.color);
            });
        }
        distToSegment(px, py, x1, y1, x2, y2) {
            const l2 = (x2 - x1)**2 + (y2 - y1)**2;
            if (l2 === 0) return Math.sqrt((px - x1)**2 + (py - y1)**2);
            let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
            t = Math.max(0, Math.min(1, t));
            return Math.sqrt((px - (x1 + t * (x2 - x1)))**2 + (py - (y1 + t * (y2 - y1)))**2);
        }
        update() {
            this.timer++;
            if (this.timer >= this.interval) { this.fire(); this.reset(); }
        }
    }

    class CitaDot {
        constructor(x, y, isSubtitle) {
            this.homeX = x; this.homeY = y;
            this.x = x; this.y = y;
            this.isSubtitle = isSubtitle;
            this.baseSize = isSubtitle ? 0.7 : 1.7;
            this.size = this.baseSize;
            this.energy = 0;
            this.r = 0; this.g = 0; this.b = 0;
        }
        ignite(color) {
            this.r = color.r; this.g = color.g; this.b = color.b;
            this.energy = 1.0;
        }
        update() {
            let tx = this.homeX, ty = this.homeY, targetSize = this.baseSize;
            const ldx = lens.x - this.homeX, ldy = lens.y - this.homeY;
            const lDist = Math.sqrt(ldx * ldx + ldy * ldy);
            if (lDist < lens.radius) {
                const lPower = (lens.radius - lDist) / lens.radius;
                targetSize = this.baseSize + (lPower * (this.isSubtitle ? 1.4 : 4));
            }
            if (mouse.active && !this.isSubtitle) {
                const mdx = mouse.x - this.x, mdy = mouse.y - this.y;
                const mDist = Math.sqrt(mdx * mdx + mdy * mdy);
                if (mDist < 120) {
                    const mPower = (120 - mDist) / 120;
                    tx -= (mdx / mDist) * mPower * 45;
                    ty -= (mdy / mDist) * mPower * 45;
                }
            }
            const ease = this.isSubtitle ? 0.2 : 0.1;
            this.x += (tx - this.x) * ease;
            this.y += (ty - this.y) * ease;
            this.size += (targetSize - this.size) * ease;
            this.energy *= 0.94;
        }
        draw() {
            if (this.energy > 0.01) {
                ctx.fillStyle = `rgb(${this.r}, ${this.g}, ${this.b})`;
                ctx.shadowBlur = (this.isSubtitle ? 3 : 10) * this.energy;
                ctx.shadowColor = `rgb(${this.r}, ${this.g}, ${this.b})`;
            } else {
                ctx.fillStyle = this.isSubtitle ? '#000' : '#444';
                ctx.shadowBlur = 0;
            }
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function init() {
        dots = []; 
        lasers = [new LaserPulse(), new LaserPulse(), new LaserPulse()];
        const tCanvas = document.createElement('canvas');
        const tCtx = tCanvas.getContext('2d');
        tCanvas.width = canvas.width;
        tCanvas.height = canvas.height;
        tCtx.textAlign = 'center';
        tCtx.textBaseline = 'middle';
        
        // 1. SCAN CITA (TOP LAYER)
        let fontSize = Math.min(canvas.width * 0.18, 160);
        tCtx.font = `900 ${fontSize}px sans-serif`;
        tCtx.fillText('CITA', canvas.width / 2, canvas.height * 0.45);
        
        let data = tCtx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let y = 0; y < canvas.height; y += 4) { // High Res (4px)
            for (let x = 0; x < canvas.width; x += 4) {
                if (data[(y * canvas.width + x) * 4 + 3] > 128) {
                    dots.push(new CitaDot(x, y, false));
                }
            }
        }

        // 2. SCAN SUBTITLE (BOTTOM LAYER - FORCED)
        tCtx.clearRect(0, 0, canvas.width, canvas.height);
        let subSize = Math.min(canvas.width / 45, 18);
        tCtx.font = `bold ${subSize}px sans-serif`;
        // Position subtitle exactly at 65% height to ensure it remains in view
        tCtx.fillText(SUBTITLE_TEXT, canvas.width / 2, canvas.height * 0.65);
        
        data = tCtx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let y = 0; y < canvas.height; y += 2) {
            for (let x = 0; x < canvas.width; x += 2) {
                if (data[(y * canvas.width + x) * 4 + 3] > 128) {
                    dots.push(new CitaDot(x, y, true));
                }
            }
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        lens.x += lens.vx; lens.y += lens.vy;
        if (lens.x < 50 || lens.x > canvas.width - 50) lens.vx *= -1;
        if (lens.y < 50 || lens.y > canvas.height - 50) lens.vy *= -1;

        lasers.forEach(l => l.update());
        dots.forEach(p => { p.update(); p.draw(); });
        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
