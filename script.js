// =============================================
// SNACK MAN - Fixed: Open Mazes + Enemy Bug Fix
// =============================================

const ROWS   = 10;
const COLS   = 10;
const WALL   = 1;
const PLAYER = 2;
const ENEMY  = 3;
const POINT  = 0;
const EMPTY  = -1;

const DIR_DELTA = {
    up:    [-1,  0],
    down:  [ 1,  0],
    left:  [ 0, -1],
    right: [ 0,  1]
};
const ALL_DIRS = ['up', 'down', 'left', 'right'];

// --- Game State ---
let gameStarted    = false;
let playerMoved    = false;  // enemies frozen until first move
let gameOver       = false;
let score          = 0;
let lives          = 3;
let isHit          = false;
let level          = 1;
let playerRow      = 1;
let playerCol      = 1;
let currentBtnDir  = null;
let moveInterval   = null;
let enemyIntervals = [];
let keyState       = { up: false, down: false, left: false, right: false };

// --- DOM ---
const main          = document.querySelector('main');
const scoreDisplay  = document.querySelector('.score p');
const livesUl       = document.querySelector('.lives ul');
const startDiv      = document.querySelector('.startDiv');
const leaderboardOl = document.querySelector('.leaderboard ol');

// Level display
const lvlP = document.createElement('p');
lvlP.id = 'levelDisplay';
lvlP.style.cssText = 'font-size:0.6em; margin-top:0.3em;';
document.querySelector('.score').appendChild(lvlP);

// =============================================
// MAZE LAYOUTS
// =============================================

// Multiple hand-crafted open mazes for variety
// 0=point, 1=wall, 2=player start — enemies placed dynamically
const MAZE_TEMPLATES = [
    // Maze 1 - original style
    [
        [1,1,1,1,1,1,1,1,1,1],
        [1,2,0,0,0,0,0,0,0,1],
        [1,0,1,1,0,1,1,1,0,1],
        [1,0,1,0,0,0,0,1,0,1],
        [1,0,0,0,1,1,0,0,0,1],
        [1,0,1,0,1,1,0,1,0,1],
        [1,0,1,0,0,0,0,1,0,1],
        [1,0,1,1,0,1,1,1,0,1],
        [1,0,0,0,0,0,0,0,0,1],
        [1,1,1,1,1,1,1,1,1,1]
    ],
    // Maze 2 - more open
    [
        [1,1,1,1,1,1,1,1,1,1],
        [1,2,0,0,0,1,0,0,0,1],
        [1,0,1,0,0,0,0,1,0,1],
        [1,0,0,0,1,0,1,0,0,1],
        [1,1,0,1,0,0,0,1,0,1],
        [1,0,0,0,0,1,0,0,0,1],
        [1,0,1,0,1,0,0,1,0,1],
        [1,0,0,0,0,0,1,0,0,1],
        [1,0,1,0,0,0,0,0,0,1],
        [1,1,1,1,1,1,1,1,1,1]
    ],
    // Maze 3 - spiral-ish
    [
        [1,1,1,1,1,1,1,1,1,1],
        [1,2,0,0,0,0,0,0,0,1],
        [1,0,1,1,1,1,1,1,0,1],
        [1,0,1,0,0,0,0,1,0,1],
        [1,0,1,0,1,1,0,1,0,1],
        [1,0,1,0,1,0,0,1,0,1],
        [1,0,1,0,0,0,1,1,0,1],
        [1,0,1,0,1,0,0,0,0,1],
        [1,0,0,0,0,0,1,0,0,1],
        [1,1,1,1,1,1,1,1,1,1]
    ],
    // Maze 4 - cross style (harder)
    [
        [1,1,1,1,1,1,1,1,1,1],
        [1,2,0,1,0,0,1,0,0,1],
        [1,0,0,0,0,0,0,0,0,1],
        [1,1,0,1,0,1,0,1,1,1],
        [1,0,0,0,0,0,0,0,0,1],
        [1,0,1,0,1,0,1,0,0,1],
        [1,0,0,0,0,0,0,0,0,1],
        [1,1,0,1,0,1,0,1,1,1],
        [1,0,0,0,0,0,0,0,0,1],
        [1,1,1,1,1,1,1,1,1,1]
    ],
    // Maze 5 - open field with pillars (even harder)
    [
        [1,1,1,1,1,1,1,1,1,1],
        [1,2,0,0,0,0,0,0,0,1],
        [1,0,0,1,0,0,1,0,0,1],
        [1,0,0,0,0,0,0,0,0,1],
        [1,0,1,0,0,0,0,1,0,1],
        [1,0,0,0,0,0,0,0,0,1],
        [1,0,0,1,0,0,1,0,0,1],
        [1,0,0,0,0,0,0,0,0,1],
        [1,0,0,0,1,1,0,0,0,1],
        [1,1,1,1,1,1,1,1,1,1]
    ]
];

