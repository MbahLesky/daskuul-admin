import {
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type UserCredential,
} from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import { auth } from './config';
import { strings } from '../strings/en';

export async function signInWithEmail(email: string, password: string): Promise<UserCredential> {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function signInWithGoogle(): Promise<UserCredential> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
}

export async function requestPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOut(): Promise<void> {
  await firebaseSignOut(auth);
}

export function mapAuthError(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return strings.auth.errors.invalidCredentials;
      case 'auth/invalid-email':
        return strings.auth.errors.invalidEmail;
      case 'auth/user-disabled':
        return strings.auth.errors.userDisabled;
      case 'auth/too-many-requests':
        return strings.auth.errors.tooManyRequests;
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return strings.auth.errors.popupClosed;
      case 'auth/network-request-failed':
        return strings.auth.errors.networkError;
      default:
        return strings.auth.errors.default;
    }
  }
  return strings.auth.errors.default;
}
