# Exxy Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}/expenses/{expenseId}` belongs exclusively to `userId`. No other user may read, list, create, update, or delete it.
2. Every document under `/users/{userId}/preferences/settings` belongs exclusively to `userId`. Only `prefId == "settings"` is permitted.
3. Writes require an authenticated user whose `email_verified == true` and `request.auth.uid == userId`.
4. `ownerId` and `createdAt` are immutable after document creation.
5. All timestamp fields (`createdAt`, `updatedAt`) must equal `request.time`.
6. Every string field is strictly bounded by `maxLength`, and `nextDueDate`, `lastPaidDate`, `color`, and path IDs enforce regex patterns matching `firebase-blueprint.json`.
7. `amount` must be a number between `0.01` and `1000000`.
8. `reminderDays` must be a number between `0` and `30`. `customDates`, when present, must be a list of at most `24` entries. `autoPay`, when present, must be a boolean.
9. No shadow/extra fields are allowed on create (`hasAll` + `hasOnly`) or update (`affectedKeys().hasOnly(...)`).
10. Read/list queries on `/users/{userId}/expenses` strictly verify path ownership `request.auth.uid == userId`.

## 2. Narrow Legacy Compatibility
- Pre-migration expense documents that still carry `userId == request.auth.uid` (instead of `ownerId`) remain readable/deletable by their owner and allow marking paid (`lastPaidDate`, `nextDueDate`, `updatedAt`) with strict ISO date and `request.time` checks.

## 3. Denied Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/list on `/users/alice/expenses`.
2. Cross-user read/list/write (`auth.uid == "bob"` targeting `/users/alice/...`).
3. Unverified email write (`auth.token.email_verified == false`).
4. Identity spoofing (`ownerId != userId`) on create or update.
5. Shadow/extra field injection on create or update.
6. Client-spoofed `createdAt` or `updatedAt` timestamps (`!= request.time`).
7. Invalid category, frequency, color, ISO date, amount, or `prefId != "settings"`.
8. Invalid or oversized document IDs.
