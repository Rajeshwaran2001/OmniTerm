package main

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

// TestDatabase_SaveAndLoad_RoundTrip verifies that a profile saved through
// SaveProfile is returned correctly by LoadProfiles.
func TestDatabase_SaveAndLoad_RoundTrip(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("roundtrippass"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	db := newTestDB(t, v)

	profile := SessionProfile{
		ID:   "p1",
		Name: "prod",
		Host: "1.2.3.4",
		Port: 22,
	}
	if err := db.SaveProfile(profile); err != nil {
		t.Fatalf("SaveProfile: %v", err)
	}

	profiles, err := db.LoadProfiles()
	if err != nil {
		t.Fatalf("LoadProfiles: %v", err)
	}
	if len(profiles) != 1 {
		t.Fatalf("expected 1 profile, got %d", len(profiles))
	}
	got := profiles[0]
	if got.ID != profile.ID {
		t.Errorf("ID mismatch: got %q, want %q", got.ID, profile.ID)
	}
	if got.Name != profile.Name {
		t.Errorf("Name mismatch: got %q, want %q", got.Name, profile.Name)
	}
	if got.Host != profile.Host {
		t.Errorf("Host mismatch: got %q, want %q", got.Host, profile.Host)
	}
	if got.Port != profile.Port {
		t.Errorf("Port mismatch: got %d, want %d", got.Port, profile.Port)
	}
}

// TestDatabase_WrongPassword_CannotDecrypt verifies that opening an existing
// vault file with a different password returns an error.
func TestDatabase_WrongPassword_CannotDecrypt(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("password-A"); err != nil {
		t.Fatalf("DeriveKey(A): %v", err)
	}
	db := newTestDB(t, v)

	if err := db.SaveProfile(SessionProfile{ID: "x", Name: "x", Host: "h", Port: 22}); err != nil {
		t.Fatalf("SaveProfile: %v", err)
	}

	// New vault on the same file, wrong password — reuses the stored salt.
	v2 := &Vault{filePath: v.filePath}
	if err := v2.DeriveKey("password-B"); err != nil {
		t.Fatalf("DeriveKey(B): %v", err)
	}
	db2 := &Database{vault: v2, filePath: v.filePath}

	_, err := db2.LoadProfiles()
	if err == nil {
		t.Fatal("expected error loading with wrong password, got nil")
	}
}

// TestDatabase_TamperedData_Detected verifies that the GCM authentication tag
// rejects a vault file whose encrypted data field has been corrupted.
func TestDatabase_TamperedData_Detected(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("tamperpass"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	db := newTestDB(t, v)

	if err := db.SaveProfile(SessionProfile{ID: "t1", Name: "tamper", Host: "h", Port: 22}); err != nil {
		t.Fatalf("SaveProfile: %v", err)
	}

	// Read the vault file, unmarshal the header, corrupt Data, re-write.
	raw, err := os.ReadFile(v.filePath)
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}
	var h VaultHeader
	if err := json.Unmarshal(raw, &h); err != nil {
		t.Fatalf("Unmarshal VaultHeader: %v", err)
	}

	// Corrupt the encrypted data: replace one base64 character.
	if len(h.Data) < 4 {
		t.Fatal("Data field too short to corrupt")
	}
	// Flip the first character that is not '=' padding.
	corrupted := []byte(h.Data)
	for i := range corrupted {
		if corrupted[i] != '=' {
			corrupted[i] ^= 0x01
			break
		}
	}
	h.Data = string(corrupted)

	modified, err := json.Marshal(h)
	if err != nil {
		t.Fatalf("Marshal: %v", err)
	}
	if err := os.WriteFile(v.filePath, modified, 0600); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	_, loadErr := db.loadData()
	if loadErr == nil {
		t.Fatal("expected error for tampered vault data, got nil")
	}
}

// TestDatabase_Migration_BareProfileArray verifies that the loadData function
// migrates a Phase 1 vault whose encrypted plaintext is a bare []SessionProfile
// JSON array into the VaultData v2 format.
func TestDatabase_Migration_BareProfileArray(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("migrationpass"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}

	// Build a bare profile array (old Phase 1 format) and encrypt it directly.
	oldProfiles := []SessionProfile{
		{ID: "m1", Name: "migrated", Host: "10.0.0.1", Port: 22},
	}
	plaintext, err := json.Marshal(oldProfiles)
	if err != nil {
		t.Fatalf("Marshal old profiles: %v", err)
	}
	encData, err := v.Encrypt(string(plaintext))
	if err != nil {
		t.Fatalf("Encrypt: %v", err)
	}

	// Write a VaultHeader with the old encrypted payload.
	import_db := newTestDB(t, v)
	if err := import_db.writeVaultFile(encData); err != nil {
		t.Fatalf("writeVaultFile: %v", err)
	}

	// loadData should migrate and return VaultData with Version==2.
	db := newTestDB(t, v)
	data, err := db.loadData()
	if err != nil {
		t.Fatalf("loadData after migration: %v", err)
	}
	if data == nil {
		t.Fatal("loadData returned nil after migration")
	}
	if data.Version != 2 {
		t.Errorf("Version: got %d, want 2", data.Version)
	}
	if len(data.Profiles) != 1 {
		t.Fatalf("expected 1 migrated profile, got %d", len(data.Profiles))
	}
	if data.Profiles[0].ID != "m1" {
		t.Errorf("migrated profile ID: got %q, want %q", data.Profiles[0].ID, "m1")
	}
}

// TestDatabase_GetOrCreateIdentityKey_Idempotent verifies that calling
// GetOrCreateIdentityKey twice returns the same public key.
func TestDatabase_GetOrCreateIdentityKey_Idempotent(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("idkeypass"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	db := newTestDB(t, v)

	kp1, err := db.GetOrCreateIdentityKey()
	if err != nil {
		t.Fatalf("first GetOrCreateIdentityKey: %v", err)
	}
	if kp1.PublicKey == "" {
		t.Fatal("first call: PublicKey is empty")
	}
	if kp1.PrivateKey == "" {
		t.Fatal("first call: PrivateKey is empty")
	}

	kp2, err := db.GetOrCreateIdentityKey()
	if err != nil {
		t.Fatalf("second GetOrCreateIdentityKey: %v", err)
	}
	if kp1.PublicKey != kp2.PublicKey {
		t.Errorf("public key changed between calls: %q != %q", kp1.PublicKey, kp2.PublicKey)
	}
}

// TestDatabase_IdentityKey_StoredInVault verifies that the identity key does
// not appear in plaintext in the vault file (i.e. it is encrypted).
func TestDatabase_IdentityKey_StoredInVault(t *testing.T) {
	v := newTestVault(t)
	if err := v.DeriveKey("idstorepass"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	db := newTestDB(t, v)

	kp, err := db.GetOrCreateIdentityKey()
	if err != nil {
		t.Fatalf("GetOrCreateIdentityKey: %v", err)
	}

	rawFile, err := os.ReadFile(v.filePath)
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}

	fileStr := string(rawFile)

	// Neither the public nor the private key must appear verbatim in the raw file.
	if strings.Contains(fileStr, kp.PublicKey) {
		t.Error("identity public key appears in plaintext in the vault file — data is not encrypted")
	}
	if strings.Contains(fileStr, kp.PrivateKey) {
		t.Error("identity private key appears in plaintext in the vault file — data is not encrypted")
	}

	// The JSON key "identity" lives inside the encrypted payload, so it must
	// not appear in the outer (plaintext) vault header.
	if strings.Contains(fileStr, `"identity"`) {
		t.Error(`key "identity" appears in plaintext in the vault file — data is not encrypted`)
	}
}