let maze = [];
// Track which cells had POINT before an enemy stepped on them
// so we don't lose dots from the count
let enemyOverlayDots = new Set(); // "r,c" keys

function cloneMaze(src) {
    return src.map(r => [...r]);
}

function getMazeTemplate() {
    // Cycle through templates; after all 5, repeat last (open pillars) forever
    const idx = Math.min(level - 1, MAZE_TEMPLATES.length - 1);
    return MAZE_TEMPLATES[idx];
}

function initMaze() {
    maze = cloneMaze(getMazeTemplate());
    enemyOverlayDots = new Set();

    // Strip any pre-placed enemies (templates shouldn't have them but just in case)
    for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++)
            if (maze[r][c] === ENEMY) maze[r][c] = POINT;

    // Collect free point cells, avoid player start [1][1]
    const free = [];
    for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++)
            if (maze[r][c] === POINT && !(r === 1 && c === 1))
                free.push([r, c]);

    free.sort(() => Math.random() - 0.5);

    const numEnemies = Math.min(level, free.length);
    for (let i = 0; i < numEnemies; i++) {
        maze[free[i][0]][free[i][1]] = ENEMY;
    }

    playerRow = 1;
    playerCol = 1;
    maze[1][1] = PLAYER;
}

// =============================================
// RENDER MAZE
// =============================================

function renderMaze() {
    main.innerHTML = '';
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            const cell = document.createElement('div');
            cell.classList.add('block');
            cell.dataset.row = r;
            cell.dataset.col = c;
            const val = maze[r][c];

            if (val === WALL) {
                cell.classList.add('wall');
            } else if (val === PLAYER) {
                cell.classList.add('player-cell');
                const pac = document.createElement('div');
                pac.id = 'pacman';
                pac.classList.add('pacman');
                const mouth = document.createElement('div');
                mouth.classList.add('mouth', 'right');
                pac.appendChild(mouth);
                cell.appendChild(pac);
            } else if (val === ENEMY) {
                // Enemy on top — but this cell originally had a POINT
                // We mark it so the dot count stays correct
                enemyOverlayDots.add(r + ',' + c);
                const e = document.createElement('div');
                e.classList.add('enemy');
                cell.appendChild(e);
            } else if (val === POINT) {
                const d = document.createElement('div');
                d.classList.add('point');
                cell.appendChild(d);
            }

            main.appendChild(cell);
        }
    }
}

function getCell(r, c) {
    return main.querySelector(`.block[data-row="${r}"][data-col="${c}"]`);
}

// =============================================
// LIVES & SCORE
// =============================================

function renderLives() {
    livesUl.innerHTML = '';
    for (let i = 0; i < lives; i++) {
        const li = document.createElement('li');
        livesUl.appendChild(li);
    }
}

function updateScore(add) {
    score += add;
    scoreDisplay.textContent = score;
}

function updateLevelDisplay() {
    lvlP.textContent = 'LVL: ' + level;
}

// =============================================
// LEADERBOARD
// =============================================

function getLeaderboard() {
    try { return JSON.parse(localStorage.getItem('snackman_lb') || '[]'); }
    catch { return []; }
}

