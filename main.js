// Jelly Drop - fish run prototype (Phaser 3)
// Loop: leave Home Base through one of its four doors, explore that district for
// fish, carry them back through the maze and walk onto the den to bank them.
// Bank FISH_GOAL fish to win.
//
// Controls: WASD / Arrows move, mouse aims, left click (or Space) shoots - watch the heat,
//           Shift or right click dashes (brief invulnerability), E picks up,
//           F toggles fog of war, Esc opens the controls menu (pauses),
//           R restarts after a win / game over.

// ---------- Tweakables ----------
const SEED = 1701;           // change for a different (but repeatable) maze
const MAZE_CELLS_W = 23;     // maze size in cells - keep odd so Home Base sits in the middle
const MAZE_CELLS_H = 23;
const CORRIDOR_TILES = 3;    // corridor width, in tiles
const WALL_TILES = 1;        // wall thickness, in tiles
const TILE = 32;             // pixels per tile
const PLAYER_RADIUS = 14;    // collision radius in world pixels
const PLAYER_SIZE = 50;      // cat sprite display size
const PLAYER_SPEED = 220;    // pixels / second
const PLAYER_ACCEL = 1700;   // px/s^2 when speeding up - quick but not instant
const PLAYER_DECEL = 2300;   // px/s^2 when letting go - a short slide, no ice
const PLAYER_TURN_BOOST = 1.6; // extra grip when reversing direction
const PICKUP_RANGE = 48;     // pixels from player centre to item centre

// Home base + fish loop
const HUB_RADIUS_CELLS = 1;  // Home Base is (2r+1) x (2r+1) maze cells
const DEN_RADIUS = 56;       // stand this close to the den (centre of Home Base) to bank fish
const FISH_COUNT = 30;       // fish are rare: explore to find them
const FISH_MIN_DEPTH = 5;    // no fish within this many cell rings of Home Base
const FISH_DEPTH_POWER = 2;  // higher = fish pushed harder toward the outer edge
const FISH_GOAL = 15;        // fish value you need to bank to win
const GOLD_FISH_VALUE = 3;   // golden fish are worth this many normal fish
const GOLD_FISH_TINT = 0xffd24a;
const FISH_SIZE = 34;        // fish display size (catFood.png is the fish art)
const GOLD_GLOW_COLOR = 0xffd24a;
const GOLD_POPUP_MS = 2500;  // how long the "worth 3" popup stays up
const CARRY_CAPACITY = 5;    // fish you can carry at once
const CARRY_SLOWDOWN = 0.05; // fraction of speed lost per carried fish
const HUB_HEAL_PER_SEC = 8;
const HEALTH_PICKUP_COUNT = 12;  // health pickups scattered in the maze (E to use)
const HEALTH_PICKUP_HEAL = 25;
const HEALTH_DROP_CHANCE = 0.15; // chance a killed monster drops a health pickup
const DISTRICT_CONNECTORS = 3; // shortcut openings between each pair of neighbouring districts
const EXTRA_LOOPS = 0.06;      // chance to knock out extra walls inside a district (loops)

// Player health
const PLAYER_HEALTH = 100;
const HIT_INVULN = 800;      // ms of invulnerability after taking a hit
const HIT_KNOCKBACK = 360;   // px/s the player is pushed away when hit
const HIT_KNOCK_TIME = 150;  // ms

// Dash (Shift / right click)
const DASH_SPEED = 640;
const DASH_TIME = 150;       // ms
const DASH_INVULN = 260;     // ms of invulnerability from the start of a dash
const DASH_COOLDOWN = 900;   // ms

// Shooting
const BULLET_SPEED = 520;    // pixels / second
const BULLET_RADIUS = 5;
const BULLET_LIFETIME = 900; // ms before a shot fizzles out if it hits nothing
const FIRE_COOLDOWN = 150;   // ms between shots while the button is held
const BULLET_KNOCKBACK = 240;
const HEAT_PER_SHOT = 11;    // heat goes 0-100; at 100 the gun locks until fully cooled
const HEAT_COOL_PER_SEC = 45;
const OVERHEAT_COOL_PER_SEC = 70;

// Monsters
const START_MONSTERS = 24;
const MAX_MONSTERS = 34;
const SPAWN_INTERVAL = 14000;        // ms between reinforcements...
const SPAWN_INTERVAL_MIN = 5000;     // ...shrinking toward this...
const SPAWN_SPEEDUP_PER_FISH = 350;  // ...by this much per banked fish
const SPAWN_MIN_DISTANCE = 450;      // px from the player (and never in plain sight)
const AGGRO_PATH_TILES = 45;         // monsters this many tiles of path away can track you
const SIGHT_RANGE = 320;             // px: line-of-sight range for chasing / attacking
// Monsters smell the fish you carry: the trip home gets harder the more you hold.
const CARRY_SIGHT_BONUS = 30;        // px of extra sight range per carried fish
const CARRY_AGGRO_TILES = 8;         // extra tracking range (path tiles) per carried fish
const CARRY_SPAWN_SPEEDUP = 1200;    // ms off the reinforcement timer per carried fish
const MONSTER_TYPES = {
  // Grunt: chases you down and bites.
  grunt:   { hp: 3, speed: [100, 150], radius: 13, damage: 10, color: 0xff3333 },
  // Dasher: flashes (wind-up), then lunges in a straight line. Shoot it mid-wind-up to cancel.
  dasher:  { hp: 2, speed: [70, 90], radius: 13, damage: 20, color: 0xff8c1a,
             range: 230, windup: 550, dashSpeed: 560, dashTime: 380, recover: 650, cooldown: 1600 },
  // Spitter: keeps its distance and lobs slow orbs. Orbs can be shot down.
  spitter: { hp: 2, speed: [60, 80], radius: 12, damage: 10, color: 0xb366ff,
             range: 300, keepAway: 170, fireEvery: 1700, orbSpeed: 230, orbRadius: 6 },
};

// Districts: one per Home Base door. Each has its own look, monster mix and fish odds.
const DISTRICTS = {
  hub: { name: "Home Base",     floor: 0x4a3328, wallTint: 0xffffff },
  N:   { name: "North Alleys",  floor: 0x1f2e3a, wallTint: 0x9fe3ff, gold: 0.10, fish: 1.0,
         mix: { grunt: 0.7, dasher: 0.2, spitter: 0.1 } },
  E:   { name: "East Rooftops", floor: 0x2d2140, wallTint: 0xd9a8ff, gold: 0.16, fish: 1.0,
         mix: { grunt: 0.3, dasher: 0.6, spitter: 0.1 } },
  S:   { name: "South Docks",   floor: 0x1d3330, wallTint: 0x9fffd9, gold: 0.10, fish: 1.6,
         mix: { grunt: 0.3, dasher: 0.1, spitter: 0.6 } },
  W:   { name: "West Market",   floor: 0x3a2a1c, wallTint: 0xffd29f, gold: 0.40, fish: 1.0,
         mix: { grunt: 0.4, dasher: 0.3, spitter: 0.3 } },
};

// Aiming (mouse)
const AIM_LINE_MAX = 300;    // px: how far the dotted aim guide reaches
const AIM_DOT_SPACING = 12;  // px between aim guide dots
const AIM_PIXEL = 4;         // aim guide is drawn as chunky squares snapped to this grid

