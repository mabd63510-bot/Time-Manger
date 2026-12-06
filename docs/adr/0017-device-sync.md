# ADR-0017: End-to-end encrypted device sync without a mandatory cloud

- **Status:** Proposed (design only; nothing implemented). Several choices below were decided on the owner's behalf and are
  listed in "Decisions taken on the owner's behalf"; each stays Proposed until the owner accepts it.
- **Date:** 2026-12-06
- **Deciders:** software architect (ASTA Studio); owner acceptance needed; `security-reviewer` review needed before any
  implementation phase ships (sync touches storage, secrets, network and permissions)

## Context
R-020 step 4 asks for secure sync between supported devices after web, Windows and Android; R-211 asks for secure cross-device
communication; R-124 asks for manual sharing or import where direct sync is unsupported; R-200 keeps data local by default and
the owner brief forbids a mandatory paid cloud. SECURITY section 11 already fixes the requirements: end-to-end encryption with
device keys, explicit QR pairing, no plaintext on any relay, forward secrecy and revocation of lost devices.

Forces specific to this codebase (inspected 2026-12-06):
- **Two possible Android topologies.** ADR-0011 chose option D (the same Python core runs on Android through Chaquopy). ADR-0016
  found D blocked: `pydantic-core` and patched `lxml` have no Android wheels. The owner must choose D1 (build the wheels) or the
  fallback B (phone is a thin client of the desktop). Sync must work for both: under D1 both devices are full replicas
  (multi-master); under B the desktop is the only replica and the phone needs an offline snapshot plus a write queue.
- **Current data model** (`backend/app/db/models.py`): every row has a random UUIDv4 string `id`, `created_at`, `updated_at`
  (UTC, `UTCDateTime`) and `workspace_id`. Tasks and events have an optional IANA `timezone`. Rows are hard-deleted.
  `user_preferences` is a per-workspace singleton. `AuditLog` stores full before/after JSON. A stub `SyncRecord`
  (`sync_records`: entity, entity_id, op, integer version, device_id, at) exists but nothing writes to it.
  `CalendarFeed` keeps only host and `url_hash`; the feed URL is a keychain secret (`feed:<id>`).
- **Invariants that a naive last-writer-wins merge would break** (CLAUDE.md, ADR-0005, ADR-0009, `domain/transitions.py`):
  fixed events are never silently overwritten; a deadline is not a work session and a missed session never changes the
  task; task states are exactly `pending`, `in_progress`, `completed`, `missed`, `canceled`, and `missed` is system-derived
  (users can never request it); scheduling is deterministic and every plan is a proposal.
- **Local API rule:** every local endpoint binds to 127.0.0.1. A LAN sync listener is a deliberate exception and needs a decision.

## Options considered

### Replication model
1. **Generic CRDT library (Automerge, Yjs/pycrdt) for all data.** Pros: proven convergence, rich text merge. Cons: domain
   invariants (state machines, fixed events) are not expressible as CRDT types, so we would still need domain rules on top;
   adds a large native dependency on three platforms (Python, Android, Rust); the document model does not match the
   relational SQLite schema, FTS5 and Alembic migrations.
2. **Desktop-authoritative primary/replica.** Pros: simplest; no merge. Cons: the phone cannot write offline under D1; makes
   the desktop a mandatory server; contradicts multi-master under D1.
3. **Operation log with hybrid logical clocks, per-field last-writer-wins registers and domain-specific merge rules, conflicts
   recorded as data (chosen).** Pros: fits the relational schema and the services layer that already computes before/after
   for the audit log; deterministic and testable as pure functions; invariants are enforced in one merge function shared by
   all replicas; the same envelope serves B (intent queue) and D1 (row ops). Cons: we own the convergence proof (mitigated
   by property tests); note bodies get conflict copies instead of character-level merge in v1.

