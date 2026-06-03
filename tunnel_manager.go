package main

import (
	"context"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"sync"
	"time"

	"golang.org/x/crypto/ssh"
)

// TunnelRecord describes a running tunnel (returned to the frontend).
type TunnelRecord struct {
	ID         string `json:"id"`
	ConnID     string `json:"conn_id"`
	Type       string `json:"type"` // "local" or "socks5"
	LocalPort  int    `json:"local_port"`
	RemoteHost string `json:"remote_host,omitempty"` // local tunnels only
	RemotePort int    `json:"remote_port,omitempty"` // local tunnels only
}

type activeTunnel struct {
	record   TunnelRecord
	listener net.Listener
	cancel   context.CancelFunc
}

// TunnelManager creates and manages SSH port-forwarding tunnels.
// It holds a reference to SshManager to look up active SSH clients.
type TunnelManager struct {
	ctx        context.Context
	sshManager *SshManager
	tunnels    map[string]*activeTunnel
	mu         sync.Mutex
}

func NewTunnelManager(ssh *SshManager) *TunnelManager {
	return &TunnelManager{
		sshManager: ssh,
		tunnels:    make(map[string]*activeTunnel),
	}
}

func (m *TunnelManager) startup(ctx context.Context) {
	m.ctx = ctx
}

