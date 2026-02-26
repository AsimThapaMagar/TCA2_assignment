// =============================================
// SNACK MAN - Enhanced: Sound Effects + Power-Up
// =============================================

const ROWS    = 10;
const COLS    = 10;
const WALL    = 1;
const PLAYER  = 2;
const ENEMY   = 3;
const POINT   = 0;
const EMPTY   = -1;
const POWERUP = 4; // NEW: power-up cell type

const DIR_DELTA = {
    up:    [-1,  0],
    down:  [ 1,  0],
    left:  [ 0, -1],
    right: [ 0,  1]
};
const ALL_DIRS = ['up', 'down', 'left', 'right'];

// --- Game State ---
let gameStarted    = false;
let playerMoved    = false;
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

// --- Power-Up State ---
let isInvincible      = false;
let invincibleTimeout = null;
const POWERUP_DURATION = 7000; // 7 seconds of invincibility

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

// Power-up status display
const powerUpDisplay = document.createElement('p');
powerUpDisplay.id = 'powerUpDisplay';
powerUpDisplay.style.cssText = 'font-size:0.45em; margin-top:0.3em; color: #ff0; min-height:1.2em;';
document.querySelector('.score').appendChild(powerUpDisplay);

// =============================================
// FEATURE 1: SOUND EFFECTS (Web Audio API)
// No external files — all sounds generated in-browser
// =============================================

const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;

function getAudioCtx() {
    // AudioContext must be created/resumed on user gesture
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
}

/**
 * Core sound player: plays a tone with envelope shaping.
 * @param {number}   freq       - Base frequency in Hz
 * @param {string}   type       - Oscillator type: 'sine'|'square'|'sawtooth'|'triangle'
 * @param {number}   duration   - Duration in seconds
 * @param {number}   vol        - Volume 0–1
 * @param {number[]} freqSweep  - Optional [startFreq, endFreq] for pitch sweep
 */
function playTone(freq, type = 'square', duration = 0.1, vol = 0.15, freqSweep = null) {
    try {
        const ctx  = getAudioCtx();
        const osc  = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.type = type;
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        if (freqSweep) {
            osc.frequency.linearRampToValueAtTime(freqSweep[1], ctx.currentTime + duration);
        }

        gain.gain.setValueAtTime(vol, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + duration);
    } catch (e) {
        // Silently fail if audio is unavailable
    }
}

// Named sound effects
const SFX = {
    // Classic rising blip when eating a dot
    collectDot() {
        playTone(440, 'square', 0.06, 0.12, [440, 880]);
    },

    // Fanfare when picking up power-up (3-note ascending)
    collectPowerUp() {
        playTone(523, 'square', 0.1, 0.2);
        setTimeout(() => playTone(659, 'square', 0.1, 0.2), 100);
        setTimeout(() => playTone(784, 'square', 0.15, 0.25), 200);
    },

    // Invincibility mode eating an enemy — satisfying crunch
    eatEnemy() {
        playTone(600, 'sawtooth', 0.05, 0.3);
        setTimeout(() => playTone(300, 'sawtooth', 0.1, 0.3), 50);
    },

    // Player takes a hit — descending buzz
    hit() {
        playTone(300, 'sawtooth', 0.08, 0.3, [300, 100]);
        setTimeout(() => playTone(150, 'sawtooth', 0.12, 0.25, [150, 80]), 80);
    },

    // Death — slow descending sweep
    death() {
        playTone(440, 'sawtooth', 0.15, 0.3, [440, 55]);
        setTimeout(() => playTone(220, 'sawtooth', 0.2, 0.3, [220, 55]), 150);
        setTimeout(() => playTone(110, 'sawtooth', 0.3, 0.25, [110, 40]), 350);
    },

    // Level complete — cheerful ascending arpeggio
    levelComplete() {
        const notes = [523, 659, 784, 1047];
        notes.forEach((n, i) => setTimeout(() => playTone(n, 'square', 0.15, 0.2), i * 120));
    },

    // Game start — quick two-tone jingle
    gameStart() {
        playTone(440, 'square', 0.12, 0.18);
        setTimeout(() => playTone(660, 'square', 0.18, 0.2), 130);
    },

    // Power-up wearing off — warning beeps
    powerUpWarning() {
        playTone(880, 'square', 0.05, 0.1);
        setTimeout(() => playTone(880, 'square', 0.05, 0.1), 120);
        setTimeout(() => playTone(880, 'square', 0.05, 0.1), 240);
    }
};

