package main

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/pkg/sftp"
	"github.com/wailsapp/wails/v2/pkg/runtime"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/agent"
	"golang.org/x/crypto/ssh/knownhosts"
)

const unknownHostErrPrefix = "UNKNOWN_HOST:"

type SshSessionBundle struct {
	client       *ssh.Client
	jumpClient   *ssh.Client // non-nil when connected via jump host
	session      *ssh.Session
	sftpClient   *sftp.Client
	statSession  *ssh.Session
	stdin        io.WriteCloser
	stdout       io.Reader
	connectionID string
	hostname     string
}

// SessionInfo is a serializable summary of an active SSH session, exposed to
// the frontend so it can track multiple hosts simultaneously.
type SessionInfo struct {
	ConnectionID string
	Hostname     string
}

// alertThresholds holds per-connection telemetry alert limits. A value of 0
// (or less) disables alerting for that metric. cpu/mem/disk are percentages.
type alertThresholds struct {
	cpu  float64
	mem  float64
	disk float64
}

type SshManager struct {
	ctx        context.Context
	db         *Database // for key lookup during auth
	sessions   map[string]*SshSessionBundle
	thresholds map[string]*alertThresholds
	// trustedKeys holds host keys the user accepted "just this once" — keyed by
	// "host:port" → SHA256 fingerprint. In-memory only (cleared on restart) and
	// never persisted, so it grants a one-time trust without writing known-hosts.
	trustedKeys map[string]map[string]bool
	mu          sync.Mutex
}

func NewSshManager(db *Database) *SshManager {
	return &SshManager{
		db:          db,
		sessions:    make(map[string]*SshSessionBundle),
		thresholds:  make(map[string]*alertThresholds),
		trustedKeys: make(map[string]map[string]bool),
	}
}

func (s *SshManager) startup(ctx context.Context) {
	s.ctx = ctx
}

// ---------------------------------------------------------------------------
// Known-hosts helpers
// ---------------------------------------------------------------------------

func knownHostsPath() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".omniterm_known_hosts")
}

func (s *SshManager) buildHostKeyCallback(khPath string) (ssh.HostKeyCallback, error) {
	f, err := os.OpenFile(khPath, os.O_CREATE|os.O_RDONLY, 0600)
	if err != nil {
		return nil, fmt.Errorf("cannot open known-hosts file: %w", err)
	}
	f.Close()

	kh, err := knownhosts.New(khPath)
	if err != nil {
		return nil, fmt.Errorf("cannot parse known-hosts file: %w", err)
	}

	return func(hostname string, remote net.Addr, key ssh.PublicKey) error {
		if err := kh(hostname, remote, key); err == nil {
			return nil
		} else {
			var kerr *knownhosts.KeyError
			if errors.As(err, &kerr) {
				if len(kerr.Want) > 0 {
					// A stored key exists but differs: a session-trust override is
					// never honoured here — a mismatch is always a hard refusal.
					return fmt.Errorf("HOST_KEY_MISMATCH: stored key for %s is %s but server sent %s — connection refused",
						hostname,
						ssh.FingerprintSHA256(kerr.Want[0].Key),
						ssh.FingerprintSHA256(key),
					)
				}
				// Unknown host: allow if the user trusted this exact key this
				// session, otherwise surface the prompt details to the UI.
				if s.isSessionTrusted(hostname, key) {
					return nil
				}
				return fmt.Errorf("%s%s|%s|%s|%s",
					unknownHostErrPrefix,
					hostname,
					key.Type(),
					base64.StdEncoding.EncodeToString(key.Marshal()),
					ssh.FingerprintSHA256(key),
				)
			}
			return err
		}
	}, nil
}

// isSessionTrusted reports whether the user accepted this exact key for this
// host earlier in the current app session (without persisting it).
func (s *SshManager) isSessionTrusted(hostname string, key ssh.PublicKey) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	fps, ok := s.trustedKeys[hostname]
	return ok && fps[ssh.FingerprintSHA256(key)]
}