// StartLocalTunnel binds localPort on 127.0.0.1 and forwards every incoming
// TCP connection to remoteHost:remotePort through the given SSH connection.
func (m *TunnelManager) StartLocalTunnel(connID string, localPort int, remoteHost string, remotePort int) (string, error) {
	client, err := m.sshClient(connID)
	if err != nil {
		return "", err
	}

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", localPort))
	if err != nil {
		return "", fmt.Errorf("cannot bind port %d: %w", localPort, err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	id := fmt.Sprintf("tun-%d", time.Now().UnixNano())
	tun := &activeTunnel{
		record: TunnelRecord{
			ID:         id,
			ConnID:     connID,
			Type:       "local",
			LocalPort:  localPort,
			RemoteHost: remoteHost,
			RemotePort: remotePort,
		},
		listener: ln,
		cancel:   cancel,
	}

	m.mu.Lock()
	m.tunnels[id] = tun
	m.mu.Unlock()

	go m.runLocalTunnel(ctx, tun, client, remoteHost, remotePort)
	return id, nil
}

// StartSOCKSTunnel binds localPort as a SOCKS5 proxy, forwarding all connections
// through the given SSH connection.
func (m *TunnelManager) StartSOCKSTunnel(connID string, localPort int) (string, error) {
	client, err := m.sshClient(connID)
	if err != nil {
		return "", err
	}

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", localPort))
	if err != nil {
		return "", fmt.Errorf("cannot bind port %d: %w", localPort, err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	id := fmt.Sprintf("tun-%d", time.Now().UnixNano())
	tun := &activeTunnel{
		record: TunnelRecord{
			ID:        id,
			ConnID:    connID,
			Type:      "socks5",
			LocalPort: localPort,
		},
		listener: ln,
		cancel:   cancel,
	}

	m.mu.Lock()
	m.tunnels[id] = tun
	m.mu.Unlock()

	go m.runSOCKSTunnel(ctx, tun, client)
	return id, nil
}

// StopTunnel shuts down the tunnel with the given ID.
func (m *TunnelManager) StopTunnel(id string) error {
	m.mu.Lock()
	tun, ok := m.tunnels[id]
	if ok {
		delete(m.tunnels, id)
	}
	m.mu.Unlock()

	if !ok {
		return fmt.Errorf("tunnel %q not found", id)
	}
	tun.cancel()
	tun.listener.Close()
	return nil
}

// ListTunnels returns all currently active tunnels.
func (m *TunnelManager) ListTunnels() []TunnelRecord {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]TunnelRecord, 0, len(m.tunnels))
	for _, t := range m.tunnels {
		out = append(out, t.record)
	}
	return out
}

// ---------------------------------------------------------------------------
// Internal – local tunnel
// ---------------------------------------------------------------------------

func (m *TunnelManager) runLocalTunnel(ctx context.Context, tun *activeTunnel, client *ssh.Client, rHost string, rPort int) {
	for {
		conn, err := tun.listener.Accept()
		if err != nil {
			select {
			case <-ctx.Done():
				return
			default:
				return
			}
		}
		go forwardLocalConn(conn, client, fmt.Sprintf("%s:%d", rHost, rPort))
	}
}

func forwardLocalConn(local net.Conn, client *ssh.Client, remoteAddr string) {
	defer local.Close()
	remote, err := client.Dial("tcp", remoteAddr)
	if err != nil {
		return
	}
	defer remote.Close()
	biCopy(local, remote)
}

// ---------------------------------------------------------------------------
// Internal – SOCKS5 tunnel
// ---------------------------------------------------------------------------

func (m *TunnelManager) runSOCKSTunnel(ctx context.Context, tun *activeTunnel, client *ssh.Client) {
	for {
		conn, err := tun.listener.Accept()
		if err != nil {
			select {
			case <-ctx.Done():
				return
			default:
				return
			}
		}
		go handleSOCKS5(conn, client)
	}
}

// handleSOCKS5 implements the SOCKS5 CONNECT method (RFC 1928).
// Only CONNECT over TCP is supported; BIND and UDP_ASSOCIATE are rejected.
func handleSOCKS5(conn net.Conn, client *ssh.Client) {
	defer conn.Close()

	buf := make([]byte, 512)

	// --- Greeting: [VER=5, NMETHODS, METHOD...] ---
	n, err := io.ReadAtLeast(conn, buf, 2)
	if err != nil || buf[0] != 5 || n < int(2+buf[1]) {
		return
	}
	// Reply: no authentication required.
	conn.Write([]byte{5, 0}) //nolint:errcheck

	// --- Request: [VER=5, CMD=1, RSV=0, ATYP, ...] ---
	n, err = io.ReadAtLeast(conn, buf, 4)
	if err != nil || buf[0] != 5 || buf[1] != 1 /* CONNECT */ {
		conn.Write([]byte{5, 7, 0, 1, 0, 0, 0, 0, 0, 0}) //nolint:errcheck
		return
	}

	var targetAddr string
	switch buf[3] {
	case 1: // IPv4
		io.ReadFull(conn, buf[4:10]) //nolint:errcheck
		targetAddr = fmt.Sprintf("%d.%d.%d.%d:%d", buf[4], buf[5], buf[6], buf[7],
			binary.BigEndian.Uint16(buf[8:10]))
	case 3: // domain name
		io.ReadFull(conn, buf[4:5]) //nolint:errcheck
		dl := int(buf[4])
		io.ReadFull(conn, buf[5:5+dl+2]) //nolint:errcheck
		port := binary.BigEndian.Uint16(buf[5+dl : 5+dl+2])
		targetAddr = fmt.Sprintf("%s:%d", string(buf[5:5+dl]), port)
	case 4: // IPv6
		io.ReadFull(conn, buf[4:22]) //nolint:errcheck
		ip := net.IP(buf[4:20])
		port := binary.BigEndian.Uint16(buf[20:22])
		targetAddr = fmt.Sprintf("[%s]:%d", ip.String(), port)
	default:
		conn.Write([]byte{5, 8, 0, 1, 0, 0, 0, 0, 0, 0}) //nolint:errcheck
		return
	}

	remote, err := client.Dial("tcp", targetAddr)
	if err != nil {
		conn.Write([]byte{5, 5, 0, 1, 0, 0, 0, 0, 0, 0}) //nolint:errcheck
		return
	}
	defer remote.Close()

	// Success reply: bind addr 0.0.0.0:0.
	conn.Write([]byte{5, 0, 0, 1, 0, 0, 0, 0, 0, 0}) //nolint:errcheck
	biCopy(conn, remote)
}

func biCopy(a, b net.Conn) {
	done := make(chan struct{}, 2)
	go func() { io.Copy(a, b); done <- struct{}{} }() //nolint:errcheck
	go func() { io.Copy(b, a); done <- struct{}{} }() //nolint:errcheck
	<-done
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

func (m *TunnelManager) sshClient(connID string) (*ssh.Client, error) {
	m.sshManager.mu.Lock()
	sb, ok := m.sshManager.sessions[connID]
	m.sshManager.mu.Unlock()
	if !ok || sb.client == nil {
		return nil, fmt.Errorf("SSH session %q not found", connID)
	}
	return sb.client, nil
}
