import {
  collectionGroup,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './config';
import type { MemberRole, SchoolStatus, UserDoc } from '../types/models';
import { memberFromDoc, schoolFromDoc, userFromDoc } from '../types/converters';

export type { MemberRole, SchoolStatus };
export type UserProfile = UserDoc;

export interface SchoolMembership {
  schoolId: string;
  schoolName: string;
  schoolStatus: SchoolStatus;
  uid: string;
  role: MemberRole;
  status: string;
  teacherId?: string;
  studentId?: string;
  children: string[];
}

export function subscribeUserProfile(
  uid: string,
  fallbackDisplayName: string,
  fallbackEmail: string,
  onChange: (profile: UserProfile) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const userRef = doc(db, 'users', uid);
  return onSnapshot(
    userRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onChange({
          uid,
          displayName: fallbackDisplayName,
          email: fallbackEmail,
          platformAdmin: false,
        });
        return;
      }
      const parsed = userFromDoc(uid, snapshot.data());
      onChange({
        ...parsed,
        displayName: parsed.displayName.trim().length > 0 ? parsed.displayName : fallbackDisplayName,
        email: parsed.email.length > 0 ? parsed.email : fallbackEmail,
      });
    },
    (err) => {
      onError(err);
    }
  );
}

export function subscribeSchoolMemberships(
  uid: string,
  onChange: (memberships: SchoolMembership[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const membershipsQuery = query(collectionGroup(db, 'members'), where('uid', '==', uid));

  return onSnapshot(
    membershipsQuery,
    (snapshot) => {
      const resolved = snapshot.docs.map(async (memberSnap): Promise<SchoolMembership | null> => {
        const schoolRef = memberSnap.ref.parent.parent;
        if (!schoolRef) {
          return null;
        }
        const schoolId = schoolRef.id;
        const member = memberFromDoc(memberSnap.id, memberSnap.data());

        let schoolName = schoolId;
        let schoolStatus: SchoolStatus = 'active';
        try {
          const schoolSnap = await getDoc(doc(db, 'schools', schoolId));
          if (schoolSnap.exists()) {
            const school = schoolFromDoc(schoolSnap.id, schoolSnap.data());
            schoolName = school.name;
            schoolStatus = school.status;
          }
        } catch {
          // Keep fallback schoolId when offline or if school doc is not yet cached.
        }

        return {
          schoolId,
          schoolName,
          schoolStatus,
          uid: member.uid,
          role: member.role,
          status: member.status,
          teacherId: member.teacherId,
          studentId: member.studentId,
          children: member.children,
        };
      });

      Promise.all(resolved)
        .then((items) => {
          const valid = items
            .filter((item): item is SchoolMembership => item !== null)
            .sort((a, b) => a.schoolName.localeCompare(b.schoolName));
          onChange(valid);
        })
        .catch((err: unknown) => {
          onError(err instanceof Error ? err : new Error(String(err)));
        });
    },
    (err) => {
      onError(err);
    }
  );
}
