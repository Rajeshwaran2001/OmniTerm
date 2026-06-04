package main

import (
	"context"
	"embed"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	app := NewApp()
	vault := NewVault()
	db := NewDatabase(vault)
	sshManager := NewSshManager(db)
	tunnelManager := NewTunnelManager(sshManager)
	rdpManager := NewRdpManager()
	vncManager := NewVncManager()
	scanner := NewNetworkScanner()
	syncManager := NewSyncManager(vault, db)
	teamManager := NewTeamManager(syncManager, db, vault)
	vault.OnLock(teamManager.Lock)

	err := wails.Run(&options.App{
		Title:  "OmniTerm",
		Width:  1024,
		Height: 768,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 13, G: 16, B: 20, A: 1},
		OnStartup: func(ctx context.Context) {
			app.startup(ctx)
			sshManager.startup(ctx)
			db.startup(ctx)
			tunnelManager.startup(ctx)
			rdpManager.startup(ctx)
			vncManager.startup(ctx)
			scanner.startup(ctx)
			syncManager.startup(ctx)
			teamManager.startup(ctx)
		},
		Bind: []interface{}{
			app,
			vault,
			db,
			sshManager,
			tunnelManager,
			rdpManager,
			vncManager,
			scanner,
			syncManager,
			teamManager,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}
