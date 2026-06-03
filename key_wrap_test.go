package main

import (
	"bytes"
	"crypto/rand"
	"io"
	"testing"

	"golang.org/x/crypto/curve25519"
	"golang.org/x/crypto/nacl/box"
)

// newX25519Keypair generates a random X25519 keypair.
func newX25519Keypair(t *testing.T) (priv, pub [32]byte) {
	t.Helper()
	if _, err := io.ReadFull(rand.Reader, priv[:]); err != nil {
		t.Fatal(err)
	}
	curve25519.ScalarBaseMult(&pub, &priv)
	return
}

// randomBytes returns n random bytes, fatally failing the test on error.
func randomBytes(t *testing.T, n int) []byte {
	t.Helper()
	b := make([]byte, n)
	if _, err := io.ReadFull(rand.Reader, b); err != nil {
		t.Fatalf("randomBytes(%d): %v", n, err)
	}
	return b
}

// TestKeyWrap_RoundTrip verifies that WrapKey → UnwrapKey recovers the
// original content key for 16-, 32-, and 64-byte keys.
func TestKeyWrap_RoundTrip(t *testing.T) {
	tests := []struct {
		name    string
		keySize int
	}{
		{"16-byte AES-128 key", 16},
		{"32-byte AES-256 key", 32},
		{"64-byte extended key", 64},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			priv, pub := newX25519Keypair(t)
			contentKey := randomBytes(t, tt.keySize)

			wrapped, err := WrapKey(&pub, contentKey)
			if err != nil {
				t.Fatalf("WrapKey: %v", err)
			}

			got, err := UnwrapKey(&priv, wrapped)
			if err != nil {
				t.Fatalf("UnwrapKey: %v", err)
			}
			if !bytes.Equal(got, contentKey) {
				t.Errorf("round-trip mismatch: got %x, want %x", got, contentKey)
			}
		})
	}
}

// TestKeyWrap_WrongPrivateKey_ReturnsError verifies that using the wrong
// private key for decryption causes an authentication failure.
func TestKeyWrap_WrongPrivateKey_ReturnsError(t *testing.T) {
	privA, pubA := newX25519Keypair(t)
	privB, _ := newX25519Keypair(t)

	// Suppress unused variable warning — privA is used below.
	_ = privA

	contentKey := randomBytes(t, 32)
	wrapped, err := WrapKey(&pubA, contentKey)
	if err != nil {
		t.Fatalf("WrapKey: %v", err)
	}

	_, decErr := UnwrapKey(&privB, wrapped)
	if decErr == nil {
		t.Fatal("expected error when unwrapping with wrong private key, got nil")
	}
}

// TestKeyWrap_WrongPrivateKey_ReturnsError_Explicit repeats the check using
// both keypairs to make the intent explicit.
func TestKeyWrap_WrongPrivateKey_CorrectKeySucceeds(t *testing.T) {
	privA, pubA := newX25519Keypair(t)
	privB, _ := newX25519Keypair(t)

	contentKey := randomBytes(t, 32)
	wrapped, err := WrapKey(&pubA, contentKey)
	if err != nil {
		t.Fatalf("WrapKey: %v", err)
	}

	// Correct key must succeed.
	got, err := UnwrapKey(&privA, wrapped)
	if err != nil {
		t.Fatalf("UnwrapKey with correct key: %v", err)
	}
	if !bytes.Equal(got, contentKey) {
		t.Error("correct key returned wrong plaintext")
	}

	// Wrong key must fail.
	_, decErr := UnwrapKey(&privB, wrapped)
	if decErr == nil {
		t.Fatal("expected error when unwrapping with wrong private key, got nil")
	}
}

// TestKeyWrap_TamperedWrapped_ReturnsError verifies that a single flipped byte
// in the ciphertext portion (after the ephemeral pub + nonce prefix) causes
// authentication to fail.
func TestKeyWrap_TamperedWrapped_ReturnsError(t *testing.T) {
	priv, pub := newX25519Keypair(t)
	contentKey := randomBytes(t, 32)

	wrapped, err := WrapKey(&pub, contentKey)
	if err != nil {
		t.Fatalf("WrapKey: %v", err)
	}

	// Flip a byte in the ciphertext body.
	tampered := make([]byte, len(wrapped))
	copy(tampered, wrapped)
	flipIdx := wrappedKeyPrefix + 1
	if flipIdx >= len(tampered) {
		t.Fatal("wrapped output too short to flip ciphertext byte")
	}
	tampered[flipIdx] ^= 0xFF

	_, decErr := UnwrapKey(&priv, tampered)
	if decErr == nil {
		t.Fatal("expected error for tampered ciphertext, got nil")
	}
}

// TestKeyWrap_ShortInput_ReturnsError verifies that a truncated input is
// rejected before any decryption attempt.
func TestKeyWrap_ShortInput_ReturnsError(t *testing.T) {
	priv, _ := newX25519Keypair(t)
	_, err := UnwrapKey(&priv, []byte("short"))
	if err == nil {
		t.Fatal("expected error for short input, got nil")
	}
}

