package main

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net"
	"strings"
	"sync"
	"time"

	"github.com/pkg/sftp"
	"github.com/wailsapp/wails/v2/pkg/runtime"
	"golang.org/x/crypto/ssh"
)

type SshSessionBundle struct {
	client       *ssh.Client
	session      *ssh.Session
	sftpClient   *sftp.Client
	statSession  *ssh.Session
	stdin        io.WriteCloser
	stdout       io.Reader
	connectionID string
}

type SshManager struct {
	ctx      context.Context
	sessions map[string]*SshSessionBundle
	mu       sync.Mutex
}

func NewSshManager() *SshManager {
	return &SshManager{
		sessions: make(map[string]*SshSessionBundle),
	}
}

func (s *SshManager) startup(ctx context.Context) {
	s.ctx = ctx
}

func (s *SshManager) Connect(host string, port int, username string, password string) (string, error) {

	config := &ssh.ClientConfig{
		User: username,
		Auth: []ssh.AuthMethod{
			ssh.Password(password),
		},
		HostKeyCallback: ssh.InsecureIgnoreHostKey(),
		Timeout:         10 * time.Second,
	}

	host = strings.TrimSpace(host)
	addr := fmt.Sprintf("%s:%d", host, port)
	
	dialCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	
	var d net.Dialer
	conn, err := d.DialContext(dialCtx, "tcp", addr)
	if err != nil {
		return "", fmt.Errorf("network dial error to %s: %v", addr, err)
	}

	c, chans, reqs, err := ssh.NewClientConn(conn, addr, config)
	if err != nil {
		conn.Close()
		return "", fmt.Errorf("ssh handshake failed: %v", err)
	}
	client := ssh.NewClient(c, chans, reqs)
	
	session, err := client.NewSession()
	if err != nil {
		client.Close()
		return "", fmt.Errorf("failed to create session: %v", err)
	}

	// Request pseudo terminal
	modes := ssh.TerminalModes{
		ssh.ECHO:          1,
		ssh.TTY_OP_ISPEED: 14400,
		ssh.TTY_OP_OSPEED: 14400,
	}
	
	if err := session.RequestPty("xterm-256color", 24, 80, modes); err != nil {
		session.Close()
		client.Close()
		return "", fmt.Errorf("request for pseudo terminal failed: %v", err)
	}

	stdin, err := session.StdinPipe()
	if err != nil {
		session.Close()
		client.Close()
		return "", err
	}

	stdout, err := session.StdoutPipe()
	if err != nil {
		session.Close()
		client.Close()
		return "", err
	}

	// We multiplex stderr and stdout into stdout
	session.Stderr = session.Stdout

	sftpClient, err := sftp.NewClient(client)
	if err != nil {
		sftpClient = nil
		// Proceed without SFTP
	}

	connID := time.Now().Format("20060102150405")

	sb := &SshSessionBundle{
		client:       client,
		session:      session,
		sftpClient:   sftpClient,
		stdin:        stdin,
		stdout:       stdout,
		connectionID: connID,
	}

	s.mu.Lock()
	s.sessions[connID] = sb
	s.mu.Unlock()

	if err := session.Shell(); err != nil {
		s.Disconnect(connID)
		return "", fmt.Errorf("failed to start shell: %v", err)
	}

	go s.readPump(connID, sb)
	go s.startTelemetry(sb)

	return connID, nil
}

func (s *SshManager) ResizePty(connID string, rows int, cols int) error {
	s.mu.Lock()
	sb, exists := s.sessions[connID]
	s.mu.Unlock()

	if !exists || sb.session == nil {
		return fmt.Errorf("not connected")
	}

	err := sb.session.WindowChange(rows, cols)
	if err != nil {
		return err
	}
	return nil
}

func (s *SshManager) Disconnect(connID string) {
	s.mu.Lock()
	sb, exists := s.sessions[connID]
	if exists {
		delete(s.sessions, connID)
	}
	s.mu.Unlock()

	if !exists {
		return
	}
	
	if sb.statSession != nil {
		sb.statSession.Close()
		sb.statSession = nil
	}
	if sb.sftpClient != nil {
		sb.sftpClient.Close()
		sb.sftpClient = nil
	}
	if sb.session != nil {
		sb.session.Close()
		sb.session = nil
	}
	if sb.client != nil {
		sb.client.Close()
		sb.client = nil
	}
}

