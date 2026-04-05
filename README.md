# GitLab Planner MCP Server

An MCP (Model Context Protocol) tool that fetches GitLab issues and creates structured implementation plan files — without writing any code. Plans are for **human review and approval only**.

## What It Does

1. Connects to your GitLab instance (cloud or self-hosted)
2. Authenticates via Personal Access Token
3. Downloads the issue description + comments
4. Creates a `PLAN-ISSUE-<ID>.md` file with full issue context
5. Provides a structured scaffold so your AI assistant (Copilot, Claude, etc.) fills in the implementation plan
6. **Does NOT implement anything** — planning only

## Prerequisites

- A **GitLab Personal Access Token** with `read_api` scope
- Your **GitLab Project ID** (numeric ID from Settings → General, or URL-encoded path like `mygroup%2Fmyproject`)

> **Node.js 18+** and npm are required but the setup script will install them
> automatically if they're missing.

## Installation

```bash
# Clone or copy this directory, then run the bootstrap script
cd gitlab-planner-mcp
chmod +x setup.sh
./setup.sh
```

The setup script will:
1. Check for Node.js >= 18 and install it if missing (via Homebrew, apt, dnf, or nvm)
2. Check for npm and install it if missing
3. Run `npm install` to pull project dependencies
4. Create the `docs/plans/` output directory
5. Verify the MCP server can load

If you already have Node.js and npm, you can skip the script and just run `npm install`.

## Environment Variables

| Variable            | Required | Default               | Description                                      |
|---------------------|----------|-----------------------|--------------------------------------------------|
| `GITLAB_TOKEN`      | Yes      | —                     | Personal Access Token with `read_api` scope      |
| `GITLAB_PROJECT_ID` | Yes      | —                     | Numeric project ID or URL-encoded path           |
| `GITLAB_URL`        | No       | `https://gitlab.com`  | Base URL for self-hosted GitLab instances         |

## Create Your GitLab Token

1. Go to **GitLab → Preferences → Access Tokens**
   (or `https://gitlab.com/-/user_settings/personal_access_tokens`)
2. Name: `mcp-planner` (or anything you like)
3. Scopes: check **`read_api`**
4. Click **Create personal access token**
5. Copy the token value

---

## IDE Setup

### VS Code (GitHub Copilot + MCP)

VS Code supports MCP servers via its `settings.json`. Add this:

```jsonc
// .vscode/settings.json  (workspace-level, so it's per-project)
{
  "mcp": {
    "servers": {
      "gitlab-planner": {
        "command": "node",
        "args": ["/absolute/path/to/gitlab-planner-mcp/src/index.js"],
        "env": {
          "GITLAB_TOKEN": "glpat-xxxxxxxxxxxxxxxxxxxx",
          "GITLAB_PROJECT_ID": "12345678",
          "GITLAB_URL": "https://gitlab.com"
        }
      }
    }
  }
}
```

> **Tip:** You can also put this in your **User** `settings.json` to make it
> available in all workspaces.

#### Using it in VS Code

1. Open **Copilot Chat** (Ctrl+Shift+I / Cmd+Shift+I)
2. Switch to **Agent mode** (click the mode selector at the top of the chat panel)
3. Type a prompt like:

```
Use the plan_issue tool to plan GitLab issue #42
```

Copilot will call the MCP tool, create `docs/plans/PLAN-ISSUE-42.md`, then fill in the plan sections.

---

### IntelliJ IDEA / JetBrains IDEs

JetBrains IDEs (2025.1+) support MCP servers. Configure via **Settings → Tools → AI Assistant → MCP Servers**, or create a config file:

**Option A — Project-level config** (recommended):

Create `.idea/mcp.json` in your project root:

```json
{
  "servers": {
    "gitlab-planner": {
      "command": "node",
      "args": ["/absolute/path/to/gitlab-planner-mcp/src/index.js"],
      "env": {
        "GITLAB_TOKEN": "glpat-xxxxxxxxxxxxxxxxxxxx",
        "GITLAB_PROJECT_ID": "12345678",
        "GITLAB_URL": "https://gitlab.com"
      }
    }
  }
}
```

**Option B — Global config:**

Create or edit `~/Library/Application Support/JetBrains/<product>/mcp.json` (macOS)
or `~/.config/JetBrains/<product>/mcp.json` (Linux):

```json
{
  "servers": {
    "gitlab-planner": {
      "command": "node",
      "args": ["/absolute/path/to/gitlab-planner-mcp/src/index.js"],
      "env": {
        "GITLAB_TOKEN": "glpat-xxxxxxxxxxxxxxxxxxxx",
        "GITLAB_PROJECT_ID": "12345678"
      }
    }
  }
}
```

#### Using it in IntelliJ

1. Open the **AI Assistant** panel
2. Type:

```
Use the plan_issue tool to create a plan for issue #42
```

---

## Available Tools

### `plan_issue`

| Parameter    | Type   | Required | Description                                                     |
|-------------|--------|----------|-----------------------------------------------------------------|
| `issue_id`  | number | Yes      | GitLab issue IID (e.g. `42`)                                    |
| `output_dir`| string | No       | Base directory. Plan is written to `<dir>/docs/plans/` (defaults to cwd) |

Creates `docs/plans/PLAN-ISSUE-<id>.md` and returns issue context so the AI fills in the plan.

### `get_issue`

| Parameter   | Type   | Required | Description              |
|------------|--------|----------|--------------------------|
| `issue_id` | number | Yes      | GitLab issue IID         |

Read-only — returns issue details without creating files. Useful for quick lookups.

---

## Example Output

After running `plan_issue` with issue #42, you get:

```
docs/plans/PLAN-ISSUE-42.md
```

Containing the full issue description, comments, and these sections for the AI to complete:

1. **Summary** — restated goal
2. **Affected Areas** — files/modules that change
3. **Approach** — high-level strategy
4. **Detailed Steps** — ordered tasks (commit-sized)
5. **Edge Cases & Risks**
6. **Testing Strategy**
7. **Open Questions**

---

## Security Notes

- **Never commit your `GITLAB_TOKEN`** to version control.
  Use environment variables, a `.env` file (with `.gitignore`), or your OS keychain.
- The token only needs `read_api` — it cannot modify anything in GitLab.
- All communication uses HTTPS.

## Troubleshooting

| Problem                        | Fix                                                                 |
|-------------------------------|----------------------------------------------------------------------|
| `GITLAB_TOKEN is not set`     | Set the env var in your MCP config                                  |
| `GITLAB_PROJECT_ID is not set`| Find it at GitLab → Settings → General → Project ID                 |
| `403 Forbidden`               | Token lacks `read_api` scope, or you don't have access to the project|
| `404 Not Found`               | Wrong project ID or issue number                                    |
| Tool not appearing in IDE     | Restart the IDE; check the path to `index.js` is absolute           |
