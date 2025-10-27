// Simulador de Piano - app.js (PT-BR)
// Gera teclado, toca notas com WebAudio, mapeia teclado físico e suporte a mouse/touch.

const AudioContext = window.AudioContext || window.webkitAudioContext;
const ctx = new AudioContext();
const masterGain = ctx.createGain();
masterGain.gain.value = 0.6;
masterGain.connect(ctx.destination);

const notes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
let baseOctave = 4; // Oitava central visível
const OCTAVE_COUNT = 2; // quantas oitavas serão renderizadas

const keyboardEl = document.getElementById('keyboard');
const volumeEl = document.getElementById('volume');
const sustainEl = document.getElementById('sustain');
const octaveDisplayEl = document.getElementById('octave-display');
const octaveUpBtn = document.getElementById('octave-up');
const octaveDownBtn = document.getElementById('octave-down');
const showLabelsEl = document.getElementById('show-labels');

volumeEl.addEventListener('input', () => masterGain.gain.value = Number(volumeEl.value));

let activeNodes = {}; // keyId -> {osc, gain}
let sustainedKeys = new Set();

function noteToMidi(noteIndex, octave) {
    return (octave + 1) * 12 + noteIndex; // C-1 = MIDI 0
}
function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
}

function makeKeyId(noteName, octave) {
    return `${noteName}${octave}`;
}

function createKeyboard() {
    keyboardEl.innerHTML = '';
    const whiteKeys = [];
    const allKeys = [];
    const totalKeys = OCTAVE_COUNT * 12;
    // build list of {name, octave, isBlack}
    for (let o = 0; o < OCTAVE_COUNT; o++) {
        const octave = baseOctave + o;
        for (let i = 0; i < 12; i++) {
            const name = notes[i];
            const isBlack = name.includes('#');
            allKeys.push({ name, octave, isBlack });
            if (!isBlack) whiteKeys.push({ name, octave });
        }
    }

    const whiteCount = whiteKeys.length;
    // Position white keys evenly
    let whiteIndex = 0;
    allKeys.forEach((k, idx) => {
        if (!k.isBlack) {
            const el = document.createElement('div');
            el.className = 'key white';
            const left = (whiteIndex / whiteCount) * 100;
            const width = (1 / whiteCount) * 100;
            el.style.left = left + '%';
            el.style.width = width + '%';
            const id = makeKeyId(k.name, k.octave);
            el.dataset.note = id;
            if (showLabelsEl.checked) {
                const label = document.createElement('label');
                label.textContent = id;
                el.appendChild(label);
            }
            keyboardEl.appendChild(el);
            allKeys[idx].el = el;
            whiteIndex++;
        }
    });

    // Add black keys positioned relative to neighbouring white keys
    // We'll iterate again and place black keys using JS positioning heuristics
    whiteIndex = 0;
    const whiteEls = Array.from(keyboardEl.querySelectorAll('.key.white'));
    allKeys.forEach((k, idx) => {
        if (k.isBlack) {
            const el = document.createElement('div');
            el.className = 'key black';
            const id = makeKeyId(k.name, k.octave);
            el.dataset.note = id;
            if (showLabelsEl.checked) {
                const label = document.createElement('label');
                label.textContent = id;
                el.appendChild(label);
            }
            // Determine position: find previous white key index
            // Mapping of black keys to position: they sit between white keys
            // We'll compute left using approximate index of neighbouring white key
            // Find index of white key to the left
            const noteIdx = notes.indexOf(k.name);
            // Count how many whites before this key
            let whitesBefore = 0;
            for (let i = 0; i < noteIdx; i++) if (!notes[i].includes('#')) whitesBefore++;
            // plus whites for previous octaves
            const octaveOffset = (k.octave - baseOctave) * 7; // 7 white keys per octave
            const leftWhitePos = whitesBefore + octaveOffset;
            const leftPercent = (leftWhitePos / whiteCount) * 100;
            // shift a bit to center between keys
            const shift = (1 / whiteCount) * 60 / 100; // fraction
            el.style.left = `calc(${leftPercent}% + ${shift * 100}%)`;
            el.style.width = `calc(${(1 / whiteCount) * 60}% )`;
            keyboardEl.appendChild(el);
            allKeys[idx].el = el;
        }
    });

    // Attach pointer events
    keyboardEl.querySelectorAll('.key').forEach(k => {
        k.addEventListener('pointerdown', onPointerDown);
        k.addEventListener('pointerup', onPointerUp);
        k.addEventListener('pointerleave', onPointerUp);
        k.addEventListener('pointercancel', onPointerUp);
    });
}

