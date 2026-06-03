package main

import (
	"context"
	"fmt"
	"os/exec"
	"runtime"
)

// VncManager launches a platform VNC viewer for a given host.
// It is Wails-bound and exposes Launch to the frontend.
type VncManager struct {
	ctx context.Context
}

func NewVncManager() *VncManager {
	return &VncManager{}
}

func (v *VncManager) startup(ctx context.Context) {
	v.ctx = ctx
}

// Launch opens a VNC session to host:port.
// The password is passed to the viewer when the viewer supports a CLI argument
// for it; otherwise the viewer will prompt the user.
func (v *VncManager) Launch(host string, port int, password string) error {
	if port == 0 {
		port = 5900
	}
	switch runtime.GOOS {
	case "windows":
		return v.launchWindows(host, port, password)
	case "darwin":
		return v.launchDarwin(host, port)
	default:
		return v.launchLinux(host, port, password)
	}
}

func (v *VncManager) launchLinux(host string, port int, password string) error {
	// Display number for VNC convention: port - 5900.
	display := port - 5900
	addr := fmt.Sprintf("%s:%d", host, display)

	// Try several common Linux VNC viewers in preference order.
	candidates := []struct {
		bin  string
		args func() []string
	}{
		{"vncviewer", func() []string { return []string{addr} }},
		{"xtigervncviewer", func() []string { return []string{addr} }},
		{"xtightvncviewer", func() []string { return []string{addr} }},
		{"vinagre", func() []string { return []string{fmt.Sprintf("vnc://%s:%d", host, port)} }},
		{"remmina", func() []string { return []string{"-c", fmt.Sprintf("vnc://%s:%d", host, port)} }},
	}

	for _, c := range candidates {
		path, err := exec.LookPath(c.bin)
		if err != nil {
			continue
		}
		return exec.Command(path, c.args()...).Start()
	}

	return fmt.Errorf("no VNC viewer found — install tigervnc-viewer, vncviewer, vinagre, or remmina")
}

func (v *VncManager) launchDarwin(host string, port int) error {
	// macOS Screen Sharing registers the vnc:// URL scheme.
	uri := fmt.Sprintf("vnc://%s:%d", host, port)
	return exec.Command("open", uri).Start()
}

func (v *VncManager) launchWindows(host string, port int, password string) error {
	addr := fmt.Sprintf("%s::%d", host, port)

	// Try common Windows VNC viewers.
	for _, bin := range []string{"tvnviewer.exe", "vncviewer.exe", "uvnc_viewer.exe"} {
		path, err := exec.LookPath(bin)
		if err != nil {
			continue
		}
		args := []string{addr}
		if password != "" {
			args = append(args, fmt.Sprintf("/password=%s", password))
		}
		return exec.Command(path, args...).Start()
	}

	return fmt.Errorf("no VNC viewer found — install TightVNC, TigerVNC, or UltraVNC")
}
