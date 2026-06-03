package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

type SessionProfile struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Type     string   `json:"type"` // "SSH" or "RDP"
	Host     string   `json:"host"`
	Port     int      `json:"port"`
	Username string   `json:"username"`
	Password string   `json:"password"`
	Folder   string   `json:"folder"`
	Tags     []string `json:"tags"`
	Macros   []string `json:"macros"`
}

type Database struct {
	ctx      context.Context
	vault    *Vault
	filePath string
}

func NewDatabase(vault *Vault) *Database {
	home, _ := os.UserHomeDir()
	path := filepath.Join(home, ".omniterm-vault.json")
	return &Database{
		vault:    vault,
		filePath: path,
	}
}

func (d *Database) startup(ctx context.Context) {
	d.ctx = ctx
}

func (d *Database) VaultExists() bool {
	_, err := os.Stat(d.filePath)
	return err == nil || !os.IsNotExist(err)
}

func (d *Database) LoadProfiles() ([]SessionProfile, error) {
	if !d.vault.IsUnlocked() {
		return nil, fmt.Errorf("vault is locked")
	}

	data, err := os.ReadFile(d.filePath)
	if err != nil {
		if os.IsNotExist(err) {
			return []SessionProfile{}, nil
		}
		return nil, err
	}

	decrypted, err := d.vault.Decrypt(string(data))
	if err != nil {
		return nil, err
	}

	var profiles []SessionProfile
	if err := json.Unmarshal([]byte(decrypted), &profiles); err != nil {
		return nil, err
	}
	return profiles, nil
}

func (d *Database) SaveProfile(profile SessionProfile) error {
	if !d.vault.IsUnlocked() {
		return fmt.Errorf("vault is locked")
	}

	profiles, err := d.LoadProfiles()
	if err != nil {
		profiles = []SessionProfile{}
	}

	found := false
	for i, p := range profiles {
		if p.ID == profile.ID {
			profiles[i] = profile
			found = true
			break
		}
	}
	if !found {
		profiles = append(profiles, profile)
	}

	bytes, err := json.Marshal(profiles)
	if err != nil {
		return err
	}

	encrypted, err := d.vault.Encrypt(string(bytes))
	if err != nil {
		return err
	}

	return os.WriteFile(d.filePath, []byte(encrypted), 0600)
}