function addScore(name, s) {
    let board = getLeaderboard();
    board.push({ name, score: s });
    board.sort((a, b) => b.score - a.score);
    board = board.slice(0, 5);
    localStorage.setItem('snackman_lb', JSON.stringify(board));
}

function renderLeaderboard() {
    const board = getLeaderboard();
    leaderboardOl.innerHTML = '';
    if (!board.length) {
        const li = document.createElement('li');
        li.textContent = 'No scores yet';
        leaderboardOl.appendChild(li);
        return;
    }
    board.forEach(entry => {
        const li = document.createElement('li');
        const name = String(entry.name).substring(0, 8).padEnd(8, '.');
        li.textContent = name + entry.score;
        leaderboardOl.appendChild(li);
    });
}

// =============================================
// PLAYER MOVEMENT
// =============================================

function movePlayer(dir) {
    if (!gameStarted || gameOver || isHit) return;

    const [dr, dc] = DIR_DELTA[dir];
    const nr = playerRow + dr;
    const nc = playerCol + dc;

    // Update mouth direction
    const pac = document.getElementById('pacman');
    if (pac) {
        const mouthEl = pac.querySelector('div');
        if (mouthEl) mouthEl.className = 'mouth ' + dir;
    }

    if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;

    const target = maze[nr][nc];
    if (target === WALL) return;
    if (target === ENEMY) { handleHit(); return; }

    const oldCell = getCell(playerRow, playerCol);
    const newCell = getCell(nr, nc);
    if (!oldCell || !newCell || !pac) return;

    // Collect point
    if (target === POINT) {
        updateScore(10);
        const dot = newCell.querySelector('.point');
        if (dot) dot.remove();
    }

    // If player moves onto a cell an enemy was covering (dot underneath),
    // that dot is now gone — remove from overlay tracking
    const key = nr + ',' + nc;
    if (enemyOverlayDots.has(key)) {
        enemyOverlayDots.delete(key);
        // It's an enemy cell — treat as hit
        handleHit();
        return;
    }

    // Update maze array
    maze[playerRow][playerCol] = EMPTY;
    maze[nr][nc] = PLAYER;

    // Move DOM
    oldCell.classList.remove('player-cell');
    pac.remove(); // detach from old cell

    newCell.innerHTML = ''; // clear dot/empty
    newCell.classList.add('player-cell');
    newCell.appendChild(pac);

    playerRow = nr;
    playerCol = nc;

    checkWin();
}

// =============================================
// ENEMY MOVEMENT — KEY FIX: preserve dot state
// =============================================

function getEnemyPosition(enemyEl) {
    const cell = enemyEl.closest('.block');
    if (!cell) return null;
    return { row: parseInt(cell.dataset.row), col: parseInt(cell.dataset.col) };
}

function startEnemies() {
    stopEnemies();
    const speed = Math.max(200, 500 - (level - 1) * 40);

    main.querySelectorAll('.enemy').forEach(enemy => {
        let dir = ALL_DIRS[Math.floor(Math.random() * 4)];
        const id = setInterval(() => {
            if (gameOver) return;
            dir = moveEnemy(enemy, dir);
        }, speed);
        enemyIntervals.push(id);
    });
}

function stopEnemies() {
    enemyIntervals.forEach(id => clearInterval(id));
    enemyIntervals = [];
}

