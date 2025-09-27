import { db, storage } from './firebase.js';
import { collection, getDocs, setDoc, doc, deleteDoc, writeBatch } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-firestore.js";
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-storage.js";
import { getCurrentUserId } from './auth.js';
import { showProcessing, hideProcessing, showError } from './ui.js';
import { loadTrackToDeck, getDecks } from './audio.js';

let trackLibrary = [];
const trackLibraryDiv = document.getElementById('track-library');
const libraryInput = document.getElementById('library-input');
const deleteAllBtn = document.getElementById('delete-all-btn');
const searchInput = document.getElementById('library-search');

function clearLibrary() {
    trackLibrary = [];
    renderLibrary();
}

async function loadPlaylistFromFirestore() {
    const userId = getCurrentUserId();
    if (!userId || !db) return;
    showProcessing();
    try {
        const playlistCol = collection(db, 'users', userId, 'playlist');
        const querySnapshot = await getDocs(playlistCol);
        const firestoreTracks = [];
        querySnapshot.forEach(doc => {
            firestoreTracks.push({ ...doc.data() });
        });
        trackLibrary = firestoreTracks;
        renderLibrary();
    } catch (error) {
        showError("Could not load your playlist.");
        console.error("CRITICAL: Error loading playlist from Firestore:", error);
    } finally {
        hideProcessing();
    }
}

function addFilesToLibrary(files) {
    const userId = getCurrentUserId();
    if (!userId) {
        showError("Please log in to upload and save tracks.");
        return;
    }
    for (const file of files) {
        if (!trackLibrary.some(t => t.name === file.name)) {
            uploadTrack(file);
        } else {
            showError(`Track "${file.name}" is already in your library.`);
        }
    }
}

function uploadTrack(file) {
    const userId = getCurrentUserId();
    const trackId = `track-${Date.now()}-${Math.random()}`;
    const newTrack = {
        id: trackId,
        name: file.name,
        bpm: (90 + Math.random() * 80).toFixed(1),
        uploading: true,
        progress: 0
    };
    trackLibrary.push(newTrack);
    renderLibrary();

    const storageRef = ref(storage, `${userId}/${file.name}`);
    const uploadTask = uploadBytesResumable(storageRef, file);

    uploadTask.on('state_changed',
        (snapshot) => {
            const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
            const trackInLib = trackLibrary.find(t => t.id === trackId);
            if(trackInLib) {
                trackInLib.progress = progress;
                renderLibrary();
            }
        },
        (error) => {
            showError(`Upload failed for ${file.name}.`);
            console.error(`Upload failed for ${file.name}:`, error);
            trackLibrary = trackLibrary.filter(t => t.id !== trackId);
            renderLibrary();
        },
        async () => {
            const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
            const finalTrack = {
                id: trackId,
                name: file.name,
                bpm: newTrack.bpm,
                url: downloadURL
            };

            const trackIndex = trackLibrary.findIndex(t => t.id === trackId);
            if (trackIndex > -1) trackLibrary[trackIndex] = finalTrack;

            try {
                const trackRef = doc(db, 'users', userId, 'playlist', file.name);
                await setDoc(trackRef, finalTrack);
            } catch (error) {
                showError("Error saving track to your playlist.");
                console.error("Error saving track to Firestore:", error);
            }
            renderLibrary();
        }
    );
}

async function deleteTrack(trackIdToDelete, showConfirm = true) {
    const userId = getCurrentUserId();
    if (!userId) return;
    const trackToDelete = trackLibrary.find(t => t.id === trackIdToDelete);
    if (!trackToDelete) {
        showError("Could not find the track to delete.");
        return;
    }

    if (showConfirm && !confirm(`Are you sure you want to permanently delete "${trackToDelete.name}"?`)) {
        return;
    }

    showProcessing();

    try {
        const storagePath = `${userId}/${trackToDelete.name}`;
        const storageRef = ref(storage, storagePath);
        await deleteObject(storageRef);
        console.log(`SUCCESS: Deleted file from Storage: ${storagePath}`);
    } catch (error) {
        if (error.code !== 'storage/object-not-found') {
            showError(`Warning: Could not delete cloud file for '${trackToDelete.name}'.`);
            console.error("Error deleting track from Storage:", error);
        }
    }

    try {
        const docRef = doc(db, 'users', userId, 'playlist', trackToDelete.name);
        await deleteDoc(docRef);
        console.log(`SUCCESS: Deleted document from Firestore: ${trackToDelete.name}`);
        trackLibrary = trackLibrary.filter(t => t.id !== trackIdToDelete);
        renderLibrary();
    } catch (error) {
        showError("Failed to delete track from your playlist.");
        console.error("CRITICAL: Error deleting track from Firestore:", error);
    } finally {
        hideProcessing();
    }
}

