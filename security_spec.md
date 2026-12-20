# V-FORGE Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `/users/{userId}` and its subcollections (`sessions`, `metrics`, `records`) can ONLY be read, listed, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **Parent Existence (Master Gate)**: No `session`, `metric`, or `record` can be created or updated unless the parent `/users/{userId}` document exists.
3. **Immutable Ownership & Creation Timestamps**: `uid` / `userId` and `createdAt` can never be altered after creation. All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.
4. **No Shadow Fields**: Every write must satisfy exact key allowlists (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update).
5. **Bounded Strings, Numbers & Arrays**: Every string enforces `.size()` limits, every ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars), every array is bounded, and all muscle group lists are validated against a closed allowlist.
6. **Zero Blanket Listing**: `/users` cannot be listed at all. Subcollection `allow list` rules explicitly enforce `isOwner(userId) && resource.data.userId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /users/uid_a/sessions/s1` with `auth == null`.
2. **Unverified Email Write**: `CREATE /users/uid_a` with `auth.token.email_verified == false`.
3. **Cross-Tenant Read**: User B attempting `GET /users/uid_a/metrics/m1`.
4. **Cross-Tenant List**: User B attempting `LIST /users/uid_a/sessions`.
5. **User Directory Scraping**: Authenticated User A attempting `LIST /users`.
6. **Identity Spoofing on Create**: User A creating `/users/uid_a/sessions/s1` with `userId: "uid_b"`.
7. **Shadow Field Injection**: User A creating `/users/uid_a` with extra field `isAdmin: true`.
8. **ID Poisoning**: User A creating `/users/uid_a/sessions/bad$id..with..chars` or >128 char ID.
9. **Client Timestamp Forgery**: User A creating a `BodyMetric` with a forged past `createdAt` instead of `request.time`.
10. **Immutable Field Tampering**: User A updating `BodyMetric` to mutate `createdAt` or `userId`.
11. **Invalid Enum / Muscle Injection**: User A creating a `WorkoutSession` with `primaryMuscles: ["invalid_muscle"]` or `rpe: 99`.
12. **Denial-of-Wallet Oversized String**: User A creating a `WorkoutSession` with `notes` > 600 chars or > 10 exercises.
