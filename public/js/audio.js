import { showProcessing, hideProcessing, showError } from './ui.js';
import { renderLibrary } from './library.js';

let audioContext;
const decks = {};

function initDeck(deckId) {
    if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const player = new Audio();
    player.crossOrigin = "anonymous";
    const source = audioContext.createMediaElementSource(player);
    const gainNode = audioContext.createGain();
    const lowEQ = audioContext.createBiquadFilter(); lowEQ.type = "lowshelf"; lowEQ.frequency.value = 320;
    const midEQ = audioContext.createBiquadFilter(); midEQ.type = "peaking"; midEQ.frequency.value = 1000; midEQ.Q.value = 0.5;
    const highEQ = audioContext.createBiquadFilter(); highEQ.type = "highshelf"; highEQ.frequency.value = 3200;
    const channelFader = audioContext.createGain();
    const crossfaderGainNode = audioContext.createGain();
    const analyser = audioContext.createAnalyser(); analyser.fftSize = 256;

    source.connect(gainNode).connect(lowEQ).connect(midEQ).connect(highEQ).connect(channelFader).connect(crossfaderGainNode).connect(analyser).connect(audioContext.destination);

    decks[deckId] = { player, gainNode, lowEQ, midEQ, highEQ, channelFader, crossfaderGainNode, analyser, hotcues: [null, null, null, null], cuePoint: 0, isPlaying: false, isCueing: false, vinylMode: false, isDragging: false, loadedTrackId: null, audioBuffer: null };

    player.addEventListener('loadedmetadata', () => {
        updateMixPointMarkers();
    });
}

function getDecks() {
    return decks;
}

async function loadTrackToDeck(deckId, track) {
    showProcessing();
    decks[deckId].player.src = track.url;
    decks[deckId].loadedTrackId = track.id;
    document.getElementById(`deck-${deckId}-filename`).textContent = "Loading track...";
    renderLibrary();
    document.querySelector(`.bpm-display[data-deck="${deckId}"]`).textContent = `${track.bpm} BPM`;

    try {
        const response = await fetch(track.url);
        const arrayBuffer = await response.arrayBuffer();
        decks[deckId].audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
        document.getElementById(`deck-${deckId}-filename`).textContent = track.name;
        drawWaveform(deckId);
    } catch(e) {
         showError("Failed to load or decode audio.");
         document.getElementById(`deck-${deckId}-filename`).textContent = "Error loading track";
         console.error("CRITICAL: Failed to load/decode audio. This can be a CORS issue or a corrupted file.", e);
    } finally {
        hideProcessing();
    }
}

function drawWaveform(deckId) {
    const buffer = decks[deckId].audioBuffer;
    if (!buffer) return;
    const canvas = document.querySelector(`.waveform-canvas[data-deck="${deckId}"]`);
    const ctx = canvas.getContext('2d');
    const data = buffer.getChannelData(0);
    const step = Math.ceil(data.length / canvas.width);
    const amp = canvas.height / 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--waveform-color');
    for (let i = 0; i < canvas.width; i++) {
        let min = 1.0; let max = -1.0;
        for (let j = 0; j < step; j++) {
            const datum = data[(i * step) + j];
            if (datum < min) min = datum;
            if (datum > max) max = datum;
        }
        ctx.fillRect(i, (1 + min) * amp, 1, Math.max(1, (max - min) * amp));
    }
}