// =============================================
// MAZE LAYOUTS
// =============================================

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
let enemyOverlayDots = new Set();

function cloneMaze(src) {
    return src.map(r => [...r]);
}

function getMazeTemplate() {
    const idx = Math.min(level - 1, MAZE_TEMPLATES.length - 1);
    return MAZE_TEMPLATES[idx];
}

// =============================================
// FEATURE 2: POWER-UP SYSTEM
// A glowing cherry spawns each level. Collecting
// it grants 7 seconds of invincibility — enemies
// flash and can be eaten for bonus points.
// =============================================

/**
 * Places one power-up cherry in a random free cell
 * (not the player start, not a wall, not an enemy).
 */
function placePowerUp() {
    const freeCells = [];
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            if (maze[r][c] === POINT && !(r === 1 && c === 1)) {
                freeCells.push([r, c]);
            }
        }
    }
    if (!freeCells.length) return;

    // Pick a random free cell, preferring cells far from the player start
    freeCells.sort((a, b) => {
        const distA = Math.abs(a[0] - 1) + Math.abs(a[1] - 1);
        const distB = Math.abs(b[0] - 1) + Math.abs(b[1] - 1);
        return distB - distA; // furthest first
    });

    // Take one of the top 5 furthest cells at random to add variety
    const top = freeCells.slice(0, Math.min(5, freeCells.length));
    const pick = top[Math.floor(Math.random() * top.length)];
    maze[pick[0]][pick[1]] = POWERUP;
}

/**
 * Creates the DOM element for a power-up (glowing cherry 🍒 style).
 */
function createPowerUpElement() {
    const el = document.createElement('div');
    el.classList.add('powerup');
    el.style.cssText = `
        width: 70%; height: 70%;
        background: radial-gradient(circle at 35% 35%, #ff6, #f90);
        border-radius: 50%;
        box-shadow: 0 0 8px 3px #ff0, 0 0 16px 6px #f80;
        animation: powerupPulse 0.8s ease-in-out infinite alternate;
        flex-shrink: 0;
    `;
    return el;
}

/**
 * Activates invincibility mode.
 * - Pacman turns blue/flashing
 * - Enemies flash to show they're vulnerable
 * - After POWERUP_DURATION ms, deactivate
 */
function activatePowerUp() {
    // Clear any existing power-up timer
    if (invincibleTimeout) {
        clearTimeout(invincibleTimeout);
        invincibleTimeout = null;
    }

    isInvincible = true;
    SFX.collectPowerUp();
    updateScore(50); // bonus for collecting
    powerUpDisplay.textContent = '★ POWER UP! ★';
    powerUpDisplay.style.color = '#ff0';

    // Visual: make pacman glow blue
    const pac = document.getElementById('pacman');
    if (pac) {
        pac.style.backgroundColor = '#00f';
        pac.style.boxShadow = '0 0 10px 4px #88f';
    }

    // Visual: make enemies flash to show vulnerability
    main.querySelectorAll('.enemy').forEach(e => {
        e.style.backgroundColor = '#00f';
        e.style.animation = 'enemyVulnerable 0.4s ease-in-out infinite alternate';
    });

    // Warning beeps at 2 seconds remaining
    const warningDelay = POWERUP_DURATION - 2000;
    if (warningDelay > 0) {
        setTimeout(() => {
            if (isInvincible) {
                SFX.powerUpWarning();
                powerUpDisplay.style.color = '#f80';
                powerUpDisplay.textContent = '★ FADING... ★';
            }
        }, warningDelay);
    }

    invincibleTimeout = setTimeout(deactivatePowerUp, POWERUP_DURATION);
}

/**
 * Ends invincibility mode and restores normal visuals.
 */
