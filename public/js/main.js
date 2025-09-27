import { auth, db } from './firebase.js';
import { setupAuth, getCurrentUserId } from './auth.js';
import { setupLibrary, loadPlaylistFromFirestore } from './library.js';
import { initDeck, setupDeckControls, setupAutomation, animate, setupVUMeters, drawWaveform } from './audio.js';
import { setupFX } from './fx.js';

document.addEventListener('DOMContentLoaded', () => {
    // Initialize Decks
    initDeck('A');
    initDeck('B');

    // Setup UI components
    setupVUMeters();

    // Setup Controls
    setupDeckControls();
    setupAutomation();
    setupLibrary();

    // Initialize authentication
    setupAuth(auth, (user) => {
        if (user) {
            loadPlaylistFromFirestore();
        }
    });

    // Setup FX
    setupFX(new (window.AudioContext || window.webkitAudioContext)());

    // Start animation loop
    animate();

    // PWA Service Worker Registration
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/service-worker.js').then(registration => {
                console.log('ServiceWorker registration successful with scope: ', registration.scope);
            }, err => {
                console.log('ServiceWorker registration failed: ', err);
            });
        });
    }

    // Redraw waveforms on theme change
    document.addEventListener('themeChanged', () => {
        drawWaveform('A');
        drawWaveform('B');
    });
});