// TestKeyWrap_ShortInput_ExactBoundary verifies the boundary: a payload of
// exactly wrappedKeyPrefix+box.Overhead-1 bytes must be rejected.
func TestKeyWrap_ShortInput_ExactBoundary(t *testing.T) {
	priv, _ := newX25519Keypair(t)
	borderline := make([]byte, wrappedKeyPrefix+box.Overhead-1)
	_, err := UnwrapKey(&priv, borderline)
	if err == nil {
		t.Fatalf("expected error for %d-byte input (one byte under minimum), got nil",
			len(borderline))
	}
}

// TestKeyWrap_Revocation_RotatedKeyInaccessibleToRemovedMember simulates the
// member revocation flow described in Phase 6:
//
//   - Both memberA and memberB hold the original content key K1.
//   - memberB is revoked; a new content key K2 is generated and wrapped ONLY for memberA.
//   - memberA can access both K1 and K2.
//   - memberB can still access K1 (already-exfiltrated data — honest limitation).
//   - memberB CANNOT access K2 (rotation enforced — new data is protected).
func TestKeyWrap_Revocation_RotatedKeyInaccessibleToRemovedMember(t *testing.T) {
	memberAPriv, memberAPub := newX25519Keypair(t)
	memberBPriv, memberBPub := newX25519Keypair(t)

	k1 := randomBytes(t, 32)
	k2 := randomBytes(t, 32)

	// Wrap K1 for both members.
	wrappedK1A, err := WrapKey(&memberAPub, k1)
	if err != nil {
		t.Fatalf("WrapKey(K1,A): %v", err)
	}
	wrappedK1B, err := WrapKey(&memberBPub, k1)
	if err != nil {
		t.Fatalf("WrapKey(K1,B): %v", err)
	}

	// Revocation: wrap K2 only for memberA.
	wrappedK2A, err := WrapKey(&memberAPub, k2)
	if err != nil {
		t.Fatalf("WrapKey(K2,A): %v", err)
	}

	// memberA can unwrap K1.
	gotK1A, err := UnwrapKey(&memberAPriv, wrappedK1A)
	if err != nil {
		t.Fatalf("UnwrapKey(K1,A): %v", err)
	}
	if !bytes.Equal(gotK1A, k1) {
		t.Error("memberA: K1 round-trip mismatch")
	}

	// memberA can unwrap K2.
	gotK2A, err := UnwrapKey(&memberAPriv, wrappedK2A)
	if err != nil {
		t.Fatalf("UnwrapKey(K2,A): %v", err)
	}
	if !bytes.Equal(gotK2A, k2) {
		t.Error("memberA: K2 round-trip mismatch")
	}

	// memberB can still unwrap K1 (already held this copy — honest limitation).
	gotK1B, err := UnwrapKey(&memberBPriv, wrappedK1B)
	if err != nil {
		t.Fatalf("UnwrapKey(K1,B): %v", err)
	}
	if !bytes.Equal(gotK1B, k1) {
		t.Error("memberB: K1 round-trip mismatch (should still be accessible)")
	}

	// memberB CANNOT unwrap K2 wrapped for memberA — key rotation enforced.
	_, revokedErr := UnwrapKey(&memberBPriv, wrappedK2A)
	if revokedErr == nil {
		t.Fatal("revocation failure: memberB was able to unwrap K2 that was wrapped for memberA only")
	}
}

// TestKeyWrap_DifferentWrappingsOfSameKey verifies that wrapping the same
// content key twice produces different ciphertexts (due to random ephemeral
// keys and nonces), yet both unwrap to the same plaintext.
func TestKeyWrap_DifferentWrappingsOfSameKey(t *testing.T) {
	priv, pub := newX25519Keypair(t)
	contentKey := randomBytes(t, 32)

	wrapped1, err := WrapKey(&pub, contentKey)
	if err != nil {
		t.Fatalf("WrapKey (1): %v", err)
	}
	wrapped2, err := WrapKey(&pub, contentKey)
	if err != nil {
		t.Fatalf("WrapKey (2): %v", err)
	}

	if bytes.Equal(wrapped1, wrapped2) {
		t.Error("two wrappings of the same key must produce different ciphertexts (non-deterministic)")
	}

	got1, err := UnwrapKey(&priv, wrapped1)
	if err != nil {
		t.Fatalf("UnwrapKey (1): %v", err)
	}
	got2, err := UnwrapKey(&priv, wrapped2)
	if err != nil {
		t.Fatalf("UnwrapKey (2): %v", err)
	}
	if !bytes.Equal(got1, contentKey) || !bytes.Equal(got2, contentKey) {
		t.Error("both wrappings must unwrap to the original content key")
	}
}