function moveEnemy(enemy, currentDir) {
    if (!playerMoved) return currentDir;  // frozen until player moves
    if (!enemy.isConnected) return currentDir;

    const pos = getEnemyPosition(enemy);
    if (!pos) return currentDir;
    const { row, col } = pos;

    const tryDirs = [currentDir, ...ALL_DIRS.filter(d => d !== currentDir).sort(() => Math.random() - 0.5)];

    for (const d of tryDirs) {
        const [dr, dc] = DIR_DELTA[d];
        const nr = row + dr, nc = col + dc;

        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
        if (maze[nr][nc] === WALL) continue;
        if (maze[nr][nc] === ENEMY) continue; // don't stack enemies

        const targetCell = getCell(nr, nc);
        if (!targetCell) continue;

        // Hit player
        if (nr === playerRow && nc === playerCol) {
            handleHit();
            return d;
        }

        // --- FIX: remember if target cell has a dot before enemy steps on it ---
        const targetHadDot = (maze[nr][nc] === POINT);
        const newKey = nr + ',' + nc;

        // --- FIX: restore dot in OLD cell if enemy was covering one ---
        const oldKey = row + ',' + col;
        if (enemyOverlayDots.has(oldKey)) {
            // Enemy leaving — restore the point dot in old cell DOM
            enemyOverlayDots.delete(oldKey);
            maze[row][col] = POINT; // restore in maze
            const dot = document.createElement('div');
            dot.classList.add('point');
            const oldCell = getCell(row, col);
            if (oldCell) oldCell.appendChild(dot);
        } else {
            maze[row][col] = EMPTY;
        }

        // Enemy moves to new cell
        if (targetHadDot) {
            // Enemy is covering a dot — track it
            enemyOverlayDots.add(newKey);
            maze[nr][nc] = ENEMY; // enemy on top, dot hidden but not lost
        } else {
            maze[nr][nc] = ENEMY;
        }

        // DOM: move enemy element
        enemy.remove();
        targetCell.innerHTML = ''; // clear any dot (enemy covers it visually)
        targetCell.appendChild(enemy);

        return d;
    }

    return currentDir;
}

// =============================================
// HIT / DEATH + RESPAWN
// =============================================

function handleHit() {
    if (isHit || gameOver) return;

    isHit = true;
    lives--;
    renderLives();

    const pac = document.getElementById('pacman');

    if (lives <= 0) {
        // No lives left — death animation then game over
        gameOver = true;
        stopEnemies();
        clearInterval(moveInterval);
        moveInterval = null;
        if (pac) pac.classList.add('dead');
        setTimeout(endGame, 1500);
    } else {
        // Still has lives — hit animation then respawn at starting point
        if (pac) pac.classList.add('hit');
        setTimeout(respawnPlayer, 1500);
    }
}

function respawnPlayer() {
    // Remove pacman from wherever it currently is
    const pac = document.getElementById('pacman');
    if (pac) {
        const oldCell = pac.closest('.block');
        if (oldCell) oldCell.classList.remove('player-cell');
        pac.remove();
    }

    // Clear old maze position
    maze[playerRow][playerCol] = EMPTY;

    // Reset to starting position [1][1]
    playerRow = 1;
    playerCol = 1;
    maze[1][1] = PLAYER;

    // Build fresh pacman at the start cell
    const startCell = getCell(1, 1);
    if (startCell) {
        startCell.innerHTML = '';        // clear any dot sitting at spawn
        startCell.classList.add('player-cell');

        const newPac = document.createElement('div');
        newPac.id = 'pacman';
        newPac.classList.add('pacman');
        const mouth = document.createElement('div');
        mouth.className = 'mouth right';
        newPac.appendChild(mouth);
        startCell.appendChild(newPac);
    }

    playerMoved = false;  // freeze enemies until player moves again
    isHit = false;   // allow movement again
}

function endGame() {
    stopEnemies();
    clearInterval(moveInterval);
    moveInterval = null;
    setTimeout(() => {
        const name = (prompt('Game Over!\nEnter your name:', 'Player') || 'Player').trim() || 'Player';
        addScore(name, score);
        renderLeaderboard();
        showOverlay('Game Over!', true);
    }, 200);
}

// =============================================
// WIN CHECK — FIX: count dots correctly
// =============================================

function countRemainingDots() {
    // Count POINT cells in maze array PLUS dots hidden under enemies
    let count = 0;
    for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++)
            if (maze[r][c] === POINT) count++;
    count += enemyOverlayDots.size; // dots hidden under enemies still exist!
    return count;
}

function checkWin() {
    if (countRemainingDots() === 0) {
        gameOver = true;
        stopEnemies();
        clearInterval(moveInterval);
        moveInterval = null;
        setTimeout(nextLevel, 500);
    }
}

// =============================================
// LEVELS
// =============================================