### Transport (no mandatory paid cloud)
1. **Direct LAN pairing (chosen for v1 live sync):** QR code on the desktop, mutually authenticated Noise handshake over TCP on
   the local network. No third party sees anything. Needs both devices on the same network and the desktop app running.
2. **Encrypted sync bundle file (chosen for v1 offline path, satisfies R-124):** an end-to-end encrypted file exported on one
   device and imported on another through USB, the Android share sheet or any folder the user already uses. No listener at all.
3. **User-owned relay (later phase):** a store-and-forward mailbox the user controls, either a small self-hosted relay or a
   "folder relay" (an encrypted mailbox directory inside a folder the user already syncs, such as a USB drive, Syncthing or
   OneDrive). The relay sees only ciphertext, sizes and timing.
4. **Vendor-hosted relay (deferred, never mandatory):** only after the owner settles PRD open question 3 (monetization).
   Same envelope format as option 3, so it adds no protocol work.
5. **Third-party sync engines (Syncthing embedded, cloud database sync):** rejected; licensing (Syncthing is MPL-2.0 but Go,
   heavy to embed), no domain-aware merge, and cloud databases break local-first.

### Secure channel
1. **Noise Protocol Framework (chosen):** `Noise_XXpsk3_25519_ChaChaPoly_BLAKE2s` for pairing (the QR carries the one-time PSK),
   then `Noise_KK_25519_ChaChaPoly_BLAKE2s` for every later session between pinned static keys. Small, well specified, mutual
   authentication, forward secrecy from ephemeral keys, official test vectors. Risk: the Python implementation
   `noiseprotocol` (MIT) is not actively maintained; must pass dependency review in the S2 spike.
2. **Mutual TLS 1.3 with pinned self-signed certificates (fallback):** Python stdlib `ssl` (OpenSSL), ECDHE forward secrecy,
   no new dependency; pinning by fingerprint from the QR. Cons: pairing PSK must be sent inside the tunnel as an extra step;
   more configuration surface. Chosen as the fallback if no Noise implementation passes review.
3. **Hand-written protocol on raw primitives:** rejected.

## Decision

### 1. Layering
A new backend module `backend/app/sync/` sits beside `ingestion/` and `assistant/` (it is not part of `domain/`):
- `sync/clock.py` (HLC), `sync/merge.py` (pure merge rules, no I/O, unit and property tested), `sync/log.py` (change log
  read/write), `sync/peers.py` (paired devices, cursors), `sync/transport/` (LAN Noise, bundle file, later relay),
  `sync/crypto.py` (keys through the existing `security/secrets` keychain abstraction).
- **Services write the change log** in the same transaction as the domain change and the audit entry. Routers never write it.
- **Incoming changes are applied through the services layer**, not raw SQL: Pydantic validation, domain invariants, audit entry
  with `actor=sync` and the origin device id. A change that fails validation is quarantined (kept, not applied, shown in
  Settings > Sync) and never blocks later changes for other rows.
- Sync never calls the AI provider, never creates ASTA tool calls and never runs the scheduler. After a merge the deterministic
  conflict detector (R-040) runs and shows overlaps; nothing is auto-moved.

