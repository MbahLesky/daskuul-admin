import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../firebase/config';
import {
  completeGoogleRedirectSignIn,
  mapAuthError,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOut as performSignOut,
  signUpWithEmail,
} from '../firebase/auth';
import { subscribeUserProfile, type UserProfile } from '../firebase/memberships';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  redirectError: string | null;
  clearRedirectError: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [redirectError, setRedirectError] = useState<string | null>(null);

  useEffect(() => {
    void completeGoogleRedirectSignIn().catch((err) => {
      setRedirectError(mapAuthError(err));
    });
  }, []);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setUser(firebaseUser);

      if (!firebaseUser) {
        setProfile(null);
        setLoading(false);
        return;
      }

      const fallbackName = firebaseUser.displayName ?? firebaseUser.email ?? firebaseUser.uid;
      const fallbackEmail = firebaseUser.email ?? '';

      setProfile({
        uid: firebaseUser.uid,
        displayName: fallbackName,
        email: fallbackEmail,
        platformAdmin: false,
      });
      setLoading(false);

      unsubProfile = subscribeUserProfile(
        firebaseUser.uid,
        fallbackName,
        fallbackEmail,
        (nextProfile) => {
          setProfile(nextProfile);
        },
        () => {
          // Keep auth-derived profile fallback if Firestore read fails.
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) {
        unsubProfile();
      }
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      redirectError,
      clearRedirectError: () => setRedirectError(null),
      signInWithEmail: async (email: string, password: string) => {
        await signInWithEmail(email, password);
      },
      signUpWithEmail: async (email: string, password: string, displayName: string) => {
        await signUpWithEmail(email, password, displayName);
      },
      signInWithGoogle: async () => {
        await signInWithGoogle();
      },
      sendPasswordReset: async (email: string) => {
        await requestPasswordReset(email);
      },
      signOut: async () => {
        await performSignOut();
      },
    }),
    [user, profile, loading, redirectError]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
