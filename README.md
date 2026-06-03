# OmniTerm Setup & run guide

OmniTerm is a modern, high-performance remote desktop and terminal manager built with Go, React, and Wails. This guide explains how to set up the development environment, run the app, and compile it for production.

## 🛠️ Prerequisites

Before you begin, ensure you have the following installed on your Windows system:

1. **Go (Golang)**: Version 1.20 or higher.
   - [Download Go](https://go.dev/dl/)
   - Verify installation: `go version`
2. **Node.js & npm**: Node.js 18+ and its package manager.
   - [Download Node.js](https://nodejs.org/)
   - Verify installation: `node -v` and `npm -v`
3. **Wails CLI**: The framework used to compile the application.
   - Install globally via Go:
     ```bash
     go install github.com/wailsapp/wails/v2/cmd/wails@latest
     ```
   - Verify installation: `wails version`

---

## 🚀 Running in Development Mode

The development mode starts both the Go backend and the React frontend. It provides **hot-reloading**, meaning any changes you save in your Frontend (React/CSS) or Backend (Go) will automatically refresh the application.

1. Open your terminal (PowerShell/CMD).
2. Navigate to the project directory:
   ```bash
   cd e:\RND\OmniTerm
   ```
3. Run the development server:
   ```bash
   wails dev
   ```

*(Note: The very first time you run this, it may take a minute as npm installs React dependencies and Go downloads backend modules).*

---

## 🏗️ Building for Production

When you are ready to create a standalone executable (`.exe`) that doesn't require terminal output or development tools, you can build the application for production.

1. Navigate to the project directory:
   ```bash
   cd e:\RND\OmniTerm
   ```
2. Run the build command:
   ```bash
   wails build
   ```
3. Upon completion, your compiled Windows executable will be waiting for you in the `build/bin` folder. 
   - **Path**: `e:\RND\OmniTerm\build\bin\OmniTerm.exe`

---

## 📁 Project Structure Quick-Reference

- `/main.go` & `/app.go` - The core application lifecycle and Wails bindings.
- `/vault.go` - AES-256-GCM secure storage and master password crypto logic.
- `/frontend` - The entire React application interface.
    - `/frontend/src/App.tsx` - The main layout and Sidebar.
    - `/frontend/src/style.css` - Global CSS variables and glassmorphism styling.
    - `/frontend/src/components/VaultUnlock.tsx` - The secure login modal.
