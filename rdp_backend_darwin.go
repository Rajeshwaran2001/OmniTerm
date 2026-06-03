//go:build darwin

package main

import (
	"fmt"
	"os/exec"
)

func newPlatformRdpBackend() RdpBackend { return &darwinRdpBackend{} }

type darwinRdpBackend struct{}

func (d *darwinRdpBackend) Launch(p RdpProfile) error {
	// Prefer xfreerdp (brew install freerdp).
	for _, bin := range []string{"xfreerdp", "xfreerdp3"} {
		path, err := exec.LookPath(bin)
		if err != nil {
			continue
		}
		args := buildFreeRDPArgs(p)
		return exec.Command(path, args...).Start()
	}

	// Fall back to the rdp:// URL scheme. Microsoft Remote Desktop (from the
	// Mac App Store) registers this scheme; if it is not installed the user
	// will see an OS-level "no application can open this URL" error.
	uri := fmt.Sprintf("rdp://%s@%s:%d", p.Username, p.Host, p.Port)
	return exec.Command("open", uri).Start()
}

// buildFreeRDPArgs is defined in rdp_backend_linux.go; both files share the
// linux/darwin build. Since they are separate files, we redefine it here.
func buildFreeRDPArgs(p RdpProfile) []string {
	args := []string{
		fmt.Sprintf("/v:%s:%d", p.Host, p.Port),
		fmt.Sprintf("/u:%s", p.Username),
		fmt.Sprintf("/size:%dx%d", p.Width, p.Height),
		"/dynamic-resolution",
		"/cert:tofu",
	}
	if p.Password != "" {
		args = append(args, fmt.Sprintf("/p:%s", p.Password))
	}
	return args
}
