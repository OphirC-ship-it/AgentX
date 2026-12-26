import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

export type PersistenceMode = "firestore" | "ephemeral-file";

type ServiceAccount = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

let cached: Firestore | null | undefined;
let initError: string | null = null;

export function firebaseConfigured(): boolean {
  return Boolean(readServiceAccount());
}

export function persistenceMode(): PersistenceMode {
  return firebaseConfigured() ? "firestore" : "ephemeral-file";
}

export function firebaseInitError(): string | null {
  return initError;
}

export function getAdminFirestore(): Firestore | null {
  if (cached !== undefined) return cached;
  const account = readServiceAccount();
  if (!account) {
    cached = null;
    return null;
  }
  try {
    const app: App =
      getApps()[0] ??
      initializeApp({
        credential: cert({
          projectId: account.projectId,
          clientEmail: account.clientEmail,
          privateKey: account.privateKey,
        }),
        projectId: account.projectId,
      });
    cached = getFirestore(app);
    initError = null;
    return cached;
  } catch (error) {
    initError = error instanceof Error ? error.message : "Firebase Admin failed to start.";
    cached = null;
    return null;
  }
}

export function resetFirebaseForTests(): void {
  cached = undefined;
  initError = null;
}

function readServiceAccount(): ServiceAccount | null {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (json) {
    try {
      const parsed = JSON.parse(json) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: normalizePrivateKey(parsed.private_key),
        };
      }
    } catch {
      return null;
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();
  if (!projectId || !clientEmail || !privateKey) return null;
  return { projectId, clientEmail, privateKey: normalizePrivateKey(privateKey) };
}

function normalizePrivateKey(value: string): string {
  return value.replace(/\\n/g, "\n");
}