// TrustKeyOnce records a host key as trusted for the current app session only —
// the caller can then reconnect without it being written to known-hosts. The
// host/port must match those used to connect so the in-memory key aligns with
// the SSH host-key callback's hostname.
func (s *SshManager) TrustKeyOnce(host string, port int, keyBase64 string) error {
	keyBytes, err := base64.StdEncoding.DecodeString(keyBase64)
	if err != nil {
		return fmt.Errorf("invalid key encoding: %w", err)
	}
	key, err := ssh.ParsePublicKey(keyBytes)
	if err != nil {
		return fmt.Errorf("invalid public key: %w", err)
	}
	hostname := fmt.Sprintf("%s:%d", strings.TrimSpace(host), port)
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.trustedKeys[hostname] == nil {
		s.trustedKeys[hostname] = make(map[string]bool)
	}
	s.trustedKeys[hostname][ssh.FingerprintSHA256(key)] = true
	return nil
}

// AddKnownHost appends a host key to ~/.omniterm_known_hosts.
func (s *SshManager) AddKnownHost(host string, port int, keyType string, keyBase64 string) error {
	return addKnownHostToFile(knownHostsPath(), host, port, keyBase64)
}

// addKnownHostToFile appends a host key line to the given known_hosts file.
// Separated from AddKnownHost so tests can pass a tempdir path.
func addKnownHostToFile(path, host string, port int, keyBase64 string) error {
	keyBytes, err := base64.StdEncoding.DecodeString(keyBase64)
	if err != nil {
		return fmt.Errorf("invalid key encoding: %w", err)
	}
	key, err := ssh.ParsePublicKey(keyBytes)
	if err != nil {
		return fmt.Errorf("invalid public key: %w", err)
	}
	addr := host
	if port != 22 {
		addr = fmt.Sprintf("[%s]:%d", host, port)
	}
	line := knownhosts.Line([]string{addr}, key)
	fh, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		return fmt.Errorf("cannot open known-hosts file: %w", err)
	}
	defer fh.Close()
	_, err = fmt.Fprintln(fh, line)
	return err
}

// ---------------------------------------------------------------------------
// Auth methods
// ---------------------------------------------------------------------------

func (s *SshManager) buildAuthMethods(authType, credential string) ([]ssh.AuthMethod, error) {
	switch authType {
	case "key":
		signer, err := s.db.getKeyForAuth(credential)
		if err != nil {
			return nil, fmt.Errorf("key %q not found: %w", credential, err)
		}
		return []ssh.AuthMethod{ssh.PublicKeys(signer)}, nil
	case "agent":
		agentClient, err := connectToAgent()
		if err != nil {
			return nil, fmt.Errorf("cannot connect to SSH agent: %w", err)
		}
		return []ssh.AuthMethod{ssh.PublicKeysCallback(agentClient.Signers)}, nil
	default: // "password"
		return []ssh.AuthMethod{ssh.Password(credential)}, nil
	}
}

func connectToAgent() (agent.ExtendedAgent, error) {
	sock := os.Getenv("SSH_AUTH_SOCK")
	if sock == "" {
		return nil, errors.New("SSH_AUTH_SOCK is not set")
	}
	conn, err := net.Dial("unix", sock)
	if err != nil {
		return nil, err
	}
	return agent.NewClient(conn), nil
}

// ---------------------------------------------------------------------------
// Connect (legacy – password only, kept for backward compat with quick-connect)
// ---------------------------------------------------------------------------

func (s *SshManager) Connect(host string, port int, username string, password string) (string, error) {
	return s.ConnectWithAuth(host, port, username, "password", password, "")
}

// ConnectWithAuth connects using the specified auth type:
//   - authType "password": credential is the password
//   - authType "key":      credential is the KeyRecord ID stored in the vault
//   - authType "agent":    credential is ignored; the OS SSH agent is used
//
// jumpHost is "host:port" (or "host" for port 22) to ProxyJump through. Empty = direct.
func (s *SshManager) ConnectWithAuth(host string, port int, username string, authType string, credential string, jumpHost string) (string, error) {
	hostKeyCallback, err := s.buildHostKeyCallback(knownHostsPath())
	if err != nil {
		return "", fmt.Errorf("host-key setup failed: %w", err)
	}

	authMethods, err := s.buildAuthMethods(authType, credential)
	if err != nil {
		return "", err
	}

	host = strings.TrimSpace(host)
	addr := fmt.Sprintf("%s:%d", host, port)

	config := &ssh.ClientConfig{
		User:            username,
		Auth:            authMethods,
		HostKeyCallback: hostKeyCallback,
		Timeout:         10 * time.Second,
	}

	var client *ssh.Client
	var jumpClient *ssh.Client

	if jumpHost != "" {
		jumpClient, client, err = s.dialViaJump(jumpHost, username, authMethods, addr, config)
	} else {
		client, err = s.dialDirect(addr, config)
	}
	if err != nil {
		return "", err
	}

	return s.openSession(client, jumpClient, host)
}

