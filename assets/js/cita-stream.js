// Wrap everything in a load event to prevent "Blank Screen" errors
window.onload = function() {
    const canvas = document.getElementById('flowCanvas');
    if (!canvas) return; // Exit if canvas isn't found
    const ctx = canvas.getContext('2d');

    let particles = [];
    const mouse = { x: -1000, y: -1000 };
    const isMobile = window.innerWidth < 768;

    // Resize function
    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
    });

    resize();

    class Particle {
        constructor() {
            this.init();
        }
        init() {
            this.x = Math.random() * canvas.width;
            this.y = Math.random() * canvas.height;
            this.vx = (Math.random() - 0.5) * 2;
            this.vy = (Math.random() - 0.5) * 2;
            this.history = []; // For the "streamer" look
            this.maxLength = isMobile ? 5 : 15;
        }
        update() {
            // Mouse Interaction (Global Gravity)
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 300) {
                this.vx += dx * 0.0001; // Tiny pull
                this.vy += dy * 0.0001;
            }

            this.x += this.vx;
            this.y += this.vy;

            // Keep velocity in check
            this.vx *= 0.99;
            this.vy *= 0.99;

            this.history.push({x: this.x, y: this.y});
            if (this.history.length > this.maxLength) this.history.shift();

            if (this.x < 0 || this.x > canvas.width || this.y < 0 || this.y > canvas.height) this.init();
        }
        draw() {
            ctx.beginPath();
            ctx.strokeStyle = 'rgba(0, 100, 255, 0.2)'; // Blue streamers
            ctx.lineWidth = 1;
            if (this.history.length > 0) {
                ctx.moveTo(this.history[0].x, this.history[0].y);
                for(let point of this.history) ctx.lineTo(point.x, point.y);
                ctx.stroke();
            }
        }
    }

    // Initialize Particles
    for(let i = 0; i < (isMobile ? 40 : 100); i++) {
        particles.push(new Particle());
    }

    function animate() {
        // Clear with a faint white to create trails
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        particles.forEach(p => {
            p.update();
            p.draw();
        });

        // 100% Readable Text
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // CITA
        ctx.fillStyle = '#1a1a2e';
        ctx.font = `900 ${isMobile ? 60 : 120}px sans-serif`;
        ctx.fillText('CITA', canvas.width / 2, canvas.height / 2 - 20);

        // Subtitle
        ctx.fillStyle = '#666';
        ctx.font = `400 ${isMobile ? 12 : 18}px sans-serif`;
        ctx.fillText('Centre for Innovation and Technology Adoption', canvas.width / 2, canvas.height / 2 + (isMobile ? 40 : 70));

        requestAnimationFrame(animate);
    }

    animate();
};
