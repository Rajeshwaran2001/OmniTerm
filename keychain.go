package main

import (
	"encoding/base64"
	"errors"
	"fmt"

	keyring "github.com/zalando/go-keyring"
)

const (
	keychainService = "OmniTerm"
	keychainAccount = "vault-master-key"
)

// KeychainAvailable reports whether the OS keychain is reachable.
// It probes by writing, reading back, and deleting a throwaway value under a
// dedicated probe service so it never touches the real vault entry. Any error
// means the keychain is unusable and the caller must fall back to the password
// prompt. This is cheap and intended to be called once on startup.
func (v *Vault) KeychainAvailable() bool {
	const (
		probeService = keychainService + "-probe"
		probeAccount = "availability-check"
		probeValue   = "ok" // deliberately non-secret: only tests reachability
	)
	if err := keyring.Set(probeService, probeAccount, probeValue); err != nil {
		return false
	}
	got, err := keyring.Get(probeService, probeAccount)
	if err != nil || got != probeValue {
		// Best-effort cleanup; we are returning false regardless.
		_ = keyring.Delete(probeService, probeAccount)
		return false
	}
	if err := keyring.Delete(probeService, probeAccount); err != nil {
		return false
	}
	return true
}

// KeychainStore saves the current in-memory master key (base64-encoded) into the
// OS keychain. The OS biometric/PIN/login session is the access gate. The vault
// must be unlocked first.
func (v *Vault) KeychainStore() error {
	if !v.IsUnlocked() {
		return errors.New("vault is locked")
	}
	encoded := base64.StdEncoding.EncodeToString(v.masterKey)
	if err := keyring.Set(keychainService, keychainAccount, encoded); err != nil {
		return fmt.Errorf("keychain store: %w", err)
	}
	return nil
}

// KeychainLoad attempts to load the master key from the OS keychain.
//
// Contract:
//   - (true, nil)  → key found and the vault is now loaded, ready to verify.
//   - (false, nil) → not found, or any failure — the password prompt is needed.
//
// It never returns a non-nil error: every failure is mapped to (false, nil) so
// the fallback-to-password rule holds everywhere this is called.
func (v *Vault) KeychainLoad() (bool, error) {
	encoded, err := keyring.Get(keychainService, keychainAccount)
	if err != nil {
		// Includes keyring.ErrNotFound and any backend failure: fall back to
		// the password prompt rather than surfacing an error.
		return false, nil
	}
	return validateAndLoadKeyBytes(v, encoded)
}

// validateAndLoadKeyBytes validates a base64-encoded master key retrieved from
// the keychain and, when valid, loads it (together with the on-disk salt) into v.
// Any invalid or unusable value yields (false, nil) so the caller falls back to
// the password prompt. Corrupt or wrong-length keychain entries are deleted so a
// bad value cannot wedge future launches.
func validateAndLoadKeyBytes(v *Vault, encoded string) (bool, error) {
	key, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		// Corrupt entry — remove it and fall back to the password prompt.
		_ = keyring.Delete(keychainService, keychainAccount)
		return false, nil
	}
	if len(key) != int(argon2KeyLen) {
		// Wrong-length key — remove it and fall back to the password prompt.
		_ = keyring.Delete(keychainService, keychainAccount)
		return false, nil
	}
	salt, err := v.readSaltFromFile()
	if err != nil {
		// No vault on disk yet — the password is needed to create one.
		return false, nil
	}
	v.masterKey = key
	v.salt = salt
	return true, nil
}

// KeychainClear removes the stored master key from the OS keychain. Deleting a
// non-existent entry is a no-op (idempotent).
func (v *Vault) KeychainClear() error {
	err := keyring.Delete(keychainService, keychainAccount)
	if err != nil && !errors.Is(err, keyring.ErrNotFound) {
		return fmt.Errorf("keychain clear: %w", err)
	}
	return nil
}
