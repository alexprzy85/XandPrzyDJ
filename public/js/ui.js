const processingOverlay = document.getElementById('processing-overlay');
const errorToast = document.getElementById('error-toast');
let errorTimeout;

function showProcessing() {
    processingOverlay.classList.remove('hidden');
}

function hideProcessing() {
    processingOverlay.classList.add('hidden');
}

function showError(message, duration = 4000) {
    clearTimeout(errorTimeout);
    errorToast.textContent = message;
    errorToast.classList.remove('hidden');
    errorTimeout = setTimeout(() => {
        errorToast.classList.add('hidden');
    }, duration);
}

const themeToggle = document.getElementById('theme-toggle');
themeToggle.addEventListener('click', () => {
    document.body.classList.toggle('light-theme');
    document.getElementById('theme-icon-sun').classList.toggle('hidden');
    document.getElementById('theme-icon-moon').classList.toggle('hidden');
    // We need to redraw waveforms on theme change
    document.dispatchEvent(new Event('themeChanged'));
});

const showHelpBtn = document.getElementById('showHelpBtn');
const userGuideDiv = document.getElementById('userGuide');
const helpContent = `
    <h3 class="text-xl font-bold mb-2">User Guide</h3>
    <p><strong>Loading Tracks:</strong> Click the file input or 'Find Tracks' button. Login with Google to save your playlist to the cloud.</p>
    <p><strong>Deck Controls:</strong> Use PLAY/CUE, the jog wheel, pitch fader, and EQ knobs to control each track. You can click and drag on the waveform to scrub through the song. Use the << and >> buttons to skip 15 seconds.</p>
    <p><strong>CUE Button:</strong> When the track is paused, pressing CUE sets the main cue point. When the track is playing, pressing and holding CUE jumps back to that point and plays until you release it (stutter play).</p>
    <p><strong>Gemini Smart Mix:</strong> Use 'Timed Mix' to automatically transition near the end of the current track, or 'Mix Now!' for an instant blend. The 'Cancel Mix' button will stop any active AI mix.</p>
    <p><strong>Auto Mix:</strong> Check this box to have Gemini automatically mix to the next available track when the current one is about to end.</p>
`;
userGuideDiv.innerHTML = helpContent;
showHelpBtn.addEventListener('click', () => userGuideDiv.classList.toggle('hidden'));


export { showProcessing, hideProcessing, showError };