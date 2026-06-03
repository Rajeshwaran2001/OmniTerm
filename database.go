package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

// SessionProfile holds all connection metadata.
type SessionProfile struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Type     string   `json:"type"`     // "SSH" or "RDP"
	Host     string   `json:"host"`
	Port     int      `json:"port"`
	Username string   `json:"username"`
	Password string   `json:"password,omitempty"`
	KeyID    string   `json:"key_id,omitempty"`   // references a KeyRecord.ID
	AuthType string   `json:"auth_type,omitempty"` // "password" | "key" | "agent"; default "password"
	JumpHost string   `json:"jump_host,omitempty"` // "host:port" or ""
	Folder   string   `json:"folder"`
	Tags     []string `json:"tags"`
	Macros   []string `json:"macros"`
}

// IdentityKeyPair is the per-user Ed25519 keypair used for E2E encryption in Phase 6.
type IdentityKeyPair struct {
	PublicKey  string `json:"pub"`  // base64(raw Ed25519 public key)
	PrivateKey string `json:"priv"` // base64(raw Ed25519 private key seed)
}

// VaultData is the plaintext payload stored inside the encrypted vault file.
type VaultData struct {
	Version     int              `json:"v"`
	Profiles    []SessionProfile `json:"profiles"`
	Keys        []KeyRecord      `json:"keys"`
	IdentityKey *IdentityKeyPair `json:"identity,omitempty"`
}

// Database manages all vault-backed persistence (profiles + keys + identity).
type Database struct {
	ctx      context.Context
	vault    *Vault
	filePath string
}

func NewDatabase(vault *Vault) *Database {
	home, _ := os.UserHomeDir()
	return &Database{
		vault:    vault,
		filePath: filepath.Join(home, ".omniterm-vault.json"),
	}
}

func (d *Database) startup(ctx context.Context) {
	d.ctx = ctx
}

// VaultExists reports whether the vault file is on disk.
func (d *Database) VaultExists() bool {
	_, err := os.Stat(d.filePath)
	return err == nil || !os.IsNotExist(err)
}

// GetOrCreateIdentityKey returns the identity keypair, creating and persisting
// it on first call. Callers use this to prepare the E2E layer.
func (d *Database) GetOrCreateIdentityKey() (*IdentityKeyPair, error) {
	if !d.vault.IsUnlocked() {
		return nil, fmt.Errorf("vault is locked")
	}
	data, err := d.loadOrInit()
	if err != nil {
		return nil, err
	}
	if data.IdentityKey != nil {
		return data.IdentityKey, nil
	}

	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, fmt.Errorf("identity key generation failed: %w", err)
	}
	kp := &IdentityKeyPair{
		PublicKey:  base64.StdEncoding.EncodeToString(pub),
		PrivateKey: base64.StdEncoding.EncodeToString(priv),
	}
	data.IdentityKey = kp
	if err := d.saveData(data); err != nil {
		return nil, err
	}
	return kp, nil
}

// ---------------------------------------------------------------------------
// Profile CRUD
// ---------------------------------------------------------------------------

// LoadProfiles returns all connection profiles.
func (d *Database) LoadProfiles() ([]SessionProfile, error) {
	if !d.vault.IsUnlocked() {
		return nil, fmt.Errorf("vault is locked")
	}
	data, err := d.loadData()
	if err != nil {
		return nil, err
	}
	if data == nil {
		return []SessionProfile{}, nil
	}
	if data.Profiles == nil {
		return []SessionProfile{}, nil
	}
	return data.Profiles, nil
}

// SaveProfile inserts or replaces a profile by ID.
func (d *Database) SaveProfile(profile SessionProfile) error {
	if !d.vault.IsUnlocked() {
		return fmt.Errorf("vault is locked")
	}
	data, err := d.loadOrInit()
	if err != nil {
		return err
	}

	found := false
	for i, p := range data.Profiles {
		if p.ID == profile.ID {
			data.Profiles[i] = profile
			found = true
			break
		}
	}
	if !found {
		data.Profiles = append(data.Profiles, profile)
	}
	return d.saveData(data)
}

// DeleteProfile removes a profile by ID.
func (d *Database) DeleteProfile(id string) error {
	if !d.vault.IsUnlocked() {
		return fmt.Errorf("vault is locked")
	}
	data, err := d.loadOrInit()
	if err != nil {
		return err
	}
	filtered := data.Profiles[:0]
	for _, p := range data.Profiles {
		if p.ID != id {
			filtered = append(filtered, p)
		}
	}
	data.Profiles = filtered
	return d.saveData(data)
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

// loadOrInit returns the vault data, creating an empty VaultData when the file
// is absent (new vault on first use).
func (d *Database) loadOrInit() (*VaultData, error) {
	data, err := d.loadData()
	if err != nil {
		return nil, err
	}
	if data == nil {
		return &VaultData{Version: 2, Profiles: []SessionProfile{}, Keys: []KeyRecord{}}, nil
	}
	return data, nil
}

// loadData decrypts the vault file and returns the parsed VaultData.
// Returns nil (no error) when the file does not yet exist.
func (d *Database) loadData() (*VaultData, error) {
	if !d.vault.IsUnlocked() {
		return nil, fmt.Errorf("vault is locked")
	}

	raw, err := os.ReadFile(d.filePath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}

	var h VaultHeader
	if err := json.Unmarshal(raw, &h); err != nil || h.Data == "" {
		return nil, fmt.Errorf("vault file corrupt or unrecognized format")
	}

	plaintext, err := d.vault.Decrypt(h.Data)
	if err != nil {
		return nil, err
	}

	// Try VaultData v2 format first.
	var data VaultData
	if err := json.Unmarshal([]byte(plaintext), &data); err == nil && data.Version >= 2 {
		return &data, nil
	}

	// Migration: old format was a bare []SessionProfile JSON array.
	var profiles []SessionProfile
	if err := json.Unmarshal([]byte(plaintext), &profiles); err == nil {
		return &VaultData{Version: 2, Profiles: profiles, Keys: []KeyRecord{}}, nil
	}

	return nil, fmt.Errorf("vault data is unreadable or corrupt")
}

// saveData encrypts and persists the given VaultData.
func (d *Database) saveData(data *VaultData) error {
	data.Version = 2
	payload, err := json.Marshal(data)
	if err != nil {
		return err
	}
	encData, err := d.vault.Encrypt(string(payload))
	if err != nil {
		return err
	}
	return d.writeVaultFile(encData)
}

// writeVaultFile serialises and persists the vault header + encrypted blob.
func (d *Database) writeVaultFile(encData string) error {
	h := VaultHeader{
		KDF:     "argon2id",
		Time:    argon2Time,
		Memory:  argon2Memory,
		Threads: argon2Threads,
		Salt:    base64.StdEncoding.EncodeToString(d.vault.salt),
		Data:    encData,
	}
	out, err := json.Marshal(h)
	if err != nil {
		return err
	}
	return os.WriteFile(d.filePath, out, 0600)
}
