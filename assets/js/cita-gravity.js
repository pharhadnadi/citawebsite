/**
 * CITA Anti-Gravity Kinetic Typography
 * Designed for readability and elegant motion.
 */

(function() {
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let particles = [];
    let mouse = { x: -1000, y: -1000 };

    // Update canvas size to fill the screen
    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        init(); // Re-center text on resize
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
    });

    class Letter {
        constructor(char, x, y, size, weight, color) {
            this.char = char;
            this.baseX = x;
            this.baseY = y;
            this.x = x;
            this.y = y;
            this.vx = 0;
            this.vy = 0;
            this.size = size;
            this.weight = weight;
            this.color = color;
            this.friction = 0.92;
            this.ease = 0.08;
        }

        update() {
            // Anti-Gravity Physics (Floating effect)
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            let force = (200 - dist) / 200; // Interaction radius

            if (dist < 200) {
                // Pushes letters away based on mouse proximity
                this.vx -= (dx / dist) * force * 10;
                this.vy -= (dy / dist) * force * 10;
            }

            // Return to home position (Spring physics)
            this.vx += (this.baseX - this.x) * this.ease;
            this.vy += (this.baseY - this.y) * this.ease;

            this.vx *= this.friction;
            this.vy *= this.friction;

            this.x += this.vx;
            this.y += this.vy;
        }

        draw() {
            ctx.fillStyle = this.color;
            ctx.font = `${this.weight} ${this.size}px "Inter", "Helvetica", sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(this.char, this.x, this.y);
        }
    }

    function init() {
        particles = [];
        const isMobile = window.innerWidth < 768;

        // 1. Configure CITA Acronym
        const mainTitle = "CITA";
        const mainSize = isMobile ? 80 : 150;
        ctx.font = `900 ${mainSize}px sans-serif`;
        const mainWidth = ctx.measureText(mainTitle).width;
        let currentX = (canvas.width - mainWidth) / 2;

        for (let i = 0; i < mainTitle.length; i++) {
            let charW = ctx.measureText(mainTitle[i]).width;
            particles.push(new Letter(
                mainTitle[i], 
                currentX + charW / 2, 
                canvas.height / 2, 
                mainSize, 
                900, 
                '#1e293b'
            ));
            currentX += charW;
        }

        // 2. Configure Full Company Name
        const subTitle = "Centre for Innovation and Technology Adoption";
        const subSize = isMobile ? 12 : 22;
        ctx.font = `300 ${subSize}px sans-serif`;
        const subWidth = ctx.measureText(subTitle).width;
        let subX = (canvas.width - subWidth) / 2;

        for (let i = 0; i < subTitle.length; i++) {
            let charW = ctx.measureText(subTitle[i]).width;
            particles.push(new Letter(
                subTitle[i], 
                subX + charW / 2, 
                canvas.height / 2 + (mainSize / 2) + 30, 
                subSize, 
                300, 
                '#64748b'
            ));
            subX += charW;
        }
    }

    function animate() {
        // Transparent clear for a very subtle trail effect
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Optional: Draw connecting "Anti-Gravity" grid lines
        drawGrid();

        particles.forEach(p => {
            p.update();
            p.draw();
        });

        requestAnimationFrame(animate);
    }

    function drawGrid() {
        ctx.strokeStyle = 'rgba(30, 41, 59, 0.03)';
        ctx.lineWidth = 1;
        const spacing = 50;
        for(let i = 0; i < canvas.width; i += spacing) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i, canvas.height);
            ctx.stroke();
        }
    }

    resize();
    animate();
})();
