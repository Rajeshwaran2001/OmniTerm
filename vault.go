package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"io"
)

// Vault handles the encryption and decryption of secure data using AES-256-GCM.
type Vault struct {
	masterKey []byte
}

// NewVault creates a new Vault instance
func NewVault() *Vault {
	return &Vault{}
}

// DeriveKey takes a plaintext master password and sets the Vault's encryption key.
// In Phase 1, we use a sha256 hash of the password to get a 32-byte key.
// In a full implementation, we would use a salt + Argon2/PBKDF2.
func (v *Vault) DeriveKey(masterPassword string) error {
	if masterPassword == "" {
		return errors.New("master password cannot be empty")
	}
	hash := sha256.Sum256([]byte(masterPassword))
	v.masterKey = hash[:]
	return nil
}

// IsUnlocked returns true if a master key has been set.
func (v *Vault) IsUnlocked() bool {
	return len(v.masterKey) == 32
}

// Encrypt takes plaintext and returns a base64 encoded string of (nonce + ciphertext)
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
	if _, err = io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}

	ciphertext := aesGCM.Seal(nonce, nonce, []byte(plaintext), nil)
	return base64.StdEncoding.EncodeToString(ciphertext), nil
}

// Decrypt takes a base64 encoded string of (nonce + ciphertext) and returns plaintext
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

	nonceSize := aesGCM.NonceSize()
	if len(data) < nonceSize {
		return "", errors.New("ciphertext too short")
	}

	nonce, ciphertext := data[:nonceSize], data[nonceSize:]
	plaintext, err := aesGCM.Open(nil, nonce, ciphertext, nil)
	if err != nil {
		return "", err
	}

	return string(plaintext), nil
}

// Lock clears the master key from memory
func (v *Vault) Lock() {
	if v.masterKey != nil {
		for i := range v.masterKey {
			v.masterKey[i] = 0
		}
		v.masterKey = nil
	}
}
