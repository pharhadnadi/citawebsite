(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let dots = [];
    let mouse = { x: -1000, y: -1000, active: false };
    // Slower, cinematic velocity for PC/Mobile
    let lens = { x: 100, y: 100, vx: 1.2, vy: 0.8, radius: 0 };

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        lens.radius = Math.min(canvas.width, canvas.height) * 0.16; 
        init();
    }

    // --- PC MOUSE SUPPORT ---
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX; 
        mouse.y = e.clientY; 
        mouse.active = true;
    });

    // --- PHONE TOUCH SUPPORT ---
    window.addEventListener('touchmove', e => {
        mouse.x = e.touches[0].clientX;
        mouse.y = e.touches[0].clientY;
        mouse.active = true;
    }, { passive: false });

    class PrismaticDot {
        constructor(x, y) {
            this.homeX = x; this.homeY = y;
            this.x = x; this.y = y;
            this.baseSize = 1.0; 
            this.size = this.baseSize;
            this.rgb = { r: 30, g: 30, b: 30 };
        }
        update() {
            let tx = this.homeX, ty = this.homeY;
            let targetSize = this.baseSize;
            let tr=30, tg=30, tb=30; 

            // Magnifier Logic
            const ldx = this.homeX - lens.x, ldy = this.homeY - lens.y;
            const lDist = Math.sqrt(ldx * ldx + ldy * ldy);
            
            if (lDist < lens.radius) {
                const lPower = Math.pow((lens.radius - lDist) / lens.radius, 1.5); 
                tx += (ldx / lDist) * lPower * (canvas.width * 0.035);
                ty += (ldy / lDist) * lPower * (canvas.width * 0.035);
                targetSize = this.baseSize * (1 + lPower * 4.5);

                const angle = Math.atan2(ldy, ldx);
                tr = Math.floor(100 + 155 * Math.cos(angle));
                tg = Math.floor(100 + 155 * Math.sin(angle));
                tb = 255; 
            }

            // Repulsion Logic (Mouse or Touch)
            if (mouse.active) {
                const mdx = mouse.x - this.x, mdy = mouse.y - this.y;
                const mDist = Math.sqrt(mdx * mdx + mdy * mdy);
                const mRange = canvas.width * 0.05;
                if (mDist < mRange) {
                    const mPower = (mRange - mDist) / mRange;
                    tx -= (mdx / mDist) * mPower * 20;
                    ty -= (mdy / mDist) * mPower * 20;
                }
            }

            const ease = 0.07; 
            this.x += (tx - this.x) * ease;
            this.y += (ty - this.y) * ease;
            this.size += (targetSize - this.size) * ease;
            
            this.rgb.r += (tr - this.rgb.r) * 0.08;
            this.rgb.g += (tg - this.rgb.g) * 0.08;
            this.rgb.b += (tb - this.rgb.b) * 0.08;
        }
        draw() {
            ctx.fillStyle = `rgb(${this.rgb.r}, ${this.rgb.g}, ${this.rgb.b})`;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function init() {
        dots = [];
        const w = canvas.width, h = canvas.height;
        const offscreen = document.createElement('canvas');
        const octx = offscreen.getContext('2d', { willReadFrequently: true });
        offscreen.width = w; offscreen.height = h;
        octx.textAlign = "center"; octx.textBaseline = "middle";
        
        const titleSize = w * 0.22;
        const subSize = w * 0.032;
        const spacing = h * 0.15;
        
        octx.font = `900 ${titleSize}px sans-serif`;
        octx.fillText("CITA", w / 2, h / 2 - (spacing / 2));
        octx.font = `bold ${subSize}px sans-serif`;
        octx.fillText("Centre for Innovation and Technology Adoption", w / 2, h / 2 + (spacing / 2) + (titleSize / 4));

        const pixels = octx.getImageData(0, 0, w, h).data;
        const step = 1.7; 

        for (let y = 0; y < h; y += step) {
            if (y < h/2 - titleSize || y > h/2 + titleSize) continue;
            for (let x = 0; x < w; x += step) {
                if (pixels[(Math.floor(y) * w + Math.floor(x)) * 4 + 3] > 80) {
                    dots.push(new PrismaticDot(x, y));
                }
            }
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Auto-move lens (this ensures it moves even if no mouse is detected yet)
        lens.x += lens.vx; lens.y += lens.vy;
        
        // Bounce logic
        if (lens.x < lens.radius || lens.x > canvas.width - lens.radius) lens.vx *= -1;
        if (lens.y < lens.radius || lens.y > canvas.height - lens.radius) lens.vy *= -1;

        dots.forEach(d => { d.update(); d.draw(); });
        requestAnimationFrame(animate);
    }

    window.addEventListener('resize', resize);
    resize();
    animate();
})();
