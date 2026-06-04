package main

import (
	"encoding/json"
	"testing"
)

func TestSetAlertThresholds(t *testing.T) {
	m := NewSshManager(nil)

	m.SetAlertThresholds("conn-1", 90, 80, 70)

	m.mu.Lock()
	th, ok := m.thresholds["conn-1"]
	m.mu.Unlock()
	if !ok {
		t.Fatalf("expected thresholds stored for conn-1")
	}
	if th.cpu != 90 || th.mem != 80 || th.disk != 70 {
		t.Fatalf("got %+v, want cpu=90 mem=80 disk=70", th)
	}

	// Replacing must overwrite, not append.
	m.SetAlertThresholds("conn-1", 10, 20, 30)
	m.mu.Lock()
	th = m.thresholds["conn-1"]
	m.mu.Unlock()
	if th.cpu != 10 || th.mem != 20 || th.disk != 30 {
		t.Fatalf("replace failed: got %+v", th)
	}
}

func TestGetActiveSessions(t *testing.T) {
	m := NewSshManager(nil)

	if got := m.GetActiveSessions(); got == nil {
		t.Fatalf("expected non-nil empty slice, got nil")
	} else if len(got) != 0 {
		t.Fatalf("expected empty slice, got %d entries", len(got))
	}

	m.mu.Lock()
	m.sessions["a"] = &SshSessionBundle{connectionID: "a", hostname: "alpha.example.com"}
	m.sessions["b"] = &SshSessionBundle{connectionID: "b", hostname: "beta.example.com"}
	m.mu.Unlock()

	got := m.GetActiveSessions()
	if len(got) != 2 {
		t.Fatalf("expected 2 sessions, got %d", len(got))
	}
	seen := map[string]string{}
	for _, s := range got {
		seen[s.ConnectionID] = s.Hostname
	}
	if seen["a"] != "alpha.example.com" || seen["b"] != "beta.example.com" {
		t.Fatalf("unexpected session shape: %+v", seen)
	}
}

func TestAlertBreaches(t *testing.T) {
	makeSample := func(cpu float64, memUsed, memTotal int64, disk string) telemetrySample {
		s := telemetrySample{}
		s.CPU = cpu
		s.Mem.Used = memUsed
		s.Mem.Total = memTotal
		s.Disk = json.RawMessage(disk)
		return s
	}

	tests := []struct {
		name       string
		th         alertThresholds
		sample     telemetrySample
		wantMetrics []string // expected breach metric names, in any order
	}{
		{
			name:        "no thresholds set",
			th:          alertThresholds{},
			sample:      makeSample(99, 1023, 1024, "99"),
			wantMetrics: nil,
		},
		{
			name:        "cpu breach only",
			th:          alertThresholds{cpu: 80},
			sample:      makeSample(85, 0, 1024, "10"),
			wantMetrics: []string{"cpu"},
		},
		{
			name:        "mem breach only",
			th:          alertThresholds{mem: 70},
			sample:      makeSample(10, 768, 1024, "10"), // 75%
			wantMetrics: []string{"mem"},
		},
		{
			name:        "disk breach only",
			th:          alertThresholds{disk: 80},
			sample:      makeSample(10, 0, 1024, "90"),
			wantMetrics: []string{"disk"},
		},
		{
			name:        "all three breach",
			th:          alertThresholds{cpu: 50, mem: 50, disk: 50},
			sample:      makeSample(60, 600, 1000, "60"), // mem=60%
			wantMetrics: []string{"cpu", "mem", "disk"},
		},
		{
			name:        "exactly at threshold does not breach",
			th:          alertThresholds{cpu: 80},
			sample:      makeSample(80, 0, 1024, "0"),
			wantMetrics: nil,
		},
		{
			name:        "mem zero total guarded",
			th:          alertThresholds{mem: 50},
			sample:      makeSample(0, 100, 0, "0"),
			wantMetrics: nil,
		},
		{
			name:        "disk quoted percent string",
			th:          alertThresholds{disk: 70},
			sample:      makeSample(0, 0, 1024, `"85%"`),
			wantMetrics: []string{"disk"},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := alertBreaches(&tc.th, tc.sample)
			gotMetrics := make([]string, len(got))
			for i, b := range got {
				gotMetrics[i] = b.metric
			}
			if len(gotMetrics) != len(tc.wantMetrics) {
				t.Fatalf("got breaches %v, want %v", gotMetrics, tc.wantMetrics)
			}
			want := map[string]bool{}
			for _, m := range tc.wantMetrics {
				want[m] = true
			}
			for _, m := range gotMetrics {
				if !want[m] {
					t.Fatalf("unexpected breach %q in %v", m, gotMetrics)
				}
			}
		})
	}
}

func TestParseDiskPercent(t *testing.T) {
	tests := []struct {
		name   string
		raw    string
		want   float64
		wantOK bool
	}{
		{"bare number", `42`, 42, true},
		{"quoted number", `"42"`, 42, true},
		{"quoted percent", `"42%"`, 42, true},
		{"float", `42.5`, 42.5, true},
		{"empty quoted", `""`, 0, false},
		{"garbage", `"abc"`, 0, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := parseDiskPercent(json.RawMessage(tc.raw))
			if ok != tc.wantOK {
				t.Fatalf("ok = %v, want %v", ok, tc.wantOK)
			}
			if ok && got != tc.want {
				t.Fatalf("value = %v, want %v", got, tc.want)
			}
		})
	}
}

func TestTelemetrySampleUnmarshal(t *testing.T) {
	line := `{"cpu":12.5,"mem":{"used":512,"total":1024},"disk":42,"uptime":1000}`
	var sample telemetrySample
	if err := json.Unmarshal([]byte(line), &sample); err != nil {
		t.Fatalf("unmarshal failed: %v", err)
	}
	if sample.CPU != 12.5 {
		t.Fatalf("cpu = %v, want 12.5", sample.CPU)
	}
	if sample.Mem.Used != 512 || sample.Mem.Total != 1024 {
		t.Fatalf("mem = %+v, want used=512 total=1024", sample.Mem)
	}
	if pct, ok := parseDiskPercent(sample.Disk); !ok || pct != 42 {
		t.Fatalf("disk = %v ok=%v, want 42 true", pct, ok)
	}
}
