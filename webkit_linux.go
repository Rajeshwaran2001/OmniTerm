//go:build linux

package main

import "os"

// init steers WebKitGTK away from the accelerated-compositing and DMABUF
// rendering paths before the webview starts. On many Linux setups (notably
// Wayland and recent WebKitGTK ≥2.40 with assorted GPU drivers) those paths
// cause severe paint latency in the embedded webview — visible as keystrokes
// echoing a beat after they are typed in the terminal. Disabling them forces a
// lower-latency software paint path.
//
// init() runs before main()/wails.Run, so the variables are present in the
// process environment when WebKitGTK (and its child processes) initialise. We
// only set a variable when the user has not already chosen a value, so it stays
// overridable from the launch environment.
func init() {
	setIfUnset("WEBKIT_DISABLE_COMPOSITING_MODE", "1")
	setIfUnset("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
}

func setIfUnset(key, value string) {
	if _, ok := os.LookupEnv(key); !ok {
		_ = os.Setenv(key, value)
	}
}