### 2. Data model changes (Alembic migrations, phase S0)
| Change | Detail |
|---|---|
| **Stable ids** | Keep the existing string UUID `id` as the global id; generated only on the creating device; never reused. New rows use UUIDv7 (time-ordered, better index locality); existing UUIDv4 ids stay valid. |
| **Deterministic ids where two devices can create "the same" row** | UUIDv5 under a fixed app namespace: singletons (`user_preferences`, `user_profile`: `uuid5(ns, workspace_id + table)`); imported items (`uuid5(ns, workspace_id + adapter + external_id)`) so two devices importing the same feed event converge instead of duplicating; domain objects created by approving an inbox item (`uuid5(ns, inbox_item_id + index)`); recurrence overrides (`uuid5(ns, parent_id + original_start_utc)`); conflict records (`uuid5(ns, sorted op ids)`). |
| **Hybrid logical clock** | 64-bit physical milliseconds + 16-bit counter + 128-bit node id; total order is lexicographic on that tuple; stored as fixed-width hex text so SQLite indexes sort correctly. Remote clocks more than 1 hour ahead of the receiver's wall clock are rejected for that batch with a "device clock is wrong" message (prevents a far-future write from winning forever). |
| **Per-row sync metadata** | New table `sync_row_meta(entity, entity_id, row_hlc, field_hlc JSON, origin_device_id, deleted, deleted_hlc)`, primary key `(entity, entity_id)`, index on `row_hlc`. Keeping clocks in a side table leaves domain tables and the API contract unchanged. |
| **Tombstones** | Deletes become tombstones in `sync_row_meta` (`deleted=1`). The domain row moves to a 30-day "Recently deleted" area with its payload; after 30 days (or an explicit purge) the payload is erased everywhere and only `entity, entity_id, deleted_hlc` remain, kept indefinitely (about 60 bytes per delete) so a long-offline device can never resurrect a deleted row. |
| **Change log** | Replace the unused `sync_records` stub with `sync_changes(origin_device_id, origin_seq, hlc, entity, entity_id, op: upsert|delete|purge|control, fields JSON, base_hlc JSON, schema_version)`, primary key `(origin_device_id, origin_seq)`. `base_hlc` holds, per changed field, the field clock the editor had seen; it is how concurrency is detected. Pruned once every active peer has acknowledged it. |
| **Peers and cursors** | `sync_peers(device_id, display_name, platform, static_public_key, status: active|revoked, paired_at, revoked_at, last_seen_at, acked_vector JSON)`. The version vector maps origin device id to the highest `origin_seq` seen, so changes relay correctly through a third device. |
| **Conflicts as data** | `sync_conflicts(id, entity, entity_id, kind, fields, winner JSON, loser JSON, winner_device, loser_device, status: open|resolved|dismissed)`. Synced like any row, so resolving on one device resolves everywhere. Resolution is an ordinary user edit. |
| **Time** | Instants stay UTC (`UTCDateTime`) plus an IANA zone on tasks, events and preferences (already present). **All-day events change to local dates** (`start_date`, `end_date` + zone) instead of UTC instants, so an all-day event does not shift when devices are in different zones. RRULEs expand on read in the item's zone; overrides are rows with `recurrence_parent_id` + `original_start_utc`. DST transitions are tested on both sides. |
| **Device identity** | `device_id = first 16 bytes of SHA-256(static public key)`. Restoring a backup generates a new identity and requires re-pairing, so a restored device can never reuse `(origin_device_id, origin_seq)` pairs. |
| **Sync scope per row** | Each synced table is listed in a `SYNCED_TABLES` registry with its merge policy; anything not listed is device-local by construction (deny by default). |

### 3. Merge rules (pure functions in `sync/merge.py`)
Every replica applies the same rules in any order and reaches the same state (strong eventual consistency).

1. **Default:** per-field last-writer-wins by HLC. Concurrent edits to different fields of the same row both survive.
   Concurrency is detected when the receiver's field clock is neither the op's `base_hlc` nor older than it.
2. **Fixed events (`is_fixed = true`) are never silently overwritten.** Concurrent changes to `start_at`, `end_at`,
   `start_date`, `end_date`, `all_day`, `timezone`, `recurrence_rule` or `is_fixed` still converge by HLC (all devices must
   agree), but always create an open `sync_conflicts` record holding the losing values and a visible notice
   ("This appointment was changed on two devices; review"), with one-click restore of the other version. A
   non-concurrent edit is a normal user edit and needs no notice. Sync never runs the scheduler; if a merged session overlaps a
   fixed event the existing conflict view shows it and the event is untouched.
3. **Deadlines vs work sessions:** a task's `deadline_at` and its sessions are separate rows with separate clocks. A session's
   status change (including `missed`) never writes the task row. Two devices scheduling sessions into the same slot produce two
   sessions; the post-merge conflict detector reports the overlap.
