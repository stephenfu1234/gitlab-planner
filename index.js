#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { writeFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";

// ---------------------------------------------------------------------------
// Config – pulled from environment variables
// ---------------------------------------------------------------------------
const GITLAB_URL = process.env.GITLAB_URL || "https://gitlab.com";
const GITLAB_TOKEN = process.env.GITLAB_TOKEN; // Personal Access Token (PAT)
const GITLAB_PROJECT_ID = process.env.GITLAB_PROJECT_ID; // numeric or "group/project"

// ---------------------------------------------------------------------------
// GitLab API helpers
// ---------------------------------------------------------------------------

/**
 * Fetch a single issue by its IID (the human-readable #ID within a project).
 */
async function fetchIssue(issueIid) {
  if (!GITLAB_TOKEN) {
    throw new Error(
      "GITLAB_TOKEN environment variable is not set. " +
        "Create a Personal Access Token at GitLab → Preferences → Access Tokens " +
        "with the 'read_api' scope."
    );
  }
  if (!GITLAB_PROJECT_ID) {
    throw new Error(
      "GITLAB_PROJECT_ID environment variable is not set. " +
        "Set it to your project's numeric ID or URL-encoded path (e.g. 'mygroup%2Fmyproject')."
    );
  }

  const encodedProject = encodeURIComponent(GITLAB_PROJECT_ID);
  const url = `${GITLAB_URL}/api/v4/projects/${encodedProject}/issues/${issueIid}`;

  const res = await fetch(url, {
    headers: {
      "PRIVATE-TOKEN": GITLAB_TOKEN,
      Accept: "application/json",
    },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitLab API ${res.status}: ${body}`);
  }

  return res.json();
}

/**
 * Fetch comments (notes) on an issue.
 */
async function fetchIssueNotes(issueIid) {
  const encodedProject = encodeURIComponent(GITLAB_PROJECT_ID);
  const url = `${GITLAB_URL}/api/v4/projects/${encodedProject}/issues/${issueIid}/notes?per_page=50&sort=asc`;

  const res = await fetch(url, {
    headers: {
      "PRIVATE-TOKEN": GITLAB_TOKEN,
      Accept: "application/json",
    },
  });

  if (!res.ok) return []; // non-critical – just skip comments
  return res.json();
}

// ---------------------------------------------------------------------------
// Plan generation – produces a structured Markdown plan
// ---------------------------------------------------------------------------

/**
 * Build the Markdown content that the AI assistant (Copilot / Claude) should
 * expand into a full implementation plan. The returned string is the *seed*
 * plus structured headings that the LLM will fill in.
 *
 * NOTE: This MCP tool intentionally does NOT call an LLM itself. Instead it
 * returns the plan scaffold as a tool result so that the calling AI agent
 * (GitHub Copilot in VS Code / IntelliJ, or Claude Code) generates the plan
 * content inline. This keeps the tool simple, avoids extra API keys, and lets
 * the user's own AI subscription do the heavy lifting.
 */
function buildPlanScaffold(issue, notes) {
  const commentsBlock =
    notes.length > 0
      ? notes
          .filter((n) => !n.system) // skip system notes
          .map((n) => `- **${n.author?.name}** (${n.created_at}):\n  ${n.body}`)
          .join("\n")
      : "_No comments._";

  const labels = (issue.labels || []).join(", ") || "none";
  const milestone = issue.milestone?.title || "none";

  return `# Implementation Plan — Issue #${issue.iid}

> **Title:** ${issue.title}
> **State:** ${issue.state}  |  **Labels:** ${labels}  |  **Milestone:** ${milestone}
> **Author:** ${issue.author?.name}  |  **Created:** ${issue.created_at}
> **URL:** ${issue.web_url}

---

## Original Issue Description

${issue.description || "_No description provided._"}

---

## Discussion / Comments

${commentsBlock}

---

## Implementation Plan

> ⚠️ **DO NOT implement the code.** This section is a plan only — for human
> review and approval before any code is written.

### 1. Summary

_Briefly restate the goal of this issue in your own words._

### 2. Affected Areas

_List the files, modules, services, or components that will need changes._

### 3. Approach

_Describe the high-level approach step by step._

### 4. Detailed Steps

_Break the approach into concrete, ordered tasks. Each task should be small
enough to fit in a single commit._

1. …
2. …
3. …

### 5. Edge Cases & Risks

_Identify edge cases, potential regressions, and risks._

### 6. Testing Strategy

_Describe what tests should be added or updated._

### 7. Open Questions

_List anything that needs clarification before implementation begins._
`;
}

// ---------------------------------------------------------------------------
// MCP Server
// ---------------------------------------------------------------------------

const server = new McpServer({
  name: "gitlab-planner",
  version: "1.0.0",
});

// ---- Tool: plan_issue ----
server.tool(
  "plan_issue",
  `Fetch a GitLab issue by its ID number, then create a local PLAN-ISSUE-<id>.md
file containing the issue details and a structured implementation plan scaffold.
The plan file is written to docs/plans/ relative to the output directory.

The plan is a REVIEW-ONLY document — it does NOT implement anything.

After this tool runs, ask the AI assistant (Copilot / Claude) to fill in the
plan sections using the issue context that is now in the file.`,
  {
    issue_id: z
      .number()
      .int()
      .positive()
      .describe("The GitLab issue IID (e.g. 42 for issue #42)"),
    output_dir: z
      .string()
      .optional()
      .describe(
        "Base directory for the plan. The file is written to <output_dir>/docs/plans/. Defaults to cwd."
      ),
  },
  async ({ issue_id, output_dir }) => {
    try {
      // 1. Fetch issue from GitLab
      const issue = await fetchIssue(issue_id);

      // 2. Fetch comments
      const notes = await fetchIssueNotes(issue_id);

      // 3. Build plan scaffold
      const planContent = buildPlanScaffold(issue, notes);

      // 4. Write to file under docs/plans/
      const baseDir = output_dir || process.cwd();
      const plansDir = join(baseDir, "docs", "plans");

      // Create docs/plans/ if it doesn't exist
      if (!existsSync(plansDir)) {
        mkdirSync(plansDir, { recursive: true });
      }

      const filename = `PLAN-ISSUE-${issue_id}.md`;
      const filepath = join(plansDir, filename);

      writeFileSync(filepath, planContent, "utf-8");

      // 5. Return result to the calling AI agent
      return {
        content: [
          {
            type: "text",
            text: [
              `✅ Created ${filepath}`,
              "",
              `Issue #${issue_id}: "${issue.title}"`,
              "",
              "The file contains the full issue description, comments, and a",
              "structured implementation plan scaffold.",
              "",
              "**Next step:** Please read the file and fill in each plan section",
              "(Summary, Affected Areas, Approach, Detailed Steps, Edge Cases,",
              "Testing Strategy, Open Questions) based on the issue context.",
              "",
              "⚠️  Do NOT write implementation code — plan only.",
              "",
              "--- BEGIN ISSUE CONTEXT (for your reference) ---",
              "",
              `Title: ${issue.title}`,
              `Description:\n${issue.description || "N/A"}`,
              `Labels: ${(issue.labels || []).join(", ") || "none"}`,
              `Milestone: ${issue.milestone?.title || "none"}`,
              `Comments: ${notes.filter((n) => !n.system).length} non-system notes`,
            ].join("\n"),
          },
        ],
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `❌ Error: ${err.message}`,
          },
        ],
      };
    }
  }
);

// ---- Tool: get_issue (read-only, no file creation) ----
server.tool(
  "get_issue",
  "Fetch a GitLab issue and return its full details without creating any files.",
  {
    issue_id: z
      .number()
      .int()
      .positive()
      .describe("The GitLab issue IID"),
  },
  async ({ issue_id }) => {
    try {
      const issue = await fetchIssue(issue_id);
      const notes = await fetchIssueNotes(issue_id);

      const commentsText = notes
        .filter((n) => !n.system)
        .map((n) => `[${n.author?.name}] ${n.body}`)
        .join("\n---\n");

      return {
        content: [
          {
            type: "text",
            text: [
              `# Issue #${issue.iid}: ${issue.title}`,
              `State: ${issue.state}`,
              `Labels: ${(issue.labels || []).join(", ")}`,
              `Milestone: ${issue.milestone?.title || "none"}`,
              `URL: ${issue.web_url}`,
              "",
              "## Description",
              issue.description || "_No description._",
              "",
              "## Comments",
              commentsText || "_No comments._",
            ].join("\n"),
          },
        ],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: `❌ Error: ${err.message}` }],
      };
    }
  }
);

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("gitlab-planner MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
