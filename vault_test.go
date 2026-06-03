package main

import (
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// newTestVault creates a Vault backed by a temp directory.
// Must not call NewVault() because it uses os.UserHomeDir().
func newTestVault(t *testing.T) *Vault {
	t.Helper()
	return &Vault{filePath: filepath.Join(t.TempDir(), "vault.json")}
}

// newTestDB creates a Database backed by the same temp file as v.
func newTestDB(t *testing.T, v *Vault) *Database {
	t.Helper()
	return &Database{vault: v, filePath: v.filePath}
}

// TestVault_DeriveKey_RoundTrip verifies that DeriveKey → Encrypt → Decrypt
// recovers the original plaintext for various password inputs.
func TestVault_DeriveKey_RoundTrip(t *testing.T) {
	tests := []struct {
		name     string
		password string
	}{
		{"short password", "abc"},
		{"unicode", "pässwörð"},
		{"long password", strings.Repeat("x", 128)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			v := newTestVault(t)
			if err := v.DeriveKey(tt.password); err != nil {
				t.Fatalf("DeriveKey failed: %v", err)
			}
			const plaintext = "hello vault"
			enc, err := v.Encrypt(plaintext)
			if err != nil {
				t.Fatalf("Encrypt failed: %v", err)
			}
			got, err := v.Decrypt(enc)
			if err != nil {
				t.Fatalf("Decrypt failed: %v", err)
			}
			if got != plaintext {
				t.Errorf("round-trip mismatch: got %q, want %q", got, plaintext)
			}
		})
	}
}

// TestVault_WrongPassword_ReturnsError confirms that decrypting with a
// different password causes GCM authentication to fail.
func TestVault_WrongPassword_ReturnsError(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("correct"); err != nil {
		t.Fatalf("DeriveKey(correct): %v", err)
	}
	enc, err := v.Encrypt("secret")
	if err != nil {
		t.Fatalf("Encrypt: %v", err)
	}

	// Write the salt to disk so the second DeriveKey reuses the same salt.
	db := newTestDB(t, v)
	if writeErr := db.writeVaultFile(enc); writeErr != nil {
		t.Fatalf("writeVaultFile: %v", writeErr)
	}

	v2 := &Vault{filePath: v.filePath}
	if err := v2.DeriveKey("wrong"); err != nil {
		t.Fatalf("DeriveKey(wrong) unexpectedly failed: %v", err)
	}
	_, decErr := v2.Decrypt(enc)
	if decErr == nil {
		t.Fatal("expected decryption error with wrong password, got nil")
	}
}