4. **Task state machine:** `status` is merged as a whole with `completed_at`/`canceled_at` (one register).
   - Causally ordered changes: the later one wins (it was made with knowledge of the earlier).
   - Concurrent user changes: deterministic precedence `completed > canceled > in_progress > pending`, plus a conflict record
     when `completed` and `canceled` collide (work done is preserved; the user can switch).
   - `missed` is system-derived and never wins over a concurrent user transition. After every merge each replica re-runs the
     pure derivation (`deadline_at` passed and status open gives `missed`), so all replicas agree given the same data.
     Session `missed` is derived the same way.
   - The merged value is always one of the five states, and a `missed` task returning to `pending` still requires a future
     deadline (re-validated after merge; otherwise the derivation marks it `missed` again).
5. **Delete vs concurrent edit:** delete wins; the edit is kept in the tombstone's "Recently deleted" payload and a conflict
   record is created, so the user can restore. Deleting a task tombstones its sessions and reminders on every replica
   (deterministic cascade); a session added concurrently to a deleted task is tombstoned too, with a conflict record.
6. **Notes:** title and body are LWW; on a concurrent body edit the losing body is kept in a conflict record and offered as
   "Keep both / keep this / keep that". Tags merge as a set union (add wins). No character-level CRDT in v1.
7. **Append-only tables** (`audit_logs`, `task_history`, conversation messages): insert-only, no conflicts. When an item is
   purged, a `purge` op also redacts the before/after payloads referring to it in synced audit entries (R-209).
8. **ASTA conversation taint** (`ai_conversations.tainted`): merged by logical OR; it can never be cleared by sync (ADR-0014).
9. **Inbox items:** causally ordered decisions: the later one wins. Concurrent approve and reject: approve wins and a conflict
   record lets the user undo it (the created object is easy to delete; a lost approval is invisible). Created objects use
   deterministic ids, so approving on two devices creates one task, not two.
10. **Provenance is preserved:** `source_item_id` and origin syncs with the row, so content that was imported (untrusted) stays
    untrusted on every device and keeps triggering the confirmation rules of ADR-0014.
11. **Mass-change guard:** an incoming batch that would delete more than 200 rows or more than 20 % of a table pauses sync and
    asks the user ("Phone wants to delete 1,500 items. Apply / Reject / Show"). An automatic local backup is taken before any
    paused batch is applied.
12. **Schema versions:** each op carries `schema_version`. Peers sync only when both support the same sync protocol major
    version; otherwise sync pauses with "Update Time Manger on <device>" and queued changes are kept. No partial application.

### 4. What syncs and what never syncs
| Syncs (user data) | Never syncs |
|---|---|
| Tasks, subtasks, work sessions, events, reminders (each device schedules its own local notifications; dismissal syncs), categories, notes, preferences that are not device-specific, inbox items and their decisions, sources' display metadata, memories (text, kind, source), conversations and messages (user can turn off per data class), audit log, task history, sync conflicts, tombstones | OAuth tokens, API keys, any keychain secret, the session token, device private keys; **calendar feed URLs** (feed metadata syncs and shows "Enter the feed address on this device to refresh it here"; the feed keeps working on the device that has the URL and its events sync as ordinary rows); model weights and model settings tied to hardware; embeddings (derived; each device re-embeds with its own model); AI metrics; pending ASTA actions (confirmations are device-local and expire); import jobs and parser state; logs and diagnostics; OS permission state (notification-listener allowlist, microphone, exact alarms); window and notification settings; local backups |
| Documents and original files: metadata and SHA-256 in S1/S2; file contents on demand in S3 (content-addressed, encrypted like any envelope) | |

### 5. Transport and pairing
- **Topology:** the desktop is the only listener. Android (D1 or B) and any later device always connect outward, which avoids an
  Android background listener and Doze issues. Android syncs on app open, on share-intent import and on a WorkManager job when
  on an unmetered network.
