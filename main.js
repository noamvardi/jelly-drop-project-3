// Jelly Drop - mechanic prototype (Phaser 3)
// Mechanics under test: moving through a large maze + picking up items.
// Controls: WASD / Arrow keys to move, E to pick up a nearby item, F to toggle fog of war,
//           mouse to aim, left click (or Space) to shoot - hold to keep firing.

// ---------- Tweakables ----------
const SEED = 1701;           // change for a different (but repeatable) maze
const MAZE_CELLS_W = 15;     // maze size in cells
const MAZE_CELLS_H = 15;
const CORRIDOR_TILES = 3;    // corridor width, in tiles
const WALL_TILES = 1;        // wall thickness, in tiles
const TILE = 32;             // pixels per tile
const PLAYER_RADIUS = 12;
const PLAYER_SPEED = 220;    // pixels / second
const ITEM_COUNT = 20;
const PICKUP_RANGE = 48;     // pixels from player centre to item centre

// Monster
const MONSTER_COUNT = Math.floor(Math.random() * 16) + 5;
const MONSTER_MIN_SPEED = 100;
const MONSTER_MAX_SPEED = 150;
const MONSTER_RADIUS = 13;
const MONSTER_COLOR = 0xff3333;

// Monster Damage and Player Health
const PLAYER_HEALTH = 100;
const MONSTER_DAMAGE = 10;
const DAMAGE_COOLDOWN = 1000; // 1 second
const ATTACK_RANGE = 25;

// Shooting
const BULLET_SPEED = 520;    // pixels / second
const BULLET_RADIUS = 5;
const BULLET_LIFETIME = 900; // ms before a shot fizzles out if it hits nothing
const FIRE_COOLDOWN = 180;   // ms between shots while the button is held
const ITEM_HIT_RADIUS = 12;  // how close (px) a bullet must get to an item's centre to destroy it

// Aiming (mouse)
const AIM_LINE_MAX = 300;    // px: how far the dotted aim guide reaches
const AIM_DOT_SPACING = 12;  // px between aim guide dots
const AIM_PIXEL = 4;         // aim guide is drawn as chunky squares snapped to this grid
const RECOIL_KICK = 5;       // px the jelly's nozzle pulls back per shot

// Fog of war: walls block line of sight. Never-seen areas are black,
// previously-seen areas are dimmed, what you can see right now is clear.
const FOG_ENABLED = true;    // F toggles it at runtime
const VISION_RADIUS = 260;   // pixels
const FOG_CELL = 16;         // fog resolution in pixels (must divide TILE)
const FOG_RAYS = 360;        // more rays = fewer gaps at long range
const FOG_EXPLORED_ALPHA = 0.65;

const COLORS = {
  floor:     0x29233f,
  wall:      0x4073f2,
  player:    0xff59b3,
  highlight: 0xffffff,       // outline on the item E would pick up
  bullet:    0xffc2e6,
  nozzle:    0xc2307f,       // darker pink spout on the jelly that points at the mouse
  impact:    0xffffff,       // ring + sparks where a shot lands
  crosshair: 0xffffff,
  aim:       0xeef0ff,       // white-ish pixel aim guide
  items:     [0xffd91a, 0x33fff2, 0x33f259, 0xff8c1a, 0xb366ff],
};