func (s *SshManager) dialDirect(addr string, config *ssh.ClientConfig) (*ssh.Client, error) {
	dialCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	var d net.Dialer
	conn, err := d.DialContext(dialCtx, "tcp", addr)
	if err != nil {
		return nil, fmt.Errorf("network dial error: %w", err)
	}
	c, chans, reqs, err := ssh.NewClientConn(conn, addr, config)
	if err != nil {
		conn.Close()
		return nil, err
	}
	return ssh.NewClient(c, chans, reqs), nil
}

func (s *SshManager) dialViaJump(jumpAddr, username string, authMethods []ssh.AuthMethod, targetAddr string, targetConfig *ssh.ClientConfig) (jumpClient, targetClient *ssh.Client, err error) {
	jumpHostKeyCallback, err := s.buildHostKeyCallback(knownHostsPath())
	if err != nil {
		return nil, nil, err
	}
	jumpConfig := &ssh.ClientConfig{
		User:            username,
		Auth:            authMethods,
		HostKeyCallback: jumpHostKeyCallback,
		Timeout:         10 * time.Second,
	}
	if !strings.Contains(jumpAddr, ":") {
		jumpAddr = jumpAddr + ":22"
	}
	jumpClient, err = ssh.Dial("tcp", jumpAddr, jumpConfig)
	if err != nil {
		return nil, nil, fmt.Errorf("jump host %q connection failed: %w", jumpAddr, err)
	}

	conn, err := jumpClient.Dial("tcp", targetAddr)
	if err != nil {
		jumpClient.Close()
		return nil, nil, fmt.Errorf("dial target through jump host: %w", err)
	}
	c, chans, reqs, err := ssh.NewClientConn(conn, targetAddr, targetConfig)
	if err != nil {
		conn.Close()
		jumpClient.Close()
		return nil, nil, fmt.Errorf("SSH handshake via jump host: %w", err)
	}
	return jumpClient, ssh.NewClient(c, chans, reqs), nil
}

func (s *SshManager) openSession(client *ssh.Client, jumpClient *ssh.Client, hostname string) (string, error) {
	session, err := client.NewSession()
	if err != nil {
		client.Close()
		if jumpClient != nil {
			jumpClient.Close()
		}
		return "", fmt.Errorf("failed to create session: %w", err)
	}

	modes := ssh.TerminalModes{
		ssh.ECHO: 1,
		// Report a high line speed so servers/line disciplines that pace output
		// to the reported baud rate don't throttle the terminal.
		ssh.TTY_OP_ISPEED: 115200,
		ssh.TTY_OP_OSPEED: 115200,
	}
	if err := session.RequestPty("xterm-256color", 24, 80, modes); err != nil {
		session.Close()
		client.Close()
		if jumpClient != nil {
			jumpClient.Close()
		}
		return "", fmt.Errorf("request for pseudo terminal failed: %w", err)
	}

	stdin, err := session.StdinPipe()
	if err != nil {
		session.Close()
		client.Close()
		if jumpClient != nil {
			jumpClient.Close()
		}
		return "", err
	}
	stdout, err := session.StdoutPipe()
	if err != nil {
		session.Close()
		client.Close()
		if jumpClient != nil {
			jumpClient.Close()
		}
		return "", err
	}
	session.Stderr = session.Stdout

	sftpClient, _ := sftp.NewClient(client) // best-effort; nil if not supported

	connID := time.Now().Format("20060102150405")
	sb := &SshSessionBundle{
		client:       client,
		jumpClient:   jumpClient,
		session:      session,
		sftpClient:   sftpClient,
		stdin:        stdin,
		stdout:       stdout,
		connectionID: connID,
		hostname:     hostname,
	}

	s.mu.Lock()
	s.sessions[connID] = sb
	s.mu.Unlock()

	if err := session.Shell(); err != nil {
		s.Disconnect(connID)
		return "", fmt.Errorf("failed to start shell: %w", err)
	}

	go s.readPump(connID, sb)
	go s.startTelemetry(sb)

	return connID, nil
}