function setupDeckControls() {
    document.querySelectorAll('.transport-btn').forEach(button => {
        button.addEventListener('mousedown', e => {
            const deckId = e.currentTarget.dataset.deck;
            const control = e.currentTarget.dataset.control;
            const deck = decks[deckId];
            if (control === 'play') {
                if (deck.isPlaying) {
                    deck.player.pause(); deck.isPlaying = false; e.currentTarget.innerHTML = 'PLAY';
                    e.currentTarget.classList.remove('active-glow-play');
                } else {
                    if (audioContext.state === 'suspended') audioContext.resume();
                    deck.player.play(); deck.isPlaying = true; e.currentTarget.innerHTML = 'PAUSE';
                    e.currentTarget.classList.add('active-glow-play');
                }
            } else if (control === 'cue') {
                if (!deck.isPlaying) { deck.cuePoint = deck.player.currentTime; e.currentTarget.classList.add('active-glow-cue'); }
                else { deck.isCueing = true; deck.player.currentTime = deck.cuePoint; }
            } else if (control === 'rewind') {
                deck.player.currentTime = Math.max(0, deck.player.currentTime - 15);
            } else if (control === 'forward') {
                deck.player.currentTime = Math.min(deck.player.duration || 0, deck.player.currentTime + 15);
            }
        });
        button.addEventListener('mouseup', e => {
            const deckId = e.currentTarget.dataset.deck;
            const control = e.currentTarget.dataset.control;
            const deck = decks[deckId];
            if (control === 'cue' && deck.isCueing) { deck.player.pause(); deck.isCueing = false; }
        });
    });

    document.querySelectorAll('.toggle-btn').forEach(btn => btn.addEventListener('click', e => {
        decks[e.target.dataset.deck][e.target.dataset.control] = !decks[e.target.dataset.deck][e.target.dataset.control];
        e.target.classList.toggle('btn-active'); e.target.classList.toggle('btn-secondary');
    }));

    document.querySelectorAll('.pitch-fader').forEach(slider => slider.addEventListener('input', e => { decks[e.target.dataset.deck].player.playbackRate = parseFloat(e.target.value); }));

    document.querySelectorAll('.eq-knob').forEach(knob => knob.addEventListener('input', e => {
        const {deck, eq} = e.target.dataset;
        decks[deck][`${eq}EQ`].gain.value = parseFloat(e.target.value);
    }));

    document.querySelectorAll('.channel-fader').forEach(fader => fader.addEventListener('input', e => { decks[e.target.dataset.deck].channelFader.gain.value = parseFloat(e.target.value); }));

    document.getElementById('crossfader').addEventListener('input', e => {
        const value = parseFloat(e.target.value);
        const gainA = Math.cos((value + 1) * 0.25 * Math.PI);
        const gainB = Math.cos((1 - value) * 0.25 * Math.PI);
        if (decks.A) decks.A.crossfaderGainNode.gain.value = gainA * gainA;
        if (decks.B) decks.B.crossfaderGainNode.gain.value = gainB * gainB;
    });

    document.querySelectorAll('.jog-wheel').forEach(wheel => {
        let lastX = 0;
        const handleDrag = (e) => {
            const deckId = wheel.dataset.deck; const deck = decks[deckId];
            if (!deck.isDragging || !deck.player.src) return;
            const clientX = e.touches ? e.touches[0].clientX : e.clientX;
            const deltaX = clientX - lastX; lastX = clientX; const move = deltaX * 0.01;
            if (deck.isPlaying) {
                if (deck.vinylMode) { deck.player.currentTime += move; } else {
                    deck.player.playbackRate += move * 0.1;
                    setTimeout(() => deck.player.playbackRate = parseFloat(document.querySelector(`.pitch-fader[data-deck="${deckId}"]`).value), 100);
                }
            } else { deck.player.currentTime += move * 2; }
        };
        const startDrag = (e) => {
            e.preventDefault();
            const deckId = wheel.dataset.deck; decks[deckId].isDragging = true; lastX = e.touches ? e.touches[0].clientX : e.clientX;
            wheel.style.cursor = 'grabbing';
            document.addEventListener('mousemove', handleDrag); document.addEventListener('touchmove', handleDrag, { passive: false });
        };
        const stopDrag = () => {
            const deckId = wheel.dataset.deck;
            if (decks[deckId] && decks[deckId].isDragging) {
                decks[deckId].isDragging = false; wheel.style.cursor = 'grab';
                document.removeEventListener('mousemove', handleDrag); document.removeEventListener('touchmove', handleDrag);
            }
        };
        wheel.addEventListener('mousedown', startDrag); wheel.addEventListener('touchstart', startDrag, { passive: false });
        document.addEventListener('mouseup', stopDrag); document.addEventListener('touchend', stopDrag);
    });

    document.querySelectorAll('.performance-pads').forEach(container => container.addEventListener('click', e => {
        if (!e.target.classList.contains('pad')) return;
        const deckId = e.target.parentElement.dataset.deck; const index = parseInt(e.target.dataset.index, 10); const deck = decks[deckId];
        if(deck.hotcues[index] === null) {
            deck.hotcues[index] = deck.player.currentTime;
            e.target.classList.add('active');
        } else { deck.player.currentTime = deck.hotcues[index]; }
    }));

    document.querySelectorAll('.waveform-container').forEach(container => {
        let isScrubbing = false;
        const scrub = (e) => {
            const deckId = container.querySelector('.waveform-canvas').dataset.deck;
            const deck = decks[deckId];
            if (!deck.player.duration) return;
            const rect = container.getBoundingClientRect();
            const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
            const percentage = Math.max(0, Math.min(1, x / rect.width));
            deck.player.currentTime = percentage * deck.player.duration;
        };

        const startScrub = (e) => {
            e.preventDefault();
            isScrubbing = true;
            scrub(e);
            document.addEventListener('mousemove', scrub);
            document.addEventListener('touchmove', scrub);
            document.addEventListener('mouseup', endScrub);
            document.addEventListener('touchend', endScrub);
        };

        const endScrub = () => {
            isScrubbing = false;
            document.removeEventListener('mousemove', scrub);
            document.removeEventListener('touchmove', scrub);
            document.removeEventListener('mouseup', endScrub);
            document.removeEventListener('touchend', endScrub);
        };

        container.addEventListener('mousedown', startScrub);
        container.addEventListener('touchstart', startScrub);
    });
}

