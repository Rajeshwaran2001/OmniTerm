package main

import (
	"context"
	"fmt"
	"net"
	"strconv"
	"strings"
	"sync"
	"time"
)

type NetworkScanner struct {
	ctx context.Context
}

func NewNetworkScanner() *NetworkScanner {
	return &NetworkScanner{}
}

func (s *NetworkScanner) startup(ctx context.Context) {
	s.ctx = ctx
}

type ScanResult struct {
	IP   string `json:"ip"`
	Port int    `json:"port"`
	Open bool   `json:"open"`
}

// ScanSubnet accepts a base IP (e.g., 192.168.1) and a port to test across .1 to .254
func (s *NetworkScanner) ScanSubnet(baseIP string, port int) []ScanResult {
	var results []ScanResult
	var mu sync.Mutex
	var wg sync.WaitGroup

	timeout := 500 * time.Millisecond
	baseIP = strings.TrimSuffix(baseIP, ".")

	for i := 1; i <= 254; i++ {
		wg.Add(1)
		go func(hostOctet int) {
			defer wg.Done()
			ip := fmt.Sprintf("%s.%d", baseIP, hostOctet)
			address := net.JoinHostPort(ip, strconv.Itoa(port))
			conn, err := net.DialTimeout("tcp", address, timeout)
			
			if err == nil {
				if conn != nil {
					conn.Close()
				}
				mu.Lock()
				results = append(results, ScanResult{IP: ip, Port: port, Open: true})
				mu.Unlock()
			}
		}(i)
	}

	wg.Wait()
	return results
}

// ScanPorts scans a specific IP for a range of standard ports
func (s *NetworkScanner) ScanPorts(ip string, startPort int, endPort int) []ScanResult {
	var results []ScanResult
	var mu sync.Mutex
	var wg sync.WaitGroup

	timeout := 500 * time.Millisecond
	
	if endPort - startPort > 5000 {
	    endPort = startPort + 5000
	}

	for p := startPort; p <= endPort; p++ {
		wg.Add(1)
		go func(port int) {
			defer wg.Done()
			address := net.JoinHostPort(ip, strconv.Itoa(port))
			conn, err := net.DialTimeout("tcp", address, timeout)
			if err == nil {
				if conn != nil {
					conn.Close()
				}
				mu.Lock()
				results = append(results, ScanResult{IP: ip, Port: port, Open: true})
				mu.Unlock()
			}
		}(p)
	}

	wg.Wait()
	return results
}
