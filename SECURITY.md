# Security Policy

OmniTerm is a credential-storing tool, so its security model *is* the product. This file states what we protect, what we don't, where we are weak today, and how to report a problem privately.

## Supported versions

OmniTerm is pre-1.0. Only the latest `main` is supported. There are no maintained release branches yet; fixes land on `main`.

## Reporting a vulnerability

Please disclose privately. **Do not open a public issue for a security vulnerability.**

- Email: `security@<your-org>.example` — **placeholder; replace with a real address before publishing.**
- Or use GitHub private security advisories on the repository ("Report a vulnerability").

Target acknowledgement window: **72 hours** (aspirational, not a guarantee at this stage). Please give us a reasonable chance to ship a fix before any public disclosure.

## Threat model

Summarized from [docs/PROJECT-PLAN.md §5](docs/PROJECT-PLAN.md).

**Assets to protect**

- The vault file at rest (passwords, keys, host configs).
- Secrets in memory during a session.
- The integrity of SSH connections (no MITM).

**In scope — local app**

- **Stolen vault file** (lost laptop, backup, sync folder) → Argon2id KDF (time=3, mem=64 MiB) + per-vault random salt makes offline brute-force expensive.
- **Network MITM on the path to a server** → real host-key verification against `~/.omniterm_known_hosts` with TOFU prompts; mismatch is a hard reject.
- **Memory scraping by malware** → minimize plaintext-secret lifetime; zero key buffers on lock; never log secrets.
- **Curious local user** → vault locked by default; auto-lock on idle.

**In scope — team vaults and RBAC (Phase 7, shipped)**

- Each team vault has a random symmetric **content key** (32 bytes, `crypto/rand`). This key is the actual encryption key for team vault items.
- When a member joins, the inviting client wraps the content key to the invitee's X25519 public key using NaCl box (`golang.org/x/crypto/nacl/box` with an ephemeral keypair): `WrapKey(recipientPub, contentKey)`. **The server never holds the content key unwrapped** — it only stores the per-member opaque wrapped-key blob.
- The server verifies that the `public_key` submitted when adding a member matches the key the invitee registered on their account (`POST /accounts/public-key`), preventing an admin from substituting an attacker-controlled key.
- RBAC (owner/admin/member/read-only) is enforced server-side on visibility and actions using a strict rank check (`rank[target] < rank[actor]`). Decryptability is enforced cryptographically — a member can only decrypt content their wrapped key was issued for.
- **Revocation:** removing a member bumps `content_key_version` on every team vault. The client detects staleness on the next access (cached key evicted when server version > cached version). **Known gap:** the client does not yet generate a new content key and re-wrap to remaining members — see Known weak spots below.
- The audit log records metadata events only (sign-in, vault access, membership changes, role changes) — never session content or plaintext credentials.
- **Web admin UI** for teams is deferred to Phase 8. Team management is currently done through the desktop client's Teams sidebar.

**In scope — zero-knowledge sync server (Phase 6, shipped)**

- A compromised or malicious server operator (including the maintainers, if running the managed service) must **not** be able to read any user's vault. The server stores only ciphertext; all encryption/decryption happens client-side; the master secret never leaves the device.
- The auth-key/encryption-key split (§6.2) ensures the server cannot derive the encryption key even if it receives the auth credential: `encryption_key = Argon2id(password, vault_salt)`; `auth_key = Argon2id("omniterm-auth:" + password, auth_salt)` — independent salts, domain-separated inputs.
- The server re-hashes the client-derived auth key server-side (Argon2id, time=2, mem=32 MiB) so a database breach does not let an attacker replay stored material without redoing the full client KDF.
- **Timing-oracle fix:** the login path now performs equal Argon2id work for unknown-email and bad-password cases, preventing account-existence enumeration by response latency.
- Account-takeover at the server exposes metadata and the ability to receive future encrypted blobs — **not** plaintext secrets, since the attacker lacks the decryption key.
- A revoked team member must lose future access — per-vault content keys should be re-wrapped on membership change. **Known gap (Phase 7):** the server increments `content_key_version` on revocation and the client now detects staleness (evicts the cached key on the next access), but the client does not yet generate a new content key and re-wrap it to remaining members. Until full rotation is implemented, revocation prevents the removed member from obtaining future wrapped keys but does not protect data they already cached. Rotate any underlying SSH/server credentials when removing a member.

**Explicitly out of scope**

- A compromised OS or a kernel-level keylogger on the client machine.
- Content-level inspection of sessions by the server operator — by design, the zero-knowledge architecture makes this impossible.

## Known weak spots (pre-1.0)

The Phase 1–6 security gaps have been addressed. Remaining open items:

- **Hardware key (FIDO2/YubiKey) unlock** — OS-keychain biometric unlock is shipped (Phase 5A); FIDO2 hardware keys are planned but not yet implemented.
- **Team vault key rotation** — on member revocation, the server bumps `content_key_version` and the client detects staleness on next access. Full rotation (generating a new content key, re-encrypting vault items, re-wrapping to remaining members) is planned for Phase 8. Until then, revocation stops future wrapped-key distribution but does not protect data the removed member already cached.
- **No per-account storage quota** — the sync server accepts unlimited vault items from a single authenticated account; quota enforcement is planned.

The desktop app is considered safe for sensitive credentials. The sync server is suitable for self-hosting; a third-party audit is recommended before using the managed service for high-value secrets.

## Crypto baseline (shipped)

- **Vault KDF:** Argon2id, time=3, mem=64 MiB, threads=4, key=32 bytes; 16-byte random salt stored in the vault file.
- **Vault encryption:** AES-256-GCM; GCM key derived from Argon2id output; fresh random nonce per write; versioned JSON envelope.
- **Sync auth-key derivation:** Argon2id with domain-separated input (`"omniterm-auth:" + password`) and an independent 16-byte random salt stored in `~/.omniterm-sync.json`; time=3, mem=64 MiB, threads=4.
- **Server-side auth-key hashing:** Argon2id, time=2, mem=32 MiB, threads=1; per-account random salt. Timing-safe comparison with `crypto/subtle.ConstantTimeCompare`; timing-equalized unknown-email path.
- **Team content-key wrapping (Phase 7):** ephemeral X25519 keypair + NaCl box (`WrapKey`/`UnwrapKey`). Wire format: `[ephemeralPub(32)] [nonce(24)] [box.Seal(contentKey)]`. The server stores the wrapped blob per member and never holds the unwrapped content key. Members derive their X25519 keypair from the Ed25519 identity seed (libsodium/Signal convention; seed reuse audited as safe for this construction).
- **OS keychain:** X25519 NaCl box wraps the vault master key before storing in the OS keychain; biometric gate enforced by the OS.
