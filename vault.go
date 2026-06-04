package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"

	"golang.org/x/crypto/argon2"
)

const (
	argon2Time    uint32 = 3
	argon2Memory  uint32 = 64 * 1024 // 64 MB
	argon2Threads uint8  = 4
	argon2KeyLen  uint32 = 32
	saltLen              = 16
)

// VaultHeader is the on-disk envelope stored as JSON in ~/.omniterm-vault.json.
// All fields are required; the KDF must be "argon2id".
type VaultHeader struct {
	KDF     string `json:"kdf"`
	Time    uint32 `json:"t"`
	Memory  uint32 `json:"m"`
	Threads uint8  `json:"p"`
	Salt    string `json:"salt"` // base64-encoded 16-byte random salt
	Data    string `json:"data"` // base64(GCM nonce + ciphertext)
}

// Vault handles AES-256-GCM encryption of the vault data.
// The master key is derived with Argon2id; the salt is stored in the vault file.
type Vault struct {
	masterKey []byte
	salt      []byte
	filePath  string

	// lockListeners are invoked (in registration order) when the vault is
	// locked, so dependents can zero any derived key material they cache in
	// memory (e.g. TeamManager's decrypted content keys).
	lockListeners []func()
}

// OnLock registers a callback to run when the vault is locked. It is not safe
// for concurrent registration; call it only during startup wiring.
func (v *Vault) OnLock(fn func()) {
	v.lockListeners = append(v.lockListeners, fn)
}

func NewVault() *Vault {
	home, _ := os.UserHomeDir()
	return &Vault{
		filePath: filepath.Join(home, ".omniterm-vault.json"),
	}
}

// DeriveKey derives the AES key from masterPassword using Argon2id.
// If a vault file already exists it reuses the stored salt so the same password
// always produces the same key. For new vaults a fresh 16-byte salt is generated
// and held in memory until the first SaveProfile call writes it to disk.
func (v *Vault) DeriveKey(masterPassword string) error {
	if masterPassword == "" {
		return errors.New("master password cannot be empty")
	}

	salt, err := v.readSaltFromFile()
	if err != nil {
		// No vault yet, or unrecognized format — generate a fresh salt.
		salt = make([]byte, saltLen)
		if _, err2 := io.ReadFull(rand.Reader, salt); err2 != nil {
			return errors.New("failed to generate salt")
		}
	}

	v.salt = salt
	v.masterKey = argon2.IDKey(
		[]byte(masterPassword), salt,
		argon2Time, argon2Memory, argon2Threads, argon2KeyLen,
	)
	return nil
}

// readSaltFromFile parses the vault file and returns the stored salt.
// Returns an error when the file is absent or not in the argon2id format.
func (v *Vault) readSaltFromFile() ([]byte, error) {
	data, err := os.ReadFile(v.filePath)
	if err != nil {
		return nil, err
	}
	var h VaultHeader
	if err := json.Unmarshal(data, &h); err != nil || h.KDF != "argon2id" || h.Salt == "" {
		return nil, errors.New("not an argon2id vault")
	}
	return base64.StdEncoding.DecodeString(h.Salt)
}

// IsUnlocked returns true when a master key has been derived.
func (v *Vault) IsUnlocked() bool {
	return len(v.masterKey) == int(argon2KeyLen)
}

// Encrypt returns base64(GCM nonce + ciphertext) for the given plaintext.
func (v *Vault) Encrypt(plaintext string) (string, error) {
	if !v.IsUnlocked() {
		return "", errors.New("vault is locked")
	}
	block, err := aes.NewCipher(v.masterKey)
	if err != nil {
		return "", err
	}
	aesGCM, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, aesGCM.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	ct := aesGCM.Seal(nonce, nonce, []byte(plaintext), nil)
	return base64.StdEncoding.EncodeToString(ct), nil
}

// Decrypt decodes base64(GCM nonce + ciphertext) and returns the plaintext.
func (v *Vault) Decrypt(encryptedData string) (string, error) {
	if !v.IsUnlocked() {
		return "", errors.New("vault is locked")
	}
	data, err := base64.StdEncoding.DecodeString(encryptedData)
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(v.masterKey)
	if err != nil {
		return "", err
	}
	aesGCM, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	ns := aesGCM.NonceSize()
	if len(data) < ns {
		return "", errors.New("ciphertext too short")
	}
	pt, err := aesGCM.Open(nil, data[:ns], data[ns:], nil)
	if err != nil {
		return "", err
	}
	return string(pt), nil
}

// Lock zeros the master key and salt in memory.
func (v *Vault) Lock() {
	for i := range v.masterKey {
		v.masterKey[i] = 0
	}
	v.masterKey = nil
	for i := range v.salt {
		v.salt[i] = 0
	}
	v.salt = nil
	for _, fn := range v.lockListeners {
		fn()
	}
}