func (s *SshManager) WriteInput(connID string, data string) {
	s.mu.Lock()
	sb, exists := s.sessions[connID]
	s.mu.Unlock()
	
	if !exists || sb.stdin == nil {
		return
	}
	sb.stdin.Write([]byte(data))
}

func (s *SshManager) readPump(connID string, sb *SshSessionBundle) {
	buf := make([]byte, 32*1024)
	for {
		n, err := sb.stdout.Read(buf)
		if err != nil {
			s.Disconnect(connID)
			if s.ctx != nil {
				runtime.EventsEmit(s.ctx, "ssh:disconnect:"+connID)
			}
			return
		}
		if n > 0 {
			if s.ctx != nil {
				s.mu.Lock()
				_, stillExists := s.sessions[connID]
				s.mu.Unlock()

				if stillExists {
					runtime.EventsEmit(s.ctx, "ssh:output:"+connID, string(buf[:n]))
				} else {
					return
				}
			}
		}
	}
}

func (s *SshManager) startTelemetry(sb *SshSessionBundle) {
	statSession, err := sb.client.NewSession()
	if err != nil {
		return
	}

	s.mu.Lock()
	sb.statSession = statSession
	s.mu.Unlock()

	stdout, err := statSession.StdoutPipe()
	if err != nil {
		statSession.Close()
		return
	}

	script := `
	while true; do
	  cpu=$(vmstat 1 2 2>/dev/null | tail -1 | awk '{print 100-$15}')
	  if [ -z "$cpu" ]; then cpu=$(top -bn1 2>/dev/null | grep -E "(Cpu|CPU)" | awk '{print $2+$4}' | head -n1); fi
	  if [ -z "$cpu" ]; then cpu=0; fi
	  
	  mem=$(free -m 2>/dev/null | awk 'NR==2{printf "{\"used\":%s, \"total\":%s}", $3, $2}')
	  if [ -z "$mem" ]; then mem="{\"used\":0, \"total\":0}"; fi
	  
	  disk=$(df / 2>/dev/null | awk 'NR==2 {print $5}' | sed 's/%//')
	  if [ -z "$disk" ]; then disk=0; fi
	  
	  uptime=$(cat /proc/uptime 2>/dev/null | awk '{print $1}')
	  if [ -z "$uptime" ]; then uptime=0; fi
	  
	  echo "{\"cpu\": $cpu, \"mem\": $mem, \"disk\": $disk, \"uptime\": $uptime}"
	  sleep 2
	done
	`

	if err := statSession.Start(script); err != nil {
		statSession.Close()
		return
	}

	scanner := bufio.NewScanner(stdout)
	for scanner.Scan() {
		line := scanner.Text()
		if s.ctx != nil {
			s.mu.Lock()
			_, stillExists := s.sessions[sb.connectionID]
			s.mu.Unlock()
			if !stillExists {
				break
			}
			runtime.EventsEmit(s.ctx, "ssh:telemetry:"+sb.connectionID, line)
		}
	}
}

// SFTP Functions

type FileInfo struct {
	Name    string
	Size    int64
	IsDir   bool
	Mode    string
	ModTime string
}

func (s *SshManager) ListDirectory(connID string, path string) ([]FileInfo, error) {
	s.mu.Lock()
	sb, exists := s.sessions[connID]
	s.mu.Unlock()

	if !exists || sb.sftpClient == nil {
		return nil, fmt.Errorf("SFTP client not initialized or connected")
	}

	if path == "" {
		path = "."
	}

	files, err := sb.sftpClient.ReadDir(path)
	if err != nil {
		return nil, err
	}

	var result []FileInfo
	for _, f := range files {
		result = append(result, FileInfo{
			Name:  f.Name(),
			Size:  f.Size(),
			IsDir: f.IsDir(),
			Mode:  f.Mode().String(),
			ModTime: f.ModTime().Format(time.RFC3339),
		})
	}
	return result, nil
}
