import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
  type UserCredential,
} from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './config';
import { strings } from '../strings/en';

async function upsertUserProfile(user: User, displayNameOverride?: string): Promise<void> {
  try {
    const resolvedName =
      displayNameOverride?.trim() || user.displayName?.trim() || user.email || user.uid;
    await setDoc(
      doc(db, 'users', user.uid),
      {
        displayName: resolvedName,
        email: user.email ?? '',
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Non-blocking: Firestore profile sync falls back cleanly to Firebase Auth claims.
  }
}

export async function signInWithEmail(email: string, password: string): Promise<UserCredential> {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<UserCredential> {
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const trimmedName = displayName.trim();
  if (trimmedName) {
    await updateProfile(credential.user, { displayName: trimmedName });
  }
  await upsertUserProfile(credential.user, trimmedName);
  return credential;
}

export async function signInWithGoogle(): Promise<UserCredential | null> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const credential = await signInWithPopup(auth, provider);
    await upsertUserProfile(credential.user);
    return credential;
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw error;
  }
}

export async function completeGoogleRedirectSignIn(): Promise<void> {
  const result = await getRedirectResult(auth);
  if (result?.user) {
    await upsertUserProfile(result.user);
  }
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
      case 'auth/email-already-in-use':
        return strings.auth.errors.emailAlreadyInUse;
      case 'auth/weak-password':
        return strings.auth.errors.weakPassword;
      case 'auth/user-disabled':
        return strings.auth.errors.userDisabled;
      case 'auth/too-many-requests':
        return strings.auth.errors.tooManyRequests;
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return strings.auth.errors.popupClosed;
      case 'auth/popup-blocked':
        return strings.auth.errors.popupBlocked;
      case 'auth/unauthorized-domain': {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        return host
          ? `${strings.auth.errors.unauthorizedDomain} (${host})`
          : strings.auth.errors.unauthorizedDomain;
      }
      case 'auth/operation-not-allowed':
        return strings.auth.errors.providerDisabled;
      case 'auth/account-exists-with-different-credential':
        return strings.auth.errors.accountExistsDifferentProvider;
      case 'auth/network-request-failed':
        return strings.auth.errors.networkError;
      default:
        return strings.auth.errors.default;
    }
  }
  return strings.auth.errors.default;
}