- **LAN listener (exception to "127.0.0.1 only"):** a separate sync socket in the backend, off by default, enabled only while
  "Sync with my devices" is on; it speaks only the Noise protocol, accepts only pinned peers (plus one pairing window), never
  serves `/api/v1`, has frame size caps (1 MiB), per-peer rate limits and a handshake timeout. The local API itself stays on
  127.0.0.1. Windows Firewall rule scoped to private networks only.
- **Discovery:** the QR carries the desktop's current LAN addresses and port; DNS-SD (`_tmsync._tcp`) with an opaque, rotating
  instance name may be added on Android through the native `NsdManager` and on Windows through the OS DNS-SD API. The Python
  `zeroconf` package is LGPL-2.1 and needs a license review before use.
- **Pairing flow:** desktop shows a QR (valid 2 minutes, single use, 3 attempts) with protocol version, desktop static public
  key, a 128-bit one-time PSK and addresses. The phone runs `Noise_XXpsk3`; both screens then show a 6-digit code derived from
  the handshake hash and both users confirm. Static keys are pinned in `sync_peers`. A joining device must have an empty
  workspace; it receives a snapshot (current rows, field clocks, tombstone ids) and then deltas.
- **Sessions:** `Noise_KK` between pinned keys; exchange version vectors; send missing changes in HLC order in batches; ack
  updates the vector. Duplicate delivery is harmless (ops are idempotent by `(origin_device_id, origin_seq)`).
