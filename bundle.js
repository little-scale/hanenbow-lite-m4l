(function() {
    'use strict';

    // ============================================
    // Physics
    // ============================================
    class Physics {
        constructor() {
            this.gravity = 400;
            this.launchVelocity = 450;
            this.launchAngle = -60;
            this.bounceDampening = 0.9;
            this.airResistance = 0.998; // Very low air resistance for floaty feel
        }

        degToRad(degrees) {
            return degrees * (Math.PI / 180);
        }

        radToDeg(radians) {
            return radians * (180 / Math.PI);
        }

        getVelocityComponents(angle, speed) {
            const rad = this.degToRad(angle);
            return {
                vx: Math.cos(rad) * speed,
                vy: Math.sin(rad) * speed
            };
        }

        reflect(vx, vy, normalX, normalY) {
            const dot = vx * normalX + vy * normalY;
            return {
                vx: vx - 2 * dot * normalX,
                vy: vy - 2 * dot * normalY
            };
        }
    }

    // ============================================
    // Leaf
    // ============================================
    class Leaf {
        constructor(id, pivotX, pivotY, angle, width, height, side, baseColor) {
            this.id = id;
            // Pivot point is where leaf attaches to stem
            this.pivotX = pivotX;
            this.pivotY = pivotY;
            this.baseAngle = angle;
            this.angle = angle;
            this.side = side;
            this.width = width;
            this.height = height;

            // Heat level: 0 = green, 1 = red (accumulates with hits)
            this.heat = 0;
            this.maxHeat = 1;

            // Color stops for gradient: green → yellow → orange → red
            this.colorStops = [
                { r: 92, g: 184, b: 58 },    // Green (heat = 0)
                { r: 200, g: 200, b: 40 },   // Yellow (heat = 0.33)
                { r: 230, g: 140, b: 30 },   // Orange (heat = 0.66)
                { r: 210, g: 50, b: 50 },    // Red (heat = 1)
            ];

            this.isDragging = false;
            this.isHovered = false;
        }

        // Get the center of the leaf (for collision detection)
        getCenterX() {
            const offset = this.side === 'left' ? this.width / 2 : -this.width / 2;
            return this.pivotX + Math.cos(this.angle) * offset;
        }

        getCenterY() {
            const offset = this.side === 'left' ? this.width / 2 : -this.width / 2;
            return this.pivotY + Math.sin(this.angle) * offset;
        }

        // Interpolate between color stops based on heat
        _interpolateColor(heat) {
            const stops = this.colorStops;
            const t = Math.max(0, Math.min(1, heat));

            if (t <= 0) return stops[0];
            if (t >= 1) return stops[stops.length - 1];

            // Find which segment we're in
            const segmentCount = stops.length - 1;
            const segment = Math.floor(t * segmentCount);
            const segmentT = (t * segmentCount) - segment;

            const c1 = stops[segment];
            const c2 = stops[Math.min(segment + 1, stops.length - 1)];

            return {
                r: Math.round(c1.r + (c2.r - c1.r) * segmentT),
                g: Math.round(c1.g + (c2.g - c1.g) * segmentT),
                b: Math.round(c1.b + (c2.b - c1.b) * segmentT)
            };
        }

        // Get current color based on heat level
        getColor() {
            const c = this._interpolateColor(this.heat);
            return `rgb(${c.r}, ${c.g}, ${c.b})`;
        }

        getDarkColor() {
            const c = this._interpolateColor(this.heat);
            return `rgb(${Math.round(c.r * 0.6)}, ${Math.round(c.g * 0.6)}, ${Math.round(c.b * 0.6)})`;
        }

        getLightColor() {
            const c = this._interpolateColor(this.heat);
            return `rgb(${Math.min(255, Math.round(c.r * 1.3))}, ${Math.min(255, Math.round(c.g * 1.3))}, ${Math.min(255, Math.round(c.b * 1.3))})`;
        }

        // Get heat level (0-1) for output
        getHeat() {
            return this.heat;
        }

        registerHit() {
            // Each hit increases heat by 0.15 (about 7 hits to reach full red)
            this.heat = Math.min(this.maxHeat, this.heat + 0.15);
        }

        // Slowly cool down over time
        decayColor(dt) {
            if (this.heat > 0) {
                // Cool down slowly
                this.heat = Math.max(0, this.heat - dt * 0.05);
            }
        }

        resetColor() {
            this.heat = 0;
        }

        setAngleDegrees(degrees) {
            this.angle = degrees * (Math.PI / 180);
        }

        getAngleDegrees() {
            return this.angle * (180 / Math.PI);
        }

        resetAngle() {
            this.angle = this.baseAngle;
        }

        containsPoint(px, py) {
            // Simple distance check from leaf center for reliable hit detection
            // Calculate leaf center position
            const centerX = this.pivotX + Math.cos(this.angle) * (this.width / 2);
            const centerY = this.pivotY + Math.sin(this.angle) * (this.width / 2);

            // Distance from click to leaf center
            const dx = px - centerX;
            const dy = py - centerY;
            const dist = Math.sqrt(dx * dx + dy * dy);

            // Hit radius is based on leaf size, with minimum of 25px for small screens
            const hitRadius = Math.max(this.width / 2 + 10, 25);
            return dist <= hitRadius;
        }

        getNormal() {
            const normalAngle = this.angle + Math.PI / 2;
            return {
                x: Math.cos(normalAngle),
                y: Math.sin(normalAngle)
            };
        }

        render(renderer) {
            if (this.isHovered || this.isDragging) {
                renderer.drawLeafHighlight(this);
            }
            renderer.drawLeaf(this);
        }
    }

    // ============================================
    // LaunchLeaf (the curved launcher on the left)
    // ============================================
    class LaunchLeaf {
        constructor(game) {
            this.game = game;
            this.isLauncher = true;
            this.side = null; // Not left or right
            this.isDragging = false;
            this.isHovered = false;
            this.baseAngle = -0.7; // Default upward tilt (~-40°)
            this.angle = this.baseAngle;
            this.updateLayout();
        }

        updateLayout() {
            const canvas = this.game.canvas;
            const waterLevel = this.game.waterLevel;
            const baseSize = this.game.getBaseSize();
            const scale = this.game.getScale();

            // Pivot at water line (partially submerged like original)
            this.pivotX = canvas.width * 0.1;
            this.pivotY = canvas.height * waterLevel + baseSize * 0.02;

            // Large leaf size - similar to bottom leaves of plant
            this.width = baseSize * 0.25 * scale;
            this.height = baseSize * 0.1 * scale;

            // Center position for backwards compatibility
            this.x = this.pivotX + Math.cos(this.angle) * this.width / 2;
            this.y = this.pivotY + Math.sin(this.angle) * this.width / 2;
        }

        // Get launch position (tip of the leaf)
        getLaunchX() {
            return this.pivotX + Math.cos(this.angle) * this.width * 0.9;
        }

        getLaunchY() {
            return this.pivotY + Math.sin(this.angle) * this.width * 0.9;
        }

        resetAngle() {
            this.angle = this.baseAngle;
        }

        containsPoint(px, py) {
            // Simple distance check from leaf center for reliable hit detection
            const centerX = this.pivotX + Math.cos(this.angle) * (this.width / 2);
            const centerY = this.pivotY + Math.sin(this.angle) * (this.width / 2);

            const dx = px - centerX;
            const dy = py - centerY;
            const dist = Math.sqrt(dx * dx + dy * dy);

            // Hit radius with minimum of 25px for small screens
            const hitRadius = Math.max(this.width / 2 + 10, 25);
            return dist <= hitRadius;
        }

        render(renderer) {
            if (this.isHovered || this.isDragging) {
                renderer.drawLaunchLeafHighlight(this);
            }
            renderer.drawLaunchLeaf(this);
        }
    }

    // ============================================
    // Plant
    // ============================================
    class Plant {
        constructor(game) {
            this.game = game;
            this.leaves = [];
            this.launchLeaf = null;
            this.stemWidth = 18;
            this.updateLayout();
        }

        updateLayout() {
            const canvas = this.game.canvas;
            const waterLevel = this.game.waterLevel;
            const baseSize = this.game.getBaseSize();
            const scale = this.game.getScale();

            // Stem X and top are fixed, bottom extends with scale
            this.stemX = canvas.width * 0.65;
            this.stemTop = canvas.height * 0.08;
            this.stemBottom = canvas.height * waterLevel + baseSize * 0.04 * scale;
            this.stemWidth = baseSize * 0.02 * scale;

            // Create or update launch leaf
            if (!this.launchLeaf) {
                this.launchLeaf = new LaunchLeaf(this.game);
            } else {
                this.launchLeaf.updateLayout();
            }

            this.createLeaves();
        }

        createLeaves() {
            this.leaves = [];
            this.leafPositions = []; // Store Y positions for stem nodes
            const numPairs = 3; // Only 3 pairs like the original
            const baseSize = this.game.getBaseSize();
            const scale = this.game.getScale();
            const canvas = this.game.canvas;
            const waterY = canvas.height * this.game.waterLevel;

            // Margins are proportional to canvas height
            const topMargin = canvas.height * 0.12;
            const bottomMargin = canvas.height * 0.08;
            const availableHeight = waterY - this.stemTop - topMargin - bottomMargin;
            const spacing = availableHeight / (numPairs - 1);
            const startY = this.stemTop + topMargin;

            // Leaf sizes - larger overall, 3 pairs (top=smallest, bottom=largest)
            const leafSizes = [
                { width: baseSize * 0.28 * scale, height: baseSize * 0.11 * scale },   // Bottom (largest) - GREEN
                { width: baseSize * 0.22 * scale, height: baseSize * 0.085 * scale },  // Middle - YELLOW/ORANGE
                { width: baseSize * 0.15 * scale, height: baseSize * 0.06 * scale },   // Top (smallest) - RED
            ];

            // All leaves start green
            const leafColor = { r: 92, g: 184, b: 58 };

            // Gap offset scales (horizontal distance from stem)
            const gapOffset = baseSize * 0.025 * scale;

            for (let i = 0; i < numPairs; i++) {
                const y = startY + i * spacing;
                this.leafPositions.push(y);

                const sizeIndex = numPairs - 1 - i; // Reverse so bottom is largest
                const size = leafSizes[sizeIndex];

                // Left leaf - points left and slightly down
                const leftAngle = Math.PI + 0.3 + (i * 0.15);
                const leftLeaf = new Leaf(
                    i * 2,
                    this.stemX - gapOffset,
                    y,
                    leftAngle,
                    size.width,
                    size.height,
                    'left',
                    leafColor
                );
                this.leaves.push(leftLeaf);

                // Right leaf - points right and slightly down
                const rightAngle = -0.3 - (i * 0.15);
                const rightLeaf = new Leaf(
                    i * 2 + 1,
                    this.stemX + gapOffset,
                    y,
                    rightAngle,
                    size.width,
                    size.height,
                    'right',
                    leafColor
                );
                this.leaves.push(rightLeaf);
            }
        }

        getLeafById(id) {
            return this.leaves.find(leaf => leaf.id === id);
        }

        getLeafAtPoint(x, y) {
            // Check launch leaf first
            if (this.launchLeaf && this.launchLeaf.containsPoint(x, y)) {
                return null; // Launch leaf isn't draggable, return null to trigger launch
            }
            for (let i = this.leaves.length - 1; i >= 0; i--) {
                if (this.leaves[i].containsPoint(x, y)) {
                    return this.leaves[i];
                }
            }
            return null;
        }

        resetAllAngles() {
            for (const leaf of this.leaves) {
                leaf.resetAngle();
            }
        }

        resetAllColors() {
            for (const leaf of this.leaves) {
                leaf.resetColor();
            }
        }

        render(renderer) {
            // Draw launch leaf first (behind everything)
            if (this.launchLeaf) {
                this.launchLeaf.render(renderer);
            }

            // Draw stem with node positions
            renderer.drawStem(this.stemX, this.stemTop, this.stemBottom, this.stemWidth, this.leafPositions);

            // Draw leaves
            for (const leaf of this.leaves) {
                leaf.render(renderer);
            }
        }
    }

    // ============================================
    // Splash (water splash animation)
    // ============================================
    class Splash {
        constructor(x, y, magnitude) {
            this.x = x;
            this.y = y;
            this.magnitude = Math.min(magnitude, 1.5);
            this.startTime = performance.now();
            this.duration = 600; // ms
            this.active = true;

            // Generate splash particles
            this.particles = [];
            const numParticles = 8 + Math.floor(magnitude * 6);
            for (let i = 0; i < numParticles; i++) {
                const angle = -Math.PI + (Math.random() * Math.PI); // Upward arc
                const speed = (50 + Math.random() * 100) * (0.5 + magnitude * 0.5);
                this.particles.push({
                    x: this.x + (Math.random() - 0.5) * 20,
                    y: this.y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed * 1.5,
                    size: 3 + Math.random() * 4 * magnitude,
                    alpha: 0.6 + Math.random() * 0.4
                });
            }
        }

        update(dt) {
            const elapsed = performance.now() - this.startTime;
            const progress = elapsed / this.duration;

            if (progress >= 1) {
                this.active = false;
                return;
            }

            // Update particles with gravity
            for (const p of this.particles) {
                p.vy += 400 * dt; // Gravity
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.alpha *= 0.97; // Fade out
            }
        }

        render(renderer) {
            renderer.drawSplash(this);
        }
    }

    // ============================================
    // Fish
    // ============================================
    class Fish {
        constructor() {
            this.x = 0;
            this.y = 0;
            this.vx = 0;
            this.vy = 0;
            this.size = 12;
            this.inWater = false;
            this.active = false;
            this.recentlyHitLeaves = new Set();
            this.hitCooldown = 150;
        }

        reset() {
            this.x = 0;
            this.y = 0;
            this.vx = 0;
            this.vy = 0;
            this.inWater = false;
            this.active = false;
            this.recentlyHitLeaves.clear();
        }

        launch(x, y, angleDegrees, velocity) {
            this.x = x;
            this.y = y;
            const angleRad = angleDegrees * (Math.PI / 180);
            this.vx = Math.cos(angleRad) * velocity;
            this.vy = Math.sin(angleRad) * velocity;
            this.inWater = false;
            this.active = true;
            this.recentlyHitLeaves.clear();
        }

        update(dt, physics) {
            if (!this.active || this.inWater) return;
            this.vy += physics.gravity * dt;
            this.vx *= physics.airResistance;
            this.vy *= physics.airResistance;
            this.x += this.vx * dt;
            this.y += this.vy * dt;
        }

        canHitLeaf(leafId) {
            return !this.recentlyHitLeaves.has(leafId);
        }

        registerLeafHit(leafId) {
            this.recentlyHitLeaves.add(leafId);
            setTimeout(() => {
                this.recentlyHitLeaves.delete(leafId);
            }, this.hitCooldown);
        }

        bounce(leaf, physics) {
            // Get leaf normal (perpendicular to leaf surface)
            const normal = leaf.getNormal();

            // Determine which side we're approaching from
            const approachDot = this.vx * normal.x + this.vy * normal.y;
            let nx = normal.x;
            let ny = normal.y;
            if (approachDot > 0) {
                nx = -nx;
                ny = -ny;
            }

            // Calculate reflection: v' = v - 2(v·n)n
            const dot = this.vx * nx + this.vy * ny;
            let newVx = this.vx - 2 * dot * nx;
            let newVy = this.vy - 2 * dot * ny;

            // Apply bounciness (>1 adds energy, 1 preserves, <1 dampens)
            // bounceDampening of 0.9 means we want 90% + boost
            // Scale it so the slider gives good range: 0.1 -> weak, 0.99 -> super bouncy
            const bounciness = 0.8 + (physics.bounceDampening * 0.7); // Range: 0.87 to 1.49

            this.vx = newVx * bounciness;
            this.vy = newVy * bounciness;

            // Ensure minimum bounce velocity
            const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
            const minSpeed = 200;
            if (speed < minSpeed) {
                const scale = minSpeed / speed;
                this.vx *= scale;
                this.vy *= scale;
            }

            // Push fish away from leaf to prevent sticking
            this.x += nx * 10;
            this.y += ny * 10;

            this.registerLeafHit(leaf.id);
            return Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        }

        getSpeed() {
            return Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        }

        getAngle() {
            return Math.atan2(this.vy, this.vx);
        }

        getAngleDegrees() {
            return this.getAngle() * (180 / Math.PI);
        }

        render(renderer) {
            if (!this.active) return;
            renderer.drawFish(this);
        }
    }

    // ============================================
    // Renderer
    // ============================================
    class Renderer {
        constructor(ctx) {
            this.ctx = ctx;
        }

        drawBackground(width, height, waterLevel, bubbles) {
            const ctx = this.ctx;
            // Green gradient - darker at top, lighter at bottom (like original)
            const skyGradient = ctx.createLinearGradient(0, 0, 0, height * waterLevel);
            skyGradient.addColorStop(0, '#2d6b1e');
            skyGradient.addColorStop(1, '#6ab04c');
            ctx.fillStyle = skyGradient;
            ctx.fillRect(0, 0, width, height * waterLevel);

            // Vibrant cyan/turquoise water (like original)
            const waterGradient = ctx.createLinearGradient(0, height * waterLevel, 0, height);
            waterGradient.addColorStop(0, '#00a8cc');
            waterGradient.addColorStop(0.3, '#0891b2');
            waterGradient.addColorStop(1, '#065f73');
            ctx.fillStyle = waterGradient;
            ctx.fillRect(0, height * waterLevel, width, height * (1 - waterLevel));

            this.drawBubbles(width, height, waterLevel, bubbles);
        }

        drawBubbles(width, height, waterLevel, bubbles) {
            const ctx = this.ctx;

            for (const bubble of bubbles) {
                // Draw bubble with highlight
                const bx = width * bubble.x;
                const by = height * bubble.y;

                // Bubble body
                ctx.beginPath();
                ctx.arc(bx, by, bubble.r, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, 255, 255, ${bubble.alpha * 0.3})`;
                ctx.fill();

                // Bubble outline
                ctx.strokeStyle = `rgba(255, 255, 255, ${bubble.alpha})`;
                ctx.lineWidth = 1;
                ctx.stroke();

                // Highlight
                ctx.beginPath();
                ctx.arc(bx - bubble.r * 0.3, by - bubble.r * 0.3, bubble.r * 0.3, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, 255, 255, ${bubble.alpha * 0.8})`;
                ctx.fill();
            }
        }

        drawWaterSurface(width, height, waterLevel) {
            const ctx = this.ctx;
            const waterY = height * waterLevel;

            // Brighter water surface line
            ctx.beginPath();
            ctx.moveTo(0, waterY);
            ctx.lineTo(width, waterY);
            ctx.strokeStyle = 'rgba(150, 230, 255, 0.6)';
            ctx.lineWidth = 3;
            ctx.stroke();

            // Subtle glow below surface
            const glowGradient = ctx.createLinearGradient(0, waterY, 0, waterY + 10);
            glowGradient.addColorStop(0, 'rgba(150, 230, 255, 0.3)');
            glowGradient.addColorStop(1, 'rgba(150, 230, 255, 0)');
            ctx.fillStyle = glowGradient;
            ctx.fillRect(0, waterY, width, 10);
        }

        drawStem(x, yStart, yEnd, width, leafPositions) {
            const ctx = this.ctx;

            // Reddish-brown gradient like original
            const gradient = ctx.createLinearGradient(x - width, 0, x + width, 0);
            gradient.addColorStop(0, '#5c2d1a');
            gradient.addColorStop(0.3, '#8b4532');
            gradient.addColorStop(0.5, '#a65c3f');
            gradient.addColorStop(0.7, '#8b4532');
            gradient.addColorStop(1, '#5c2d1a');

            ctx.fillStyle = gradient;

            // Draw tapered stem with nodes at leaf positions
            ctx.beginPath();

            // Left side of stem (top to bottom, getting wider)
            const topWidth = width * 0.4;
            const bottomWidth = width * 1.2;

            ctx.moveTo(x - topWidth/2, yStart);

            // Draw left edge with bulges at leaf positions
            if (leafPositions && leafPositions.length > 0) {
                let lastY = yStart;
                for (const leafY of leafPositions) {
                    const progress = (leafY - yStart) / (yEnd - yStart);
                    const currentWidth = topWidth + (bottomWidth - topWidth) * progress;
                    // Curve to just before node
                    ctx.quadraticCurveTo(x - currentWidth/2 - 2, (lastY + leafY) / 2, x - currentWidth/2 - 4, leafY);
                    // Node bulge
                    ctx.quadraticCurveTo(x - currentWidth/2 - 6, leafY + 3, x - currentWidth/2 - 2, leafY + 6);
                    lastY = leafY + 6;
                }
                ctx.lineTo(x - bottomWidth/2, yEnd);
            } else {
                ctx.lineTo(x - bottomWidth/2, yEnd);
            }

            // Bottom curve
            ctx.quadraticCurveTo(x, yEnd + 5, x + bottomWidth/2, yEnd);

            // Right side (bottom to top)
            if (leafPositions && leafPositions.length > 0) {
                let lastY = yEnd;
                for (let i = leafPositions.length - 1; i >= 0; i--) {
                    const leafY = leafPositions[i];
                    const progress = (leafY - yStart) / (yEnd - yStart);
                    const currentWidth = topWidth + (bottomWidth - topWidth) * progress;
                    ctx.lineTo(x + currentWidth/2 + 2, leafY + 6);
                    ctx.quadraticCurveTo(x + currentWidth/2 + 6, leafY + 3, x + currentWidth/2 + 4, leafY);
                    ctx.quadraticCurveTo(x + currentWidth/2 + 2, (lastY + leafY) / 2, x + currentWidth/2, leafY);
                    lastY = leafY;
                }
                ctx.lineTo(x + topWidth/2, yStart);
            } else {
                ctx.lineTo(x + topWidth/2, yStart);
            }

            // Top curve
            ctx.quadraticCurveTo(x, yStart - 5, x - topWidth/2, yStart);

            ctx.closePath();
            ctx.fill();

            // Add subtle highlight on left side
            ctx.strokeStyle = 'rgba(255, 200, 150, 0.2)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x - topWidth/4, yStart + 10);
            ctx.lineTo(x - bottomWidth/4, yEnd - 10);
            ctx.stroke();
        }

        drawLeaf(leaf) {
            const ctx = this.ctx;
            ctx.save();

            // Translate to pivot point (where leaf attaches to stem)
            ctx.translate(leaf.pivotX, leaf.pivotY);
            ctx.rotate(leaf.angle);

            const w = leaf.width;
            const h = leaf.height;

            // Get colors
            const color = leaf.getColor();
            const colorDark = leaf.getDarkColor();
            const colorLight = leaf.getLightColor();

            // Create gradient across leaf
            const gradient = ctx.createLinearGradient(0, -h/2, 0, h/2);
            gradient.addColorStop(0, colorDark);
            gradient.addColorStop(0.3, colorLight);
            gradient.addColorStop(0.5, color);
            gradient.addColorStop(0.7, colorLight);
            gradient.addColorStop(1, colorDark);

            ctx.fillStyle = gradient;

            // Draw teardrop/leaf shape - pointed at tip
            ctx.beginPath();
            // Start at base (near pivot)
            ctx.moveTo(0, 0);
            // Top curve
            ctx.quadraticCurveTo(w * 0.3, -h * 0.5, w * 0.6, -h * 0.4);
            ctx.quadraticCurveTo(w * 0.85, -h * 0.2, w, 0);
            // Bottom curve (mirror)
            ctx.quadraticCurveTo(w * 0.85, h * 0.2, w * 0.6, h * 0.4);
            ctx.quadraticCurveTo(w * 0.3, h * 0.5, 0, 0);
            ctx.closePath();
            ctx.fill();

            // Leaf vein (center line)
            ctx.strokeStyle = colorDark;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(5, 0);
            ctx.lineTo(w - 5, 0);
            ctx.stroke();

            // Highlight/shine on upper part
            ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
            ctx.beginPath();
            ctx.moveTo(w * 0.1, -2);
            ctx.quadraticCurveTo(w * 0.3, -h * 0.35, w * 0.5, -h * 0.25);
            ctx.quadraticCurveTo(w * 0.7, -h * 0.15, w * 0.85, -2);
            ctx.quadraticCurveTo(w * 0.5, -h * 0.1, w * 0.1, -2);
            ctx.fill();

            ctx.restore();
        }

        drawLeafHighlight(leaf) {
            const ctx = this.ctx;
            ctx.save();
            ctx.translate(leaf.pivotX, leaf.pivotY);
            ctx.rotate(leaf.angle);

            const w = leaf.width;
            const h = leaf.height;

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-3, 0);
            ctx.quadraticCurveTo(w * 0.3, -h * 0.55, w * 0.6, -h * 0.45);
            ctx.quadraticCurveTo(w * 0.85, -h * 0.25, w + 3, 0);
            ctx.quadraticCurveTo(w * 0.85, h * 0.25, w * 0.6, h * 0.45);
            ctx.quadraticCurveTo(w * 0.3, h * 0.55, -3, 0);
            ctx.stroke();
            ctx.restore();
        }

        drawLaunchLeaf(launchLeaf) {
            const ctx = this.ctx;
            ctx.save();

            // Translate to pivot point
            ctx.translate(launchLeaf.pivotX, launchLeaf.pivotY);
            ctx.rotate(launchLeaf.angle);

            const w = launchLeaf.width;
            const h = launchLeaf.height;

            // Green gradient like the bottom leaves
            const gradient = ctx.createLinearGradient(0, -h/2, 0, h/2);
            gradient.addColorStop(0, '#2d7a1e');
            gradient.addColorStop(0.3, '#7ed957');
            gradient.addColorStop(0.5, '#5cb83a');
            gradient.addColorStop(0.7, '#7ed957');
            gradient.addColorStop(1, '#2d7a1e');

            ctx.fillStyle = gradient;

            // Draw teardrop/leaf shape - same as regular leaves
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(w * 0.3, -h * 0.5, w * 0.6, -h * 0.4);
            ctx.quadraticCurveTo(w * 0.85, -h * 0.2, w, 0);
            ctx.quadraticCurveTo(w * 0.85, h * 0.2, w * 0.6, h * 0.4);
            ctx.quadraticCurveTo(w * 0.3, h * 0.5, 0, 0);
            ctx.closePath();
            ctx.fill();

            // Leaf vein
            ctx.strokeStyle = '#2d7a1e';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(5, 0);
            ctx.lineTo(w - 5, 0);
            ctx.stroke();

            // Highlight/shine
            ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
            ctx.beginPath();
            ctx.moveTo(w * 0.1, -2);
            ctx.quadraticCurveTo(w * 0.3, -h * 0.35, w * 0.5, -h * 0.25);
            ctx.quadraticCurveTo(w * 0.7, -h * 0.15, w * 0.85, -2);
            ctx.quadraticCurveTo(w * 0.5, -h * 0.1, w * 0.1, -2);
            ctx.fill();

            ctx.restore();
        }

        drawLaunchLeafHighlight(launchLeaf) {
            const ctx = this.ctx;
            ctx.save();
            ctx.translate(launchLeaf.pivotX, launchLeaf.pivotY);
            ctx.rotate(launchLeaf.angle);

            const w = launchLeaf.width;
            const h = launchLeaf.height;

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-3, 0);
            ctx.quadraticCurveTo(w * 0.3, -h * 0.55, w * 0.6, -h * 0.45);
            ctx.quadraticCurveTo(w * 0.85, -h * 0.25, w + 3, 0);
            ctx.quadraticCurveTo(w * 0.85, h * 0.25, w * 0.6, h * 0.45);
            ctx.quadraticCurveTo(w * 0.3, h * 0.55, -3, 0);
            ctx.stroke();
            ctx.restore();
        }

        drawFish(fish) {
            const ctx = this.ctx;
            ctx.save();
            ctx.translate(fish.x, fish.y);
            const angle = Math.atan2(fish.vy, fish.vx);
            ctx.rotate(angle);

            const s = fish.size;

            // Translucent wing fins (behind body)
            ctx.fillStyle = 'rgba(255, 200, 220, 0.4)';
            // Top wing
            ctx.beginPath();
            ctx.moveTo(-s * 0.2, -s * 0.3);
            ctx.quadraticCurveTo(-s * 0.5, -s * 1.2, -s * 0.8, -s * 0.8);
            ctx.quadraticCurveTo(-s * 0.6, -s * 0.4, -s * 0.2, -s * 0.3);
            ctx.fill();
            // Bottom wing
            ctx.beginPath();
            ctx.moveTo(-s * 0.2, s * 0.3);
            ctx.quadraticCurveTo(-s * 0.5, s * 1.2, -s * 0.8, s * 0.8);
            ctx.quadraticCurveTo(-s * 0.6, s * 0.4, -s * 0.2, s * 0.3);
            ctx.fill();

            // Spherical body with magenta/pink gradient
            const bodyGradient = ctx.createRadialGradient(-s * 0.2, -s * 0.2, 0, 0, 0, s);
            bodyGradient.addColorStop(0, '#ff8fbf');
            bodyGradient.addColorStop(0.5, '#ff1493');
            bodyGradient.addColorStop(1, '#c71585');

            ctx.fillStyle = bodyGradient;
            ctx.beginPath();
            ctx.arc(0, 0, s, 0, Math.PI * 2);
            ctx.fill();

            // Highlight/shine on body
            ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.beginPath();
            ctx.ellipse(-s * 0.3, -s * 0.3, s * 0.3, s * 0.2, -0.5, 0, Math.PI * 2);
            ctx.fill();

            // Eyes (white part)
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(s * 0.3, -s * 0.2, s * 0.25, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(s * 0.3, s * 0.2, s * 0.25, 0, Math.PI * 2);
            ctx.fill();

            // Pupils
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(s * 0.38, -s * 0.2, s * 0.12, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(s * 0.38, s * 0.2, s * 0.12, 0, Math.PI * 2);
            ctx.fill();

            // Eye shine
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(s * 0.42, -s * 0.25, s * 0.05, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(s * 0.42, s * 0.15, s * 0.05, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
        }

        drawSplash(splash) {
            const ctx = this.ctx;

            for (const p of splash.particles) {
                if (p.alpha <= 0.05) continue;

                ctx.save();
                ctx.globalAlpha = p.alpha;

                // Water droplet
                const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
                gradient.addColorStop(0, 'rgba(180, 220, 255, 0.9)');
                gradient.addColorStop(0.5, 'rgba(100, 180, 255, 0.7)');
                gradient.addColorStop(1, 'rgba(50, 150, 255, 0)');

                ctx.fillStyle = gradient;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fill();

                ctx.restore();
            }
        }
    }

    // ============================================
    // Collision
    // ============================================
    class Collision {
        constructor() {
            this.margin = 2;
        }

        fishLeafCollision(fish, leaf) {
            if (!fish.canHitLeaf(leaf.id)) {
                return false;
            }

            // Line segment collision: check distance from fish center to leaf's center line
            // Line segment goes from pivot to tip of leaf

            // Calculate line segment endpoints
            const x1 = leaf.pivotX;
            const y1 = leaf.pivotY;
            const x2 = leaf.pivotX + Math.cos(leaf.angle) * leaf.width;
            const y2 = leaf.pivotY + Math.sin(leaf.angle) * leaf.width;

            // Find closest point on line segment to fish center
            const dx = x2 - x1;
            const dy = y2 - y1;
            const lengthSq = dx * dx + dy * dy;

            // Parameter t for closest point on line (clamped to segment)
            let t = ((fish.x - x1) * dx + (fish.y - y1) * dy) / lengthSq;
            t = Math.max(0, Math.min(1, t));

            // Closest point on segment
            const closestX = x1 + t * dx;
            const closestY = y1 + t * dy;

            // Distance from fish to closest point
            const distX = fish.x - closestX;
            const distY = fish.y - closestY;
            const distSq = distX * distX + distY * distY;

            // Collision threshold: just fish radius + thin line margin
            // This makes collision only with the center line of the leaf
            const threshold = fish.size + 4;

            return distSq <= threshold * threshold;
        }

        fishWaterCollision(fish, waterY) {
            return fish.y > waterY;
        }

        isInLaunchZone(x, y, canvas, waterLevel) {
            const waterY = canvas.height * waterLevel;
            const launchZoneWidth = canvas.width * 0.35;
            return x < launchZoneWidth && y > waterY - 50;
        }
    }

    // ============================================
    // Input
    // ============================================
    class Input {
        constructor(game) {
            this.game = game;
            this.canvas = game.canvas;
            this.isDragging = false;
            this.draggedLeaf = null;
            this.dragStartAngle = 0;
            this.dragStartMouseAngle = 0;
            this.hoveredLeaf = null;
            this.hasDragged = false;

            // Attach to document for better jweb compatibility
            document.addEventListener('mousedown', (e) => this.onMouseDown(e));
            document.addEventListener('mousemove', (e) => this.onMouseMove(e));
            document.addEventListener('mouseup', (e) => this.onMouseUp(e));

            // Touch events on document
            document.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
            document.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });
            document.addEventListener('touchend', (e) => this.onTouchEnd(e), { passive: false });

            // Pointer events on document
            document.addEventListener('pointerdown', (e) => this.onMouseDown(e));
            document.addEventListener('pointermove', (e) => this.onMouseMove(e));
            document.addEventListener('pointerup', (e) => this.onMouseUp(e));

            console.log('Input handlers attached to document');
        }

        getMousePos(e) {
            const rect = this.canvas.getBoundingClientRect();
            const scaleX = this.canvas.width / rect.width;
            const scaleY = this.canvas.height / rect.height;
            return {
                x: (e.clientX - rect.left) * scaleX,
                y: (e.clientY - rect.top) * scaleY
            };
        }

        getTouchPos(e) {
            const touch = e.touches[0] || e.changedTouches[0];
            return this.getMousePos(touch);
        }

        onMouseDown(e) {
            const pos = this.getMousePos(e);
            this.handlePointerDown(pos);
        }

        onMouseMove(e) {
            const pos = this.getMousePos(e);
            this.handlePointerMove(pos);
        }

        onMouseUp(e) {
            this.handlePointerUp();
        }

        onTouchStart(e) {
            e.preventDefault();
            const pos = this.getTouchPos(e);
            this.handlePointerDown(pos);
        }

        onTouchMove(e) {
            e.preventDefault();
            const pos = this.getTouchPos(e);
            this.handlePointerMove(pos);
        }

        onTouchEnd(e) {
            e.preventDefault();
            this.handlePointerUp();
        }

        handlePointerDown(pos) {
            // Check plant leaves first
            const leaf = this.game.plant.getLeafAtPoint(pos.x, pos.y);
            if (leaf) {
                this.isDragging = true;
                this.draggedLeaf = leaf;
                leaf.isDragging = true;
                this.dragStartAngle = leaf.angle;
                this.dragStartMouseAngle = Math.atan2(pos.y - leaf.pivotY, pos.x - leaf.pivotX);
                return;
            }

            // Check launch leaf for dragging/clicking
            const launchLeaf = this.game.plant.launchLeaf;
            if (launchLeaf && launchLeaf.containsPoint(pos.x, pos.y)) {
                this.isDragging = true;
                this.draggedLeaf = launchLeaf;
                this.hasDragged = false; // Track if we actually dragged vs just clicked
                launchLeaf.isDragging = true;
                this.dragStartAngle = launchLeaf.angle;
                this.dragStartMouseAngle = Math.atan2(pos.y - launchLeaf.pivotY, pos.x - launchLeaf.pivotX);
                return;
            }

            // Check launch zone (water area on left)
            if (this.game.collision.isInLaunchZone(pos.x, pos.y, this.canvas, this.game.waterLevel)) {
                this.game.launchFish();
            }
        }

        handlePointerMove(pos) {
            if (this.isDragging && this.draggedLeaf) {
                const currentMouseAngle = Math.atan2(
                    pos.y - this.draggedLeaf.pivotY,
                    pos.x - this.draggedLeaf.pivotX
                );
                const angleDelta = currentMouseAngle - this.dragStartMouseAngle;
                let newAngle = this.dragStartAngle + angleDelta;

                // Only constrain launcher angle, leaves can rotate freely
                if (this.draggedLeaf.isLauncher) {
                    // Launcher: constrain to upward angles (-150° to 0°)
                    const minAngle = -150 * (Math.PI / 180);
                    const maxAngle = 0;
                    newAngle = Math.max(minAngle, Math.min(maxAngle, newAngle));
                }

                this.draggedLeaf.angle = newAngle;
                this.hasDragged = true; // Track that we actually dragged
            } else {
                // Check plant leaves
                let leaf = this.game.plant.getLeafAtPoint(pos.x, pos.y);

                // Also check launch leaf
                const launchLeaf = this.game.plant.launchLeaf;
                if (!leaf && launchLeaf && launchLeaf.containsPoint(pos.x, pos.y)) {
                    leaf = launchLeaf;
                }

                if (this.hoveredLeaf && this.hoveredLeaf !== leaf) {
                    this.hoveredLeaf.isHovered = false;
                }
                if (leaf) {
                    leaf.isHovered = true;
                    this.hoveredLeaf = leaf;
                    this.canvas.style.cursor = 'grab';
                } else {
                    this.hoveredLeaf = null;
                    if (this.game.collision.isInLaunchZone(pos.x, pos.y, this.canvas, this.game.waterLevel)) {
                        this.canvas.style.cursor = 'pointer';
                    } else {
                        this.canvas.style.cursor = 'default';
                    }
                }
            }
        }

        handlePointerUp() {
            // If we clicked on launcher without dragging, launch a fish
            if (this.draggedLeaf && this.draggedLeaf.isLauncher && !this.hasDragged) {
                this.game.launchFish();
            }

            if (this.draggedLeaf) {
                this.draggedLeaf.isDragging = false;
            }
            this.isDragging = false;
            this.draggedLeaf = null;
            this.hasDragged = false;
            this.canvas.style.cursor = 'default';
        }
    }

    // ============================================
    // GUI
    // ============================================
    class GUI {
        constructor(game, container) {
            this.game = game;
            this.container = container;
            this.isVisible = false;
            this.createPanel();
        }

        createPanel() {
            this.toggleBtn = document.createElement('button');
            this.toggleBtn.className = 'gui-toggle';
            this.toggleBtn.textContent = '\u2630';
            this.toggleBtn.addEventListener('click', () => this.toggle());
            this.container.appendChild(this.toggleBtn);

            this.panel = document.createElement('div');
            this.panel.className = 'gui-panel';
            this.panel.innerHTML = `
                <div class="gui-section">
                    <h3>Physics</h3>
                    <div class="gui-row">
                        <label>Gravity</label>
                        <input type="range" id="gui-gravity" min="100" max="800" value="400">
                        <span class="value" id="gui-gravity-val">400</span>
                    </div>
                    <div class="gui-row">
                        <label>Velocity</label>
                        <input type="range" id="gui-velocity" min="200" max="700" value="450">
                        <span class="value" id="gui-velocity-val">450</span>
                    </div>
                    <div class="gui-row">
                        <label>Angle</label>
                        <input type="range" id="gui-angle" min="-80" max="-20" value="-60">
                        <span class="value" id="gui-angle-val">-60°</span>
                    </div>
                    <div class="gui-row">
                        <label>Bounce</label>
                        <input type="range" id="gui-bounce" min="10" max="99" value="90">
                        <span class="value" id="gui-bounce-val">0.90</span>
                    </div>
                </div>
                <div class="gui-section">
                    <h3>Display</h3>
                    <div class="gui-row">
                        <label>Scale</label>
                        <input type="range" id="gui-scale" min="50" max="300" value="100">
                        <span class="value" id="gui-scale-val">1.00</span>
                    </div>
                </div>
                <div class="gui-section">
                    <h3>Actions</h3>
                    <button class="gui-button" id="gui-launch">Launch Fish</button>
                    <button class="gui-button" id="gui-reset" style="margin-top: 8px;">Reset Angles</button>
                    <button class="gui-button" id="gui-reset-colors" style="margin-top: 8px;">Reset Colors</button>
                </div>
            `;
            this.container.appendChild(this.panel);

            // Start hidden
            this.panel.classList.add('hidden');
            this.toggleBtn.textContent = '\u25C0';

            this.bindControls();
        }

        bindControls() {
            const game = this.game;

            const gravitySlider = document.getElementById('gui-gravity');
            const gravityVal = document.getElementById('gui-gravity-val');
            gravitySlider.addEventListener('input', (e) => {
                game.physics.gravity = parseFloat(e.target.value);
                gravityVal.textContent = e.target.value;
            });

            const velocitySlider = document.getElementById('gui-velocity');
            const velocityVal = document.getElementById('gui-velocity-val');
            velocitySlider.addEventListener('input', (e) => {
                game.physics.launchVelocity = parseFloat(e.target.value);
                velocityVal.textContent = e.target.value;
            });

            const angleSlider = document.getElementById('gui-angle');
            const angleVal = document.getElementById('gui-angle-val');
            angleSlider.addEventListener('input', (e) => {
                game.physics.launchAngle = parseFloat(e.target.value);
                angleVal.textContent = e.target.value + '°';
            });

            const bounceSlider = document.getElementById('gui-bounce');
            const bounceVal = document.getElementById('gui-bounce-val');
            bounceSlider.addEventListener('input', (e) => {
                game.physics.bounceDampening = parseFloat(e.target.value) / 100;
                bounceVal.textContent = game.physics.bounceDampening.toFixed(2);
            });

            const scaleSlider = document.getElementById('gui-scale');
            const scaleVal = document.getElementById('gui-scale-val');
            scaleSlider.addEventListener('input', (e) => {
                const scale = parseFloat(e.target.value) / 100;
                game.setScale(scale);
                scaleVal.textContent = scale.toFixed(2);
            });

            document.getElementById('gui-launch').addEventListener('click', () => {
                this.game.launchFish();
            });

            document.getElementById('gui-reset').addEventListener('click', () => {
                this.game.plant.resetAllAngles();
            });

            document.getElementById('gui-reset-colors').addEventListener('click', () => {
                this.game.plant.resetAllColors();
            });
        }

        toggle() {
            this.isVisible = !this.isVisible;
            this.panel.classList.toggle('hidden', !this.isVisible);
            this.toggleBtn.textContent = this.isVisible ? '\u2630' : '\u25C0';
        }

        updateFromPhysics() {
            const physics = this.game.physics;
            document.getElementById('gui-gravity').value = physics.gravity;
            document.getElementById('gui-gravity-val').textContent = Math.round(physics.gravity);
            document.getElementById('gui-velocity').value = physics.launchVelocity;
            document.getElementById('gui-velocity-val').textContent = Math.round(physics.launchVelocity);
            document.getElementById('gui-angle').value = physics.launchAngle;
            document.getElementById('gui-angle-val').textContent = Math.round(physics.launchAngle) + '°';
            document.getElementById('gui-bounce').value = physics.bounceDampening * 100;
            document.getElementById('gui-bounce-val').textContent = physics.bounceDampening.toFixed(2);
            document.getElementById('gui-scale').value = this.game.scaleFactor * 100;
            document.getElementById('gui-scale-val').textContent = this.game.scaleFactor.toFixed(2);
        }
    }

    // ============================================
    // MaxBridge
    // ============================================
    class MaxBridge {
        constructor(game) {
            this.game = game;
            this.maxAvailable = typeof window.max !== 'undefined';

            if (this.maxAvailable) {
                this.bindInlets();
                console.log('Max API connected');
            } else {
                console.log('Max API not available - running in standalone mode');
            }
        }

        bindInlets() {
            const max = window.max;

            max.bindInlet('trigger', () => {
                this.game.launchFish();
            });

            max.bindInlet('gravity', (value) => {
                const val = parseFloat(value);
                if (!isNaN(val)) {
                    this.game.physics.gravity = val;
                    this.game.gui.updateFromPhysics();
                }
            });

            max.bindInlet('velocity', (value) => {
                const val = parseFloat(value);
                if (!isNaN(val)) {
                    this.game.physics.launchVelocity = val;
                    this.game.gui.updateFromPhysics();
                }
            });

            max.bindInlet('angle', (value) => {
                const val = parseFloat(value);
                if (!isNaN(val)) {
                    this.game.physics.launchAngle = val;
                    this.game.gui.updateFromPhysics();
                }
            });

            max.bindInlet('leafAngle', (index, degrees) => {
                const leafIndex = parseInt(index);
                const angle = parseFloat(degrees);
                if (!isNaN(leafIndex) && !isNaN(angle)) {
                    const leaf = this.game.plant.getLeafById(leafIndex);
                    if (leaf) {
                        leaf.setAngleDegrees(angle);
                    }
                }
            });

            max.bindInlet('resetLeaves', () => {
                this.game.plant.resetAllAngles();
            });

            max.bindInlet('dampening', (value) => {
                const val = parseFloat(value);
                if (!isNaN(val) && val >= 0 && val <= 1) {
                    this.game.physics.bounceDampening = val;
                    this.game.gui.updateFromPhysics();
                }
            });

            max.bindInlet('scale', (value) => {
                const val = parseFloat(value);
                if (!isNaN(val) && val >= 0.5 && val <= 3.0) {
                    this.game.setScale(val);
                    this.game.gui.updateFromPhysics();
                }
            });
        }

        sendLaunch(fish) {
            // Format: launch velocity angle x y
            const msg = `launch ${Math.round(fish.getSpeed())} ${Math.round(fish.getAngleDegrees())} ${Math.round(fish.x)} ${Math.round(fish.y)}`;
            this.send(msg);
        }

        sendLeafHit(leaf, impactForce) {
            // Format: leaf_hit leaf_id angle impact_force heat
            const msg = `leaf_hit ${leaf.id} ${Math.round(leaf.getAngleDegrees())} ${Math.round(impactForce)} ${leaf.getHeat().toFixed(2)}`;
            this.send(msg);
        }

        sendWaterSplash(x, y, magnitude) {
            // Format: splash x y magnitude
            const msg = `splash ${Math.round(x)} ${Math.round(y)} ${magnitude.toFixed(2)}`;
            this.send(msg);
        }

        send(msg) {
            if (this.maxAvailable) {
                window.max.outlet(msg);
            }
            console.log('Max outlet:', msg);
        }
    }

    // ============================================
    // Game
    // ============================================
    class Game {
        constructor(canvas, guiContainer) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.guiContainer = guiContainer;

            // Set waterLevel before resize/plant creation
            this.waterLevel = 0.75;
            this.scaleFactor = 1.0; // Global scale multiplier for all elements

            this.resize();
            window.addEventListener('resize', () => this.resize());

            this.physics = new Physics();
            this.renderer = new Renderer(this.ctx);
            this.collision = new Collision();

            this.plant = new Plant(this);
            this.fishes = [];
            this.fishPool = [];
            this.splashes = [];
            this.bubbles = this.createBubbles();

            this.input = new Input(this);
            this.gui = new GUI(this, guiContainer);

            this.maxBridge = null;
            this.running = false;
            this.lastTime = 0;
        }

        setMaxBridge(bridge) {
            this.maxBridge = bridge;
        }

        resize() {
            // Get the actual displayed size of the canvas
            const rect = this.canvas.getBoundingClientRect();
            // Use rect dimensions, fallback to window, minimum 100px
            const width = Math.max(rect.width || window.innerWidth || 400, 100);
            const height = Math.max(rect.height || window.innerHeight || 300, 100);

            // Set canvas internal resolution to match display size exactly
            this.canvas.width = width;
            this.canvas.height = height;

            // Store for coordinate conversion
            this.displayWidth = width;
            this.displayHeight = height;

            if (this.plant) {
                this.plant.updateLayout();
            }
        }

        // Get base size for layout calculations (unscaled)
        getBaseSize() {
            return Math.min(this.canvas.width, this.canvas.height);
        }

        createBubbles() {
            const bubbles = [];
            // Create bubbles distributed across the screen
            for (let i = 0; i < 20; i++) {
                bubbles.push({
                    x: Math.random(),  // 0-1 ratio of width
                    y: Math.random(),  // 0-1 ratio of height
                    r: 4 + Math.random() * 8,
                    speed: 0.01 + Math.random() * 0.02, // Downward speed
                    alpha: 0.1 + Math.random() * 0.2
                });
            }
            return bubbles;
        }

        updateBubbles(dt) {
            for (const bubble of this.bubbles) {
                // Move downward
                bubble.y += bubble.speed * dt;

                // Slight horizontal drift
                bubble.x += Math.sin(bubble.y * 10) * 0.001;

                // Wrap around when going off bottom
                if (bubble.y > 1.1) {
                    bubble.y = -0.1;
                    bubble.x = Math.random();
                }

                // Keep x in bounds
                if (bubble.x < 0) bubble.x = 1;
                if (bubble.x > 1) bubble.x = 0;
            }
        }

        // Get scale factor for element sizes
        getScale() {
            return this.scaleFactor;
        }

        // Update scale and refresh layout
        setScale(scale) {
            this.scaleFactor = scale;
            if (this.plant) {
                this.plant.updateLayout();
            }
        }

        start() {
            this.running = true;
            this.lastTime = performance.now();
            this.loop();
        }

        stop() {
            this.running = false;
        }

        loop() {
            if (!this.running) return;

            const currentTime = performance.now();
            const deltaTime = (currentTime - this.lastTime) / 1000;
            this.lastTime = currentTime;

            this.update(deltaTime);
            this.render();

            requestAnimationFrame(() => this.loop());
        }

        update(dt) {
            const cappedDt = Math.min(dt, 0.033);

            for (let i = this.fishes.length - 1; i >= 0; i--) {
                const fish = this.fishes[i];
                fish.update(cappedDt, this.physics);

                for (const leaf of this.plant.leaves) {
                    if (this.collision.fishLeafCollision(fish, leaf)) {
                        const impactForce = fish.bounce(leaf, this.physics);
                        // Register hit for color change
                        leaf.registerHit();
                        if (this.maxBridge) {
                            this.maxBridge.sendLeafHit(leaf, impactForce);
                        }
                    }
                }

                const waterY = this.canvas.height * this.waterLevel;
                if (fish.y > waterY) {
                    const splashMagnitude = Math.abs(fish.vy) / 400;

                    // Create splash animation
                    this.splashes.push(new Splash(fish.x, waterY, splashMagnitude));

                    if (this.maxBridge) {
                        this.maxBridge.sendWaterSplash(fish.x, waterY, splashMagnitude);
                    }

                    // Remove fish immediately
                    this.fishes.splice(i, 1);
                    this.returnFishToPool(fish);
                    continue; // Skip to next fish
                }

                if (fish.x < -100 || fish.x > this.canvas.width + 100 ||
                    fish.y > this.canvas.height + 100) {
                    this.fishes.splice(i, 1);
                    this.returnFishToPool(fish);
                }
            }

            // Update splashes
            for (let i = this.splashes.length - 1; i >= 0; i--) {
                const splash = this.splashes[i];
                splash.update(cappedDt);
                if (!splash.active) {
                    this.splashes.splice(i, 1);
                }
            }

            // Decay leaf colors back to green over time
            for (const leaf of this.plant.leaves) {
                leaf.decayColor(cappedDt);
            }

            // Update bubble positions
            this.updateBubbles(cappedDt);
        }

        render() {
            this.renderer.drawBackground(this.canvas.width, this.canvas.height, this.waterLevel, this.bubbles);
            this.plant.render(this.renderer);
            for (const fish of this.fishes) {
                fish.render(this.renderer);
            }
            this.renderer.drawWaterSurface(this.canvas.width, this.canvas.height, this.waterLevel);

            // Draw splashes on top of water
            for (const splash of this.splashes) {
                splash.render(this.renderer);
            }

        }

        launchFish(customAngle = null, customVelocity = null) {
            const fish = this.getFishFromPool();

            // Scale fish size with canvas and scale factor
            fish.size = this.getBaseSize() * 0.015 * this.scaleFactor;

            // Launch from the launch leaf tip
            const launchLeaf = this.plant.launchLeaf;
            const launchX = launchLeaf ? launchLeaf.getLaunchX() : this.canvas.width * 0.12;
            const launchY = launchLeaf ? launchLeaf.getLaunchY() : this.canvas.height * this.waterLevel - 30;

            // Use launch leaf angle (converted to degrees) if no custom angle provided
            let angle;
            if (customAngle !== null) {
                angle = customAngle;
            } else if (launchLeaf) {
                // Convert launch leaf angle (radians) to degrees for fish launch
                angle = launchLeaf.angle * (180 / Math.PI);
            } else {
                angle = this.physics.launchAngle;
            }
            const velocity = customVelocity !== null ? customVelocity : this.physics.launchVelocity;

            fish.launch(launchX, launchY, angle, velocity);
            this.fishes.push(fish);

            if (this.maxBridge) {
                this.maxBridge.sendLaunch(fish);
            }

            return fish;
        }

        getFishFromPool() {
            if (this.fishPool.length > 0) {
                return this.fishPool.pop();
            }
            return new Fish();
        }

        returnFishToPool(fish) {
            fish.reset();
            this.fishPool.push(fish);
        }

        getPhysics() {
            return this.physics;
        }

        getLeaves() {
            return this.plant.leaves;
        }
    }

    // ============================================
    // Initialize
    // ============================================
    document.addEventListener('DOMContentLoaded', () => {
        const canvas = document.getElementById('gameCanvas');
        const guiContainer = document.getElementById('gui-container');

        const game = new Game(canvas, guiContainer);
        const maxBridge = new MaxBridge(game);
        game.setMaxBridge(maxBridge);
        game.start();

        window.game = game;
    });

})();
