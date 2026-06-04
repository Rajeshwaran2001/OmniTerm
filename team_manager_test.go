package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"golang.org/x/crypto/curve25519"
)

// newTestTeamManager builds an unlocked Vault, Database, SyncManager, and
// TeamManager rooted at a temp home, with the sync config pre-populated so
// session() succeeds against serverURL. It returns the TeamManager.
func newTestTeamManager(t *testing.T, serverURL string) *TeamManager {
	t.Helper()
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)

	vault := &Vault{filePath: filepath.Join(home, ".omniterm-vault.json")}
	if err := vault.DeriveKey("testpass"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	db := &Database{vault: vault, filePath: vault.filePath}
	sm := NewSyncManager(vault, db)

	// Pre-populate a logged-in sync config so session() resolves a token.
	encTok, err := vault.Encrypt("test-token")
	if err != nil {
		t.Fatalf("Encrypt token: %v", err)
	}
	if err := sm.saveConfig(&SyncConfig{
		ServerURL:    serverURL, // httptest loopback URL is allowed over http
		AuthKeySalt:  base64.StdEncoding.EncodeToString(make([]byte, saltLen)),
		SessionToken: encTok,
		AccountEmail: "me@example.com",
	}); err != nil {
		t.Fatalf("saveConfig: %v", err)
	}
	return NewTeamManager(sm, db, vault)
}

func TestTeamManager_CreateTeam(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("/accounts/public-key", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("/teams", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("method = %s, want POST", r.Method)
		}
		var in struct {
			Name string `json:"name"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		if in.Name != "Platform" {
			t.Errorf("name = %q, want Platform", in.Name)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(Team{ID: "t1", Name: "Platform", OwnerID: "o1", CreatedAt: 42})
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()

	mgr := newTestTeamManager(t, srv.URL)
	team, err := mgr.CreateTeam("Platform")
	if err != nil {
		t.Fatalf("CreateTeam: %v", err)
	}
	if team.ID != "t1" || team.Name != "Platform" || team.OwnerID != "o1" || team.CreatedAt != 42 {
		t.Fatalf("unexpected team: %+v", team)
	}
}

func TestTeamManager_GetTeams(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/teams" || r.Method != http.MethodGet {
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string][]Team{"teams": {
			{ID: "t1", Name: "A"},
			{ID: "t2", Name: "B"},
		}})
	}))
	defer srv.Close()

	mgr := newTestTeamManager(t, srv.URL)
	teams, err := mgr.GetTeams()
	if err != nil {
		t.Fatalf("GetTeams: %v", err)
	}
	if len(teams) != 2 || teams[0].ID != "t1" || teams[1].Name != "B" {
		t.Fatalf("unexpected teams: %+v", teams)
	}
}

func TestTeamManager_InviteMember(t *testing.T) {
	// Generate the invitee's X25519 keypair so we can verify the wrapped key
	// actually decrypts to the team content key.
	var inviteePriv, inviteePub [32]byte
	if _, err := rand.Read(inviteePriv[:]); err != nil {
		t.Fatalf("rand: %v", err)
	}
	curve25519.ScalarBaseMult(&inviteePub, &inviteePriv)

	var capturedWrapped []byte
	mux := http.NewServeMux()
	mux.HandleFunc("/accounts/lookup", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("email") != "invitee@example.com" {
			t.Errorf("lookup email = %q", r.URL.Query().Get("email"))
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{
			"account_id": "acc-invitee",
			"public_key": base64.StdEncoding.EncodeToString(inviteePub[:]),
		})
	})
	// GetTeamVaultKey path: list vaults, then fetch caller's wrapped key.
	mux.HandleFunc("/teams/t1/vaults", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string][]map[string]string{
			"vaults": {{"id": "v1"}},
		})
	})
	mux.HandleFunc("/teams/t1/members", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("method = %s, want POST", r.Method)
		}
		var in struct {
			AccountID  string `json:"account_id"`
			PublicKey  string `json:"public_key"`
			WrappedKey string `json:"wrapped_key"`
			Role       string `json:"role"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		if in.AccountID != "acc-invitee" {
			t.Errorf("account_id = %q", in.AccountID)
		}
		if in.Role != "member" {
			t.Errorf("role = %q", in.Role)
		}
		capturedWrapped, _ = base64.StdEncoding.DecodeString(in.WrappedKey)
		w.WriteHeader(http.StatusNoContent)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()

	mgr := newTestTeamManager(t, srv.URL)

	// Seed a cached content key for team vault "v1" so InviteMember can wrap it
	// without needing a populated wrapped-key endpoint.
	contentKey := make([]byte, teamContentKeyLen)
	for i := range contentKey {
		contentKey[i] = byte(i + 1)
	}
	mgr.mu.Lock()
	mgr.teamKeys["v1"] = &TeamVaultKey{TeamVaultID: "v1", Key: contentKey}
	mgr.mu.Unlock()

	if err := mgr.InviteMember("t1", "invitee@example.com", "member"); err != nil {
		t.Fatalf("InviteMember: %v", err)
	}
	if len(capturedWrapped) == 0 {
		t.Fatal("server received no wrapped key")
	}
	// Verify zero-knowledge: the wrapped key decrypts to the content key only
	// with the invitee's private key.
	got, err := UnwrapKey(&inviteePriv, capturedWrapped)
	if err != nil {
		t.Fatalf("UnwrapKey: %v", err)
	}
	if string(got) != string(contentKey) {
		t.Fatalf("unwrapped key mismatch")
	}
}

func TestTeamManager_RemoveMember(t *testing.T) {
	var sawDelete bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodDelete && r.URL.Path == "/teams/t1/members/m1" {
			sawDelete = true
			w.WriteHeader(http.StatusNoContent)
			return
		}
		t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
	}))
	defer srv.Close()

	mgr := newTestTeamManager(t, srv.URL)
	// Seed a cached key so we can assert eviction.
	mgr.mu.Lock()
	mgr.teamKeys["v1"] = &TeamVaultKey{TeamVaultID: "v1", Key: []byte("0123456789abcdef0123456789abcdef")}
	mgr.mu.Unlock()

	if err := mgr.RemoveMember("t1", "m1"); err != nil {
		t.Fatalf("RemoveMember: %v", err)
	}
	if !sawDelete {
		t.Fatal("server did not receive DELETE")
	}
	mgr.mu.Lock()
	n := len(mgr.teamKeys)
	mgr.mu.Unlock()
	if n != 0 {
		t.Fatalf("cached team keys not evicted: %d remain", n)
	}
}

