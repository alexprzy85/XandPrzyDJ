import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-auth.js";
import { auth } from './firebase.js';
import { loadPlaylistFromFirestore, clearLibrary } from './library.js';
import { showError } from './ui.js';

let currentUserId = null;

const loginBtn = document.getElementById('login-btn');
const logoutBtn = document.getElementById('logout-btn');
const userDisplay = document.getElementById('user-display');

function setupAuth(auth, onAuthChange) {
    if (auth) {
        onAuthStateChanged(auth, user => {
            if (user) {
                currentUserId = user.uid;
                userDisplay.textContent = `Welcome, ${user.displayName.split(' ')[0]}`;
                userDisplay.classList.remove('hidden');
                logoutBtn.classList.remove('hidden');
                loginBtn.classList.add('hidden');
            } else {
                currentUserId = null;
                userDisplay.classList.add('hidden');
                logoutBtn.classList.add('hidden');
                loginBtn.classList.remove('hidden');
                clearLibrary();
            }
            onAuthChange(user);
        });

        loginBtn.addEventListener('click', () => {
            const provider = new GoogleAuthProvider();
            signInWithPopup(auth, provider).catch(error => {
                showError("Login failed. Please try again.");
                console.error("Detailed Login Error:", error);
            });
        });

        logoutBtn.addEventListener('click', () => {
            signOut(auth);
        });
    }
}

function getCurrentUserId() {
    return currentUserId;
}

export { setupAuth, getCurrentUserId };