const geminiMixBtn = document.getElementById('geminiMixBtn');
const mixNowBtn = document.getElementById('mixNowBtn');
const cancelMixBtn = document.getElementById('cancelMixBtn');
const geminiSpinner = document.getElementById('gemini-spinner');
const geminiMixTimeInput = document.getElementById('geminiMixTime');
const geminiMixDurationInput = document.getElementById('geminiMixDuration');
const geminiLogMessages = document.getElementById('gemini-log-messages');
const autoMixToggle = document.getElementById('autoMixToggle');

let activeMixCheckInterval = null;
let activeMixTransitionInterval = null;
let autoMixInterval = null;

function logToUI(message) {
    const p = document.createElement('p'); p.className = 'text-indigo-400';
    p.innerHTML = `&rarr; ${message}`;
    geminiLogMessages.appendChild(p);
    geminiLogMessages.scrollTop = geminiLogMessages.scrollHeight;
}

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function updateMixPointMarkers() {
    ['A', 'B'].forEach(deckId => {
        const deck = decks[deckId];
        const marker = document.querySelector(`.mix-point-marker[data-deck="${deckId}"]`);
        const mixTime = parseInt(geminiMixTimeInput.value, 10);
        if (deck.player.duration > mixTime) {
            const position = ((deck.player.duration - mixTime) / deck.player.duration) * 100;
            marker.style.left = `${position}%`;
            marker.style.display = 'block';
        } else {
            marker.style.display = 'none';
        }
    });
}

function resetMixerState() {
    clearInterval(activeMixCheckInterval);
    clearInterval(activeMixTransitionInterval);
    clearInterval(autoMixInterval);
    activeMixCheckInterval = null;
    activeMixTransitionInterval = null;
    autoMixInterval = null;

    geminiSpinner.classList.add('hidden');
    geminiMixBtn.disabled = false;
    mixNowBtn.disabled = false;
    cancelMixBtn.classList.add('hidden');
    document.getElementById('deck-A-container').classList.remove('mixing');
    document.getElementById('deck-B-container').classList.remove('mixing');
}