// TestVault_TamperedCiphertext_ReturnsError verifies GCM authentication
// catches a single flipped byte in the ciphertext portion.
func TestVault_TamperedCiphertext_ReturnsError(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("testpassword"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	enc, err := v.Encrypt("tamper me")
	if err != nil {
		t.Fatalf("Encrypt: %v", err)
	}

	// Decode, flip a byte past the nonce, re-encode.
	raw, err := base64.StdEncoding.DecodeString(enc)
	if err != nil {
		t.Fatalf("base64 decode: %v", err)
	}

	// Determine nonce size from the AES-GCM cipher.
	block, err := aes.NewCipher(v.masterKey)
	if err != nil {
		t.Fatalf("NewCipher: %v", err)
	}
	aesGCM, err := cipher.NewGCM(block)
	if err != nil {
		t.Fatalf("NewGCM: %v", err)
	}
	nonceSize := aesGCM.NonceSize()

	// Flip a byte in the ciphertext body (past the nonce).
	flipIdx := nonceSize + 1
	if flipIdx >= len(raw) {
		t.Fatal("ciphertext too short to flip a byte past the nonce")
	}
	raw[flipIdx] ^= 0xFF
	tampered := base64.StdEncoding.EncodeToString(raw)

	_, decErr := v.Decrypt(tampered)
	if decErr == nil {
		t.Fatal("expected error for tampered ciphertext, got nil")
	}
}

// TestVault_Lock_ZerosKey verifies that Lock() both nils the references and
// zeroes the underlying byte arrays in memory (scrubs the secret material).
func TestVault_Lock_ZerosKey(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("mypassword"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	if !v.IsUnlocked() {
		t.Fatal("vault should be unlocked after DeriveKey")
	}

	// Capture slice headers before Lock() so we can read the backing arrays
	// after Lock() has zeroed and niled them.
	capturedKey := v.masterKey
	capturedSalt := v.salt

	v.Lock()

	if v.IsUnlocked() {
		t.Error("vault should be locked after Lock()")
	}
	if v.masterKey != nil {
		t.Errorf("masterKey should be nil after Lock(), got len=%d", len(v.masterKey))
	}
	if v.salt != nil {
		t.Errorf("salt should be nil after Lock(), got len=%d", len(v.salt))
	}

	// The backing bytes must have been zeroed before the references were dropped.
	for i, b := range capturedKey {
		if b != 0 {
			t.Errorf("masterKey[%d] = %#x after Lock() — memory was not scrubbed", i, b)
			break
		}
	}
	for i, b := range capturedSalt {
		if b != 0 {
			t.Errorf("salt[%d] = %#x after Lock() — memory was not scrubbed", i, b)
			break
		}
	}
}

// TestVault_EmptyPassword_ReturnsError verifies that an empty password is
// rejected before any KDF work is done.
func TestVault_EmptyPassword_ReturnsError(t *testing.T) {
	v := newTestVault(t)
	err := v.DeriveKey("")
	if err == nil {
		t.Fatal("DeriveKey(\"\") should return an error, got nil")
	}
}

// TestVault_KDFParameters_PinnedToArgon2id verifies that the vault file written
// to disk uses Argon2id with the required minimum parameters. A regression that
// swapped the algorithm or weakened the work factor would break this test.
func TestVault_KDFParameters_PinnedToArgon2id(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("pintest"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	enc, err := v.Encrypt("pin payload")
	if err != nil {
		t.Fatalf("Encrypt: %v", err)
	}
	db := newTestDB(t, v)
	if err := db.writeVaultFile(enc); err != nil {
		t.Fatalf("writeVaultFile: %v", err)
	}

	raw, err := os.ReadFile(v.filePath)
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}
	var h VaultHeader
	if err := json.Unmarshal(raw, &h); err != nil {
		t.Fatalf("unmarshal VaultHeader: %v", err)
	}

	if h.KDF != "argon2id" {
		t.Errorf("KDF = %q, want %q", h.KDF, "argon2id")
	}
	if h.Time < 3 {
		t.Errorf("argon2 time = %d, want >= 3 (brute-force resistance)", h.Time)
	}
	if h.Memory < 64*1024 {
		t.Errorf("argon2 memory = %d KiB, want >= 65536 (64 MiB)", h.Memory)
	}
	if h.Threads < 1 {
		t.Errorf("argon2 threads = %d, want >= 1", h.Threads)
	}
	saltBytes, err := base64.StdEncoding.DecodeString(h.Salt)
	if err != nil {
		t.Fatalf("decode salt: %v", err)
	}
	if len(saltBytes) < saltLen {
		t.Errorf("salt length = %d, want >= %d bytes", len(saltBytes), saltLen)
	}
}

// TestVault_NewVaultGeneratesSalt verifies that two independent vaults derive
// different salts from the same password (CSPRNG-generated, never reused).
func TestVault_NewVaultGeneratesSalt(t *testing.T) {
	v1 := newTestVault(t)
	v2 := newTestVault(t) // different TempDir

	const password = "samepassword"
	if err := v1.DeriveKey(password); err != nil {
		t.Fatalf("v1 DeriveKey: %v", err)
	}
	if err := v2.DeriveKey(password); err != nil {
		t.Fatalf("v2 DeriveKey: %v", err)
	}

	// Salts should be non-nil and distinct.
	if v1.salt == nil || v2.salt == nil {
		t.Fatal("expected non-nil salts after DeriveKey")
	}
	saltEqual := true
	if len(v1.salt) != len(v2.salt) {
		saltEqual = false
	} else {
		for i := range v1.salt {
			if v1.salt[i] != v2.salt[i] {
				saltEqual = false
				break
			}
		}
	}
	if saltEqual {
		t.Error("two independent vaults should not produce the same salt")
	}
}
