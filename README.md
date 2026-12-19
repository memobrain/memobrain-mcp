# memobrain-mcp

MCP (Model Context Protocol) stdio companion for the **MemoBrain** desktop app — let any
AI agent (Claude Code, Cursor, ZCode, MiniMax Code, Codex…) generate real, editable
**mind maps** (25 layouts, 9 themes) and **flowcharts** inside your locally installed
MemoBrain.

## How it works

This companion is a thin stdio→HTTP bridge:

1. Your agent launches it as an MCP stdio server (`npx memobrain-mcp`).
2. It reads the pairing token from MemoBrain's local config automatically — **zero tokens
   to copy, zero config to fill**.
3. It forwards calls to the MCP server running inside MemoBrain
   (`http://127.0.0.1:13600/mcp`, port auto-discovered).

## Prerequisites

- **MemoBrain 1.0.115+** installed and running
- Settings → **Agent Connection (MCP)** switch turned **on** (off by default)

## Agent setup (stdio)

```json
{
  "mcpServers": {
    "memobrain": {
      "command": "npx",
      "args": ["-y", "memobrain-mcp"]
    }
  }
}
```

Try it in your agent: *"use memobrain to generate a mind map of <topic>"* — the app
creates a fully laid-out, editable page and switches to the mind map workspace.

## Tools

| Tool | What it does |
|------|--------------|
| `mindmap_generate` | Create a mind map page from a tree outline (engine auto-layouts) |
| `flow_generate` | Create a flowchart from a logic outline (decisions/branches/loops) |
| `export_page` | Export a page as SVG or PNG |
| `import_xdt` | Import a `.xdt` document into the app |
| `open_page` | Switch the app to a page and its workspace |
| `get_context` | List opened files/pages to resolve ids |

## Troubleshooting

- *"MemoBrain MCP server not reachable"* — the app isn't running or the MCP switch is off.
- *"token rejected"* — the pairing code was regenerated in MemoBrain settings; nothing to
  re-configure here, the token is re-read on next launch. Restart the agent.

MemoBrain is a three-in-one diagram tool (mind map / flow / architecture) + knowledge
base for Windows & macOS: [memobrain.net](https://www.memobrain.net) ·
[memobrain.com.cn](https://www.memobrain.com.cn)