- **Encrypted bundle file and relays (store-and-forward):** no interactive handshake, so each envelope is sealed per recipient
  with HPKE (RFC 9180, auth mode, X25519 + ChaCha20-Poly1305), carrying sender device id and a per-recipient monotonic sequence
  number (replay and rollback detection; gaps are reported). Forward secrecy is weaker than live Noise sessions (compromise of a
  recipient's static key exposes envelopes still stored on the relay); the relay phase S4 adds signed, rotating prekeys and short
  mailbox retention. Mailbox ids are random and rotate.
- **Thin-client fallback B:** same pairing, keys and Noise channel. The phone keeps an encrypted read-only snapshot (today and the
  next 14 days of tasks, sessions, events, reminders) and an **intent queue** of API calls (create/complete task, add note,
  share-intent imports) with client-generated ids and idempotency keys. On reconnect the desktop replays each intent through the
  normal API and services, so the state machine and scheduler run in one place; rejected intents are shown to the user. No
  row-level merge is needed in B.

### 6. Key management
- Each device has one long-term X25519 static key pair generated when sync is first enabled.
- **Windows:** private key in Windows Credential Manager through the existing `keyring` abstraction (`security/secrets.py`),
  namespaced per workspace (SECURITY section 8).
- **Android:** an AES-256-GCM wrapping key generated inside Android Keystore (StrongBox when available, non-exportable); the X25519
  private key is stored only wrapped, in app-private storage, and unwrapped in memory when a sync session runs. This is the
  same Kotlin "SecretStore" plugin ADR-0016 already lists as missing (it also replaces `TM_SECRET_BACKEND=memory`).
- Private keys never appear in SQLite, logs, exports, backups or sync payloads. `allowBackup=false` stays.
- No shared group key in v1: all encryption is pairwise between devices (few devices per user), so revocation never needs a group
  re-key. Optional key rotation: a device can rotate its static key by announcing the new key over an existing KK session.

### 7. Delete-all and revoke-device semantics
- **Delete an item / a source and its data:** tombstones propagate; payload purge after 30 days or on explicit purge propagates as
  `purge`; each device deletes derived embeddings and FTS entries locally.
- **Delete all data** offers two explicit choices (destructive tier, typed confirmation):
  1. *This device only:* leave sync (self-revoke announced to peers if reachable), wipe local data and keys. Other devices keep
     their data.
  2. *Everywhere:* a signed `workspace_erase` control op is sent to all active peers; each peer that receives it wipes the
     workspace, its keys and its sync state and shows a notice. The UI states plainly that a device that never reconnects (lost,
     offline, revoked) cannot be erased remotely.
- **Revoke a device:** from any active device, after OS authentication (Windows Hello/PIN or Android biometric/device credential).
  The peer is marked `revoked`; a revocation control op propagates so all other devices refuse it; its later changes are
  rejected; changes it made before revocation stay (they are already user data and are in the audit log). Best-effort "wipe on
  next contact" is sent if it reconnects. Revocation is final; re-adding the device means fresh pairing with a new key.
- **Revoked device's own view:** sync stops, data stays local until the user deletes it.

### 8. Threat model (summary; full review by `security-reviewer`)
| Adversary / risk | Mitigation |
|---|---|
| LAN attacker (sniffing, MITM, spoofed discovery) | Noise with pinned static keys; pairing PSK from QR plus 6-digit confirmation; discovery data is never trusted, only the key is |
| Photographed or leaked QR | 2-minute single-use PSK, 3 attempts, both screens must confirm the code, new peer shown in device list with notification on all devices |
| Relay or cloud-folder operator | Only HPKE ciphertext; rotating mailbox ids; sequence numbers detect deletion, replay and rollback; metadata (size, timing) leakage documented |
| Replay of old messages | Noise nonces per session; per-recipient sequence numbers in envelopes; ops idempotent by origin id and sequence |
| Compromised or stolen unlocked paired device | Can inject valid changes: validation through services, audit with origin device, mass-change guard, automatic backup before large batches, revocation from another device; cannot raise ASTA privileges (sync never creates tool calls) |
| Stolen locked device | OS disk encryption (BitLocker / Android FBE); keys wrapped by OS keystore; SECURITY section 9 at-rest decision becomes more pressing because sync adds copies |
| Clock manipulation | HLC; reject ops more than 1 hour in the future |
| Malformed or hostile payloads (parser bugs, oversized frames) | Frame and batch caps, Pydantic validation, quarantine, fuzz tests on the decoder |
| Prompt injection through synced content | Provenance syncs with the row; imported text stays untrusted on every device (ADR-0014 taint rules) |
| Protocol downgrade | Version in the Noise prologue (authenticated); no fallback to a weaker version |
| Secrets exfiltration through sync | `SYNCED_TABLES` deny-by-default registry; a test asserts that no keychain-backed field, token or URL column is in any payload |
| Exposure of the local API | Sync socket is separate and never routes to `/api/v1`; the API remains on 127.0.0.1 |

### 9. Phased implementation plan
| Phase | Scope | Depends on | Exit criteria (tests) |
|---|---|---|---|
| **S0: sync-ready data model** | HLC, `sync_row_meta`, `sync_changes`, tombstones and Recently deleted, deterministic ids, all-day as local dates, `SYNCED_TABLES` registry, services write the change log, pure `merge.py`. No network. | Nothing (can start now, independent of D1/B) | T-SY-01 to T-SY-06, T-SY-12 |
| **S1: encrypted bundle sync** | Export/import of HPKE-sealed change bundles between two installs; pairing by QR shown on screen and scanned (or a typed code) without a network; Settings > Sync with conflicts and quarantine views. | S0, SecretStore on Android | T-SY-07, T-SY-08, T-SY-11, T-SY-13 |
| **S2: LAN live sync** | Noise library review (or mTLS fallback), desktop listener, pairing, KK sessions, Android WorkManager job; revoke and delete-everywhere. | S1; owner decision D1 or B (B uses the intent queue instead of row merge) | T-SY-09, T-SY-10, T-SY-14, T-SY-15 |
| **S3: files and optional data classes** | Document contents on demand, per-class toggles (conversations, memories). | S2 | T-SY-16 |
| **S4: user-owned relay** | Folder relay first, then a small self-hostable relay; signed rotating prekeys. | S2; security review | T-SY-17 |
| **S5: vendor relay (optional)** | Only if the owner decides monetization (PRD open question 3). | S4 | Same as S4 |

### 10. Test strategy
New tests are listed in `docs/TEST_PLAN.md` section 9 (T-SY-01 to T-SY-17). The core is **property-based convergence testing**
with Hypothesis (already a pinned dev dependency, MPL-2.0): generate random operation sequences on 3 in-process replicas
(separate SQLite files), deliver changes with random order, duplication, delay and partitions, then assert identical state, and
assert every invariant after every merge (fixed events never changed without an open conflict record, session status never
changes task status, task status is always one of the five states, `missed` always equals the derivation, no row resurrects
after a tombstone). Merge rules also get language-neutral JSON vectors (extends T-TR-11) so a future Kotlin or TypeScript client
can prove the same results. Migration tests prove that an existing database gains clocks and deterministic singleton ids
without data loss.

## Decisions taken on the owner's behalf (Proposed until accepted)
1. Replication: operation log + HLC + per-field LWW + domain merge rules; no generic CRDT library; note bodies use conflict
   copies in v1.
2. Transports in v1: LAN direct and encrypted bundle file; user-owned relay later; no vendor relay unless monetization is decided.
3. Channel: Noise XXpsk3 for pairing and KK for sessions; mTLS 1.3 with pinned certificates as the fallback if no maintained Noise
   implementation passes dependency review.
4. The desktop is the only listener; the LAN sync socket is an explicit, default-off exception to "bind to 127.0.0.1 only".
5. Concurrent task status precedence `completed > canceled > in_progress > pending`; `missed` is always derived.
6. Delete wins over concurrent edits; 30-day Recently deleted; id-only tombstones kept indefinitely.
7. Concurrent edits to a fixed event's time converge by HLC but always raise a visible conflict with restore (not silent).
8. A joining device must be empty; merging two independent workspaces is an import, not sync.
9. Pairwise keys only, no group key; revocation is final and cannot guarantee remote wipe.
10. "Delete all" offers "this device only" and "everywhere".
11. Feed URLs and every keychain secret never sync; feeds show "enter the address on this device".
12. Conversations and memories sync by default with per-class opt-out; embeddings, AI metrics and pending ASTA actions never sync.
13. Mass-change guard at 200 rows or 20 % of a table.
14. Clock-skew limit 1 hour; protocol-version mismatch pauses sync instead of partial application.
15. Under fallback B, the phone uses an intent queue replayed through the desktop API instead of row merge.
16. Restoring a backup creates a new device identity.
17. All-day events move to local dates plus zone (schema change in S0).

## Consequences
- **Positive:** works with no cloud at all; one design serves D1 and B; invariants are enforced in one pure, testable merge function;
  S0 can start immediately and also improves the app without sync (Recently deleted, all-day correctness, deterministic import ids).
- **Negative:** every write path in services must emit change-log entries (a missed path means a silent divergence; mitigated by a
  test that every mutating service function produces a change, T-SY-12); tombstone ids grow forever (small); live sync needs the
  desktop running on the same network until a relay exists; under B the phone is not fully functional offline.
- **New exception to a security rule:** the LAN sync socket; needs `security-reviewer` sign-off and an update to SECURITY section 3.
- **Dependencies to evaluate before S1/S2 (none installed):** a Noise implementation (Python `noiseprotocol`, MIT, maintenance
  risk), HPKE (via `cryptography`, Apache-2.0/BSD, if its HPKE API covers auth mode, otherwise a reviewed alternative), a QR
  generator and an Android QR scanner (license check), DNS-SD (avoid LGPL `zeroconf` unless reviewed). Record in `docs/DEPENDENCIES.md`.
- **Follow-ups:** update SECURITY sections 3, 7, 9 and 11 when accepted; `docs/ARCHITECTURE.md` section 17 tracks this design;
  the Android SecretStore plugin is shared with ADR-0016.