// ---------------------------------------------------------------------------
// Session control
// ---------------------------------------------------------------------------

func (s *SshManager) ResizePty(connID string, rows int, cols int) error {
	s.mu.Lock()
	sb, exists := s.sessions[connID]
	s.mu.Unlock()
	if !exists || sb.session == nil {
		return fmt.Errorf("not connected")
	}
	return sb.session.WindowChange(rows, cols)
}

func (s *SshManager) Disconnect(connID string) {
	s.mu.Lock()
	sb, exists := s.sessions[connID]
	// Capture the resources to close while still holding the lock so that
	// startTelemetry's write of sb.statSession (also guarded by s.mu) cannot
	// race with our read below.
	var statSess, sess *ssh.Session
	var sftpCli *sftp.Client
	var cli, jumpCli *ssh.Client
	if exists {
		delete(s.sessions, connID)
		delete(s.thresholds, connID)
		statSess = sb.statSession
		sftpCli = sb.sftpClient
		sess = sb.session
		cli = sb.client
		jumpCli = sb.jumpClient
	}
	s.mu.Unlock()
	if !exists {
		return
	}
	if statSess != nil {
		statSess.Close()
	}
	if sftpCli != nil {
		sftpCli.Close()
	}
	if sess != nil {
		sess.Close()
	}
	if cli != nil {
		cli.Close()
	}
	if jumpCli != nil {
		jumpCli.Close()
	}
}

// GetActiveSessions returns a summary of every active SSH session. It always
// returns a non-nil slice (empty when there are no sessions) so the frontend
// receives a JSON array rather than null.
func (s *SshManager) GetActiveSessions() []SessionInfo {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]SessionInfo, 0, len(s.sessions))
	for _, sb := range s.sessions {
		out = append(out, SessionInfo{
			ConnectionID: sb.connectionID,
			Hostname:     sb.hostname,
		})
	}
	return out
}

// SetAlertThresholds stores (or replaces) the telemetry alert thresholds for a
// connection. Percentages; a value <= 0 disables alerting for that metric.
// Fire-and-forget from the frontend.
func (s *SshManager) SetAlertThresholds(connectionID string, cpu, mem, disk float64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.thresholds[connectionID] = &alertThresholds{cpu: cpu, mem: mem, disk: disk}
}

func (s *SshManager) WriteInput(connID string, data string) {
	s.mu.Lock()
	sb, exists := s.sessions[connID]
	s.mu.Unlock()
	if !exists || sb.stdin == nil {
		return
	}
	sb.stdin.Write([]byte(data)) //nolint:errcheck
}

// ---------------------------------------------------------------------------
// SFTP operations
// ---------------------------------------------------------------------------

// ListDirectory returns the contents of a remote directory.
func (s *SshManager) ListDirectory(connID string, path string) ([]FileInfo, error) {
	sb, err := s.sftpBundle(connID)
	if err != nil {
		return nil, err
	}
	if path == "" {
		path = "."
	}
	files, err := sb.sftpClient.ReadDir(path)
	if err != nil {
		return nil, err
	}
	result := make([]FileInfo, 0, len(files))
	for _, f := range files {
		result = append(result, FileInfo{
			Name:    f.Name(),
			Size:    f.Size(),
			IsDir:   f.IsDir(),
			Mode:    f.Mode().String(),
			ModTime: f.ModTime().Format(time.RFC3339),
		})
	}
	return result, nil
}

// UploadFileDialog opens a file-picker dialog, then streams the chosen file to
// the SFTP server. remoteDir is the destination directory; the uploaded file
// keeps the local base name. Progress events are emitted as
// "sftp:transfer:progress".
func (s *SshManager) UploadFileDialog(connID string, remoteDir string) error {
	localPath, err := runtime.OpenFileDialog(s.ctx, runtime.OpenDialogOptions{
		Title: "Select file to upload",
	})
	if err != nil || localPath == "" {
		return nil // cancelled
	}
	// remoteDir is a directory (e.g. "."); the SFTP destination must be a full
	// file path. Creating a file at a directory path returns SSH_FX_FAILURE.
	name := filepath.Base(localPath)
	remotePath := name
	if remoteDir != "" && remoteDir != "." {
		remotePath = path.Join(remoteDir, name)
	}
	return s.uploadFile(connID, localPath, remotePath)
}

