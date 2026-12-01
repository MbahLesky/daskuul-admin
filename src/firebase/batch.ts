import {
  Timestamp,
  collection,
  doc,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type UpdateData,
} from 'firebase/firestore';
import { db } from './config';
import type { MemberRole } from '../types/models';

export const FIRESTORE_BATCH_CHUNK_SIZE = 400;

export type BatchOperation =
  | {
      readonly type: 'set';
      readonly ref: DocumentReference;
      readonly data: DocumentData;
      readonly merge?: boolean;
    }
  | {
      readonly type: 'update';
      readonly ref: DocumentReference;
      readonly data: UpdateData<DocumentData>;
    }
  | {
      readonly type: 'delete';
      readonly ref: DocumentReference;
    };

export function chunkItems<T>(
  items: readonly T[],
  chunkSize: number = FIRESTORE_BATCH_CHUNK_SIZE
): T[][] {
  if (!Number.isInteger(chunkSize) || chunkSize <= 0) {
    throw new RangeError('chunkSize must be a positive integer.');
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

export async function commitBatchOperations(
  operations: readonly BatchOperation[],
  chunkSize: number = FIRESTORE_BATCH_CHUNK_SIZE
): Promise<number> {
  if (operations.length === 0) {
    return 0;
  }

  const chunks = chunkItems(operations, chunkSize);
  for (const chunk of chunks) {
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.type === 'set') {
        if (op.merge) {
          batch.set(op.ref, op.data, { merge: true });
        } else {
          batch.set(op.ref, op.data);
        }
      } else if (op.type === 'update') {
        batch.update(op.ref, op.data);
      } else {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
  }

  return chunks.length;
}

export interface AuditActor {
  readonly uid: string;
  readonly role: MemberRole | 'platformAdmin';
}

export interface AuditEntryInput {
  readonly action: string;
  readonly entityPath: string;
  readonly before?: Record<string, unknown> | null;
  readonly after?: Record<string, unknown> | null;
  readonly reason?: string;
}

export function buildAuditLogOperation(
  schoolId: string,
  actor: AuditActor,
  entry: AuditEntryInput
): BatchOperation {
  const ref = doc(collection(db, 'schools', schoolId, 'auditLog'));
  const data: DocumentData = {
    actorUid: actor.uid,
    actorRole: actor.role,
    action: entry.action.slice(0, 120),
    entityPath: entry.entityPath.slice(0, 300),
    before: entry.before ?? null,
    after: entry.after ?? null,
    createdAt: Timestamp.now(),
  };
  if (entry.reason && entry.reason.trim().length > 0) {
    data['reason'] = entry.reason.trim().slice(0, 500);
  }
  return { type: 'set', ref, data };
}
