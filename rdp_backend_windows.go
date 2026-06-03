//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

func newPlatformRdpBackend() RdpBackend { return &windowsRdpBackend{} }

type windowsRdpBackend struct{}

func (w *windowsRdpBackend) Launch(p RdpProfile) error {
	// Inject credentials into the Windows credential store so mstsc can use them.
	if p.Password != "" {
		cred := fmt.Sprintf("/generic:TERMSRV/%s", p.Host)
		_ = exec.Command("cmdkey", cred,
			fmt.Sprintf("/user:%s", p.Username),
			fmt.Sprintf("/pass:%s", p.Password),
		).Run()
	}

	rdp := fmt.Sprintf(
		"full address:s:%s:%d\r\nusername:s:%s\r\ndesktopwidth:i:%d\r\ndesktopheight:i:%d\r\nprompt for credentials:i:0\r\n",
		p.Host, p.Port, p.Username, p.Width, p.Height,
	)
	tmp := filepath.Join(os.TempDir(), "omniterm_launch.rdp")
	if err := os.WriteFile(tmp, []byte(rdp), 0600); err != nil {
		return err
	}
	return exec.Command("mstsc", tmp).Start()
}