// Fog of war: walls block line of sight. Never-seen areas are black,
// previously-seen areas are dimmed, what you can see right now is clear.
const FOG_ENABLED = true;    // F toggles it at runtime
const VISION_RADIUS = 260;   // pixels
const FOG_CELL = 16;         // fog resolution in pixels (must divide TILE)
const FOG_RAYS = 360;        // more rays = fewer gaps at long range
const FOG_EXPLORED_ALPHA = 0.65;

const COLORS = {
  wall:      0x4073f2,
  player:    0xff59b3,
  bullet:    0xffc2e6,
  impact:    0xffffff,       // ring + sparks where a shot lands
  crosshair: 0xffffff,
  aim:       0xeef0ff,       // white-ish pixel aim guide
  heat:      0xeef0ff,
  heatHigh:  0xffb03b,
  overheat:  0xff3b3b,
  denRug:    0x7a4a2a,
  denRing:   0xd9a066,
  heal:      0x6dff8a,
};

// ---------- Maze generation (seeded) ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Home Base is an open room in the middle with a door on each side. Each door
// leads into its own district, grown as a separate maze (recursive backtracker),
// so every branch out of Home Base really is a different area. A few shortcuts
// connect neighbouring districts, and some extra walls are knocked out for loops.
// Returns a tile grid (true = wall) plus helpers.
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
  const carveCell = (cx, cy) => carve(cellX(cx), cellY(cy), CORRIDOR_TILES, CORRIDOR_TILES);

  const hc = Math.floor(MAZE_CELLS_W / 2), hr = Math.floor(MAZE_CELLS_H / 2), R = HUB_RADIUS_CELLS;
  const inMaze = (cx, cy) => cx >= 0 && cy >= 0 && cx < MAZE_CELLS_W && cy < MAZE_CELLS_H;
  const isHub = (cx, cy) => Math.abs(cx - hc) <= R && Math.abs(cy - hr) <= R;
  const districtOf = (cx, cy) => {
    if (isHub(cx, cy)) return "hub";
    const dx = cx - hc, dy = cy - hr;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "E" : "W";
    return dy > 0 ? "S" : "N";
  };

  // Knock out the wall between two adjacent cells (remembered so it isn't done twice).
  const opened = new Set();
  const wallKey = (ax, ay, bx, by) => (ax < bx || ay < by) ? `${ax},${ay}|${bx},${by}` : `${bx},${by}|${ax},${ay}`;
  const open = (ax, ay, bx, by) => {
    opened.add(wallKey(ax, ay, bx, by));
    if (ax !== bx) carve(cellX(Math.min(ax, bx)) + CORRIDOR_TILES, cellY(ay), WALL_TILES, CORRIDOR_TILES);
    else           carve(cellX(ax), cellY(Math.min(ay, by)) + CORRIDOR_TILES, CORRIDOR_TILES, WALL_TILES);
  };

  // Home Base room.
  const hubSize = (2 * R + 1) * step - WALL_TILES;
  carve(cellX(hc - R), cellY(hr - R), hubSize, hubSize);

  // One maze per district, grown from the cell just outside its Home Base door.
  const visited = Array.from({ length: MAZE_CELLS_H }, () => Array(MAZE_CELLS_W).fill(false));
  const doors = { N: [hc, hr - R - 1], S: [hc, hr + R + 1], E: [hc + R + 1, hr], W: [hc - R - 1, hr] };
  for (const [district, [sx, sy]] of Object.entries(doors)) {
    visited[sy][sx] = true;
    carveCell(sx, sy);
    open(sx, sy, sx + Math.sign(hc - sx), sy + Math.sign(hr - sy)); // the door into Home Base
    const stack = [[sx, sy]];
    while (stack.length) {
      const [cx, cy] = stack[stack.length - 1];
      const options = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => [cx + dx, cy + dy])
        .filter(([nx, ny]) => inMaze(nx, ny) && !visited[ny][nx] && districtOf(nx, ny) === district);
      if (!options.length) { stack.pop(); continue; }
      const [nx, ny] = options[Math.floor(rand() * options.length)];
      visited[ny][nx] = true;
      carveCell(nx, ny);
      open(cx, cy, nx, ny);
      stack.push([nx, ny]);
    }
  }

  // Shortcuts between neighbouring districts + a few loops inside districts.
  const borders = {};
  for (let cy = 0; cy < MAZE_CELLS_H; cy++) {
    for (let cx = 0; cx < MAZE_CELLS_W; cx++) {
      for (const [nx, ny] of [[cx + 1, cy], [cx, cy + 1]]) {
        if (!inMaze(nx, ny) || isHub(cx, cy) || isHub(nx, ny) || opened.has(wallKey(cx, cy, nx, ny))) continue;
        const a = districtOf(cx, cy), b = districtOf(nx, ny);
        if (a === b) { if (rand() < EXTRA_LOOPS) open(cx, cy, nx, ny); continue; }
        const key = [a, b].sort().join("");
        (borders[key] = borders[key] || []).push([cx, cy, nx, ny]);
      }
    }
  }
  for (const list of Object.values(borders)) {
    for (let i = 0; i < DISTRICT_CONNECTORS && list.length; i++) {
      open(...list.splice(Math.floor(rand() * list.length), 1)[0]);
    }
  }

  const clampCell = (v, n) => Math.min(n - 1, Math.max(0, v));
  const tileCell = (tx, ty) => [
    clampCell(Math.floor((tx - WALL_TILES) / step), MAZE_CELLS_W),
    clampCell(Math.floor((ty - WALL_TILES) / step), MAZE_CELLS_H),
  ];
  return {
    grid, W, H, hc, hr, isHub, districtOf,
    tileDistrict: (tx, ty) => districtOf(...tileCell(tx, ty)),
    // Home Base room in tiles (x1 / y1 exclusive).
    hubTiles: { x0: cellX(hc - R), y0: cellY(hr - R), x1: cellX(hc - R) + hubSize, y1: cellY(hr - R) + hubSize },
    cellCenter: (cx, cy) => ({
      x: (cellX(cx) + CORRIDOR_TILES / 2) * TILE,
      y: (cellY(cy) + CORRIDOR_TILES / 2) * TILE,
    }),
  };
}

// ---------- Scene ----------
class MazeScene extends Phaser.Scene {
  constructor() { super("maze"); }

  preload() {
    this.load.image("catSitting", "assets/catSitting.png");
    this.load.image("fish", "assets/catFood.png"); // the fish pickup art
    this.load.image("city", "assets/city.png");
    this.load.image("city2", "assets/city2.png");
    this.load.audio("shoot", "assets/SHOOT003.mp3");
    this.load.audio("music", "assets/Chance is music PSG2.mp3");
  }

