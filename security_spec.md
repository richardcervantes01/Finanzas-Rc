# Security Specification — Caudal Finance App

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Every document in `/users/{userId}` and its subcollections (`transactions`, `budgets`, `tags`, `categories`) belongs exclusively to `request.auth.uid == userId`. No user can read, list, create, update, or delete another user's financial data or PII (`email`).
2. **Verified Identity Gate**: Every read and write operation requires an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
3. **Master Gate**: Subcollection writes (`transactions`, `budgets`, `tags`, `categories`) require the parent `/users/{userId}` document to exist.
4. **Immutable Ownership & Temporal Integrity**: `userId`/`uid` and `createdAt` are immutable after creation. `createdAt` on create and `updatedAt` on create/update must strictly equal `request.time`.
5. **Bounded Types & Strict Keys**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)`, positive monetary amounts (`> 0 && <= 999999999`), allowlisted payment methods (`yape`, `plin`, `sip`, `efectivo`, `tarjeta_credito`, `tarjeta_debito`), bounded strings, and bounded arrays (`tags.size() <= 8`).
6. **Secure List Queries**: `allow list` never performs `get()`/`exists()` and always verifies `resource.data.userId == request.auth.uid` on subcollections; `/users` collection listing is strictly denied (`allow list: if false`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User B attempts `get` on `/users/userA/transactions/tx1`. Expected: `PERMISSION_DENIED`.
2. **Users Collection Scrape**: Any authenticated user attempts `list` on `/users`. Expected: `PERMISSION_DENIED`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create a transaction. Expected: `PERMISSION_DENIED`.
4. **Identity Spoofing on Create**: User A creates `/users/userA/transactions/tx2` with `userId: "userB"`. Expected: `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: User A creates a transaction containing extra field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
6. **Negative or Zero Amount**: User A creates a transaction with `amount: -50`. Expected: `PERMISSION_DENIED`.
7. **Invalid Payment Method**: User A creates a transaction with `paymentMethod: "crypto"`. Expected: `PERMISSION_DENIED`.
8. **Oversized ID Poisoning**: User A writes to `/users/userA/transactions/` with a 200-char document ID containing spaces/symbols. Expected: `PERMISSION_DENIED`.
9. **Tag Array Overflow**: User A writes a transaction with 9 tags (`tags.size() == 9`). Expected: `PERMISSION_DENIED`.
10. **Immutable Timestamp Tampering**: User A updates a transaction modifying `createdAt` or setting `updatedAt` to a client-supplied past timestamp. Expected: `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: User A updates a transaction's `notes` field with a 1500-char string (exceeding `maxLength: 1000`). Expected: `PERMISSION_DENIED`.
12. **Orphaned Subcollection Write**: User A attempts to create a transaction before their parent `/users/userA` document exists. Expected: `PERMISSION_DENIED`.