// ---------- Maze generation (recursive backtracker, seeded) ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Returns a tile grid: true = wall, false = floor.
function generateMaze(rand) {
  const step = CORRIDOR_TILES + WALL_TILES;
  const W = MAZE_CELLS_W * step + WALL_TILES;
  const H = MAZE_CELLS_H * step + WALL_TILES;
  const grid = Array.from({ length: H }, () => Array(W).fill(true));
  const carve = (x0, y0, w, h) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) grid[y][x] = false;
  };
  const cellX = (cx) => WALL_TILES + cx * step;
  const cellY = (cy) => WALL_TILES + cy * step;

  const visited = Array.from({ length: MAZE_CELLS_H }, () => Array(MAZE_CELLS_W).fill(false));
  const stack = [[0, 0]];
  visited[0][0] = true;
  carve(cellX(0), cellY(0), CORRIDOR_TILES, CORRIDOR_TILES);

  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => [cx + dx, cy + dy, dx, dy])
      .filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < MAZE_CELLS_W && ny < MAZE_CELLS_H && !visited[ny][nx]);
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, dx, dy] = options[Math.floor(rand() * options.length)];
    visited[ny][nx] = true;
    carve(cellX(nx), cellY(ny), CORRIDOR_TILES, CORRIDOR_TILES);
    // knock out the wall between the two cells
    if (dx) carve(dx > 0 ? cellX(cx) + CORRIDOR_TILES : cellX(nx) + CORRIDOR_TILES, cellY(cy), WALL_TILES, CORRIDOR_TILES);
    else    carve(cellX(cx), dy > 0 ? cellY(cy) + CORRIDOR_TILES : cellY(ny) + CORRIDOR_TILES, CORRIDOR_TILES, WALL_TILES);
    stack.push([nx, ny]);
  }
  return { grid, W, H, cellCenter: (cx, cy) => ({
    x: (cellX(cx) + CORRIDOR_TILES / 2) * TILE,
    y: (cellY(cy) + CORRIDOR_TILES / 2) * TILE,
  }) };
}

// ---------- Scene ----------
class MazeScene extends Phaser.Scene {
  constructor() { super("maze"); }