  create() {
    const rand = mulberry32(SEED);
    const maze = generateMaze(rand);
    this.maze = maze;
    const worldW = maze.W * TILE, worldH = maze.H * TILE;
    const ht = maze.hubTiles;
    this.hubRect = new Phaser.Geom.Rectangle(ht.x0 * TILE, ht.y0 * TILE, (ht.x1 - ht.x0) * TILE, (ht.y1 - ht.y0) * TILE);
    this.makeHealthTexture();

    // Floor: tinted per district so each area is recognisable (merged horizontal runs).
    for (let y = 0; y < maze.H; y++) {
      let x = 0;
      while (x < maze.W) {
        if (maze.grid[y][x]) { x++; continue; }
        const d = maze.tileDistrict(x, y), start = x;
        while (x < maze.W && !maze.grid[y][x] && maze.tileDistrict(x, y) === d) x++;
        this.add.rectangle(start * TILE, y * TILE, (x - start) * TILE, TILE, DISTRICTS[d].floor).setOrigin(0);
      }
    }

    // Walls: city textures, lightly tinted by district. Horizontal runs of wall
    // tiles are merged, then identical runs on consecutive rows are stacked into
    // one block, so the player slides along long walls without snagging on seams.
    const wallTextures = ["city", "city2"];
    this.walls = this.physics.add.staticGroup();
    let open = new Map(); // "x0,x1" -> block growing downward
    const blocks = [];
    for (let y = 0; y <= maze.H; y++) {
      const runs = new Map();
      let x = 0;
      while (y < maze.H && x < maze.W) {
        if (!maze.grid[y][x]) { x++; continue; }
        const start = x;
        while (x < maze.W && maze.grid[y][x]) x++;
        const key = start + "," + x;
        const block = open.get(key);
        if (block) { block.y1 = y + 1; open.delete(key); runs.set(key, block); }
        else { const b = { x0: start, x1: x, y0: y, y1: y + 1 }; blocks.push(b); runs.set(key, b); }
      }
      open = runs;
    }
    for (const b of blocks) {
      const w = (b.x1 - b.x0) * TILE, h = (b.y1 - b.y0) * TILE;
      const texture = wallTextures[Math.floor(rand() * wallTextures.length)];
      const wall = this.add.tileSprite(b.x0 * TILE + w / 2, b.y0 * TILE + h / 2, w, h, texture);
      wall.setTint(DISTRICTS[maze.tileDistrict(b.x0, b.y0)].wallTint);
      this.walls.add(wall);
      wall.body.updateFromGameObject();
    }

    // Den: the rug in the middle of Home Base where fish get banked.
    this.den = maze.cellCenter(maze.hc, maze.hr);
    this.add.circle(this.den.x, this.den.y, DEN_RADIUS, COLORS.denRug).setStrokeStyle(4, COLORS.denRing);
    this.add.circle(this.den.x, this.den.y, DEN_RADIUS * 0.6).setStrokeStyle(2, COLORS.denRing, 0.6);
    this.pile = [];

    // Collectibles: fish (catFood.png, carried home) and health pickups (used on the spot).
    this.items = [];
    this.placeFish(rand);
    this.placeHealth(rand);

    // Player: cat sitting PNG. Body radius is set in world pixels, so divide by
    // the sprite's scale (the PNG is 20x20 drawn at PLAYER_SIZE).
    this.player = this.physics.add.sprite(this.den.x, this.den.y, "catSitting").setDepth(10);
    this.player.setDisplaySize(PLAYER_SIZE, PLAYER_SIZE);
    const localR = PLAYER_RADIUS / this.player.scaleX;
    this.player.body.setCircle(localR, this.player.width / 2 - localR, this.player.height / 2 - localR);
    this.player.body.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, this.walls);

    this.health = PLAYER_HEALTH;
    this.invulnUntil = 0;
    this.knockUntil = 0;
    this.knockVel = new Phaser.Math.Vector2();
    this.dashUntil = 0;
    this.dashReadyAt = 0;
    this.dashDir = new Phaser.Math.Vector2(1, 0);
    this.lastGhost = 0;
    this.prevRight = false;
    this.carried = [];
    this.trail = [];
    this.banked = 0;
    this.over = false;

    // HUD
    const hud = { fontSize: "22px", color: "#ffffff", fontStyle: "bold" };
    this.healthText = this.add.text(20, 20, "", hud).setScrollFactor(0).setDepth(100);
    this.collectedText = this.add.text(780, 20, "", hud).setOrigin(1, 0).setScrollFactor(0).setDepth(100);
    this.carryText = this.add.text(780, 48, "", { ...hud, fontSize: "18px" }).setOrigin(1, 0).setScrollFactor(0).setDepth(100);
    this.districtText = this.add.text(20, 580, "", { ...hud, fontSize: "18px" }).setOrigin(0, 1).setScrollFactor(0).setDepth(100);
    this.currentDistrict = null;
    this.updateHud();

    // Monsters + their projectiles.
    this.monsters = this.physics.add.group();
    this.physics.add.collider(this.monsters, this.walls);
    this.physics.add.collider(this.monsters, this.monsters);
    for (let i = 0; i < START_MONSTERS; i++) {
      const spot = this.pickSpawnPoint(rand, true);
      if (spot) this.spawnMonster(this.chooseMonsterType(spot.district, rand), spot.x, spot.y);
    }
    this.nextSpawn = SPAWN_INTERVAL;
    this.orbs = this.physics.add.group();
    this.physics.add.collider(this.orbs, this.walls, (orb) => {
      this.impactBurst(orb.x, orb.y, 0, 0, MONSTER_TYPES.spitter.color);
      orb.destroy();
    });
    this.telegraph = this.add.graphics().setDepth(9);

    // Path-finding: a flow field (BFS distance from the player, per tile) that
    // monsters walk down to find their way through the maze.
    this.flow = new Int16Array(maze.W * maze.H);
    this.flowQueue = new Int32Array(maze.W * maze.H);
    this.nextFlowAt = 0;

    // Camera follows the player through the maze.
    this.physics.world.setBounds(0, 0, worldW, worldH);
    this.cameras.main.setBounds(0, 0, worldW, worldH);
    this.cameras.main.startFollow(this.player, true, 0.15, 0.15);

    this.keys = this.input.keyboard.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT,E,F,R,SPACE,SHIFT,ESC");
    this.target = null;

    // Shooting
    this.aim = new Phaser.Math.Vector2(1, 0);
    this.lastShot = -Infinity;
    this.heat = 0;
    this.overheated = false;
    this.bullets = this.physics.add.group();
    this.physics.add.collider(this.bullets, this.walls, (bullet) => this.hitWall(bullet));

    // Aim visuals: a pixel guide that stops at walls, a crosshair in place of
    // the mouse cursor and a heat bar under it.
    this.aimLine = this.add.graphics().setDepth(9);
    this.crosshair = this.add.container(0, 0, [
      this.add.circle(0, 0, 10).setStrokeStyle(2, COLORS.crosshair, 0.9),
      this.add.rectangle(0, -14, 2, 5, COLORS.crosshair, 0.9),
      this.add.rectangle(0, 14, 2, 5, COLORS.crosshair, 0.9),
      this.add.rectangle(-14, 0, 5, 2, COLORS.crosshair, 0.9),
      this.add.rectangle(14, 0, 5, 2, COLORS.crosshair, 0.9),
      this.add.circle(0, 0, 2.5, COLORS.player),
    ]).setScrollFactor(0).setDepth(95);
    this.heatBar = this.add.graphics().setScrollFactor(0).setDepth(96);
    this.input.setDefaultCursor("none");
    this.input.mouse.disableContextMenu();
    this.buildControlsMenu();
    this.add.text(780, 580, "Press Esc for controls", {
      fontSize: "18px", fontStyle: "bold", color: "#ffd24a",
      stroke: "#000000", strokeThickness: 4,
      backgroundColor: "rgba(26, 20, 46, 0.85)", padding: { x: 10, y: 6 },
    }).setOrigin(1, 1).setScrollFactor(0).setDepth(100);

