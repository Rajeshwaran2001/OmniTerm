package main

import (
	"context"
)

// RdpProfile carries the connection parameters passed to a platform backend.
type RdpProfile struct {
	Host     string
	Port     int
	Username string
	Password string
	Width    int
	Height   int
}

// RdpBackend is implemented once per OS; the active one is chosen at compile
// time via build tags (see rdp_backend_*.go).
type RdpBackend interface {
	Launch(p RdpProfile) error
}

// RdpManager is the Wails-bound struct. It delegates to the platform backend.
type RdpManager struct {
	ctx     context.Context
	backend RdpBackend
}

func NewRdpManager() *RdpManager {
	return &RdpManager{backend: newPlatformRdpBackend()}
}

func (r *RdpManager) startup(ctx context.Context) {
	r.ctx = ctx
}

// Launch opens an RDP session on the default port 3389.
func (r *RdpManager) Launch(host string, username string, password string) error {
	return r.backend.Launch(RdpProfile{
		Host:     host,
		Port:     3389,
		Username: username,
		Password: password,
		Width:    1280,
		Height:   800,
	})
}

// LaunchFull opens an RDP session on the given port with explicit dimensions.
func (r *RdpManager) LaunchFull(host string, port int, username string, password string, width int, height int) error {
	return r.backend.Launch(RdpProfile{
		Host:     host,
		Port:     port,
		Username: username,
		Password: password,
		Width:    width,
		Height:   height,
	})
}