function deactivatePowerUp() {
    isInvincible = false;
    invincibleTimeout = null;
    powerUpDisplay.textContent = '';

    // Restore pacman colour
    const pac = document.getElementById('pacman');
    if (pac) {
        pac.style.backgroundColor = '';
        pac.style.boxShadow = '';
    }

    // Restore enemy colour
    main.querySelectorAll('.enemy').forEach(e => {
        e.style.backgroundColor = '';
        e.style.animation = '';
    });
}

// =============================================
// INIT MAZE
// =============================================

function initMaze() {
    maze = cloneMaze(getMazeTemplate());
    enemyOverlayDots = new Set();

    // Strip any pre-placed enemies
    for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++)
            if (maze[r][c] === ENEMY) maze[r][c] = POINT;

    // Collect free cells for enemy placement
    const free = [];
    for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++)
            if (maze[r][c] === POINT && !(r === 1 && c === 1))
                free.push([r, c]);

    free.sort(() => Math.random() - 0.5);

    const numEnemies = Math.min(level, free.length - 1); // leave room for power-up
    for (let i = 0; i < numEnemies; i++) {
        maze[free[i][0]][free[i][1]] = ENEMY;
    }

    playerRow = 1;
    playerCol = 1;
    maze[1][1] = PLAYER;

    // Place one power-up per level
    placePowerUp();

    // Reset power-up state
    isInvincible = false;
    if (invincibleTimeout) { clearTimeout(invincibleTimeout); invincibleTimeout = null; }
    powerUpDisplay.textContent = '';
}

// =============================================
// RENDER MAZE
// =============================================

function renderMaze() {
    main.innerHTML = '';

    // Inject power-up animation keyframes if not already present
    if (!document.getElementById('powerup-style')) {
        const style = document.createElement('style');
        style.id = 'powerup-style';
        style.textContent = `
            @keyframes powerupPulse {
                from { transform: scale(0.85); box-shadow: 0 0 6px 2px #ff0, 0 0 12px 4px #f80; }
                to   { transform: scale(1.05); box-shadow: 0 0 12px 5px #ff0, 0 0 24px 10px #f80; }
            }
            @keyframes enemyVulnerable {
                from { background-color: #00f; opacity: 1; }
                to   { background-color: #88f; opacity: 0.7; }
            }
        `;
        document.head.appendChild(style);
    }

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
                enemyOverlayDots.add(r + ',' + c);
                const e = document.createElement('div');
                e.classList.add('enemy');
                cell.appendChild(e);
            } else if (val === POINT) {
                const d = document.createElement('div');
                d.classList.add('point');
                cell.appendChild(d);
            } else if (val === POWERUP) {
                // Power-up cherry
                cell.style.display = 'flex';
                cell.style.alignItems = 'center';
                cell.style.justifyContent = 'center';
                cell.appendChild(createPowerUpElement());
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

    // Enemy collision — check invincibility
    if (target === ENEMY) {
        if (isInvincible) {
            // EAT the enemy!
            SFX.eatEnemy();
            updateScore(200); // big bonus for eating enemy
            // Remove enemy from maze and DOM
            const enemyCell = getCell(nr, nc);
            if (enemyCell) {
                const enemyEl = enemyCell.querySelector('.enemy');
                if (enemyEl) enemyEl.remove();
                // Restore dot if enemy was covering one
                const key = nr + ',' + nc;
                if (enemyOverlayDots.has(key)) {
                    enemyOverlayDots.delete(key);
                    maze[nr][nc] = POINT;
                    const dot = document.createElement('div');
                    dot.classList.add('point');
                    enemyCell.appendChild(dot);
                } else {
                    maze[nr][nc] = EMPTY;
                }
            }
            // Don't move into that cell — let the next move do it
            return;
        } else {
            handleHit();
            return;
        }
    }

    const oldCell = getCell(playerRow, playerCol);
    const newCell = getCell(nr, nc);
    if (!oldCell || !newCell || !pac) return;

    // Collect normal point
    if (target === POINT) {
        SFX.collectDot();
        updateScore(10);
        const dot = newCell.querySelector('.point');
        if (dot) dot.remove();
    }

    // Collect power-up
    if (target === POWERUP) {
        activatePowerUp();
        // Remove the power-up element from DOM
        const puEl = newCell.querySelector('.powerup');
        if (puEl) puEl.remove();
        maze[nr][nc] = EMPTY;
    }

    // Enemy overlay collision check
    const key = nr + ',' + nc;
    if (enemyOverlayDots.has(key)) {
        if (isInvincible) {
            // Eat enemy covering this dot
            SFX.eatEnemy();
            updateScore(200);
            enemyOverlayDots.delete(key);
            const enemyEl = newCell.querySelector('.enemy');
            if (enemyEl) enemyEl.remove();
            maze[nr][nc] = EMPTY;
        } else {
            handleHit();
            return;
        }
    }

    // Update maze
    maze[playerRow][playerCol] = EMPTY;
    maze[nr][nc] = PLAYER;

    // Move DOM
    oldCell.classList.remove('player-cell');
    pac.remove();

    newCell.innerHTML = '';
    newCell.classList.add('player-cell');

    // Re-apply invincible styling if active
    if (isInvincible) {
        pac.style.backgroundColor = '#00f';
        pac.style.boxShadow = '0 0 10px 4px #88f';
    }

    newCell.appendChild(pac);

    playerRow = nr;
    playerCol = nc;

    checkWin();
}

