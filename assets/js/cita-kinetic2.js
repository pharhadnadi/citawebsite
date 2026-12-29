(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let citaDots = [];
    let colorBalls = [];
    let mouse = { x: -1000, y: -1000, active: false };
    const gravity = 0.2;
    const friction = 0.99;
    const maxBalls = 100; // Limit to prevent performance lag during shattering

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        init();
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true;
    });

    class ColorBall {
        constructor(x, y, radius, color, vx, vy) {
            this.x = x || Math.random() * canvas.width;
            this.y = y || Math.random() * (canvas.height / 3);
            this.radius = radius || Math.random() * 12 + 6;
            this.vx = vx || (Math.random() - 0.5) * 10;
            this.vy = vy || (Math.random() - 0.5) * 10;
            this.color = color || { r: Math.random()*255, g: Math.random()*255, b: Math.random()*255 };
            this.mass = this.radius;
        }

        shatter() {
            if (this.radius < 5 || colorBalls.length > maxBalls) return [];
            let fragments = [];
            for (let i = 0; i < 2; i++) {
                fragments.push(new ColorBall(
                    this.x, this.y, 
                    this.radius * 0.6, 
                    {...this.color}, 
                    this.vx + (Math.random()-0.5)*10, 
                    this.vy - Math.random()*5
                ));
            }
            return fragments;
        }

        update(obstacles) {
            this.vy += gravity;
            
            if (mouse.active) {
                let dx = mouse.x - this.x;
                let dy = mouse.y - this.y;
                let dist = Math.sqrt(dx*dx + dy*dy);
                if (dist < 150) {
                    let force = (150 - dist) / 150;
                    this.vx -= (dx / dist) * force * 3;
                    this.vy -= (dy / dist) * force * 7;
                }
            }

            this.vx *= friction;
            this.vy *= friction;
            this.x += this.vx;
            this.y += this.vy;

            // Wall Collisions with Shatter check
            let speed = Math.sqrt(this.vx**2 + this.vy**2);
            if (this.x + this.radius > canvas.width || this.x - this.radius < 0) {
                this.vx *= -0.8;
                if (speed > 12) return "shatter";
            }
            if (this.y + this.radius > canvas.height) {
                this.y = canvas.height - this.radius;
                this.vy *= -0.5;
            } else if (this.y - this.radius < 0) {
                this.vy *= -0.8;
            }

            // CITA Peg Collisions
            obstacles.forEach(obs => {
                let dx = this.x - obs.x;
                let dy = this.y - obs.y;
                let dist = Math.sqrt(dx*dx + dy*dy);
                let minDist = this.radius + obs.size;
                if (dist < minDist) {
                    let angle = Math.atan2(dy, dx);
                    this.vx = Math.cos(angle) * speed * 0.9;
                    this.vy = Math.sin(angle) * speed * 0.9;
                    if (speed > 15) this.shouldShatter = true;
                }
            });
            return null;
        }

        draw() {
            ctx.fillStyle = `rgb(${this.color.r}, ${this.color.g}, ${this.color.b})`;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function resolveCollision(b1, b2) {
        let dx = b2.x - b1.x;
        let dy = b2.y - b1.y;
        let distance = Math.sqrt(dx*dx + dy*dy);
        if (distance < b1.radius + b2.radius) {
            // Color Mixing
            const totalMass = b1.mass + b2.mass;
            ['r', 'g', 'b'].forEach(c => {
                let mixed = (b1.color[c] * b1.mass + b2.color[c] * b2.mass) / totalMass;
                b1.color[c] = b2.color[c] = mixed;
            });
            // Elastic Physics
            let angle = Math.atan2(dy, dx);
            let s1 = Math.sqrt(b1.vx**2 + b1.vy**2);
            let s2 = Math.sqrt(b2.vx**2 + b2.vy**2);
            b1.vx = -Math.cos(angle) * s2; b1.vy = -Math.sin(angle) * s2;
            b2.vx = Math.cos(angle) * s1; b2.vy = Math.sin(angle) * s1;
        }
    }

    function init() {
        citaDots = []; colorBalls = [];
        const tCanvas = document.createElement('canvas');
        const tCtx = tCanvas.getContext('2d');
        tCanvas.width = canvas.width; tCanvas.height = canvas.height;

        // REDUCED CITA SIZE (75% width)
        let fontSize = 100;
        tCtx.font = `900 ${fontSize}px sans-serif`;
        let scaleFactor = (canvas.width * 0.75) / tCtx.measureText('CITA').width;
        fontSize *= scaleFactor;
        tCtx.font = `900 ${fontSize}px sans-serif`;
        tCtx.textAlign = 'center'; tCtx.textBaseline = 'middle';
        tCtx.fillText('CITA', canvas.width/2, canvas.height/2 + 20);

        const data = tCtx.getImageData(0,0, canvas.width, canvas.height).data;
        const step = canvas.width < 768 ? 15 : 25; 
        for (let y=0; y<canvas.height; y+=step) {
            for (let x=0; x<canvas.width; x+=step) {
                if (data[(y*canvas.width+x)*4+3] > 128) citaDots.push({x, y, size: 4});
            }
        }
        for (let i=0; i<30; i++) colorBalls.push(new ColorBall());
    }

    function animate() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Header: Full Name (Visible at top)
        ctx.fillStyle = '#1e293b';
        ctx.font = `bold ${Math.max(14, canvas.width/60)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText("Centre for Innovation and Technology Adoption", canvas.width/2, 50);

        // CITA Obstacles
        ctx.fillStyle = '#f1f5f9';
        citaDots.forEach(d => {
            ctx.beginPath(); ctx.arc(d.x, d.y, 2, 0, Math.PI*2); ctx.fill();
        });

        let newFragments = [];
        for (let i=0; i<colorBalls.length; i++) {
            for (let j=i+1; j<colorBalls.length; j++) resolveCollision(colorBalls[i], colorBalls[j]);
            
            let status = colorBalls[i].update(citaDots);
            if (status === "shatter" || colorBalls[i].shouldShatter) {
                newFragments.push(...colorBalls[i].shatter());
                colorBalls.splice(i, 1);
                i--;
            } else {
                colorBalls[i].draw();
            }
        }
        colorBalls.push(...newFragments);
        requestAnimationFrame(animate);
    }

    resize();
    animate();
})();
