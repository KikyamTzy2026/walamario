// =====================================================
// ALAW STICKMAN WARFARE ONLINE - FIREBASE CONFIG
// =====================================================
// Project: wala-fps
// Required: Anonymous Auth + Realtime Database (test rules OK for friends)
// =====================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

export const firebaseConfig = {
  apiKey: "AIzaSyAdQym5MMgUxCsnxQnKg69YJFNo50i6KfM",
  authDomain: "wala-fps.firebaseapp.com",
  databaseURL: "https://wala-fps-default-rtdb.firebaseio.com",
  projectId: "wala-fps",
  storageBucket: "wala-fps.firebasestorage.app",
  messagingSenderId: "236355979046",
  appId: "1:236355979046:web:904a6bd47fc83b2c23e3e7",
  measurementId: "G-H8LTNP8625"
};

function isConfigPlaceholder() {
  return (
    !firebaseConfig.projectId ||
    firebaseConfig.projectId === "YOUR_PROJECT" ||
    !firebaseConfig.databaseURL ||
    firebaseConfig.databaseURL.includes("YOUR_PROJECT") ||
    !firebaseConfig.authDomain ||
    firebaseConfig.authDomain.includes("YOUR_PROJECT")
  );
}

export let app = null;
export let db = null;
export let auth = null;
export const firebaseReady = !isConfigPlaceholder();

try {
  if (firebaseReady) {
    app = initializeApp(firebaseConfig);
    db = getDatabase(app);
    auth = getAuth(app);
  } else {
    console.warn(
      "[ALAW] Firebase config still has placeholders. Multiplayer will be offline. " +
        "Edit firebase-config.js with your real Firebase project values."
    );
  }
} catch (err) {
  console.error("[ALAW] Firebase initializeApp failed:", err);
}

// Resolves once we have a signed-in (anonymous) user, giving us a stable uid
// to use as the player's network ID. Falls back to a local ID if Firebase is
// missing or anonymous auth fails so the UI / local play still works on Vercel.
export const authReady = new Promise((resolve) => {
  const localId = () => "local-" + Math.random().toString(36).slice(2, 10);

  if (!auth) {
    resolve(localId());
    return;
  }

  let settled = false;
  const finish = (uid) => {
    if (settled) return;
    settled = true;
    resolve(uid);
  };

  // Safety timeout so a hung Firebase request never blocks the menu forever
  const timeout = setTimeout(() => {
    console.warn("[ALAW] Firebase auth timed out — using local ID");
    finish(localId());
  }, 8000);

  onAuthStateChanged(auth, (user) => {
    if (user) {
      clearTimeout(timeout);
      finish(user.uid);
    } else {
      signInAnonymously(auth)
        .then((cred) => {
          clearTimeout(timeout);
          finish(cred.user.uid);
        })
        .catch((err) => {
          console.error("[ALAW] Firebase anonymous sign-in failed:", err);
          clearTimeout(timeout);
          finish(localId());
        });
    }
  });
});

/*
=====================================================
SUGGESTED REALTIME DATABASE RULES (for testing)
=====================================================
{
  "rules": {
    "rooms": {
      "$roomId": {
        ".read": true,
        ".write": true
      }
    }
  }
}
Tighten these before going live publicly.
=====================================================
*/