  preload(){
    this.load.image("catSitting", "assets/catSitting.png");
    this.load.image("catFood", "assets/catFood.png");
    this.load.image("city", "assets/city.png");
    this.load.image("city2", "assets/city2.png");
  }
  create() {
    const rand = mulberry32(SEED);
    const maze = generateMaze(rand);
    const worldW = maze.W * TILE, worldH = maze.H * TILE;
    const wallTextures = ["city", "city2"];

    this.add.rectangle(0, 0, worldW, worldH, COLORS.floor).setOrigin(0);

    // Walls: merge horizontal runs of wall tiles into single rectangles (fewer bodies).
    this.walls = this.physics.add.staticGroup();
    for (let y = 0; y < maze.H; y++) {
      let x = 0;
      while (x < maze.W) {
        if (!maze.grid[y][x]) { x++; continue; }
        const start = x;
        while (x < maze.W && maze.grid[y][x]) x++;
        const w = (x - start) * TILE;
        const texture = wallTextures[
          Math.floor(rand() * wallTextures.length)
        ];

        const wall = this.add.tileSprite(
          start * TILE + w / 2,
          y * TILE + TILE / 2,
          w,
          TILE,
          texture
        );

        this.walls.add(wall);
        wall.body.updateFromGameObject();
      }
    }

    // Collectibles: cat food PNG images
    this.items = [];
    const used = new Set(["0,0"]);

    while (this.items.length < ITEM_COUNT) {
      const cx = Math.floor(rand() * MAZE_CELLS_W);
      const cy = Math.floor(rand() * MAZE_CELLS_H);

      if (used.has(`${cx},${cy}`)) continue;
      used.add(`${cx},${cy}`);

      const { x, y } = maze.cellCenter(cx, cy);
      const item = this.add.image(x, y, "catFood");

      item.setDisplaySize(50, 50);

      // Remember original scale
      item.originalScaleX = item.scaleX;
      item.originalScaleY = item.scaleY;

      this.items.push(item);
    }

    // Player: cat sittingPNG image
    const s = maze.cellCenter(0, 0);

    this.player = this.physics.add.sprite(
      s.x,
      s.y,
      "catSitting"
    );

    this.player.setDepth(10);

    // Resize the image (adjust to your PNG)
    this.player.setDisplaySize(50, 50);

    // Player collision settings
    this.player.body.setCircle(PLAYER_RADIUS);
    this.player.body.setOffset(
      (this.player.width - PLAYER_RADIUS * 2) / 2,
      (this.player.height - PLAYER_RADIUS * 2) / 2
    );

    this.player.body.setCollideWorldBounds(true);
    this.player.body.setBounce(0);
    this.player.body.setImmovable(false);

    this.physics.add.collider(this.player, this.walls);
    this.health = PLAYER_HEALTH;
    this.lastDamage = 0;
    this.healthText = this.add.text(
      20, 20,
      "Health: 100",
      {
        fontSize: "22px",
        color: "#ffffff",
        fontStyle: "bold"
      }
    ).setScrollFactor(0).setDepth(100);

    // Collected counter (top right)
    this.collected = 0;
    this.collectedText = this.add.text(
      780, 20,
      "Collected: 0",
      {
        fontSize: "22px",
        color: "#ffffff",
        fontStyle: "bold"
      }
    ).setOrigin(1, 0).setScrollFactor(0).setDepth(100);

    // Monsters
    this.monsters = this.physics.add.group();

    for (let i = 0; i < MONSTER_COUNT; i++) {
      let cx, cy;
      do {
        cx = Math.floor(rand() * MAZE_CELLS_W);
        cy = Math.floor(rand() * MAZE_CELLS_H);
      } while (cx === 0 && cy === 0);

      const p = maze.cellCenter(cx, cy);
      const monster = this.add.circle(
        p.x, p.y, MONSTER_RADIUS, MONSTER_COLOR
      );

      this.physics.add.existing(monster);
      monster.body.setCircle(MONSTER_RADIUS);
      this.monsters.add(monster);
      this.physics.add.collider(monster, this.walls);

      monster.speed = Phaser.Math.Between(
        MONSTER_MIN_SPEED,
        MONSTER_MAX_SPEED
      );
    }

    // Camera follows the player through the maze.
    this.physics.world.setBounds(0, 0, worldW, worldH);
    this.cameras.main.setBounds(0, 0, worldW, worldH);
    this.cameras.main.startFollow(this.player, true, 0.15, 0.15);

    this.keys = this.input.keyboard.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT,E,F,SPACE");
    this.target = null;

    // Shooting: bullets fly toward the mouse and spark out on walls.
    this.aim = new Phaser.Math.Vector2(1, 0);
    this.lastShot = -Infinity;
    this.recoil = 0;
    this.bullets = this.physics.add.group();
    this.physics.add.collider(this.bullets, this.walls, (bullet) => this.hitWall(bullet));

    // Aim visuals: a nozzle on the jelly, a dotted guide that stops at walls,
    // and a crosshair in place of the mouse cursor.
    this.nozzle = this.add.circle(this.player.x, this.player.y, 5, COLORS.nozzle).setDepth(11);
    this.aimLine = this.add.graphics().setDepth(9);
    this.crosshair = this.add.container(0, 0, [
      this.add.circle(0, 0, 10).setStrokeStyle(2, COLORS.crosshair, 0.9),
      this.add.rectangle(0, -14, 2, 5, COLORS.crosshair, 0.9),
      this.add.rectangle(0, 14, 2, 5, COLORS.crosshair, 0.9),
      this.add.rectangle(-14, 0, 5, 2, COLORS.crosshair, 0.9),
      this.add.rectangle(14, 0, 5, 2, COLORS.crosshair, 0.9),
      this.add.circle(0, 0, 2.5, COLORS.player),
    ]).setScrollFactor(0).setDepth(95);
    this.input.setDefaultCursor("none");
    this.input.mouse.disableContextMenu();

    // Fog of war state, one entry per fog cell.
    this.maze = maze;
    this.fogW = Math.ceil(worldW / FOG_CELL);
    this.fogH = Math.ceil(worldH / FOG_CELL);
    this.explored = new Uint8Array(this.fogW * this.fogH);
    this.visibleStamp = new Uint32Array(this.fogW * this.fogH);
    this.fogFrame = 0;
    this.fogOn = FOG_ENABLED;
    this.fog = this.add.graphics().setDepth(20);
  }

