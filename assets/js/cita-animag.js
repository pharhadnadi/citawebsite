(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let dots = [];
    let mouse = { x: -1000, y: -1000, active: false };
    // Faster, smoother lens movement
    let lens = { x: 100, y: 100, vx: 2.2, vy: 1.6, radius: 140 };

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        init();
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true;
    });

    class CitaDot {
        constructor(x, y, isSubtitle) {
            this.homeX = x; this.homeY = y;
            this.x = x; this.y = y;
            this.isSubtitle = isSubtitle;
            // Refined sizes: 1px for subtitle, 4px for CITA
            this.baseSize = isSubtitle ? 1.0 : 4.0; 
            this.size = this.baseSize;
            this.color = isSubtitle ? '#111' : '#333';
        }
        update() {
            let tx = this.homeX, ty = this.homeY;
            let targetSize = this.baseSize;
            let targetColor = this.isSubtitle ? '#111' : '#333';

            // 1. Magnifier Effect (Visual & Physical)
            const ldx = this.homeX - lens.x, ldy = this.homeY - lens.y;
            const lDist = Math.sqrt(ldx * ldx + ldy * ldy);
            if (lDist < lens.radius) {
                const lPower = (lens.radius - lDist) / lens.radius;
                // Bulge effect
                tx += (ldx / lDist) * lPower * (this.isSubtitle ? 15 : 35);
                ty += (ldy / lDist) * lPower * (this.isSubtitle ? 15 : 35);
                // Optical Swell
                targetSize = this.baseSize * (1 + lPower * 1.6);
                // Color Shift under lens
                targetColor = this.isSubtitle ? '#0055ff' : '#ff0055';
            }

            // 2. Mouse Repulsion
            if (mouse.active) {
                const mdx = mouse.x - this.x, mdy = mouse.y - this.y;
                const mDist = Math.sqrt(mdx * mdx + mdy * mdy);
                const range = this.isSubtitle ? 60 : 120;
                if (mDist < range) {
                    const mPower = (range - mDist) / range;
                    tx -= (mdx / mDist) * mPower * (this.isSubtitle ? 10 : 50);
                    ty -= (mdy / mDist) * mPower * (this.isSubtitle ? 10 : 50);
                }
            }

            this.x += (tx - this.x) * 0.15;
            this.y += (ty - this.y) * 0.15;
            this.size += (targetSize - this.size) * 0.15;
            this.currentColor = targetColor;
        }
        draw() {
            ctx.fillStyle = this.currentColor;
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
        
        octx.fillStyle = "black";
        octx.textAlign = "center";
        octx.textBaseline = "middle";
        
        // CITA
        octx.font = `900 ${Math.min(w * 0.15, 140)}px sans-serif`;
        octx.fillText("CITA", w / 2, h / 2 - 60);
        
        // Full Text (Subtitle)
        octx.font = `bold ${Math.min(w * 0.035, 18)}px sans-serif`;
        octx.fillText("Centre for Innovation and Technology Adoption", w / 2, h / 2 + 50);

        const pixels = octx.getImageData(0, 0, w, h).data;

        // Unified Scan
        for (let y = 0; y < h; y += 1.2) {
            if (y < h/2 - 180 || y > h/2 + 180) continue;
            for (let x = 0; x < w; x += 1.2) {
                const index = (Math.floor(y) * w + Math.floor(x)) * 4 + 3;
                if (pixels[index] > 80) {
                    const isSubtitle = y > h/2;
                    // Lower point density for CITA (chunky) vs Subtitle (dense)
                    if (!isSubtitle && (x % 11 > 1.2 || y % 11 > 1.2)) continue;
                    dots.push(new CitaDot(x, y, isSubtitle));
                }
            }
        }
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Lens Movement
        lens.x += lens.vx; lens.y += lens.vy;
        if (lens.x < 100 || lens.x > canvas.width - 100) lens.vx *= -1;
        if (lens.y < 100 || lens.y > canvas.height - 100) lens.vy *= -1;

        // Draw Translucent Lens Guide
        const gradient = ctx.createRadialGradient(lens.x, lens.y, 0, lens.x, lens.y, lens.radius);
        gradient.addColorStop(0, 'rgba(0, 100, 255, 0.04)');
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(lens.x, lens.y, lens.radius, 0, Math.PI * 2);
        ctx.fill();

        for (let i = 0; i < dots.length; i++) {
            dots[i].update();
            dots[i].draw();
        }
        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
