# GitHub Codespaces login guide

This guide explains how to run the GitHub Sign In extension in a Codespace and try its GitHub CLI sign-in flow.

## What runs in a Codespace

A Codespace provides a Linux development container and a VS Code workspace. The extension runs in VS Code and calls GitHub CLI (`gh`) from the Codespace environment. The extension does not store authentication tokens; GitHub CLI manages authentication.

Codespaces may provide a `GITHUB_TOKEN` automatically. As a result, `gh auth status --hostname github.com` may report that you are already signed in using `GITHUB_TOKEN`. That token can have different permissions from a GitHub CLI account you sign in with yourself.

## Requirements

Open this repository as the Codespace workspace. In its terminal, check that the required tools are available:

```sh
git --version
node --version
npm --version
gh --version
```

The extension requires VS Code 1.140 or later and GitHub CLI on the extension host's `PATH`. Node.js and npm are used to install and build the project. Node.js 24 is suitable for the extension and the optional broker.

### Recommended VS Code extensions

When you open the repository, VS Code may offer to install its workspace recommendations:

| Extension | Purpose | Needed for sign-in demo? |
| --- | --- | --- |
| `dbaeumer.vscode-eslint` | Editor lint feedback | No |
| `ms-vscode.extension-test-runner` | Run extension tests in VS Code | No |
| `vscode.git` | Git integration used by the extension | Yes; this is a built-in VS Code extension dependency |

The extension being demonstrated is this repository's **GitHub Sign In** extension. The two workspace recommendations are helpful for development, but neither is required for the sign-in flow.

## Install and launch the extension

From the repository root in the Codespace terminal:

```sh
npm install
```

In VS Code, choose **Run and Debug**, select **Run Extension**, and press **F5**. The build task runs, then VS Code opens an Extension Development Host. The extension's status-bar button and commands are available in that host, not in the original workspace window.

## Try the GitHub CLI sign-in flow

1. In the Extension Development Host, check for **Sign in with GitHub CLI** in the status bar. You can also open the Command Palette and run **GitHub CLI: Sign In**.
2. Complete the `gh auth login` prompts in the VS Code terminal that opens. Follow the browser or device authorization instructions.
3. After sign-in completes, the status bar displays the active GitHub account. Run **GitHub CLI: Refresh Status** if you need to refresh it.

The **Run Extension** launch configuration uses a separate GitHub CLI config directory at `/tmp/ide-logbutton-demo-gh` and unsets `GITHUB_TOKEN` and `GH_TOKEN` for the debug host. This lets the demo host start signed out without logging out the normal Codespaces session. Use a demo account for customer demonstrations; GitHub CLI credentials may be stored in the temporary profile.

To check the isolated profile from a terminal:

```sh
env -u GITHUB_TOKEN -u GH_TOKEN GH_CONFIG_DIR=/tmp/ide-logbutton-demo-gh \
  gh auth status --hostname github.com
```

Do not run `gh auth logout` in the normal Codespace shell just to reset the demo. The Codespaces-provided token is separate from the isolated demo profile.

## Development environment and virtual environments

This project is TypeScript/Node.js; it does not use Python or require a Python `venv`, Conda environment, or other language virtual environment. The Codespace container is the isolated development environment, and `npm install` installs the project's locked dependencies into `node_modules`.

Google and Apple account linking are optional and require a separately deployed authentication broker. They are not needed for the GitHub CLI sign-in demo.

## Troubleshooting

- **GitHub CLI not found:** Run `gh --version` in the Codespace terminal. The `gh` executable must be on the extension host's `PATH`.
- **The status bar already shows an account:** Check that you launched **Run Extension** with F5. The isolated demo profile should be signed out until you complete its sign-in flow.
- **Git push returns 403:** Codespaces' `GITHUB_TOKEN` may not have write access. This is separate from the extension sign-in flow; use an account with repository write permission for pushes.
- **Tests need a display server:** Running the test suite in a headless Linux container may require `xvfb-run -a npm test`. Xvfb is not needed to launch the extension with F5.

Never include access tokens or credential-store contents in logs or support reports.