  isWallTile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.maze.W || ty >= this.maze.H) return true;
    return this.maze.grid[ty][tx];
  }

  // Cast rays from the player through the fog grid (DDA). Each ray stops after
  // passing through the first wall tile it hits, so walls are revealed but
  // nothing behind them is.
  computeVisibility() {
    const F = FOG_CELL, px = this.player.x, py = this.player.y;
    const stamp = ++this.fogFrame;
    const seenWalls = new Set();
    for (let i = 0; i < FOG_RAYS; i++) {
      const a = (i / FOG_RAYS) * Math.PI * 2;
      const dx = Math.cos(a), dy = Math.sin(a);
      let cx = Math.floor(px / F), cy = Math.floor(py / F);
      const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
      const tDeltaX = dx !== 0 ? F / Math.abs(dx) : Infinity;
      const tDeltaY = dy !== 0 ? F / Math.abs(dy) : Infinity;
      let tMaxX = dx !== 0 ? (dx > 0 ? (cx + 1) * F - px : px - cx * F) / Math.abs(dx) : Infinity;
      let tMaxY = dy !== 0 ? (dy > 0 ? (cy + 1) * F - py : py - cy * F) / Math.abs(dy) : Infinity;
      let t = 0, hitTile = null;
      while (t <= VISION_RADIUS) {
        if (cx < 0 || cy < 0 || cx >= this.fogW || cy >= this.fogH) break;
        const tx = Math.floor((cx * F) / TILE), ty = Math.floor((cy * F) / TILE);
        const wall = this.isWallTile(tx, ty);
        if (hitTile && (!wall || tx !== hitTile[0] || ty !== hitTile[1])) break;
        const idx = cy * this.fogW + cx;
        this.visibleStamp[idx] = stamp;
        this.explored[idx] = 1;
        if (wall && !hitTile) { hitTile = [tx, ty]; seenWalls.add(ty * this.maze.W + tx); }
        if (tMaxX < tMaxY) { t = tMaxX; tMaxX += tDeltaX; cx += stepX; }
        else               { t = tMaxY; tMaxY += tDeltaY; cy += stepY; }
      }
    }
    // Reveal every seen wall tile in full, so wall faces don't look speckled.
    const per = TILE / F;
    for (const key of seenWalls) {
      const tx = key % this.maze.W, ty = Math.floor(key / this.maze.W);
      for (let oy = 0; oy < per; oy++) for (let ox = 0; ox < per; ox++) {
        const idx = (ty * per + oy) * this.fogW + tx * per + ox;
        this.visibleStamp[idx] = stamp;
        this.explored[idx] = 1;
      }
    }
  }

  drawFog() {
    this.fog.clear();
    if (!this.fogOn) return;
    const F = FOG_CELL, view = this.cameras.main.worldView, stamp = this.fogFrame;
    const x0 = Math.max(0, Math.floor(view.x / F) - 1), x1 = Math.min(this.fogW, Math.ceil(view.right / F) + 1);
    const y0 = Math.max(0, Math.floor(view.y / F) - 1), y1 = Math.min(this.fogH, Math.ceil(view.bottom / F) + 1);
    // Two passes (unexplored, then explored-but-not-visible), merging horizontal runs.
    for (const [alpha, want] of [[1, 0], [FOG_EXPLORED_ALPHA, 1]]) {
      this.fog.fillStyle(0x000000, alpha);
      for (let y = y0; y < y1; y++) {
        let x = x0;
        while (x < x1) {
          const i = y * this.fogW + x;
          if (this.visibleStamp[i] === stamp || this.explored[i] !== want) { x++; continue; }
          const start = x;
          while (x < x1) {
            const j = y * this.fogW + x;
            if (this.visibleStamp[j] === stamp || this.explored[j] !== want) break;
            x++;
          }
          this.fog.fillRect(start * F, y * F, (x - start) * F, F);
        }
      }
    }
  }

  nearestItemInRange() {
    let best = null, bestD = PICKUP_RANGE;
    for (const it of this.items) {
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, it.x, it.y);
      if (d <= bestD) { best = it; bestD = d; }
    }
    return best;
  }

  // Shared by picking up (E) and shooting: take an item out of the world.
  removeItem(item) {
    this.items.splice(this.items.indexOf(item), 1);
    if (this.target === item) this.target = null;
    item.destroy();
  }

  // Distance (px) from a point along a direction to the first wall tile, capped at max.
  wallDistance(px, py, dx, dy, max) {
    let tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? TILE / Math.abs(dx) : Infinity;
    const tDeltaY = dy !== 0 ? TILE / Math.abs(dy) : Infinity;
    let tMaxX = dx !== 0 ? (dx > 0 ? (tx + 1) * TILE - px : px - tx * TILE) / Math.abs(dx) : Infinity;
    let tMaxY = dy !== 0 ? (dy > 0 ? (ty + 1) * TILE - py : py - ty * TILE) / Math.abs(dy) : Infinity;
    let t = 0;
    while (t < max) {
      if (tMaxX < tMaxY) { t = tMaxX; tMaxX += tDeltaX; tx += stepX; }
      else               { t = tMaxY; tMaxY += tDeltaY; ty += stepY; }
      if (this.isWallTile(tx, ty)) return Math.min(t, max);
    }
    return max;
  }

  updateAim() {
    const p = this.input.activePointer;
    this.crosshair.setPosition(p.x, p.y);
    const world = this.cameras.main.getWorldPoint(p.x, p.y);
    const dx = world.x - this.player.x, dy = world.y - this.player.y;
    const mouseDist = Math.hypot(dx, dy);
    if (mouseDist > 1) this.aim.set(dx / mouseDist, dy / mouseDist);
    const a = this.aim;

    // Nozzle sits on the jelly's edge, pulled back briefly after each shot.
    this.recoil *= 0.75;
    const nozzleDist = PLAYER_RADIUS - 2 - this.recoil;
    this.nozzle.setPosition(this.player.x + a.x * nozzleDist, this.player.y + a.y * nozzleDist);

    // Pixel guide: chunky squares snapped to an AIM_PIXEL grid, fading in hard
    // steps with distance. Stops at the cursor or the first wall.
    const P = AIM_PIXEL;
    const snap = (v) => Math.floor(v / P) * P;
    const start = PLAYER_RADIUS + 8;
    const wallDist = this.wallDistance(this.player.x, this.player.y, a.x, a.y, AIM_LINE_MAX);
    const end = Math.min(mouseDist, wallDist, AIM_LINE_MAX);
    this.aimLine.clear();
    for (let d = start; d < end; d += AIM_DOT_SPACING) {
      const f = 1 - (d - start) / (AIM_LINE_MAX - start);
      const alpha = f > 0.66 ? 0.9 : f > 0.33 ? 0.6 : 0.3;
      this.aimLine.fillStyle(COLORS.aim, alpha);
      this.aimLine.fillRect(snap(this.player.x + a.x * d), snap(this.player.y + a.y * d), P, P);
    }
    // Where the shot will land if it hits a wall first: a pixel "+" marker.
    if (wallDist <= mouseDist && wallDist < AIM_LINE_MAX) {
      const hx = snap(this.player.x + a.x * wallDist), hy = snap(this.player.y + a.y * wallDist);
      this.aimLine.fillStyle(COLORS.aim, 0.95);
      for (const [ox, oy] of [[0, 0], [-P, 0], [P, 0], [0, -P], [0, P]]) {
        this.aimLine.fillRect(hx + ox, hy + oy, P, P);
      }
    }
  }

  shoot() {
    const dir = this.aim;
    const offset = PLAYER_RADIUS + BULLET_RADIUS + 2; // spawn just outside the jelly
    const sx = this.player.x + dir.x * offset, sy = this.player.y + dir.y * offset;

    // Shot: an ellipse stretched along its flight direction.
    const bullet = this.add.ellipse(sx, sy, BULLET_RADIUS * 3, BULLET_RADIUS * 1.6, COLORS.bullet)
      .setDepth(9).setRotation(Math.atan2(dir.y, dir.x));
    this.bullets.add(bullet);            // adding to the group gives it a physics body
    bullet.body.setCircle(BULLET_RADIUS,
      bullet.width / 2 - BULLET_RADIUS, bullet.height / 2 - BULLET_RADIUS);
    bullet.body.setVelocity(dir.x * BULLET_SPEED, dir.y * BULLET_SPEED);
    this.time.delayedCall(BULLET_LIFETIME, () => { if (bullet.active) bullet.destroy(); });

    // Feedback: nozzle recoil, muzzle puff, crosshair kick, tiny camera shake.
    this.recoil = RECOIL_KICK;
    const puff = this.add.circle(sx, sy, 4, 0xffffff, 0.9).setDepth(12);
    this.tweens.add({ targets: puff, scale: 2.4, alpha: 0, duration: 120, onComplete: () => puff.destroy() });
    this.tweens.killTweensOf(this.crosshair);
    this.crosshair.setScale(1.35);
    this.tweens.add({ targets: this.crosshair, scale: 1, duration: 90, ease: "Quad.easeOut" });
    this.cameras.main.shake(50, 0.0015);
  }

  // Short-lived hit effect: an expanding ring plus a few sparks, biased toward
  // (nx, ny) if given. Leaves nothing behind.
  impactBurst(x, y, nx = 0, ny = 0, color = COLORS.impact) {
    const ring = this.add.circle(x, y, 4).setStrokeStyle(2, color, 0.9).setDepth(12);
    this.tweens.add({ targets: ring, scale: 2.5, alpha: 0, duration: 160, onComplete: () => ring.destroy() });
    for (let i = 0; i < 4; i++) {
      const ang = (nx || ny)
        ? Math.atan2(ny, nx) + Phaser.Math.FloatBetween(-1.1, 1.1)
        : Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(10, 20);
      const spark = this.add.rectangle(x, y, 6, 2, color).setRotation(ang).setDepth(12);
      this.tweens.add({
        targets: spark, x: x + Math.cos(ang) * dist, y: y + Math.sin(ang) * dist,
        alpha: 0, scaleX: 0.3, duration: 180, ease: "Quad.easeOut", onComplete: () => spark.destroy(),
      });
    }
  }

  // A bullet hit a wall: burst on the wall face, pointing back out of the wall.
  hitWall(bullet) {
    const b = bullet.body;
    let x = bullet.x, y = bullet.y, nx = 0, ny = 0;
    if (b.blocked.left || b.touching.left)        { nx = 1;  x = b.left; }
    else if (b.blocked.right || b.touching.right) { nx = -1; x = b.right; }
    else if (b.blocked.up || b.touching.up)       { ny = 1;  y = b.top; }
    else if (b.blocked.down || b.touching.down)   { ny = -1; y = b.bottom; }
    bullet.destroy();
    this.impactBurst(x, y, nx, ny);
  }

  update(time) {
    const k = this.keys;
    let vx = 0, vy = 0;
    if (k.A.isDown || k.LEFT.isDown) vx -= 1;
    if (k.D.isDown || k.RIGHT.isDown) vx += 1;
    if (k.W.isDown || k.UP.isDown) vy -= 1;
    if (k.S.isDown || k.DOWN.isDown) vy += 1;
    const v = new Phaser.Math.Vector2(vx, vy).normalize().scale(PLAYER_SPEED);
    this.player.body.setVelocity(v.x, v.y);
    this.updateAim();

    // Monsters chase the player
    for (const monster of this.monsters.getChildren()) {
      this.physics.moveToObject(
        monster, this.player, monster.speed
      );
    }

    // Monsters attack player when close enough
    for (const monster of this.monsters.getChildren()) {
      const distance = Phaser.Math.Distance.Between(
        monster.x, monster.y,
        this.player.x, this.player.y
      );

      if (
        distance <= ATTACK_RANGE &&
        time - this.lastDamage >= DAMAGE_COOLDOWN
      ) {
        this.health -= MONSTER_DAMAGE;
        this.healthText.setText("Health: " + this.health);
        this.lastDamage = time;

        // Flash player red when damaged
        this.player.setTint(0xff0000);

        this.time.delayedCall(200, () => {
          if (this.player.active) {
            this.player.clearTint();
          }
        });

        console.log("Player health:", this.health);

        // Game over
        if (this.health <= 0) {
          this.health = 0;
          this.physics.pause();
          this.add.text(
            400, 300,
            "GAME OVER",
            {
              fontSize: "48px",
              color: "#ff0000",
              fontStyle: "bold"
            }
          ).setOrigin(0.5).setScrollFactor(0).setDepth(100);
          return;
        }
      }
    }

    // Left click or Space: shoot toward the mouse (hold to keep firing at FIRE_COOLDOWN intervals).
    const firing = this.input.activePointer.leftButtonDown() || k.SPACE.isDown;
    if (firing && this.health > 0 && time - this.lastShot >= FIRE_COOLDOWN) {
      this.shoot();
      this.lastShot = time;
    }

    // Highlight the nearest collectible
    const near = this.nearestItemInRange();

    if (near !== this.target) {

      if (this.target) {
        this.target.clearTint();
        this.target.setScale(
          this.target.originalScaleX,
          this.target.originalScaleY
        );
      }

      if (near) {
        near.setTint(0xffff99);
        near.setScale(
          near.originalScaleX * 1.2,
          near.originalScaleY * 1.2
        );
      }

      this.target = near;
    }

    if (near && Phaser.Input.Keyboard.JustDown(k.E)) {
      this.removeItem(near);
      this.collected++;
      this.collectedText.setText("Collected: " + this.collected);
    }

    // Bullets destroy any treasure they touch (and are used up doing it).
    for (const bullet of this.bullets.getChildren().slice()) {
      const hit = this.items.find((it) =>
        Phaser.Math.Distance.Between(bullet.x, bullet.y, it.x, it.y) <= ITEM_HIT_RADIUS + BULLET_RADIUS);
      if (hit) {
        this.impactBurst(hit.x, hit.y, 0, 0, hit.fillColor);
        this.removeItem(hit);
        bullet.destroy();
      }
    }

    // Bullets destroy monsters they touch.
    for (const bullet of this.bullets.getChildren().slice()) {
      const hit = this.monsters.getChildren().find((monster) =>
        Phaser.Math.Distance.Between(
          bullet.x, bullet.y, monster.x, monster.y
        ) <= MONSTER_RADIUS + BULLET_RADIUS
      );
      if (hit) {
        this.impactBurst(hit.x, hit.y, 0, 0, MONSTER_COLOR);
        hit.destroy();
        bullet.destroy();
      }
    }

    if (Phaser.Input.Keyboard.JustDown(k.F)) this.fogOn = !this.fogOn;
    this.computeVisibility();
    this.drawFog();
  }
}

window.game = new Phaser.Game({ // exposed on window for console debugging
  type: Phaser.AUTO,
  width: 800,
  height: 600,
  backgroundColor: COLORS.wall,
  physics: { default: "arcade", arcade: { debug: false } },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: MazeScene,
});