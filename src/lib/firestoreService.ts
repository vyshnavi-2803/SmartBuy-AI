import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import type {
  ChatSessionRecord,
  ChatTurnMessage,
  ExtractedContext,
  Product,
  WishlistRecord,
} from '../types.ts';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120) || 'item';
}

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function tsToMs(val: unknown): number | undefined {
  if (val instanceof Timestamp) return val.toMillis();
  return undefined;
}

export async function syncUserProfile(uid: string, displayName: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);
  const safeName = clampString(displayName || 'SmartBuy Buyer', 80) || 'SmartBuy Buyer';
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: safeUid,
        displayName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: safeName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listWishlistItems(uid: string): Promise<WishlistRecord[]> {
  const path = `users/${uid}/wishlist`;
  try {
    const q = query(
      collection(db, 'users', uid, 'wishlist'),
      where('userId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        userId: String(data.userId),
        productId: String(data.productId),
        productName: String(data.productName),
        brand: String(data.brand),
        category: data.category === 'laptop' ? 'laptop' : 'smartphone',
        priceInr: Number(data.priceInr),
        valueScore: Number(data.valueScore),
        addedAtMs: tsToMs(data.addedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addToWishlist(uid: string, product: Product): Promise<void> {
  const safeProductId = sanitizeId(product.id);
  const path = `users/${uid}/wishlist/${safeProductId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'wishlist', safeProductId), {
      userId: uid,
      productId: safeProductId,
      productName: clampString(product.name, 120),
      brand: clampString(product.brand, 60),
      category: product.category,
      priceInr: Math.max(1, Math.min(1000000, Number(product.priceInr))),
      valueScore: Math.max(0, Math.min(100, Number(product.valueScore))),
      addedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeFromWishlist(uid: string, productId: string): Promise<void> {
  const safeProductId = sanitizeId(productId);
  const path = `users/${uid}/wishlist/${safeProductId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'wishlist', safeProductId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function buildContextSummary(context: ExtractedContext): string {
  const parts: string[] = [];
  parts.push(context.category === 'all' ? 'Laptops & Phones' : context.category === 'laptop' ? 'Laptops' : 'Smartphones');
  if (context.budgetMax) parts.push(`Under ₹${context.budgetMax.toLocaleString('en-IN')}`);
  if (context.useCases.length) parts.push(context.useCases.slice(0, 2).join(', '));
  if (context.brands.length) parts.push(context.brands.slice(0, 2).join('/'));
  return clampString(parts.join(' · '), 240);
}

export async function listChatSessions(uid: string): Promise<ChatSessionRecord[]> {
  const path = `users/${uid}/chatSessions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'chatSessions'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        title: String(data.title),
        contextSummary: String(data.contextSummary ?? ''),
        category: data.category === 'laptop' || data.category === 'smartphone' ? data.category : 'all',
        budgetMax: Number(data.budgetMax ?? 0),
        messageCount: Number(data.messageCount ?? 0),
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveChatExchange(params: {
  uid: string;
  sessionId: string;
  isNewSession: boolean;
  title: string;
  context: ExtractedContext;
  userMessage: ChatTurnMessage;
  assistantMessage: ChatTurnMessage;
  totalMessages: number;
}): Promise<void> {
  const safeSessionId = sanitizeId(params.sessionId);
  const sessionPath = `users/${params.uid}/chatSessions/${safeSessionId}`;
  const sessionRef = doc(db, 'users', params.uid, 'chatSessions', safeSessionId);
  const contextSummary = buildContextSummary(params.context);
  const safeBudget = Math.max(0, Math.min(1000000, Number(params.context.budgetMax ?? 0)));

  try {
    if (params.isNewSession) {
      await setDoc(sessionRef, {
        userId: params.uid,
        title: clampString(params.title || 'Purchase Advisory Chat', 100),
        contextSummary,
        category: params.context.category,
        budgetMax: safeBudget,
        messageCount: Math.min(500, params.totalMessages),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(sessionRef, {
        contextSummary,
        category: params.context.category,
        budgetMax: safeBudget,
        messageCount: Math.min(500, params.totalMessages),
        updatedAt: serverTimestamp(),
      });
    }

    const userMsgId = sanitizeId(params.userMessage.id);
    await setDoc(doc(db, 'users', params.uid, 'chatSessions', safeSessionId, 'messages', userMsgId), {
      userId: params.uid,
      sessionId: safeSessionId,
      role: 'user',
      content: clampString(params.userMessage.content, 4000),
      createdAt: serverTimestamp(),
    });

    const aiMsgId = sanitizeId(params.assistantMessage.id);
    const recIds = (params.assistantMessage.recommendedIds ?? []).slice(0, 6).map((id) => clampString(id, 80));
    await setDoc(doc(db, 'users', params.uid, 'chatSessions', safeSessionId, 'messages', aiMsgId), {
      userId: params.uid,
      sessionId: safeSessionId,
      role: 'assistant',
      content: clampString(params.assistantMessage.content, 4000),
      recommendedIds: recIds,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, sessionPath);
  }
}

export async function loadSessionMessages(uid: string, sessionId: string): Promise<ChatTurnMessage[]> {
  const safeSessionId = sanitizeId(sessionId);
  const path = `users/${uid}/chatSessions/${safeSessionId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'chatSessions', safeSessionId, 'messages'),
      where('userId', '==', uid),
      where('sessionId', '==', safeSessionId),
      orderBy('createdAt', 'asc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        role: data.role === 'user' ? 'user' : 'assistant',
        content: String(data.content),
        recommendedIds: Array.isArray(data.recommendedIds) ? data.recommendedIds.map(String) : undefined,
        createdAt: tsToMs(data.createdAt) ? new Date(tsToMs(data.createdAt)!).toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteChatSession(uid: string, sessionId: string): Promise<void> {
  const safeSessionId = sanitizeId(sessionId);
  const path = `users/${uid}/chatSessions/${safeSessionId}`;
  try {
    const msgSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'chatSessions', safeSessionId, 'messages'),
        where('userId', '==', uid),
        where('sessionId', '==', safeSessionId),
        limit(60)
      )
    );
    for (const m of msgSnap.docs) {
      await deleteDoc(m.ref);
    }
    await deleteDoc(doc(db, 'users', uid, 'chatSessions', safeSessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
