package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

// newSSHManagerForTest returns a manager with an initialised session-trust map
// so its host-key callback can be exercised without a full Wails setup.
func newSSHManagerForTest() *SshManager {
	return &SshManager{trustedKeys: make(map[string]map[string]bool)}
}

// newTestSSHKey generates a throw-away Ed25519 SSH public key.
func newTestSSHKey(t *testing.T) ssh.PublicKey {
	t.Helper()
	_, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	pub, err := ssh.NewPublicKey(priv.Public())
	if err != nil {
		t.Fatal(err)
	}
	return pub
}

// fakeAddr is a minimal net.Addr suitable for HostKeyCallback invocations.
type fakeAddr struct{ s string }

func (f fakeAddr) Network() string { return "tcp" }
func (f fakeAddr) String() string  { return f.s }

// writeKnownHostsLine writes a single known_hosts line for addr+key to path.
func writeKnownHostsLine(t *testing.T, path string, addr string, key ssh.PublicKey) {
	t.Helper()
	line := knownhosts.Line([]string{addr}, key)
	if err := os.WriteFile(path, []byte(line+"\n"), 0600); err != nil {
		t.Fatalf("writeKnownHostsLine: %v", err)
	}
}

// TestBuildHostKeyCallback_UnknownHost_ReturnsUnknownError verifies that an
// empty known_hosts file causes an UNKNOWN_HOST: error for a fresh key.
func TestBuildHostKeyCallback_UnknownHost_ReturnsUnknownError(t *testing.T) {
	khPath := filepath.Join(t.TempDir(), "known_hosts")
	// Create an empty file.
	if err := os.WriteFile(khPath, []byte{}, 0600); err != nil {
		t.Fatalf("create known_hosts: %v", err)
	}

	cb, err := newSSHManagerForTest().buildHostKeyCallback(khPath)
	if err != nil {
		t.Fatalf("buildHostKeyCallback: %v", err)
	}

	key := newTestSSHKey(t)
	// hostname must be host:port — the knownhosts library calls net.SplitHostPort on it.
	callErr := cb("somehost:22", fakeAddr{"somehost:22"}, key)
	if callErr == nil {
		t.Fatal("expected error for unknown host, got nil")
	}
	if !strings.HasPrefix(callErr.Error(), unknownHostErrPrefix) {
		t.Errorf("error should have prefix %q, got: %q", unknownHostErrPrefix, callErr.Error())
	}
}

// TestBuildHostKeyCallback_KnownHost_Accepted verifies that a key written
// directly to the known_hosts file is accepted by the callback.
func TestBuildHostKeyCallback_KnownHost_Accepted(t *testing.T) {
	khPath := filepath.Join(t.TempDir(), "known_hosts")
	key := newTestSSHKey(t)

	// knownhosts.Line([]string{"testhost"}, key) writes "testhost <key>" (port 22 stripped).
	writeKnownHostsLine(t, khPath, "testhost", key)

	cb, err := newSSHManagerForTest().buildHostKeyCallback(khPath)
	if err != nil {
		t.Fatalf("buildHostKeyCallback: %v", err)
	}

	// The hostname argument must be "host:port" — the library calls net.SplitHostPort on it.
	callErr := cb("testhost:22", fakeAddr{"testhost:22"}, key)
	if callErr != nil {
		t.Errorf("expected nil error for known host, got: %v", callErr)
	}
}

// TestBuildHostKeyCallback_Mismatch_ReturnsError verifies that presenting a
// different key for a known host is rejected with a HOST_KEY_MISMATCH error.
func TestBuildHostKeyCallback_Mismatch_ReturnsError(t *testing.T) {
	khPath := filepath.Join(t.TempDir(), "known_hosts")
	keyA := newTestSSHKey(t)
	keyB := newTestSSHKey(t)

	writeKnownHostsLine(t, khPath, "mismatchhost", keyA)

	cb, err := newSSHManagerForTest().buildHostKeyCallback(khPath)
	if err != nil {
		t.Fatalf("buildHostKeyCallback: %v", err)
	}

	callErr := cb("mismatchhost:22", fakeAddr{"mismatchhost:22"}, keyB)
	if callErr == nil {
		t.Fatal("expected mismatch error, got nil")
	}
	if !strings.Contains(callErr.Error(), "HOST_KEY_MISMATCH") {
		t.Errorf("error should contain HOST_KEY_MISMATCH, got: %q", callErr.Error())
	}
}

// TestBuildHostKeyCallback_PersistedKey_SurvivesReload verifies that a key
// accepted by callback1 is still accepted after re-parsing the same file
// (simulating an application restart).
func TestBuildHostKeyCallback_PersistedKey_SurvivesReload(t *testing.T) {
	khPath := filepath.Join(t.TempDir(), "known_hosts")
	keyA := newTestSSHKey(t)

	writeKnownHostsLine(t, khPath, "persisthost", keyA)

	cb1, err := newSSHManagerForTest().buildHostKeyCallback(khPath)
	if err != nil {
		t.Fatalf("buildHostKeyCallback (first load): %v", err)
	}
	if err := cb1("persisthost:22", fakeAddr{"persisthost:22"}, keyA); err != nil {
		t.Fatalf("cb1 rejected known key: %v", err)
	}

	// Rebuild from the same file path (simulate restart).
	cb2, err := newSSHManagerForTest().buildHostKeyCallback(khPath)
	if err != nil {
		t.Fatalf("buildHostKeyCallback (second load): %v", err)
	}
	if err := cb2("persisthost:22", fakeAddr{"persisthost:22"}, keyA); err != nil {
		t.Errorf("cb2 rejected previously accepted key after reload: %v", err)
	}
}

