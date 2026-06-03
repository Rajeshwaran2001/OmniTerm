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

- **Stolen vault file** (lost laptop, backup, sync folder) → it must not be cheaply brute-forceable. Mitigation: a strong KDF (Argon2id) with a per-vault random salt. *(See known weak spots — not yet implemented.)*
- **Network MITM on the path to a server** → SSH must not be silently interceptable. Mitigation: real host-key verification against a `known_hosts` store with explicit trust-on-first-use (TOFU) prompts. *(See known weak spots — not yet implemented.)*
- **Memory scraping by malware** → minimize plaintext-secret lifetime; zero key buffers on lock; never log secrets.
- **Curious local user** → vault locked by default; auto-lock on idle.

**In scope — future zero-knowledge server**

- A compromised or malicious server operator (including the maintainers, if running the managed service) must **not** be able to read any user's vault. The server only ever stores ciphertext; all encryption/decryption happens client-side and the master secret never leaves the device.
- A revoked team member must lose future access (per-vault content keys, re-wrapped/rotated on membership change).
- Account-takeover at the server exposes metadata and the ability to receive future encrypted blobs — **not** plaintext secrets, since the attacker lacks the decryption key.

**Explicitly out of scope**

- A compromised OS or a kernel-level keylogger on the client machine.
- Content-level inspection of sessions by the server operator — by design, the zero-knowledge architecture makes this impossible.

## Known weak spots (pre-1.0)

These are the Phase 1 security gaps, tracked for the next hardening pass:

- **KDF is `sha256(password)`** — no salt, no work factor; a leaked vault file is trivially brute-forceable.
- **`InsecureIgnoreHostKey`** — no host-key verification, so SSH is exposed to MITM.
- **Password-only authentication** — no SSH key auth, agent, or jump hosts.

Until these are fixed, **OmniTerm should not be trusted with high-value secrets.**

## Crypto baseline we are committing to

From [docs/PROJECT-PLAN.md §5](docs/PROJECT-PLAN.md):

- **KDF:** Argon2id with a 16-byte random salt stored alongside the ciphertext.
- **Encryption:** AES-256-GCM, with the GCM key derived from the Argon2id output and a fresh random nonce per write.
- **Versioned vault format** (`magic | version | salt | nonce | ciphertext`) so the KDF can be migrated later without orphaning existing vault files.
