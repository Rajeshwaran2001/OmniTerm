package main

import (
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/pem"
	"fmt"
	"time"

	"golang.org/x/crypto/ssh"
)

const (
	KeyTypeEd25519 = "ed25519"
	KeyTypeECDSA   = "ecdsa-p256"
	KeyTypeRSA4096 = "rsa-4096"
)

// KeyRecord is a vault-stored SSH keypair.
// PrivKeyPEM is stored unprotected inside the already-encrypted vault.
type KeyRecord struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Type        string `json:"type"`
	PubKey      string `json:"pub_key"`    // OpenSSH authorized_keys format
	PrivKeyPEM  string `json:"priv_key"`   // PKCS8 PEM, never written to disk unencrypted
	CreatedAt   string `json:"created_at"` // RFC 3339
}

// ListKeys returns all stored keys.
func (d *Database) ListKeys() ([]KeyRecord, error) {
	data, err := d.loadData()
	if err != nil {
		return nil, err
	}
	if data == nil {
		return []KeyRecord{}, nil
	}
	return data.Keys, nil
}

// GenerateKey creates a new keypair, stores it in the vault, and returns the record.
// keyType must be KeyTypeEd25519, KeyTypeECDSA, or KeyTypeRSA4096.
func (d *Database) GenerateKey(name, keyType string) (*KeyRecord, error) {
	if !d.vault.IsUnlocked() {
		return nil, fmt.Errorf("vault is locked")
	}

	privPEM, pubSSH, err := generateKeypair(keyType)
	if err != nil {
		return nil, err
	}

	rec := KeyRecord{
		ID:         fmt.Sprintf("key-%d", time.Now().UnixNano()),
		Name:       name,
		Type:       keyType,
		PubKey:     pubSSH,
		PrivKeyPEM: privPEM,
		CreatedAt:  time.Now().UTC().Format(time.RFC3339),
	}

	data, err := d.loadOrInit()
	if err != nil {
		return nil, err
	}
	data.Keys = append(data.Keys, rec)
	if err := d.saveData(data); err != nil {
		return nil, err
	}
	return &rec, nil
}

// ImportKey parses a PEM-encoded private key (optionally passphrase-protected),
// strips the passphrase, and stores the key in the vault.
func (d *Database) ImportKey(name, pemData, passphrase string) (*KeyRecord, error) {
	if !d.vault.IsUnlocked() {
		return nil, fmt.Errorf("vault is locked")
	}

	// Parse the incoming key (handles OpenSSH and PEM/PKCS8/PKCS1 formats).
	var rawKey interface{}
	var err error
	if passphrase != "" {
		rawKey, err = ssh.ParseRawPrivateKeyWithPassphrase([]byte(pemData), []byte(passphrase))
	} else {
		rawKey, err = ssh.ParseRawPrivateKey([]byte(pemData))
	}
	if err != nil {
		return nil, fmt.Errorf("cannot parse private key: %w", err)
	}

	// Re-encode as unprotected PKCS8 PEM.
	privPEM, pubSSH, keyType, err := marshalKey(rawKey)
	if err != nil {
		return nil, err
	}

	rec := KeyRecord{
		ID:         fmt.Sprintf("key-%d", time.Now().UnixNano()),
		Name:       name,
		Type:       keyType,
		PubKey:     pubSSH,
		PrivKeyPEM: privPEM,
		CreatedAt:  time.Now().UTC().Format(time.RFC3339),
	}

	data, err := d.loadOrInit()
	if err != nil {
		return nil, err
	}
	data.Keys = append(data.Keys, rec)
	if err := d.saveData(data); err != nil {
		return nil, err
	}
	return &rec, nil
}

// DeleteKey removes a key by ID.
func (d *Database) DeleteKey(id string) error {
	if !d.vault.IsUnlocked() {
		return fmt.Errorf("vault is locked")
	}
	data, err := d.loadOrInit()
	if err != nil {
		return err
	}
	filtered := data.Keys[:0]
	for _, k := range data.Keys {
		if k.ID != id {
			filtered = append(filtered, k)
		}
	}
	data.Keys = filtered
	return d.saveData(data)
}

// GetPublicKey returns the OpenSSH-formatted public key for the given key ID.
func (d *Database) GetPublicKey(id string) (string, error) {
	data, err := d.loadData()
	if err != nil {
		return "", err
	}
	for _, k := range data.Keys {
		if k.ID == id {
			return k.PubKey, nil
		}
	}
	return "", fmt.Errorf("key %q not found", id)
}

// getKeyForAuth is used internally by SshManager to obtain an ssh.Signer.
func (d *Database) getKeyForAuth(id string) (ssh.Signer, error) {
	data, err := d.loadData()
	if err != nil {
		return nil, err
	}
	for _, k := range data.Keys {
		if k.ID == id {
			rawKey, err := ssh.ParseRawPrivateKey([]byte(k.PrivKeyPEM))
			if err != nil {
				return nil, fmt.Errorf("cannot parse stored key: %w", err)
			}
			return ssh.NewSignerFromKey(rawKey)
		}
	}
	return nil, fmt.Errorf("key %q not found", id)
}

// ---------------------------------------------------------------------------
// internal helpers
// ---------------------------------------------------------------------------

func generateKeypair(keyType string) (privPEM, pubSSH string, err error) {
	var rawKey interface{}
	switch keyType {
	case KeyTypeEd25519:
		_, priv, e := ed25519.GenerateKey(rand.Reader)
		if e != nil {
			return "", "", e
		}
		rawKey = priv
	case KeyTypeECDSA:
		priv, e := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if e != nil {
			return "", "", e
		}
		rawKey = priv
	case KeyTypeRSA4096:
		priv, e := rsa.GenerateKey(rand.Reader, 4096)
		if e != nil {
			return "", "", e
		}
		rawKey = priv
	default:
		return "", "", fmt.Errorf("unsupported key type %q", keyType)
	}
	p, pub, _, e := marshalKey(rawKey)
	return p, pub, e
}

func marshalKey(rawKey interface{}) (privPEM, pubSSH, keyType string, err error) {
	// PKCS8 private key → PEM
	der, err := x509.MarshalPKCS8PrivateKey(rawKey)
	if err != nil {
		return "", "", "", fmt.Errorf("marshal private key: %w", err)
	}
	privPEM = string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))

	// Derive public key and detect type
	var sshPub ssh.PublicKey
	switch k := rawKey.(type) {
	case ed25519.PrivateKey:
		keyType = KeyTypeEd25519
		sshPub, err = ssh.NewPublicKey(k.Public())
	case *ecdsa.PrivateKey:
		keyType = KeyTypeECDSA
		sshPub, err = ssh.NewPublicKey(&k.PublicKey)
	case *rsa.PrivateKey:
		keyType = KeyTypeRSA4096
		sshPub, err = ssh.NewPublicKey(&k.PublicKey)
	default:
		return "", "", "", fmt.Errorf("unknown key type %T", rawKey)
	}
	if err != nil {
		return "", "", "", fmt.Errorf("marshal public key: %w", err)
	}
	pubSSH = string(ssh.MarshalAuthorizedKey(sshPub))
	return privPEM, pubSSH, keyType, nil
}
