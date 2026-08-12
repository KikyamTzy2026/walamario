// =====================================================
// ALAW MARIO ONLINE - LEVEL DATA
// =====================================================
// Tile codes:
// 0 empty, 1 ground, 2 brick, 3 question, 4 pipe, 5 flag pole, 6 coin, 7 goomba spawn

export const TILE = 32;
export const LEVEL_ROWS = 15;

// Compact level: width in tiles ~ 120 for a decent race
export function buildLevel() {
  const W = 120;
  const H = LEVEL_ROWS;
  const grid = Array.from({ length: H }, () => Array(W).fill(0));

  // Ground
  for (let x = 0; x < W; x++) {
    grid[H - 1][x] = 1;
    grid[H - 2][x] = 1;
  }

  // Gaps
  const gaps = [[18, 21], [38, 42], [62, 66], [88, 92]];
  gaps.forEach(([a, b]) => {
    for (let x = a; x <= b; x++) {
      grid[H - 1][x] = 0;
      grid[H - 2][x] = 0;
    }
  });

  // Platforms
  const plats = [
    [8, 12, 10], [24, 28, 9], [32, 36, 7], [45, 50, 10],
    [55, 58, 8], [70, 75, 9], [80, 84, 7], [95, 100, 10],
    [105, 110, 8]
  ];
  plats.forEach(([x0, x1, y]) => {
    for (let x = x0; x <= x1; x++) grid[y][x] = 2;
  });

  // Question blocks
  [[10, 9], [26, 8], [34, 6], [48, 9], [72, 8], [82, 6], [97, 9]].forEach(([x, y]) => {
    grid[y][x] = 3;
  });

  // Pipes
  [[15, H - 4], [50, H - 5], [78, H - 4], [102, H - 5]].forEach(([x, top]) => {
    for (let y = top; y < H - 2; y++) {
      grid[y][x] = 4;
      grid[y][x + 1] = 4;
    }
  });

  // Coins floating
  const coinSpots = [
    [9, 8], [11, 8], [25, 7], [27, 7], [33, 5], [35, 5],
    [46, 8], [47, 8], [49, 8], [56, 6], [71, 7], [73, 7],
    [81, 5], [83, 5], [96, 8], [98, 8], [106, 6], [108, 6]
  ];
  coinSpots.forEach(([x, y]) => { if (grid[y][x] === 0) grid[y][x] = 6; });

  // Flag at end
  for (let y = 4; y < H - 2; y++) grid[y][W - 5] = 5;
  grid[4][W - 4] = 5; // flag tip marker

  // Goomba spawn markers (y = standing on ground)
  const goombaX = [12, 22, 30, 44, 52, 60, 68, 76, 86, 94, 108];
  const enemies = goombaX.map((x) => ({
    x: x * TILE + TILE / 2,
    y: (H - 3) * TILE,
    vx: -40,
    alive: true
  }));

  return { grid, W, H, enemies, flagX: (W - 5) * TILE };
}

export function tileAt(grid, tx, ty) {
  if (ty < 0 || ty >= grid.length || tx < 0 || tx >= grid[0].length) return 1;
  return grid[ty][tx];
}

export function isSolid(t) {
  return t === 1 || t === 2 || t === 3 || t === 4;
}
