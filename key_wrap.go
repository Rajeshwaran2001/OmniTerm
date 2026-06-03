package main

import (
	"crypto/rand"
	"fmt"
	"io"

	"golang.org/x/crypto/curve25519"
	"golang.org/x/crypto/nacl/box"
)

const (
	x25519PubKeyLen  = 32
	naclNonceLen     = 24
	wrappedKeyPrefix = x25519PubKeyLen + naclNonceLen // 56 bytes: ephemeral pub + nonce
)

// WrapKey encrypts contentKey to recipientPub using an ephemeral X25519 keypair + NaCl box.
// Output layout: [ephemeralPub(32)] [nonce(24)] [box.Seal(contentKey)]
// The caller keeps contentKey secret; the output can be stored on an untrusted server.
func WrapKey(recipientPub *[32]byte, contentKey []byte) ([]byte, error) {
	var ephPriv, ephPub [32]byte
	if _, err := io.ReadFull(rand.Reader, ephPriv[:]); err != nil {
		return nil, fmt.Errorf("WrapKey: generate ephemeral key: %w", err)
	}
	curve25519.ScalarBaseMult(&ephPub, &ephPriv)

	var nonce [24]byte
	if _, err := io.ReadFull(rand.Reader, nonce[:]); err != nil {
		return nil, fmt.Errorf("WrapKey: generate nonce: %w", err)
	}

	sealed := box.Seal(nil, contentKey, &nonce, recipientPub, &ephPriv)

	out := make([]byte, wrappedKeyPrefix+len(sealed))
	copy(out[:32], ephPub[:])
	copy(out[32:56], nonce[:])
	copy(out[56:], sealed)
	return out, nil
}

// UnwrapKey decrypts a wrapped content key using the recipient's X25519 private key.
// Returns an error if the ciphertext is truncated or the authentication tag does not match.
func UnwrapKey(recipientPriv *[32]byte, wrapped []byte) ([]byte, error) {
	if len(wrapped) < wrappedKeyPrefix+box.Overhead {
		return nil, fmt.Errorf("UnwrapKey: ciphertext too short")
	}
	var ephPub [32]byte
	copy(ephPub[:], wrapped[:32])
	var nonce [24]byte
	copy(nonce[:], wrapped[32:56])

	plain, ok := box.Open(nil, wrapped[56:], &nonce, &ephPub, recipientPriv)
	if !ok {
		return nil, fmt.Errorf("UnwrapKey: authentication failed — wrong key or tampered ciphertext")
	}
	return plain, nil
}