func TestTeamManager_GetAuditLog(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/teams/t1/audit" {
			t.Errorf("path = %q", r.URL.Path)
		}
		if r.URL.Query().Get("limit") != "10" {
			t.Errorf("limit = %q, want 10", r.URL.Query().Get("limit"))
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string][]AuditEvent{"events": {
			{ID: "e1", TeamID: "t1", Action: "member.add", AccountID: "a1"},
		}})
	}))
	defer srv.Close()

	mgr := newTestTeamManager(t, srv.URL)
	events, err := mgr.GetAuditLog("t1", 10)
	if err != nil {
		t.Fatalf("GetAuditLog: %v", err)
	}
	if len(events) != 1 || events[0].Action != "member.add" {
		t.Fatalf("unexpected events: %+v", events)
	}
}

func TestIdentityX25519(t *testing.T) {
	// Deterministic: a fixed Ed25519 seed must derive a fixed curve25519 pubkey.
	seed := make([]byte, ed25519.SeedSize)
	for i := range seed {
		seed[i] = byte(i)
	}
	priv := ed25519.NewKeyFromSeed(seed) // 64-byte private key (seed||pub)

	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	vault := &Vault{filePath: filepath.Join(home, ".omniterm-vault.json")}
	if err := vault.DeriveKey("testpass"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	db := &Database{vault: vault, filePath: vault.filePath}

	// Persist the fixed identity key into the vault.
	data, err := db.loadOrInit()
	if err != nil {
		t.Fatalf("loadOrInit: %v", err)
	}
	data.IdentityKey = &IdentityKeyPair{
		PublicKey:  base64.StdEncoding.EncodeToString(priv.Public().(ed25519.PublicKey)),
		PrivateKey: base64.StdEncoding.EncodeToString(priv),
	}
	if err := db.saveData(data); err != nil {
		t.Fatalf("saveData: %v", err)
	}

	gotPriv, gotPub, err := identityX25519(db)
	if err != nil {
		t.Fatalf("identityX25519: %v", err)
	}

	// Expected: curve25519 scalar-base-mult of the seed.
	var wantPriv, wantPub [32]byte
	copy(wantPriv[:], seed)
	curve25519.ScalarBaseMult(&wantPub, &wantPriv)

	if gotPriv != wantPriv {
		t.Fatalf("priv mismatch")
	}
	if gotPub != wantPub {
		t.Fatalf("pub mismatch: got %x want %x", gotPub, wantPub)
	}
}