async function deleteAllTracks() {
    const userId = getCurrentUserId();
    if (!userId || trackLibrary.length === 0) return;
    if (!confirm(`Are you sure you want to delete ALL ${trackLibrary.length} tracks from your library? This cannot be undone.`)) return;

    showProcessing();
    const tracksToDelete = [...trackLibrary]; // Make a copy

    for (const track of tracksToDelete) {
        // Delete from Storage
        try {
            const storageRef = ref(storage, `${userId}/${track.name}`);
            await deleteObject(storageRef);
        } catch (error) {
            if (error.code !== 'storage/object-not-found') console.error(`Failed to delete ${track.name} from storage:`, error);
        }
    }

    // Batch delete from Firestore
    try {
        const batch = writeBatch(db);
        tracksToDelete.forEach(track => {
            const docRef = doc(db, 'users', userId, 'playlist', track.name);
            batch.delete(docRef);
        });
        await batch.commit();
    } catch (error) {
        showError("Failed to delete all tracks from playlist.");
        console.error("Error batch deleting from Firestore:", error);
    }

    trackLibrary = [];
    renderLibrary();
    hideProcessing();
}

function renderLibrary() {
    const searchTerm = searchInput.value.toLowerCase();
    const decks = getDecks();

    const filteredTracks = searchTerm.length > 0
        ? trackLibrary.filter(track => track.name.toLowerCase().includes(searchTerm))
        : trackLibrary;

    trackLibraryDiv.innerHTML = '';
    filteredTracks.forEach(track => {
        const trackEl = document.createElement('div');
        let loadedClass = '';
        if (decks.A.loadedTrackId === track.id) loadedClass = 'library-item-loaded-a';
        if (decks.B.loadedTrackId === track.id) loadedClass = 'library-item-loaded-b';

        trackEl.className = `p-2 rounded-md text-sm flex justify-between items-center ${loadedClass}`;
        trackEl.style.backgroundColor = 'var(--library-item-bg)';
        trackEl.dataset.trackId = track.id;

        let contentHTML = `
            <div class="flex-grow flex flex-col overflow-hidden pr-2">
                <span class="truncate">${track.name}</span>
                ${track.uploading ? `
                <div class="upload-progress-container">
                    <div class="upload-progress-bar" style="width: ${track.progress}%"></div>
                </div>` : ''}
            </div>
            <div class="w-1/4 text-right font-mono pr-4">${track.bpm || '--'}</div>
            <div class="w-24 text-right flex-shrink-0 flex items-center justify-end space-x-1">
                ${!track.uploading ? `
                <button class="load-btn text-indigo-400 hover:text-indigo-300 font-bold p-1 rounded-md" data-deck="A" title="Load to Deck A">A</button>
                <button class="load-btn text-purple-400 hover:text-purple-300 font-bold p-1 rounded-md" data-deck="B" title="Load to Deck B">B</button>
                <button class="delete-btn text-red-400 hover:text-red-300 p-1 rounded-md" title="Delete Track">
                    <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm4 0a1 1 0 012 0v6a1 1 0 11-2 0V8z" clip-rule="evenodd"></path></svg>
                </button>
                ` : '<div class="w-4 h-4 animate-spin rounded-full border-2 border-t-transparent border-indigo-400"></div>'}
            </div>`;

        trackEl.innerHTML = contentHTML;
        trackLibraryDiv.appendChild(trackEl);
    });
}

function setupLibrary() {
    libraryInput.addEventListener('change', e => addFilesToLibrary(e.target.files));
    deleteAllBtn.addEventListener('click', deleteAllTracks);
    searchInput.addEventListener('input', renderLibrary);

    // Event delegation for load and delete buttons
    trackLibraryDiv.addEventListener('click', e => {
        const target = e.target;
        const trackRow = target.closest('[data-track-id]');
        if (!trackRow) return;

        const trackId = trackRow.dataset.trackId;
        const track = trackLibrary.find(t => t.id === trackId);

        if (target.closest('.load-btn')) {
            const deckId = target.closest('.load-btn').dataset.deck;
            if (track) loadTrackToDeck(deckId, track);
        }

        if (target.closest('.delete-btn')) {
            deleteTrack(trackId);
        }
    });
}


export { setupLibrary, loadPlaylistFromFirestore, renderLibrary, clearLibrary };