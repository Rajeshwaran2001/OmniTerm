package main

import (
	"encoding/base64"
	"testing"
)

// TestKeychainLoad_ValidKey_ReturnsTrueNil verifies that a correctly-encoded,
// 32-byte key with a vault file on disk is loaded into the target vault.
func TestKeychainLoad_ValidKey_ReturnsTrueNil(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("correct horse battery staple"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	enc, err := v.Encrypt("x")
	if err != nil {
		t.Fatalf("Encrypt: %v", err)
	}
	// Persist the salt to disk so readSaltFromFile succeeds for v2.
	db := newTestDB(t, v)
	if err := db.writeVaultFile(enc); err != nil {
		t.Fatalf("writeVaultFile: %v", err)
	}

	encoded := base64.StdEncoding.EncodeToString(v.masterKey)

	v2 := &Vault{filePath: v.filePath}
	ok, err := validateAndLoadKeyBytes(v2, encoded)
	if err != nil {
		t.Fatalf("validateAndLoadKeyBytes returned error: %v", err)
	}
	if !ok {
		t.Fatal("expected (true, nil) for a valid key")
	}
	if string(v2.masterKey) != string(v.masterKey) {
		t.Error("loaded master key does not match original")
	}
}

// TestKeychainLoad_InvalidStoredValues verifies that corrupt or wrong-length
// stored values, and a missing vault file, all yield (false, nil) without panic.
func TestKeychainLoad_InvalidStoredValues(t *testing.T) {
	// Build a vault file on disk so the salt read succeeds for the cases that
	// reach it (corrupt base64 and wrong length fail before that step).
	base := newTestVault(t)
	if err := base.DeriveKey("pw"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	enc, err := base.Encrypt("x")
	if err != nil {
		t.Fatalf("Encrypt: %v", err)
	}
	db := newTestDB(t, base)
	if err := db.writeVaultFile(enc); err != nil {
		t.Fatalf("writeVaultFile: %v", err)
	}

	tests := []struct {
		name    string
		encoded string
	}{
		{"corrupt base64", "!!!notbase64!!!"},
		{"wrong key length 16", base64.StdEncoding.EncodeToString(make([]byte, 16))},
		{"wrong key length 0", base64.StdEncoding.EncodeToString(make([]byte, 0))},
		{"wrong key length 64", base64.StdEncoding.EncodeToString(make([]byte, 64))},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			v := &Vault{filePath: base.filePath}
			ok, err := validateAndLoadKeyBytes(v, tt.encoded)
			if err != nil {
				t.Fatalf("expected nil error, got %v", err)
			}
			if ok {
				t.Fatal("expected (false, nil) for invalid stored value")
			}
			if v.masterKey != nil {
				t.Error("master key must not be set on validation failure")
			}
		})
	}
}

// TestKeychainLoad_NoVaultFile_ReturnsFalseNil verifies that a valid 32-byte key
// is rejected when no vault file exists on disk (the password is needed to
// create one).
func TestKeychainLoad_NoVaultFile_ReturnsFalseNil(t *testing.T) {
	v := newTestVault(t) // temp dir, no vault file written
	encoded := base64.StdEncoding.EncodeToString(make([]byte, argon2KeyLen))

	ok, err := validateAndLoadKeyBytes(v, encoded)
	if err != nil {
		t.Fatalf("expected nil error, got %v", err)
	}
	if ok {
		t.Fatal("expected (false, nil) when no vault file exists")
	}
}

// TestKeychainClear_NoEntry_ReturnsNil verifies that clearing when nothing is
// stored is idempotent. This may touch the real keychain; deleting a
// non-existent entry is safe and ErrNotFound is handled explicitly.
func TestKeychainClear_NoEntry_ReturnsNil(t *testing.T) {
	v := newTestVault(t)
	if err := v.KeychainClear(); err != nil {
		t.Fatalf("KeychainClear on empty keychain should return nil, got %v", err)
	}
}