async function executeSmartMix(instant = false) {
     const activeDeckId = decks.A.isPlaying ? 'A' : (decks.B.isPlaying ? 'B' : null);
     if (!activeDeckId) { showError("Please play a track to mix from."); return; }
     const targetDeckId = activeDeckId === 'A' ? 'B' : 'A';
     if (!decks[targetDeckId].player.src) { showError(`Please load a track into Deck ${targetDeckId}.`); return; }

     geminiLogMessages.innerHTML = '';
     geminiSpinner.classList.remove('hidden');
     geminiMixBtn.disabled = true;
     mixNowBtn.disabled = true;
     cancelMixBtn.classList.remove('hidden');
     logToUI("Engaged. Analyzing mix parameters...");

     const startMix = async () => {
        const activeDeck = decks[activeDeckId];
        const targetDeck = decks[targetDeckId];

        const activeBPMText = document.querySelector(`.bpm-display[data-deck="${activeDeckId}"]`).textContent;
        const targetBPMText = document.querySelector(`.bpm-display[data-deck="${targetDeckId}"]`).textContent;
        const activeBPM = parseFloat(activeBPMText);
        const targetBPM = parseFloat(targetBPMText);
        let mixDuration = parseInt(geminiMixDurationInput.value, 10) || 15;

        if (!isNaN(activeBPM) && !isNaN(targetBPM)) {
            if (activeBPM > 135 && targetBPM > 135) {
                mixDuration = 8;
                logToUI("High-energy tracks. Using punchy 8s mix.");
            } else if (activeBPM < 115 && targetBPM < 115) {
                mixDuration = 20;
                logToUI("Low-energy tracks. Using smooth 20s mix.");
            }
        }

        const activePitchFader = document.querySelector(`.pitch-fader[data-deck="${activeDeckId}"]`);
        const targetPitchFader = document.querySelector(`.pitch-fader[data-deck="${targetDeckId}"]`);
        const eqs = {
            active: { low: document.querySelector(`.eq-knob[data-deck="${activeDeckId}"][data-eq="low"]`), mid: document.querySelector(`.eq-knob[data-deck="${activeDeckId}"][data-eq="mid"]`) },
            target: { low: document.querySelector(`.eq-knob[data-deck="${targetDeckId}"][data-eq="low"]`), mid: document.querySelector(`.eq-knob[data-deck="${targetDeckId}"][data-eq="mid"]`) }
        };

        logToUI("Beatmatching: Nudging pitch for sync...");
        let newTargetPlaybackRate;
        if (!isNaN(activeBPM) && !isNaN(targetBPM) && targetBPM > 0) {
            newTargetPlaybackRate = (activeBPM * activeDeck.player.playbackRate) / targetBPM;
        } else {
            newTargetPlaybackRate = parseFloat(activePitchFader.value);
        }
        const clampedPlaybackRate = Math.max(parseFloat(targetPitchFader.min), Math.min(parseFloat(targetPitchFader.max), newTargetPlaybackRate));
        const originalRate = parseFloat(targetPitchFader.value);
        for (let i = 1; i <= 10; i++) {
            const rate = originalRate + (clampedPlaybackRate - originalRate) * (i / 10);
            targetPitchFader.value = rate;
            targetDeck.player.playbackRate = rate;
            await sleep(50);
        }
        logToUI(`Beatlock achieved at ${(targetBPM * clampedPlaybackRate).toFixed(1)} BPM.`);

        const phraseDelay = Math.random() * 1500;
        logToUI(`Waiting for downbeat... (Simulating ${phraseDelay.toFixed(0)}ms)`);
        await sleep(phraseDelay);

        logToUI(`Starting ${mixDuration}s blend...`);
        if (!targetDeck.isPlaying) document.querySelector(`.transport-btn[data-deck="${targetDeckId}"][data-control="play"]`).dispatchEvent(new MouseEvent('mousedown'));

        eqs.target.low.value = -40; targetDeck.lowEQ.gain.value = -40;
        eqs.target.mid.value = -6; targetDeck.midEQ.gain.value = -6;

        document.getElementById('deck-A-container').classList.add('mixing');
        document.getElementById('deck-B-container').classList.add('mixing');

        let progress = 0;
        const totalSteps = 100;
        const intervalTime = (mixDuration * 1000) / totalSteps;
        activeMixTransitionInterval = setInterval(async () => {
            progress++;
            const mixRatio = progress / totalSteps;

            const crossfadeValue = activeDeckId === 'A' ? -1 + (mixRatio * 2) : 1 - (mixRatio * 2);
            document.getElementById('crossfader').value = crossfadeValue;
            document.getElementById('crossfader').dispatchEvent(new Event('input'));

            eqs.active.mid.value = -6 * mixRatio; activeDeck.midEQ.gain.value = -6 * mixRatio;
            eqs.target.mid.value = -6 * (1 - mixRatio); targetDeck.midEQ.gain.value = -6 * (1 - mixRatio);

            if (progress >= Math.floor(totalSteps / 2) && eqs.active.low.value > -40) {
               logToUI("Swapping basslines NOW!");
               eqs.active.low.value = -40; activeDeck.lowEQ.gain.value = -40;
               eqs.target.low.value = 0; targetDeck.lowEQ.gain.value = 0;
            }

            if (progress >= totalSteps) {
                if (activeDeck.isPlaying) document.querySelector(`.transport-btn[data-deck="${activeDeckId}"][data-control="play"]`).dispatchEvent(new MouseEvent('mousedown'));
                Object.values(eqs.active).forEach(knob => { knob.value = 0; });
                activeDeck.lowEQ.gain.value = 0; activeDeck.midEQ.gain.value = 0;

                logToUI(`Returning Deck ${targetDeckId} to its original BPM.`);
                const currentRate = parseFloat(targetPitchFader.value);
                for (let i = 1; i <= 10; i++) {
                    const rate = currentRate + (1 - currentRate) * (i / 10);
                    targetPitchFader.value = rate;
                    targetDeck.player.playbackRate = rate;
                    await sleep(30);
                }

                logToUI("Mix complete!");
                resetMixerState();
                if (autoMixToggle.checked) startAutoMixer();
            }
        }, intervalTime);
     };

     if (instant) {
         startMix();
     } else {
         const mixTime = parseInt(geminiMixTimeInput.value, 10);
         logToUI(`Timed mix armed. Will start ${mixTime}s before track ends.`);
         activeMixCheckInterval = setInterval(() => {
             const activeDeck = decks[activeDeckId];
             if (activeDeck.isPlaying && (activeDeck.player.duration - activeDeck.player.currentTime) < mixTime) {
                 clearInterval(activeMixCheckInterval);
                 activeMixCheckInterval = null;
                 startMix();
             }
         }, 500);
     }
}