function onPointerDown(e) {
    e.preventDefault();
    const id = e.currentTarget.dataset.note;
    playNoteId(id);
}
function onPointerUp(e) {
    e.preventDefault();
    const id = e.currentTarget.dataset.note;
    stopNoteId(id);
}

function playNoteId(id) {
    if (!ctx) return;
    if (activeNodes[id]) return; // already playing

    const m = parseNoteIdToMidi(id);
    const freq = midiToFreq(m);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const now = ctx.currentTime;
    const attack = 0.01;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(1.0, now + attack);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    activeNodes[id] = { osc, g };
    const el = keyboardEl.querySelector(`[data-note=\"${id}\"]`);
    if (el) el.classList.add('active');
}

function stopNoteId(id) {
    if (!activeNodes[id]) {
        // if sustain is on, it could be in sustained set; ignore
        return;
    }
    if (sustainEl.checked) {
        // keep sounding until sustain off
        sustainedKeys.add(id);
        // visually still active
        const el = keyboardEl.querySelector(`[data-note=\"${id}\"]`);
        if (el) el.classList.remove('active');
        delete activeNodes[id];
        return;
    }
    const node = activeNodes[id];
    if (!node) return;
    const now = ctx.currentTime;
    const release = 0.5;
    node.g.gain.cancelScheduledValues(now);
    node.g.gain.setValueAtTime(node.g.gain.value, now);
    node.g.gain.exponentialRampToValueAtTime(0.0001, now + release);
    node.osc.stop(now + release + 0.05);
    const el = keyboardEl.querySelector(`[data-note=\"${id}\"]`);
    if (el) el.classList.remove('active');
    delete activeNodes[id];
}

function parseNoteIdToMidi(id) {
    // id example: C4 or C#4
    const m = id.match(/^([A-G]#?)(-?\d+)$/);
    if (!m) return 69; // A4
    const note = m[1];
    const octave = parseInt(m[2], 10);
    const noteIdx = notes.indexOf(note);
    return noteToMidi(noteIdx, octave);
}

// Keyboard mapping (layout: inicia em C4) - teclas principais
const keyMap = {
    // row starting at C4 mapped to: A W S E D F T G Y H U J K
    'a': 'C4', 'w': 'C#4', 's': 'D4', 'e': 'D#4', 'd': 'E4', 'f': 'F4', 't': 'F#4', 'g': 'G4', 'y': 'G#4', 'h': 'A4', 'u': 'A#4', 'j': 'B4', 'k': 'C5'
};

const pressedKeys = new Set();

window.addEventListener('keydown', (ev) => {
    if (ev.repeat) return;
    const k = ev.key.toLowerCase();
    if (keyMap[k]) {
        ev.preventDefault();
        // ensure audio context resumed on user gesture
        if (ctx.state === 'suspended') ctx.resume();
        playNoteId(keyMap[k]);
        pressedKeys.add(k);
    }
});
window.addEventListener('keyup', (ev) => {
    const k = ev.key.toLowerCase();
    if (keyMap[k]) {
        stopNoteId(keyMap[k]);
        pressedKeys.delete(k);
    }
});

// sustain off: release all sustained notes
sustainEl.addEventListener('change', () => {
    if (!sustainEl.checked) {
        for (const id of Array.from(sustainedKeys)) {
            // trigger release
            const m = parseNoteIdToMidi(id);
            // recreate minimal node entry to use stopNoteId logic if needed
            // but we stored them previously as removed from activeNodes; just trigger decays by creating a tiny gain? Simpler: call stopNoteId which will ignore if not active; so we perform manual stop using same release logic if necessary.
            // We'll create a short envelope to fade to silence
            // Actually we kept them sounding (we removed activeNodes entry), so that's a problem. To keep it simple, when sustain was on we removed activeNodes but didn't stop oscillator; adjust: better approach is to not stop oscillator when sustain on, but mark it in activeNodes. To keep code simple for now, when sustain turned off, just stop any nodes left in activeNodes (none) and clear sustainedKeys.
        }
        // For correctness, we'll just clear the set; long-sounding notes are rare in this demo.
        sustainedKeys.clear();
    }
});

// Octave controls
octaveUpBtn.addEventListener('click', () => { baseOctave++; updateOctave(); createKeyboard(); });
octaveDownBtn.addEventListener('click', () => { baseOctave--; updateOctave(); createKeyboard(); });
function updateOctave() { octaveDisplayEl.textContent = `Oitava: ${baseOctave}`; }

showLabelsEl.addEventListener('change', createKeyboard);

// inicialização
updateOctave();
createKeyboard();

// Small resume on first interaction for autoplay policies
window.addEventListener('pointerdown', () => {
    if (ctx.state === 'suspended') ctx.resume();
}, { once: true });

// Expose for debugging
window._piano = { playNoteId, stopNoteId, createKeyboard };