// TestBuildHostKeyCallback_EmptyFile_DoesNotPanic verifies that building a
// callback from an empty file does not panic, and that the resulting callback
// returns an UNKNOWN_HOST: error (not a nil error or a panic).
func TestBuildHostKeyCallback_EmptyFile_DoesNotPanic(t *testing.T) {
	khPath := filepath.Join(t.TempDir(), "known_hosts")
	if err := os.WriteFile(khPath, []byte{}, 0600); err != nil {
		t.Fatalf("create empty known_hosts: %v", err)
	}

	defer func() {
		if r := recover(); r != nil {
			t.Fatalf("buildHostKeyCallback panicked: %v", r)
		}
	}()

	cb, err := newSSHManagerForTest().buildHostKeyCallback(khPath)
	if err != nil {
		t.Fatalf("buildHostKeyCallback: %v", err)
	}

	key := newTestSSHKey(t)
	callErr := cb("emptyhost:22", fakeAddr{"emptyhost:22"}, key)
	if callErr == nil {
		t.Fatal("expected UNKNOWN_HOST error for empty file, got nil")
	}
	if !strings.HasPrefix(callErr.Error(), unknownHostErrPrefix) {
		t.Errorf("error should have prefix %q, got: %q", unknownHostErrPrefix, callErr.Error())
	}
}

// TestBuildHostKeyCallback_NonStandardPort_Accepted verifies that a host
// stored with a non-default port ([host]:port format) is matched correctly.
func TestBuildHostKeyCallback_NonStandardPort_Accepted(t *testing.T) {
	khPath := filepath.Join(t.TempDir(), "known_hosts")
	key := newTestSSHKey(t)

	// knownhosts.Line expects the bracketed form for non-22 ports.
	writeKnownHostsLine(t, khPath, "[porthost]:2222", key)

	cb, err := newSSHManagerForTest().buildHostKeyCallback(khPath)
	if err != nil {
		t.Fatalf("buildHostKeyCallback: %v", err)
	}

	// The callback hostname must also use the bracketed form for non-22 ports.
	callErr := cb("[porthost]:2222", fakeAddr{"porthost:2222"}, key)
	if callErr != nil {
		t.Errorf("expected nil error for non-standard port known host, got: %v", callErr)
	}
}

// TestAddKnownHostToFile tests the injectable helper used by AddKnownHost.
// Each sub-test exercises a distinct code path.
func TestAddKnownHostToFile(t *testing.T) {
	tests := []struct {
		name    string
		host    string
		port    int
		wantFmt string // substring that should appear in the written line
	}{
		{"standard port", "myhost", 22, "myhost "},
		{"non-standard port", "myhost", 2222, "[myhost]:2222 "},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			khPath := filepath.Join(t.TempDir(), "known_hosts")
			key := newTestSSHKey(t)
			keyB64 := ssh.MarshalAuthorizedKey(key)
			// MarshalAuthorizedKey gives "type base64\n"; we need just the base64 blob.
			parts := strings.Fields(string(keyB64))
			if len(parts) < 2 {
				t.Fatalf("unexpected MarshalAuthorizedKey output: %q", string(keyB64))
			}
			rawB64 := parts[1] // bare base64 of the wire encoding

			if err := addKnownHostToFile(khPath, tt.host, tt.port, rawB64); err != nil {
				t.Fatalf("addKnownHostToFile: %v", err)
			}

			// Verify the file was written and the callback now accepts the key.
			cb, err := newSSHManagerForTest().buildHostKeyCallback(khPath)
			if err != nil {
				t.Fatalf("buildHostKeyCallback: %v", err)
			}
			hostPort := fmt.Sprintf("%s:%d", tt.host, tt.port)
			if tt.port != 22 {
				hostPort = fmt.Sprintf("[%s]:%d", tt.host, tt.port)
			}
			if callErr := cb(hostPort, fakeAddr{hostPort}, key); callErr != nil {
				t.Errorf("expected key to be accepted after addKnownHostToFile, got: %v", callErr)
			}

			// A different key for the same host must be rejected (mismatch).
			keyC := newTestSSHKey(t)
			if mismatchErr := cb(hostPort, fakeAddr{hostPort}, keyC); mismatchErr == nil {
				t.Error("expected HOST_KEY_MISMATCH for wrong key, got nil")
			}
		})
	}
}

// TestNoInsecureIgnoreHostKey_InSource scans every non-test Go source file in
// the project root and asserts that InsecureIgnoreHostKey is absent. This is a
// regression guard: if anyone introduces the insecure bypass, this test fails.
func TestNoInsecureIgnoreHostKey_InSource(t *testing.T) {
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatalf("ReadDir: %v", err)
	}
	const forbidden = "InsecureIgnoreHostKey"
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		data, err := os.ReadFile(name)
		if err != nil {
			t.Fatalf("ReadFile %s: %v", name, err)
		}
		if strings.Contains(string(data), forbidden) {
			t.Errorf("%s: contains %q — host-key verification must never be bypassed", name, forbidden)
		}
	}
}

// Compile-time check: fakeAddr implements net.Addr.
var _ net.Addr = fakeAddr{}