function nextLevel() {
    level++;
    gameOver = false;
    isHit = false;
    showOverlay('Level ' + level + '!', false, 1800, () => startLevel());
}

// =============================================
// OVERLAY
// =============================================

function removeOverlay() {
    const o = document.getElementById('overlay');
    if (o) o.remove();
}

function showOverlay(msg, showRestart, autoMs, onAuto) {
    removeOverlay();
    const overlay = document.createElement('div');
    overlay.id = 'overlay';
    overlay.style.cssText = `
        position:fixed; top:0; left:0; width:100%; height:100%;
        background:rgba(0,0,0,0.85); display:flex; flex-direction:column;
        align-items:center; justify-content:center; z-index:300;
    `;

    const h = document.createElement('h1');
    h.textContent = msg;
    h.style.cssText = `font-size:2em; text-align:center; margin-bottom:20px;
        font-family:'Press Start 2P',cursive; color:white;`;
    overlay.appendChild(h);

    if (showRestart) {
        const btn = document.createElement('button');
        btn.textContent = 'Restart?';
        btn.style.cssText = `
            font-family:'Press Start 2P',cursive; font-size:1em;
            padding:15px 30px; cursor:pointer; background:#222;
            color:white; border:2px solid #fff; border-radius:10px; margin-top:10px;
        `;
        btn.addEventListener('click', () => { removeOverlay(); restartGame(); });
        overlay.appendChild(btn);
    }

    document.body.appendChild(overlay);
    if (autoMs && onAuto) setTimeout(() => { removeOverlay(); onAuto(); }, autoMs);
}

// =============================================
// GAME FLOW
// =============================================

function startLevel() {
    gameOver = false;
    isHit    = false;
    keyState = { up:false, down:false, left:false, right:false };
    currentBtnDir = null;
    playerMoved   = false;  // freeze enemies until first input
    initMaze();
    renderMaze();
    renderLives();
    updateLevelDisplay();
    startMoveLoop();
    startEnemies();
}

function startGame() {
    gameStarted = true;
    score = 0; lives = 3; level = 1;
    updateScore(0);
    startDiv.style.display = 'none';
    renderLeaderboard();
    startLevel();
}

function restartGame() {
    stopEnemies();
    clearInterval(moveInterval);
    moveInterval = null;
    score = 0; lives = 3; level = 1;
    gameOver = false; isHit = false; currentBtnDir = null; playerMoved = false;
    updateScore(0);
    startLevel();
}

// =============================================
// GAME LOOP
// =============================================

function startMoveLoop() {
    clearInterval(moveInterval);
    moveInterval = setInterval(() => {
        if (!gameStarted || gameOver || isHit) return;
        if      (currentBtnDir)  movePlayer(currentBtnDir);
        else if (keyState.up)    movePlayer('up');
        else if (keyState.down)  movePlayer('down');
        else if (keyState.left)  movePlayer('left');
        else if (keyState.right) movePlayer('right');
    }, 150);
}

// =============================================
// INPUT
// =============================================

document.addEventListener('keydown', e => {
    if (!gameStarted || gameOver) return;
    const map = { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right' };
    if (map[e.key]) {
        keyState[map[e.key]] = true;
        currentBtnDir = null;
        playerMoved = true;   // unfreeze enemies
        e.preventDefault();
    }
});
document.addEventListener('keyup', e => {
    const map = { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right' };
    if (map[e.key]) keyState[map[e.key]] = false;
});

// On-screen buttons
const btnDirMap = { lbttn:'left', ubttn:'up', rbttn:'right', dbttn:'down' };
for (const [id, dir] of Object.entries(btnDirMap)) {
    document.getElementById(id).addEventListener('click', () => {
        currentBtnDir = (currentBtnDir === dir) ? null : dir;
        keyState = { up:false, down:false, left:false, right:false };
        playerMoved = true;   // unfreeze enemies
    });
}

// Start button
document.querySelector('.startDiv .start').addEventListener('click', startGame);

// =============================================
// INIT
// =============================================
renderLeaderboard();