func (s *SshManager) uploadFile(connID, localPath, remotePath string) error {
	sb, err := s.sftpBundle(connID)
	if err != nil {
		return err
	}
	localFile, err := os.Open(localPath)
	if err != nil {
		return err
	}
	defer localFile.Close()

	stat, _ := localFile.Stat()
	total := stat.Size()
	id := fmt.Sprintf("ul-%d", time.Now().UnixNano())

	runtime.EventsEmit(s.ctx, "sftp:transfer:start", map[string]any{
		"id": id, "connID": connID, "direction": "upload",
		"name": stat.Name(), "total": total,
	})

	remote, err := sb.sftpClient.Create(remotePath)
	if err != nil {
		return err
	}
	defer remote.Close()

	buf := make([]byte, 32*1024)
	var written int64
	for {
		n, rerr := localFile.Read(buf)
		if n > 0 {
			if _, werr := remote.Write(buf[:n]); werr != nil {
				return werr
			}
			written += int64(n)
			runtime.EventsEmit(s.ctx, "sftp:transfer:progress", map[string]any{
				"id": id, "written": written, "total": total,
			})
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			return rerr
		}
	}
	runtime.EventsEmit(s.ctx, "sftp:transfer:done", map[string]any{"id": id, "connID": connID})
	return nil
}

// DownloadFileDialog opens a save dialog, then downloads the remote file.
func (s *SshManager) DownloadFileDialog(connID string, remotePath string, fileName string) error {
	localPath, err := runtime.SaveFileDialog(s.ctx, runtime.SaveDialogOptions{
		Title:           "Save file as",
		DefaultFilename: fileName,
	})
	if err != nil || localPath == "" {
		return nil // cancelled
	}
	return s.downloadFile(connID, remotePath, localPath)
}

func (s *SshManager) downloadFile(connID, remotePath, localPath string) error {
	sb, err := s.sftpBundle(connID)
	if err != nil {
		return err
	}
	remote, err := sb.sftpClient.Open(remotePath)
	if err != nil {
		return err
	}
	defer remote.Close()

	stat, _ := remote.Stat()
	var total int64
	if stat != nil {
		total = stat.Size()
	}
	id := fmt.Sprintf("dl-%d", time.Now().UnixNano())
	name := filepath.Base(remotePath)

	runtime.EventsEmit(s.ctx, "sftp:transfer:start", map[string]any{
		"id": id, "connID": connID, "direction": "download",
		"name": name, "total": total,
	})

	local, err := os.Create(localPath)
	if err != nil {
		return err
	}
	defer local.Close()

	buf := make([]byte, 32*1024)
	var written int64
	for {
		n, rerr := remote.Read(buf)
		if n > 0 {
			if _, werr := local.Write(buf[:n]); werr != nil {
				return werr
			}
			written += int64(n)
			runtime.EventsEmit(s.ctx, "sftp:transfer:progress", map[string]any{
				"id": id, "written": written, "total": total,
			})
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			return rerr
		}
	}
	runtime.EventsEmit(s.ctx, "sftp:transfer:done", map[string]any{"id": id, "connID": connID})
	return nil
}

// DeleteRemoteFile removes a file or empty directory on the remote.
func (s *SshManager) DeleteRemoteFile(connID string, path string) error {
	sb, err := s.sftpBundle(connID)
	if err != nil {
		return err
	}
	return sb.sftpClient.Remove(path)
}

// RenameRemoteFile renames/moves a remote path.
func (s *SshManager) RenameRemoteFile(connID string, oldPath string, newPath string) error {
	sb, err := s.sftpBundle(connID)
	if err != nil {
		return err
	}
	return sb.sftpClient.Rename(oldPath, newPath)
}

// MakeRemoteDirectory creates a directory on the remote.
func (s *SshManager) MakeRemoteDirectory(connID string, path string) error {
	sb, err := s.sftpBundle(connID)
	if err != nil {
		return err
	}
	return sb.sftpClient.MkdirAll(path)
}

func (s *SshManager) sftpBundle(connID string) (*SshSessionBundle, error) {
	s.mu.Lock()
	sb, exists := s.sessions[connID]
	s.mu.Unlock()
	if !exists || sb.sftpClient == nil {
		return nil, fmt.Errorf("SFTP not available for session %q", connID)
	}
	return sb, nil
}