function startAutoMixer() {
    clearInterval(autoMixInterval);
    logToUI("Auto Mix enabled. Waiting for track end...");
    autoMixInterval = setInterval(() => {
         const activeDeckId = decks.A.isPlaying ? 'A' : (decks.B.isPlaying ? 'B' : null);
         if (!activeDeckId) return;
         const targetDeckId = activeDeckId === 'A' ? 'B' : 'A';
         if (!decks[targetDeckId].player.src) return;

         const activeDeck = decks[activeDeckId];
         const mixTime = parseInt(geminiMixTimeInput.value, 10);
         if (activeDeck.player.duration - activeDeck.player.currentTime < mixTime) {
             clearInterval(autoMixInterval);
             logToUI("Auto Mix triggered!");
             executeSmartMix(true);
         }
    }, 1000);
}

function setupAutomation() {
    geminiMixBtn.addEventListener('click', () => executeSmartMix(false));
    mixNowBtn.addEventListener('click', () => executeSmartMix(true));
    cancelMixBtn.addEventListener('click', () => {
        resetMixerState();
        logToUI("Mix canceled by user.");
    });
    autoMixToggle.addEventListener('change', () => {
        if (autoMixToggle.checked) {
            startAutoMixer();
        } else {
            clearInterval(autoMixInterval);
            logToUI("Auto Mix disabled.");
        }
    });
    geminiMixTimeInput.addEventListener('input', updateMixPointMarkers);
}

function animate() {
    requestAnimationFrame(animate);
    ['A', 'B'].forEach(deckId => {
        const deck = decks[deckId];
        if(deck.player.src && deck.player.duration) {
            const playhead = document.querySelector(`.playhead[data-deck="${deckId}"]`);
            playhead.style.left = `${(deck.player.currentTime / deck.player.duration) * 100}%`;
        }
        const vuMeter = document.querySelector(`.vu-meter[data-deck="${deckId}"]`);
        const dataArray = new Uint8Array(deck.analyser.frequencyBinCount);
        deck.analyser.getByteFrequencyData(dataArray);
        let sum = dataArray.reduce((a, b) => a + b, 0);
        const avg = sum / dataArray.length;
        const volume = avg / 128;
        const bars = vuMeter.children;
        for(let i=0; i < bars.length; i++) {
            if (i / bars.length < volume) {
                if (i < bars.length * 0.6) bars[i].className = 'vu-bar green';
                else if (i < bars.length * 0.85) bars[i].className = 'vu-bar yellow';
                else bars[i].className = 'vu-bar red';
            } else {
                bars[i].className = 'vu-bar';
            }
        }
    });
}

function setupVUMeters() {
    document.querySelectorAll('.vu-meter').forEach(meter => {
        for(let i = 0; i < 16; i++) {
            const bar = document.createElement('div');
            bar.className = 'vu-bar';
            meter.appendChild(bar);
        }
    });
}

export { initDeck, getDecks, loadTrackToDeck, drawWaveform, setupDeckControls, setupAutomation, animate, setupVUMeters };