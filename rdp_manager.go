package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

type RdpManager struct {
	ctx context.Context
}

func NewRdpManager() *RdpManager {
	return &RdpManager{}
}

func (r *RdpManager) startup(ctx context.Context) {
	r.ctx = ctx
}

func (r *RdpManager) Launch(host string, username string, password string) error {
	if password != "" {
		injectCmd := exec.Command("cmdkey", fmt.Sprintf("/generic:TERMSRV/%s", host), fmt.Sprintf("/user:%s", username), fmt.Sprintf("/pass:%s", password))
		_ = injectCmd.Run()
	}

	rdpContent := fmt.Sprintf("full address:s:%s\nusername:s:%s\nprompt for credentials:i:0\n", host, username)
	
	tempFile := filepath.Join(os.TempDir(), "omniterm_launch.rdp")
	if err := os.WriteFile(tempFile, []byte(rdpContent), 0600); err != nil {
		return err
	}

	cmd := exec.Command("mstsc", tempFile)
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("failed to launch mstsc: %v", err)
	}
	
	return nil
}
