//go:build linux

package main

import (
	"fmt"
	"os/exec"
)

func newPlatformRdpBackend() RdpBackend { return &linuxRdpBackend{} }

type linuxRdpBackend struct{}

func (l *linuxRdpBackend) Launch(p RdpProfile) error {
	// Prefer xfreerdp / wlfreerdp (FreeRDP).
	for _, bin := range []string{"xfreerdp", "wlfreerdp", "xfreerdp3"} {
		path, err := exec.LookPath(bin)
		if err != nil {
			continue
		}
		args := buildFreeRDPArgs(p)
		return exec.Command(path, args...).Start()
	}

	// Fall back to Remmina (GTK remote desktop client).
	if path, err := exec.LookPath("remmina"); err == nil {
		uri := fmt.Sprintf("rdp://%s@%s:%d", p.Username, p.Host, p.Port)
		return exec.Command(path, "-c", uri).Start()
	}

	return fmt.Errorf("no RDP client found — install xfreerdp (freerdp2-x11) or remmina")
}

func buildFreeRDPArgs(p RdpProfile) []string {
	args := []string{
		fmt.Sprintf("/v:%s:%d", p.Host, p.Port),
		fmt.Sprintf("/u:%s", p.Username),
		fmt.Sprintf("/size:%dx%d", p.Width, p.Height),
		"/dynamic-resolution",
		"/cert:tofu", // trust-on-first-use; Phase 5 will add full cert pinning
	}
	if p.Password != "" {
		args = append(args, fmt.Sprintf("/p:%s", p.Password))
	}
	return args
}