// ---------------------------------------------------------------------------
// I/O pumps
// ---------------------------------------------------------------------------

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
		if n > 0 && s.ctx != nil {
			s.mu.Lock()
			_, still := s.sessions[connID]
			s.mu.Unlock()
			if still {
				runtime.EventsEmit(s.ctx, "ssh:output:"+connID, string(buf[:n]))
			} else {
				return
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
  if [ -z "$cpu" ]; then cpu=0; fi
  mem=$(free -m 2>/dev/null | awk 'NR==2{printf "{\"used\":%s,\"total\":%s}",$3,$2}')
  if [ -z "$mem" ]; then mem='{"used":0,"total":0}'; fi
  disk=$(df / 2>/dev/null | awk 'NR==2{print $5}' | sed 's/%//')
  if [ -z "$disk" ]; then disk=0; fi
  uptime=$(cat /proc/uptime 2>/dev/null | awk '{print $1}')
  if [ -z "$uptime" ]; then uptime=0; fi
  echo "{\"cpu\":$cpu,\"mem\":$mem,\"disk\":$disk,\"uptime\":$uptime}"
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
			_, still := s.sessions[sb.connectionID]
			s.mu.Unlock()
			if !still {
				break
			}
			runtime.EventsEmit(s.ctx, "ssh:telemetry:"+sb.connectionID, line)
			s.checkAlerts(sb, line)
		}
	}
}

// telemetrySample mirrors the JSON produced by the remote telemetry script.
type telemetrySample struct {
	CPU float64 `json:"cpu"`
	Mem struct {
		Used  int64 `json:"used"`
		Total int64 `json:"total"`
	} `json:"mem"`
	// Disk is the root filesystem usage percentage. The remote script emits it
	// as a bare number (e.g. 42), but a quoted "42%" is also tolerated, so it
	// is decoded as json.RawMessage and normalised in checkAlerts.
	Disk json.RawMessage `json:"disk"`
}

// alertBreach describes a single threshold crossing.
type alertBreach struct {
	metric    string
	value     float64
	threshold float64
}

// alertBreaches returns one entry per metric that exceeds its configured
// threshold. It is a pure function — no locking, no I/O — so it can be
// unit-tested directly.
func alertBreaches(th *alertThresholds, sample telemetrySample) []alertBreach {
	var out []alertBreach
	if th.cpu > 0 && sample.CPU > th.cpu {
		out = append(out, alertBreach{"cpu", sample.CPU, th.cpu})
	}
	if th.mem > 0 && sample.Mem.Total > 0 {
		memPct := float64(sample.Mem.Used) / float64(sample.Mem.Total) * 100
		if memPct > th.mem {
			out = append(out, alertBreach{"mem", memPct, th.mem})
		}
	}
	if th.disk > 0 {
		if diskPct, ok := parseDiskPercent(sample.Disk); ok && diskPct > th.disk {
			out = append(out, alertBreach{"disk", diskPct, th.disk})
		}
	}
	return out
}

// checkAlerts parses a raw telemetry line and emits "telemetry:alert" events
// for any metric that exceeds its configured threshold. Parse errors are
// non-fatal: the sample is silently skipped.
func (s *SshManager) checkAlerts(sb *SshSessionBundle, line string) {
	var sample telemetrySample
	if err := json.Unmarshal([]byte(line), &sample); err != nil {
		return
	}

	s.mu.Lock()
	th := s.thresholds[sb.connectionID]
	s.mu.Unlock()
	if th == nil {
		return
	}

	for _, b := range alertBreaches(th, sample) {
		runtime.EventsEmit(s.ctx, "telemetry:alert", map[string]any{
			"connectionID": sb.connectionID,
			"hostname":     sb.hostname,
			"metric":       b.metric,
			"value":        b.value,
			"threshold":    b.threshold,
		})
	}
}

// parseDiskPercent normalises the disk field, which may arrive as a bare JSON
// number (42), a quoted number ("42"), or a quoted percentage ("42%").
func parseDiskPercent(raw json.RawMessage) (float64, bool) {
	s := strings.TrimSpace(string(raw))
	s = strings.Trim(s, `"`)
	s = strings.TrimSuffix(s, "%")
	if s == "" {
		return 0, false
	}
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0, false
	}
	return v, true
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type FileInfo struct {
	Name    string
	Size    int64
	IsDir   bool
	Mode    string
	ModTime string
}
