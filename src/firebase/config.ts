import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

const projectId =
  (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) || 'demo-daskuul-prototype';

const firebaseConfig: FirebaseOptions = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) || 'demo-api-key',
  authDomain:
    (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ||
    `${projectId}.firebaseapp.com`,
  projectId,
  storageBucket:
    (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined) ||
    `${projectId}.appspot.com`,
  messagingSenderId:
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined) || '000000000000',
  appId:
    (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined) ||
    '1:000000000000:web:daskuuldemo',
};

const explicitEmulatorFlag = import.meta.env.VITE_USE_EMULATORS as string | undefined;
const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

export const useEmulators =
  explicitEmulatorFlag !== undefined ? explicitEmulatorFlag !== 'false' : isLocalHost;

export const firebaseProjectId = projectId;

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);

export const db = initializeFirestore(firebaseApp, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

let emulatorsConnected = false;

if (useEmulators && !emulatorsConnected) {
  const authUrl =
    (import.meta.env.VITE_AUTH_EMULATOR_URL as string | undefined) || 'http://127.0.0.1:9099';
  const firestoreHost =
    (import.meta.env.VITE_FIRESTORE_EMULATOR_HOST as string | undefined) || '127.0.0.1';
  const firestorePort = Number(
    (import.meta.env.VITE_FIRESTORE_EMULATOR_PORT as string | undefined) || '8080'
  );

  connectAuthEmulator(auth, authUrl, { disableWarnings: true });
  connectFirestoreEmulator(db, firestoreHost, firestorePort);
  emulatorsConnected = true;
}
