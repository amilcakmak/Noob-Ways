# Noobs-Ways Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path returns `PERMISSION_DENIED` for all reads and writes.
2. **Owner-Only Access**: Users may only `get`, `create`, `update`, and `delete` documents under `/users/{userId}` where `userId == request.auth.uid`. Blanket `list` queries are disabled across all collections.
3. **Verified Identity Writes**: Every write requires `request.auth != null && request.auth.token.email_verified == true`.
4. **Master Gate Sync**: Subcollections `/users/{userId}/private/{docId}` and `/users/{userId}/saves/{saveId}` verify the parent `/users/{userId}` document exists and belongs to `request.auth.uid`.
5. **PII Isolation**: User email is stored solely under `/users/{userId}/private/profile`, never in `/users/{userId}` or any shared collection.
6. **Immutability & Server Timestamps**: `ownerId` and `createdAt` cannot change after creation; `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
7. **Strict Schema & Size Bounds**: Every document enforces exact `hasAll`/`hasOnly` keys on create, `affectedKeys().hasOnly(...)` on update, string `.size()` bounds, integer/number bounds, and `payload.party.size() <= 3`.
8. **No JSON Blobs**: Saves are stored as native Firestore maps (`payload`), never stringified JSON blobs.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-User Read (`users/otherUid`)**: Signed-in user `alice` tries `get /users/bob`. -> Expected: `PERMISSION_DENIED`.
2. **Cross-User Write (`users/bob/saves/main`)**: Signed-in user `alice` writes `ownerId: "bob"` under Bob's path. -> Expected: `PERMISSION_DENIED`.
3. **Collection Scrape (`list /users`)**: Signed-in user runs `getDocs(collection(db, 'users'))`. -> Expected: `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Create `/users/alice` with extra ghost field `{ isAdmin: true }`. -> Expected: `PERMISSION_DENIED`.
5. **Unverified Email Write**: Token has `email_verified: false` attempting `create /users/alice`. -> Expected: `PERMISSION_DENIED`.
6. **ID Poisoning**: Write to `/users/alice/saves/<150-char-invalid-id!@#>` or wrong `saveId != 'main'`. -> Expected: `PERMISSION_DENIED`.
7. **Client-Spoofed Timestamp**: Create `/users/alice` with `createdAt: new Date(0)` instead of `serverTimestamp()`. -> Expected: `PERMISSION_DENIED`.
8. **Owner Reassignment on Update**: Update `/users/alice` changing `ownerId` from `"alice"` to `"mallory"`. -> Expected: `PERMISSION_DENIED`.
9. **Oversized DisplayName (DoW)**: Update `/users/alice` with `displayName` of 5,000 characters. -> Expected: `PERMISSION_DENIED`.
10. **PII Leak to Non-Owner**: `alice` tries `get /users/bob/private/profile`. -> Expected: `PERMISSION_DENIED`.
11. **Malformed Party Array in Save**: Create `/users/alice/saves/main` with `payload.party` containing 10 items or non-string element `[123]`. -> Expected: `PERMISSION_DENIED`.
12. **Orphaned Subcollection Write**: Create `/users/alice/saves/main` before parent `/users/alice` exists (outside atomic batch). -> Expected: `PERMISSION_DENIED`.