// =============================================
// ENEMY MOVEMENT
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
    if (!playerMoved) return currentDir;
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
        if (maze[nr][nc] === ENEMY) continue;

        const targetCell = getCell(nr, nc);
        if (!targetCell) continue;

        // Enemy reaches player
        if (nr === playerRow && nc === playerCol) {
            if (isInvincible) {
                // Player eats the enemy by walking into it — enemy bounces off
                SFX.eatEnemy();
                updateScore(200);
                // Remove this enemy entirely
                enemy.remove();
                const oldKey = row + ',' + col;
                if (enemyOverlayDots.has(oldKey)) {
                    enemyOverlayDots.delete(oldKey);
                    maze[row][col] = POINT;
                    const dot = document.createElement('div');
                    dot.classList.add('point');
                    const oldCell = getCell(row, col);
                    if (oldCell) oldCell.appendChild(dot);
                } else {
                    maze[row][col] = EMPTY;
                }
                return d;
            } else {
                handleHit();
                return d;
            }
        }

        // Don't walk onto power-up cell
        if (maze[nr][nc] === POWERUP) continue;

        // Restore dot under old enemy position
        const targetHadDot = (maze[nr][nc] === POINT);
        const newKey = nr + ',' + nc;
        const oldKey = row + ',' + col;

        if (enemyOverlayDots.has(oldKey)) {
            enemyOverlayDots.delete(oldKey);
            maze[row][col] = POINT;
            const dot = document.createElement('div');
            dot.classList.add('point');
            const oldCell = getCell(row, col);
            if (oldCell) oldCell.appendChild(dot);
        } else {
            maze[row][col] = EMPTY;
        }

        if (targetHadDot) {
            enemyOverlayDots.add(newKey);
            maze[nr][nc] = ENEMY;
        } else {
            maze[nr][nc] = ENEMY;
        }

        enemy.remove();
        targetCell.innerHTML = '';
        targetCell.appendChild(enemy);

        // Apply vulnerable styling if player is invincible
        if (isInvincible) {
            enemy.style.backgroundColor = '#00f';
            enemy.style.animation = 'enemyVulnerable 0.4s ease-in-out infinite alternate';
        }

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

    // Cancel any active power-up
    if (invincibleTimeout) {
        clearTimeout(invincibleTimeout);
        invincibleTimeout = null;
        isInvincible = false;
        powerUpDisplay.textContent = '';
    }

    const pac = document.getElementById('pacman');

    if (lives <= 0) {
        gameOver = true;
        stopEnemies();
        clearInterval(moveInterval);
        moveInterval = null;
        SFX.death();
        if (pac) {
            pac.style.backgroundColor = '';
            pac.style.boxShadow = '';
            pac.classList.add('dead');
        }
        setTimeout(endGame, 1500);
    } else {
        SFX.hit();
        if (pac) {
            pac.style.backgroundColor = '';
            pac.style.boxShadow = '';
            pac.classList.add('hit');
        }
        setTimeout(respawnPlayer, 1500);
    }
}

