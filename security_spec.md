# FLITCO Firestore Security Specification

## 1. Data Invariants
1. Default-deny catch-all at root `/{document=**}`.
2. All reads/writes require `request.auth != null && request.auth.token.email_verified == true`.
3. Office/Admin privilege is verified strictly via `request.auth.token.email == 'ced@indaco-servizi.eu'` (with `email_verified == true`) OR existence of `/admins/$(request.auth.uid)`.
4. PII (`drivers`: email, cellulare, numeroPatente) is isolated: `get` and `list` are restricted to `isAdmin() || resource.data.ownerId == request.auth.uid`.
5. Every `create` and `update` passes a standalone `isValid[Entity](incoming())` helper enforcing `keys().hasAll(...)`, `keys().hasOnly(...)`, data types, `.size()` bounds, regex ID safety, and server timestamp integrity (`createdAt == request.time`, `updatedAt == request.time`).
6. Bookings and incidents enforce `ownerId == request.auth.uid` on creation and immutability of `ownerId`, `vehicleId`, and `createdAt` on update.
7. Terminal booking states (`completata`, `annullata`) cannot be modified by non-admins.
8. Office collections (`maintenance`, `inspections`, `insurances`) and `vehicles` decommissioning/deletion are restricted strictly to admins.

## 2. Dirty Dozen Payloads (expected: PERMISSION_DENIED)
1. Unauthenticated read of `/vehicles`.
2. Unverified email user writing to `/bookings`.
3. Non-admin listing `/drivers` without `where('ownerId', '==', uid)`.
4. Creating a driver with `ownerId` spoofed to another user's UID.
5. Shadow field injection (`isAdmin: true`) when creating a booking.
6. Updating a booking after `stato == 'completata'` as a non-admin.
7. Mutating `ownerId` or `createdAt` on an existing booking.
8. Injecting a 1KB junk string as document ID.
9. Injecting a 10KB string into `descrizione` on `/incidents`.
10. Creating a booking with `fotoRitiroIds` exceeding 12 entries.
11. Non-admin writing to `/maintenance`, `/inspections`, or `/insurances`.
12. Creating a booking referencing a non-existent `vehicleId`.
