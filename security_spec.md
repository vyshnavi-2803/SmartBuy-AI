# SmartBuy AI — Security Rules Specification

## 1. Data Invariants
- All user data lives under `/users/{userId}` where `{userId}` matches `request.auth.uid` and `request.auth.token.email_verified == true`.
- No collection permits blanket `isSignedIn()` reads or unfiltered `allow list` queries.
- Subcollections (`wishlist`, `chatSessions`, `messages`) verify path ID validity (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), strict field allowlists (`hasAll` + `hasOnly`), size limits on every string and array, server timestamp enforcement (`request.time`), and parent existence/ownership (`get()`/`exists()`).
- Updates enforce `affectedKeys().hasOnly(...)` and keep `userId`/`createdAt` immutable.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice`.
2. Signed-in user `bob` reading `/users/alice`.
3. Signed-in user `alice` with `email_verified: false` creating `/users/alice`.
4. Creating `/users/alice` with shadow field `{ isAdmin: true }`.
5. Creating `/users/alice` with forged `uid: "bob"`.
6. Creating `/users/alice/wishlist/p1` with `priceInr: -500`.
7. Creating `/users/alice/wishlist/p1` with `category: "tablet"` (invalid enum).
8. Creating `/users/alice/wishlist/<200-char-invalid-id>` (ID poisoning).
9. Updating `/users/alice/chatSessions/s1` modifying `createdAt` or `userId`.
10. Creating `/users/alice/chatSessions/nonexistent/messages/m1` (orphan message).
11. Creating `/users/alice/chatSessions/s1/messages/m1` with `content` > 4000 chars or `recommendedIds` > 6 items.
12. `list` query on `/users/alice/chatSessions` executed by `bob`.