function respawnPlayer() {
    const pac = document.getElementById('pacman');
    if (pac) {
        const oldCell = pac.closest('.block');
        if (oldCell) oldCell.classList.remove('player-cell');
        pac.remove();
    }

    maze[playerRow][playerCol] = EMPTY;

    playerRow = 1;
    playerCol = 1;
    maze[1][1] = PLAYER;

    const startCell = getCell(1, 1);
    if (startCell) {
        startCell.innerHTML = '';
        startCell.classList.add('player-cell');

        const newPac = document.createElement('div');
        newPac.id = 'pacman';
        newPac.classList.add('pacman');
        const mouth = document.createElement('div');
        mouth.className = 'mouth right';
        newPac.appendChild(mouth);
        startCell.appendChild(newPac);
    }

    playerMoved = false;
    isHit = false;
}

function endGame() {
    stopEnemies();
    clearInterval(moveInterval);
    moveInterval = null;
    isInvincible = false;
    powerUpDisplay.textContent = '';
    // Short delay so death animation is visible before prompt appears
    setTimeout(() => {
        const name = (prompt('Game Over!\nEnter your name to save your score:', 'Player') || 'Player').trim() || 'Player';
        addScore(name, score);
        renderLeaderboard();
        showOverlay('Game Over!  Score: ' + score, true);
    }, 200);
}

// =============================================
// WIN CHECK
// =============================================

function countRemainingDots() {
    let count = 0;
    for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++)
            if (maze[r][c] === POINT) count++;
    count += enemyOverlayDots.size;
    return count;
}

function checkWin() {
    if (countRemainingDots() === 0) {
        gameOver = true;
        stopEnemies();
        clearInterval(moveInterval);
        moveInterval = null;
        SFX.levelComplete();
        // Brief pause then move to next level
        setTimeout(nextLevel, 600);
    }
}

// =============================================
// LEVELS
// =============================================

function nextLevel() {
    level++;
    gameOver = false;
    isHit = false;
    isInvincible = false;
    if (invincibleTimeout) { clearTimeout(invincibleTimeout); invincibleTimeout = null; }
    powerUpDisplay.textContent = '';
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
    isInvincible = false;
    if (invincibleTimeout) { clearTimeout(invincibleTimeout); invincibleTimeout = null; }
    powerUpDisplay.textContent = '';
    keyState = { up:false, down:false, left:false, right:false };
    currentBtnDir = null;
    playerMoved   = false;
    initMaze();
    renderMaze();
    renderLives();
    updateLevelDisplay();
    startMoveLoop();
    startEnemies();
}

function startGame() {
    if (gameStarted) return; // prevent double-clicking Start
    gameStarted = true;
    score = 0; lives = 3; level = 1;
    updateScore(0);
    startDiv.style.display = 'none';
    SFX.gameStart();
    renderLeaderboard();
    startLevel();
}

function restartGame() {
    stopEnemies();
    clearInterval(moveInterval);
    moveInterval = null;
    if (invincibleTimeout) { clearTimeout(invincibleTimeout); invincibleTimeout = null; }
    score = 0; lives = 3; level = 1;
    gameStarted = true; // ensure game is still in started state
    gameOver = false; isHit = false; isInvincible = false;
    currentBtnDir = null; playerMoved = false;
    powerUpDisplay.textContent = '';
    scoreDisplay.textContent = '0'; // reset score display immediately
    SFX.gameStart();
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
        playerMoved = true;
        e.preventDefault();
    }
});

document.addEventListener('keyup', e => {
    const map = { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right' };
    if (map[e.key]) keyState[map[e.key]] = false;
});

// On-screen buttons — only work after game has started
const btnDirMap = { lbttn:'left', ubttn:'up', rbttn:'right', dbttn:'down' };
for (const [id, dir] of Object.entries(btnDirMap)) {
    document.getElementById(id).addEventListener('click', () => {
        if (!gameStarted || gameOver) return; // ignore before game starts
        currentBtnDir = (currentBtnDir === dir) ? null : dir;
        keyState = { up:false, down:false, left:false, right:false };
        playerMoved = true;
    });
}

// Start button
document.querySelector('.startDiv .start').addEventListener('click', startGame);

// =============================================
// INIT — runs immediately on page load
// =============================================
renderLeaderboard();
renderLives(); // show lives immediately so UI is not empty before Start is clicked