    // Fog of war state, one entry per fog cell.
    this.fogW = Math.ceil(worldW / FOG_CELL);
    this.fogH = Math.ceil(worldH / FOG_CELL);
    this.explored = new Uint8Array(this.fogW * this.fogH);
    this.visibleStamp = new Uint32Array(this.fogW * this.fogH);
    this.fogFrame = 0;
    this.fogOn = FOG_ENABLED;
    this.fog = this.add.graphics().setDepth(20);

    // Background music (looping). stopAll first so R restarts don't stack copies.
    this.sound.stopAll();
    this.music = this.sound.add("music", { loop: true, volume: 0.15 });
    this.music.play();
  }

  // ---------- Setup helpers ----------
  // Health pickup: a pixel "+" on a green tile (fish use the catFood.png fish art).
  makeHealthTexture() {
    if (this.textures.exists("health")) return;
    const g = this.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(0x1f5f35); g.fillRect(0, 0, 24, 24);
    g.fillStyle(COLORS.heal); g.fillRect(2, 2, 20, 20);
    g.fillStyle(0xffffff); g.fillRect(10, 5, 4, 14); g.fillRect(5, 10, 14, 4);
    g.generateTexture("health", 24, 24);
    g.destroy();
  }

  // Soft outer glow on golden fish. Uses Phaser's WebGL glow effect; on the
  // canvas renderer falls back to a faint halo circle that follows the fish.
  addGoldGlow(item) {
    if (item.preFX) {
      item.preFX.padding = 6;
      item.preFX.addGlow(GOLD_GLOW_COLOR, 3, 0, false, 0.1, 10);
      return;
    }
    item.halo = this.add.circle(item.x, item.y, FISH_SIZE * 0.6, GOLD_GLOW_COLOR, 0.25).setDepth(item.depth - 1);
    item.on("destroy", () => item.halo.destroy());
  }

  // Small label that floats above the player for a few seconds.
  showPopup(message, color = "#ffd24a") {
    if (this.popup) this.popup.destroy();
    this.popup = this.add.text(this.player.x, this.player.y - 36, message, {
      fontSize: "13px", fontStyle: "bold", color, stroke: "#000000", strokeThickness: 4,
    }).setOrigin(0.5, 1).setDepth(60);
    this.popupUntil = this.time.now + GOLD_POPUP_MS;
  }

  updatePopup() {
    if (!this.popup) return;
    const left = this.popupUntil - this.time.now;
    if (left <= 0) { this.popup.destroy(); this.popup = null; return; }
    this.popup.setPosition(this.player.x, this.player.y - 36).setAlpha(Math.min(1, left / 400));
  }

  // Normal look for an item (golden fish keep their gold tint).
  resetItemLook(item) {
    if (item.gold) item.setTint(GOLD_FISH_TINT); else item.clearTint();
    item.setScale(item.originalScaleX, item.originalScaleY);
  }

  // Ring distance (in cells) from Home Base.
  cellDepth(cx, cy) {
    return Math.max(Math.abs(cx - this.maze.hc), Math.abs(cy - this.maze.hr));
  }

  addItem(kind, x, y, extra = {}) {
    const item = this.add.image(x, y, kind === "health" ? "health" : "fish").setDepth(5);
    item.setDisplaySize(kind === "health" ? 22 : FISH_SIZE, kind === "health" ? 22 : FISH_SIZE);
    item.originalScaleX = item.scaleX;
    item.originalScaleY = item.scaleY;
    Object.assign(item, { kind, value: 1 }, extra);
    this.resetItemLook(item);
    if (item.gold) this.addGoldGlow(item);
    this.items.push(item);
    return item;
  }

  // More fish the further from Home Base (and in districts with a higher fish rate).
  placeFish(rand) {
    const cells = [];
    let total = 0;
    for (let cy = 0; cy < MAZE_CELLS_H; cy++) for (let cx = 0; cx < MAZE_CELLS_W; cx++) {
      if (this.maze.isHub(cx, cy)) continue;
      const depth = this.cellDepth(cx, cy);
      if (depth < FISH_MIN_DEPTH) continue;
      const w = Math.pow(depth, FISH_DEPTH_POWER) * DISTRICTS[this.maze.districtOf(cx, cy)].fish;
      cells.push({ cx, cy, w });
      total += w;
    }
    for (let i = 0; i < FISH_COUNT; i++) {
      let r = rand() * total, cell = cells[0];
      for (const c of cells) { r -= c.w; if (r <= 0) { cell = c; break; } }
      const p = this.maze.cellCenter(cell.cx, cell.cy);
      const d = DISTRICTS[this.maze.districtOf(cell.cx, cell.cy)];
      const maxDepth = Math.max(this.maze.hc, this.maze.hr);
      const gold = rand() < d.gold * (this.cellDepth(cell.cx, cell.cy) / maxDepth);
      this.addItem("fish", p.x + (rand() - 0.5) * 56, p.y + (rand() - 0.5) * 56,
        { gold, value: gold ? GOLD_FISH_VALUE : 1 });
    }
  }

  placeHealth(rand) {
    for (let i = 0; i < HEALTH_PICKUP_COUNT; i++) {
      let cx, cy;
      do {
        cx = Math.floor(rand() * MAZE_CELLS_W);
        cy = Math.floor(rand() * MAZE_CELLS_H);
      } while (this.cellDepth(cx, cy) < 3);
      const p = this.maze.cellCenter(cx, cy);
      this.addItem("health", p.x, p.y);
    }
  }

  // A cell at least 3 rings out from Home Base; after the start, also far from
  // the player and not currently visible.
  pickSpawnPoint(rnd, initial) {
    for (let tries = 0; tries < 40; tries++) {
      const cx = Math.floor(rnd() * MAZE_CELLS_W), cy = Math.floor(rnd() * MAZE_CELLS_H);
      if (this.cellDepth(cx, cy) < 3) continue;
      const p = this.maze.cellCenter(cx, cy);
      if (!initial) {
        if (Phaser.Math.Distance.Between(p.x, p.y, this.player.x, this.player.y) < SPAWN_MIN_DISTANCE) continue;
        const fi = Math.floor(p.y / FOG_CELL) * this.fogW + Math.floor(p.x / FOG_CELL);
        if (this.visibleStamp[fi] === this.fogFrame) continue;
      }
      return { x: p.x, y: p.y, district: this.maze.districtOf(cx, cy) };
    }
    return null;
  }

  chooseMonsterType(district, rnd) {
    let r = rnd();
    for (const [type, w] of Object.entries(DISTRICTS[district].mix)) { r -= w; if (r <= 0) return type; }
    return "grunt";
  }

  spawnMonster(type, x, y) {
    const T = MONSTER_TYPES[type];
    let m;
    if (type === "grunt") m = this.add.circle(x, y, T.radius, T.color);
    else if (type === "dasher") m = this.add.triangle(x, y, 0, 30, 15, 0, 30, 30, T.color);
    else m = this.add.rectangle(x, y, 24, 24, T.color);
    m.setDepth(8);
    this.monsters.add(m);
    m.body.setCircle(T.radius, m.width / 2 - T.radius, m.height / 2 - T.radius);
    Object.assign(m, {
      type, T, hp: T.hp, speed: Phaser.Math.Between(T.speed[0], T.speed[1]),
      state: "roam", stateUntil: 0, nextAttack: 0, knockUntil: 0,
      wanderDir: new Phaser.Math.Vector2(), wanderUntil: 0, strafe: Math.random() < 0.5 ? 1 : -1,
    });
    return m;
  }

  // ---------- Fog of war ----------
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

  // ---------- Items, carrying and banking ----------
  nearestItemInRange() {
    let best = null, bestD = PICKUP_RANGE;
    for (const it of this.items) {
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, it.x, it.y);
      if (d <= bestD) { best = it; bestD = d; }
    }
    return best;
  }

  // Take an item out of the world's item list (without destroying the sprite).
  takeItem(item) {
    this.items.splice(this.items.indexOf(item), 1);
    if (this.target === item) this.target = null;
    this.resetItemLook(item);
    return item;
  }

  pickUp(item) {
    if (item.kind === "health") {
      this.takeItem(item).destroy();
      this.health = Math.min(PLAYER_HEALTH, this.health + HEALTH_PICKUP_HEAL);
      this.impactBurst(this.player.x, this.player.y, 0, 0, COLORS.heal);
      this.updateHud();
      return;
    }
    if (this.carried.length >= CARRY_CAPACITY) {
      // Full: flash the carry counter.
      this.carryText.setColor("#ff5b5b");
      this.time.delayedCall(250, () => this.carryText.setColor("#ffffff"));
      return;
    }
    const fish = this.takeItem(item);
    fish.setDepth(11).setScale(fish.originalScaleX * 0.75, fish.originalScaleY * 0.75);
    this.carried.push(fish);
    if (fish.gold) this.showPopup(`Golden fish! Worth ${GOLD_FISH_VALUE}`);
    this.updateHud();
  }

  // Carried fish trail behind the player along the path it walked.
  updateCarriedTrail() {
    for (const f of this.carried) if (f.halo) f.halo.setPosition(f.x, f.y);
    const last = this.trail[this.trail.length - 1];
    if (!last || Phaser.Math.Distance.Between(last.x, last.y, this.player.x, this.player.y) > 2) {
      this.trail.push({ x: this.player.x, y: this.player.y });
      if (this.trail.length > 300) this.trail.shift();
    }
    this.carried.forEach((fish, i) => {
      const p = this.trail[Math.max(0, this.trail.length - 1 - (i + 1) * 7)];
      fish.x += (p.x - fish.x) * 0.35;
      fish.y += (p.y - fish.y) * 0.35;
    });
  }

  // Getting hit knocks the most recently grabbed fish loose.
  dropFish() {
    const fish = this.carried.pop();
    if (!fish) return;
    const ang = Math.random() * Math.PI * 2, dist = Phaser.Math.Between(40, 70);
    let tx = fish.x + Math.cos(ang) * dist, ty = fish.y + Math.sin(ang) * dist;
    // Don't throw it into a wall.
    const wd = this.wallDistance(fish.x, fish.y, Math.cos(ang), Math.sin(ang), dist);
    if (wd < dist) { tx = fish.x + Math.cos(ang) * (wd - 14); ty = fish.y + Math.sin(ang) * (wd - 14); }
    fish.setDepth(5).setScale(fish.originalScaleX, fish.originalScaleY);
    this.tweens.add({ targets: fish, x: tx, y: ty, duration: 220, ease: "Quad.easeOut" });
    this.items.push(fish);
  }

  // Walk onto the den with fish: they fly onto the pile and are banked.
  bankFish() {
    while (this.carried.length) {
      const fish = this.carried.shift();
      this.banked += fish.value;
      const i = this.pile.length;
      const r = 6 * Math.sqrt(i), ang = i * 2.4; // sunflower spiral
      fish.setDepth(2);
      this.tweens.add({
        targets: fish, x: this.den.x + Math.cos(ang) * r, y: this.den.y + Math.sin(ang) * r,
        angle: Phaser.Math.Between(-40, 40), duration: 260, ease: "Back.easeOut",
      });
      this.pile.push(fish);
    }
    this.impactBurst(this.den.x, this.den.y, 0, 0, COLORS.denRing);
    this.updateHud();
    if (this.banked >= FISH_GOAL) this.endGame(true);
  }

  // ---------- HUD ----------
  updateHud() {
    this.healthText.setText("Health: " + Math.ceil(this.health));
    this.collectedText.setText(`Fish home: ${this.banked} / ${FISH_GOAL}`);
    this.carryText.setText(`Carrying: ${this.carried.length} / ${CARRY_CAPACITY}`);
  }

  updateDistrictLabel() {
    const d = this.maze.tileDistrict(Math.floor(this.player.x / TILE), Math.floor(this.player.y / TILE));
    if (d === this.currentDistrict) return;
    this.currentDistrict = d;
    this.districtText.setText(DISTRICTS[d].name).setAlpha(1);
    this.tweens.killTweensOf(this.districtText);
    this.tweens.add({ targets: this.districtText, alpha: 0, delay: 1500, duration: 600 });
  }

  drawHeatBar() {
    this.heatBar.clear();
    if (this.heat <= 0) return;
    const p = this.input.activePointer, segs = 7, size = 4;
    const x = Math.round(p.x - (segs * size) / 2), y = Math.round(p.y + 18);
    const filled = Math.ceil((this.heat / 100) * segs);
    const color = this.overheated ? COLORS.overheat : this.heat > 70 ? COLORS.heatHigh : COLORS.heat;
    const blinkOff = this.overheated && Math.floor(this.time.now / 120) % 2;
    for (let i = 0; i < segs; i++) {
      this.heatBar.fillStyle(i < filled && !blinkOff ? color : 0x000000, i < filled ? 0.95 : 0.4);
      this.heatBar.fillRect(x + i * size, y, size - 1, size);
    }
  }

  // Esc: pause and show the controls.
  buildControlsMenu() {
    const rows = [
      ["WASD / Arrows", "Move"],
      ["Mouse", "Aim"],
      ["Left click / Space", "Shoot (hold) - watch the heat bar"],
      ["Shift / Right click", "Dash - brief invulnerability"],
      ["E", "Pick up fish / use health"],
      ["F", "Toggle fog of war"],
      ["Esc", "Close this menu"],
    ];
    const panel = this.add.container(400, 300).setScrollFactor(0).setDepth(200).setVisible(false);
    panel.add(this.add.rectangle(0, 0, 800, 600, 0x000000, 0.6));
    panel.add(this.add.rectangle(0, 0, 580, 330, 0x1a142e, 0.95).setStrokeStyle(3, COLORS.denRing));
    panel.add(this.add.text(0, -135, "PAUSED - CONTROLS", { fontSize: "24px", fontStyle: "bold", color: "#ffd24a" }).setOrigin(0.5));
    rows.forEach(([key, what], i) => {
      const y = -85 + i * 30;
      panel.add(this.add.text(-260, y, key, { fontSize: "16px", fontStyle: "bold", color: "#ffffff" }).setOrigin(0, 0.5));
      panel.add(this.add.text(-45, y, what, { fontSize: "15px", color: "#c9c3e6" }).setOrigin(0, 0.5));
    });
    panel.add(this.add.text(0, 140, `Bring fish home to the den. Bank ${FISH_GOAL} to win.`, { fontSize: "14px", color: "#9fe3ff" }).setOrigin(0.5));
    this.menu = panel;
    this.paused = false;
  }

  toggleMenu() {
    this.paused = !this.paused;
    this.menu.setVisible(this.paused);
    this.crosshair.setVisible(!this.paused);
    this.input.setDefaultCursor(this.paused ? "default" : "none");
    if (this.paused) { this.physics.pause(); this.tweens.pauseAll(); this.time.paused = true; this.sound.pauseAll(); }
    else             { this.physics.resume(); this.tweens.resumeAll(); this.time.paused = false; this.sound.resumeAll(); }
  }

  endGame(won) {
    this.over = true;
    this.physics.pause();
    this.player.setAlpha(1);
    this.add.text(400, 300,
      won ? `ALL FISHED UP!\nBanked ${this.banked} fish\nPress R to play again`
          : `GAME OVER\nBanked ${this.banked} fish\nPress R to try again`,
      { fontSize: "40px", color: won ? "#ffd24a" : "#ff0000", fontStyle: "bold", align: "center",
        stroke: "#000000", strokeThickness: 6 },
    ).setOrigin(0.5).setScrollFactor(0).setDepth(100);
  }

  // ---------- Aiming and shooting ----------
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

  hasLineOfSight(x1, y1, x2, y2) {
    const d = Phaser.Math.Distance.Between(x1, y1, x2, y2);
    if (d < 1) return true;
    return this.wallDistance(x1, y1, (x2 - x1) / d, (y2 - y1) / d, d) >= d - 1;
  }

  updateAim() {
    const p = this.input.activePointer;
    this.crosshair.setPosition(p.x, p.y).setAlpha(this.overheated ? 0.35 : 1);
    const world = this.cameras.main.getWorldPoint(p.x, p.y);
    const dx = world.x - this.player.x, dy = world.y - this.player.y;
    const mouseDist = Math.hypot(dx, dy);
    if (mouseDist > 1) this.aim.set(dx / mouseDist, dy / mouseDist);
    const a = this.aim;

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
    const dir = this.aim.clone();
    const offset = PLAYER_RADIUS + BULLET_RADIUS + 2; // spawn just outside the player
    const sx = this.player.x + dir.x * offset, sy = this.player.y + dir.y * offset;

    // Shot: an ellipse stretched along its flight direction.
    const bullet = this.add.ellipse(sx, sy, BULLET_RADIUS * 3, BULLET_RADIUS * 1.6, COLORS.bullet)
      .setDepth(9).setRotation(Math.atan2(dir.y, dir.x));
    this.bullets.add(bullet);            // adding to the group gives it a physics body
    bullet.body.setCircle(BULLET_RADIUS,
      bullet.width / 2 - BULLET_RADIUS, bullet.height / 2 - BULLET_RADIUS);
    bullet.body.setVelocity(dir.x * BULLET_SPEED, dir.y * BULLET_SPEED);
    bullet.dir = dir;
    this.time.delayedCall(BULLET_LIFETIME, () => { if (bullet.active) bullet.destroy(); });

    // Feedback: muzzle puff, crosshair kick, tiny camera shake.
    const puff = this.add.circle(sx, sy, 4, 0xffffff, 0.9).setDepth(12);
    this.tweens.add({ targets: puff, scale: 2.4, alpha: 0, duration: 120, onComplete: () => puff.destroy() });
    this.tweens.killTweensOf(this.crosshair);
    this.crosshair.setScale(1.35);
    this.tweens.add({ targets: this.crosshair, scale: 1, duration: 90, ease: "Quad.easeOut" });
    this.cameras.main.shake(50, 0.0015);
    // Shot sound, slightly varied in pitch so rapid fire doesn't sound robotic.
    this.sound.play("shoot", { volume: 0.25, detune: Phaser.Math.Between(-100, 100) });
  }

  // Short-lived hit effect: an expanding ring plus a few sparks, biased toward
  // (nx, ny) if given. Leaves nothing behind.
  impactBurst(x, y, nx = 0, ny = 0, color = COLORS.impact, sparks = 4) {
    const ring = this.add.circle(x, y, 4).setStrokeStyle(2, color, 0.9).setDepth(12);
    this.tweens.add({ targets: ring, scale: 2.5, alpha: 0, duration: 160, onComplete: () => ring.destroy() });
    for (let i = 0; i < sparks; i++) {
      const ang = (nx || ny)
        ? Math.atan2(ny, nx) + Phaser.Math.FloatBetween(-1.1, 1.1)
        : Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(10, 20 + sparks);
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

  // ---------- Combat ----------
  hurtPlayer(amount, fromX, fromY, time) {
    if (this.over || time < this.invulnUntil) return;
    this.health = Math.max(0, this.health - amount);
    this.invulnUntil = time + HIT_INVULN;
    const dx = this.player.x - fromX, dy = this.player.y - fromY, d = Math.hypot(dx, dy) || 1;
    this.knockUntil = time + HIT_KNOCK_TIME;
    this.knockVel.set((dx / d) * HIT_KNOCKBACK, (dy / d) * HIT_KNOCKBACK);
    this.player.setTint(0xff0000);
    this.time.delayedCall(200, () => { if (this.player.active) this.player.clearTint(); });
    this.cameras.main.shake(120, 0.006);
    this.dropFish();
    this.updateHud();
    if (this.health <= 0) this.endGame(false);
  }

  damageMonster(m, dir, time) {
    m.hp--;
    m.setFillStyle(0xffffff);
    this.time.delayedCall(70, () => { if (m.active) m.setFillStyle(m.T.color); });
    // Shooting a dasher during its wind-up cancels the lunge.
    if (m.state === "windup") { m.state = "recover"; m.stateUntil = time + 400; }
    if (m.state !== "dash") {
      m.knockUntil = time + 110;
      m.body.setVelocity(dir.x * BULLET_KNOCKBACK, dir.y * BULLET_KNOCKBACK);
    }
    if (m.hp > 0) { this.impactBurst(m.x, m.y, -dir.x, -dir.y, m.T.color); return; }
    this.impactBurst(m.x, m.y, 0, 0, m.T.color, 8);
    this.impactBurst(m.x, m.y, 0, 0, 0xffffff, 0);
    this.cameras.main.shake(80, 0.004);
    if (Math.random() < HEALTH_DROP_CHANCE) this.addItem("health", m.x, m.y);
    m.destroy();
  }

  spit(m) {
    const T = m.T;
    const dx = this.player.x - m.x, dy = this.player.y - m.y, d = Math.hypot(dx, dy) || 1;
    const orb = this.add.circle(m.x + (dx / d) * 16, m.y + (dy / d) * 16, T.orbRadius, T.color)
      .setStrokeStyle(2, 0xffffff, 0.7).setDepth(9);
    this.orbs.add(orb);
    orb.body.setCircle(T.orbRadius);
    orb.body.setVelocity((dx / d) * T.orbSpeed, (dy / d) * T.orbSpeed);
    orb.damage = T.damage;
    this.time.delayedCall(3000, () => { if (orb.active) orb.destroy(); });
  }

  // BFS from the player's tile over floor tiles (Home Base excluded: monsters
  // can't path in there), capped at AGGRO_PATH_TILES.
  updateFlow() {
    const { W, H, grid, hubTiles: h } = this.maze;
    const flow = this.flow, q = this.flowQueue;
    const maxPath = AGGRO_PATH_TILES + CARRY_AGGRO_TILES * this.carried.length;
    flow.fill(-1);
    const ptx = Math.floor(this.player.x / TILE), pty = Math.floor(this.player.y / TILE);
    let head = 0, tail = 0;
    flow[pty * W + ptx] = 0;
    q[tail++] = pty * W + ptx;
    while (head < tail) {
      const i = q[head++], d = flow[i];
      if (d >= maxPath) continue;
      const x = i % W, y = (i / W) | 0;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || grid[ny][nx]) continue;
        if (nx >= h.x0 && nx < h.x1 && ny >= h.y0 && ny < h.y1) continue;
        const n = ny * W + nx;
        if (flow[n] !== -1) continue;
        flow[n] = d + 1;
        q[tail++] = n;
      }
    }
  }

  // Direction to walk down the flow field (two tiles ahead for smoother turns).
  flowDirection(m) {
    const W = this.maze.W, flow = this.flow;
    let cur = Math.floor(m.y / TILE) * W + Math.floor(m.x / TILE);
    if (flow[cur] < 0) return null;
    for (let k = 0; k < 2 && flow[cur] > 0; k++) {
      const x = cur % W, y = (cur / W) | 0;
      for (const n of [cur + 1, cur - 1, cur + W, cur - W]) {
        if (n >= 0 && n < flow.length && flow[n] === flow[cur] - 1 && Math.abs((n % W) - x) + Math.abs(((n / W) | 0) - y) === 1) { cur = n; break; }
      }
    }
    const tx = (cur % W + 0.5) * TILE, ty = (((cur / W) | 0) + 0.5) * TILE;
    const dx = tx - m.x, dy = ty - m.y, d = Math.hypot(dx, dy);
    if (d < 2) return new Phaser.Math.Vector2(this.player.x - m.x, this.player.y - m.y).normalize();
    return new Phaser.Math.Vector2(dx / d, dy / d);
  }

  updateMonster(m, time) {
    if (time < m.knockUntil) return; // let knockback play out
    const T = m.T, body = m.body;
    const dx = this.player.x - m.x, dy = this.player.y - m.y, dist = Math.hypot(dx, dy) || 1;
    const toPlayer = new Phaser.Math.Vector2(dx / dist, dy / dist);
    const sight = SIGHT_RANGE + CARRY_SIGHT_BONUS * this.carried.length;
    const sees = !this.playerInHub && dist < sight && this.hasLineOfSight(m.x, m.y, this.player.x, this.player.y);

    if (m.type === "dasher") {
      if (m.state === "windup") {
        body.setVelocity(0, 0);
        m.setFillStyle(Math.floor(time / 80) % 2 ? 0xffffff : T.color); // the tell
        if (time >= m.stateUntil) {
          m.setFillStyle(T.color);
          m.state = "dash";
          m.stateUntil = time + T.dashTime;
        }
        return;
      }
      if (m.state === "dash") {
        const blocked = body.blocked.left || body.blocked.right || body.blocked.up || body.blocked.down;
        if (time >= m.stateUntil || (blocked && time > m.stateUntil - T.dashTime + 50)) {
          m.state = "recover";
          m.stateUntil = time + T.recover;
          body.setVelocity(0, 0);
        } else {
          body.setVelocity(m.dashDir.x * T.dashSpeed, m.dashDir.y * T.dashSpeed);
        }
        return;
      }
      if (m.state === "recover") { // vulnerable moment after a lunge
        body.setVelocity(0, 0);
        if (time >= m.stateUntil) { m.state = "roam"; m.nextAttack = time + T.cooldown; }
        return;
      }
      if (sees && dist < T.range && time >= m.nextAttack) {
        m.state = "windup";
        m.stateUntil = time + T.windup;
        m.dashDir = toPlayer.clone();
        m.setRotation(Math.atan2(toPlayer.y, toPlayer.x) + Math.PI / 2);
        body.setVelocity(0, 0);
        return;
      }
    }

    if (m.type === "spitter" && sees && dist < T.range) {
      if (m.nextAttack === 0) m.nextAttack = time + 600;   // first shot after a short delay
      if (time >= m.nextAttack) { this.spit(m); m.nextAttack = time + T.fireEvery; }
      m.setFillStyle(m.nextAttack - time < 250 && Math.floor(time / 60) % 2 ? 0xffffff : T.color); // the tell
      let dir;
      if (dist < T.keepAway - 30) dir = toPlayer.clone().negate();
      else if (dist > T.keepAway + 40) dir = toPlayer;
      else dir = new Phaser.Math.Vector2(-toPlayer.y * m.strafe, toPlayer.x * m.strafe); // circle-strafe
      if (body.blocked.left || body.blocked.right || body.blocked.up || body.blocked.down) m.strafe *= -1;
      body.setVelocity(dir.x * m.speed, dir.y * m.speed);
      return;
    }

    // Chase if in sight, otherwise track through the maze, otherwise wander.
    let dir = sees ? toPlayer : this.flowDirection(m);
    let speed = m.speed;
    if (!dir) {
      const blocked = body.blocked.left || body.blocked.right || body.blocked.up || body.blocked.down;
      if (time >= m.wanderUntil || blocked) {
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        m.wanderDir.set(...dirs[Math.floor(Math.random() * 4)]);
        m.wanderUntil = time + Phaser.Math.Between(1500, 3000);
      }
      dir = m.wanderDir;
      speed *= 0.5;
    }
    body.setVelocity(dir.x * speed, dir.y * speed);
    if (m.type === "dasher" && (dir.x || dir.y)) m.setRotation(Math.atan2(dir.y, dir.x) + Math.PI / 2);
  }

  // Home Base is safe: anything that wanders into it gets pushed back out.
  keepOutOfHub(m) {
    const r = m.T.radius + 4, h = this.hubRect;
    if (m.x < h.left - r || m.x > h.right + r || m.y < h.top - r || m.y > h.bottom + r) return;
    const dx = m.x - h.centerX, dy = m.y - h.centerY;
    const out = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
    m.body.setVelocity(out[0] * 160, out[1] * 160);
    if (m.state === "dash" || m.state === "windup") { m.state = "recover"; m.stateUntil = this.time.now + 300; }
  }

  drawTelegraphs(time) {
    this.telegraph.clear();
    const P = AIM_PIXEL;
    for (const m of this.monsters.getChildren()) {
      if (m.state !== "windup") continue;
      const progress = 1 - (m.stateUntil - time) / m.T.windup;
      const len = (m.T.dashSpeed * m.T.dashTime) / 1000;
      const reach = Math.min(len, this.wallDistance(m.x, m.y, m.dashDir.x, m.dashDir.y, len));
      this.telegraph.fillStyle(m.T.color, 0.25 + 0.55 * progress);
      for (let d = 18; d < reach; d += 10) {
        this.telegraph.fillRect(Math.floor((m.x + m.dashDir.x * d) / P) * P, Math.floor((m.y + m.dashDir.y * d) / P) * P, P, P);
      }
    }
  }

  // ---------- Main loop ----------
  update(time, delta) {
    const k = this.keys;
    if (this.over) {
      if (Phaser.Input.Keyboard.JustDown(k.R)) this.scene.restart();
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(k.ESC)) this.toggleMenu();
    if (this.paused) return;
    const dt = delta / 1000;
    this.playerInHub = Phaser.Geom.Rectangle.Contains(this.hubRect, this.player.x, this.player.y);

    // --- Movement + dash ---
    let ix = 0, iy = 0;
    if (k.A.isDown || k.LEFT.isDown) ix -= 1;
    if (k.D.isDown || k.RIGHT.isDown) ix += 1;
    if (k.W.isDown || k.UP.isDown) iy -= 1;
    if (k.S.isDown || k.DOWN.isDown) iy += 1;
    const input = new Phaser.Math.Vector2(ix, iy).normalize();

    const pointer = this.input.activePointer;
    const rightDown = pointer.rightButtonDown();
    const dashPressed = Phaser.Input.Keyboard.JustDown(k.SHIFT) || (rightDown && !this.prevRight);
    this.prevRight = rightDown;
    if (dashPressed && time >= this.dashReadyAt) {
      this.dashDir.copy(ix || iy ? input : this.aim);
      this.dashUntil = time + DASH_TIME;
      this.dashReadyAt = time + DASH_COOLDOWN;
      this.invulnUntil = Math.max(this.invulnUntil, time + DASH_INVULN);
    }

    if (time < this.dashUntil) {
      this.player.body.setVelocity(this.dashDir.x * DASH_SPEED, this.dashDir.y * DASH_SPEED);
      if (time - this.lastGhost > 30) { // afterimages
        this.lastGhost = time;
        const ghost = this.add.image(this.player.x, this.player.y, "catSitting")
          .setDisplaySize(PLAYER_SIZE, PLAYER_SIZE).setTint(0xff9fd6).setAlpha(0.5).setDepth(9);
        this.tweens.add({ targets: ghost, alpha: 0, duration: 200, onComplete: () => ghost.destroy() });
      }
    } else if (time < this.knockUntil) {
      this.player.body.setVelocity(this.knockVel.x, this.knockVel.y);
    } else {
      // Ease toward the target velocity: quick to start, short slide to stop,
      // extra grip when reversing. Dash and knockback also ease out this way.
      const speed = PLAYER_SPEED * (1 - CARRY_SLOWDOWN * this.carried.length);
      const vel = this.player.body.velocity;
      const target = new Phaser.Math.Vector2(input.x * speed, input.y * speed);
      let rate = (ix || iy) ? PLAYER_ACCEL : PLAYER_DECEL;
      if (vel.x * target.x + vel.y * target.y < 0) rate *= PLAYER_TURN_BOOST;
      if (vel.length() > speed + 1) rate = Math.max(rate, PLAYER_DECEL * 1.8); // coming out of a dash
      const diff = target.clone().subtract(vel);
      const maxStep = rate * dt;
      if (diff.length() > maxStep) diff.setLength(maxStep);
      this.player.body.setVelocity(vel.x + diff.x, vel.y + diff.y);
    }
    // Face the way you're moving.
    if (Math.abs(this.player.body.velocity.x) > 20) this.player.setFlipX(this.player.body.velocity.x < 0);
    // Blink while invulnerable after a hit.
    this.player.setAlpha(time < this.invulnUntil && time >= this.dashUntil && Math.floor(time / 80) % 2 ? 0.4 : 1);

    this.updateAim();

    // --- Shooting with heat ---
    if (this.overheated) {
      this.heat -= OVERHEAT_COOL_PER_SEC * dt;
      if (this.heat <= 0) { this.heat = 0; this.overheated = false; }
    } else {
      this.heat = Math.max(0, this.heat - HEAT_COOL_PER_SEC * dt);
    }
    const firing = pointer.leftButtonDown() || k.SPACE.isDown;
    if (firing && !this.overheated && time - this.lastShot >= FIRE_COOLDOWN) {
      this.shoot();
      this.lastShot = time;
      this.heat += HEAT_PER_SHOT;
      if (this.heat >= 100) {
        this.heat = 100;
        this.overheated = true;
        this.impactBurst(this.player.x + this.aim.x * PLAYER_RADIUS, this.player.y + this.aim.y * PLAYER_RADIUS, 0, 0, COLORS.overheat, 6);
      }
    }
    this.drawHeatBar();

    // --- Monsters ---
    if (time >= this.nextFlowAt) { this.updateFlow(); this.nextFlowAt = time + 200; }
    for (const m of this.monsters.getChildren()) {
      this.updateMonster(m, time);
      this.keepOutOfHub(m);
      if (Phaser.Math.Distance.Between(m.x, m.y, this.player.x, this.player.y) <= m.T.radius + PLAYER_RADIUS) {
        this.hurtPlayer(m.T.damage, m.x, m.y, time);
      }
    }
    this.drawTelegraphs(time);
    if (time >= this.nextSpawn) {
      if (this.monsters.getLength() < MAX_MONSTERS) {
        const spot = this.pickSpawnPoint(Math.random, false);
        if (spot) this.spawnMonster(this.chooseMonsterType(spot.district, Math.random), spot.x, spot.y);
      }
      this.nextSpawn = time + Math.max(SPAWN_INTERVAL_MIN,
        SPAWN_INTERVAL - this.banked * SPAWN_SPEEDUP_PER_FISH - this.carried.length * CARRY_SPAWN_SPEEDUP);
    }

    // --- Projectiles ---
    for (const orb of this.orbs.getChildren().slice()) {
      if (Phaser.Math.Distance.Between(orb.x, orb.y, this.player.x, this.player.y) <= PLAYER_RADIUS + orb.radius) {
        this.hurtPlayer(orb.damage, orb.x, orb.y, time);
        this.impactBurst(orb.x, orb.y, 0, 0, MONSTER_TYPES.spitter.color);
        orb.destroy();
      }
    }
    for (const bullet of this.bullets.getChildren().slice()) {
      const orb = this.orbs.getChildren().find((o) =>
        Phaser.Math.Distance.Between(bullet.x, bullet.y, o.x, o.y) <= BULLET_RADIUS + o.radius + 2);
      if (orb) { // shoot orbs out of the air
        this.impactBurst(orb.x, orb.y, 0, 0, MONSTER_TYPES.spitter.color);
        orb.destroy();
        bullet.destroy();
        continue;
      }
      const hit = this.monsters.getChildren().find((m) =>
        Phaser.Math.Distance.Between(bullet.x, bullet.y, m.x, m.y) <= m.T.radius + BULLET_RADIUS);
      if (hit) {
        bullet.destroy();
        this.damageMonster(hit, bullet.dir, time);
      }
    }
    if (this.over) return;

    // --- Items ---
    const near = this.nearestItemInRange();
    if (near !== this.target) {
      if (this.target) this.resetItemLook(this.target);
      if (near) {
        near.setTint(0xffff99);
        near.setScale(near.originalScaleX * 1.2, near.originalScaleY * 1.2);
      }
      this.target = near;
    }
    if (near && Phaser.Input.Keyboard.JustDown(k.E)) this.pickUp(near);
    this.updateCarriedTrail();

    // --- Home Base: bank fish on the den, heal anywhere inside ---
    if (this.carried.length && Phaser.Math.Distance.Between(this.player.x, this.player.y, this.den.x, this.den.y) <= DEN_RADIUS) {
      this.bankFish();
    }
    if (this.playerInHub && this.health < PLAYER_HEALTH) {
      const before = Math.ceil(this.health);
      this.health = Math.min(PLAYER_HEALTH, this.health + HUB_HEAL_PER_SEC * dt);
      if (Math.ceil(this.health) !== before) this.updateHud();
    }
    this.updateDistrictLabel();
    this.updatePopup();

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