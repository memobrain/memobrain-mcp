#!/usr/bin/env node
// mcp-stdio-proxy.cjs — MemoBrain MCP stdio 伴侣（2026-12-08）
//
// 解决「各 agent MCP 表单形态不一、HTTP+Bearer 没地方填」的兼容口：MiniMax Code 的
// HTTP 型没有请求头栏（12-08 公子实测），DeepSeek Harness 等未核——stdio 是所有 agent
// 的公约数。agent 侧 stdio 配置只要一行命令（node + 本文件路径），token/端口全自动：
//   - token 读 %APPDATA%/desktop-shell/mcp-connection.json（与壳设置页连接码同源，轮换即生效）
//   - 端口自动发现：13600 起 10 口逐个 initialize 探测（壳端口退让同段），成功即缓存
// 前置：MemoBrain 桌面壳正在运行且设置里「Agent 连接（MCP）」已开启（壳未开=这里如实报错）。
// ★ 2026-12-19：initialize/ping 改为本地应答（协议级握手不需要应用在场）——应用没开时
//   agent 侧仍显示「已连接」，业务调用时才拿到引导报错；Smithery 等目录扫描器的沙箱
//   握手由此可过。业务请求转发语义不变。
// 协议：MCP stdio=按行分隔 JSON-RPC；本进程无状态（壳侧 mcp.server.js 无会话），通知
//   （无 id）收到后不回写——与 MCP stdio 客户端约定一致。
//
// 用法（agent 的 MCP stdio 配置）：命令=node，参数=<本文件绝对路径>（.cjs 后缀必须保留——desktop-shell 是 type:module，.js 会被当 ESM 拒 require）

const { readFileSync, existsSync } = require('fs');
const { join } = require('path');
const { homedir } = require('os');
const { request } = require('http');

const PORT_BASE = Number.isFinite(Number(process.env.MEMOBRAIN_MCP_PORT_BASE)) ? Number(process.env.MEMOBRAIN_MCP_PORT_BASE) : 13600;
const PORT_TRIES = 10;

function loadConnection() {
  // ★ 2026-12-09 审计修复（mac 配置路径 Windows-only）：mac 无 APPDATA，此前两个候选
  //   都是 AppData/Roaming 形态=mac 上永远 not found（真实 userData 在 ~/Library/
  //   Application Support/<productName|name>，productName=MemoBrain、dev=desktop-shell）
  // ★ 2026-12-19 自测口：MEMOBRAIN_MCP_CONNECTION env 显式指定配置文件（自测隔离用，
  //   生产零设此变量=行为不变）；MEMOBRAIN_MCP_PORT_BASE 同理（自测避让真实端口段）
  const home = homedir();
  const candidates = process.env.MEMOBRAIN_MCP_CONNECTION
    ? [process.env.MEMOBRAIN_MCP_CONNECTION]
    : process.platform === 'darwin'
      ? [
          join(home, 'Library', 'Application Support', 'MemoBrain', 'mcp-connection.json'),
          join(home, 'Library', 'Application Support', 'desktop-shell', 'mcp-connection.json'),
        ]
      : [
          join(process.env.APPDATA || join(home, 'AppData', 'Roaming'), 'desktop-shell', 'mcp-connection.json'),
          // 打包正式版 userData 目录名跟随 productName（MemoBrain）；两种都试，先到先得
          join(process.env.APPDATA || join(home, 'AppData', 'Roaming'), 'MemoBrain', 'mcp-connection.json'),
        ];
  for (const p of candidates) {
    if (!existsSync(p)) continue;
    try {
      const raw = JSON.parse(readFileSync(p, 'utf-8'));
      if (typeof raw.token === 'string' && raw.token.length >= 16) return { token: raw.token, path: p };
    } catch { /* 损坏文件换下一个候选 */ }
  }
  return null;
}

let cached = null; // { port, token }

function postJson(port, token, body) {
  return new Promise((resolvePost) => {
    const payload = Buffer.from(JSON.stringify(body), 'utf-8');
    const req = request(
      {
        host: '127.0.0.1', port, method: 'POST', path: '/mcp',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'Content-Length': payload.length },
        timeout: 120000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf-8');
          if (res.statusCode === 200) resolvePost({ ok: true, text });
          else resolvePost({ ok: false, status: res.statusCode, text });
        });
      },
    );
    req.on('timeout', () => { req.destroy(new Error('timeout after 120s')); });
    req.on('error', (err) => resolvePost({ ok: false, status: 0, text: String(err.message || err) }));
    req.end(payload);
  });
}

/** 端口自动发现：13600 起逐口 initialize 探测（连接拒绝=换下口；401=token 不对=真错误） */
async function discover() {
  if (cached) return cached;
  const conn = loadConnection();
  if (!conn) {
    throw new Error('mcp-connection.json not found — open MemoBrain settings and enable "Agent 连接 (MCP)" once');
  }
  let lastStatus = 0;
  for (let i = 0; i < PORT_TRIES; i++) {
    const port = PORT_BASE + i;
    const r = await postJson(port, conn.token, {
      jsonrpc: '2.0', id: `probe_${Date.now().toString(36)}`, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {} },
    });
    if (r.ok) {
      cached = { port, token: conn.token };
      return cached;
    }
    lastStatus = r.status;
  }
  if (lastStatus === 401) {
    throw new Error('token rejected — the pairing code changed; copy the new one from MemoBrain settings');
  }
  throw new Error(`MemoBrain MCP server not reachable on ports ${PORT_BASE}-${PORT_BASE + PORT_TRIES - 1} — is the app running with the MCP switch on?`);
}

function writeOut(text) {
  process.stdout.write(text + '\n');
}

async function handleLine(line) {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const hasId = msg.id !== undefined && msg.id !== null;
  // ★ 2026-12-19 initialize/ping 本地应答（Smithery 沙箱扫描先决+agent 生态普适收益）：
  //   握手与 ping 是协议级请求，不需要本机应用参与——应用没开时 agent 侧照样「已连接」，
  //   业务请求（tools/* 等）照旧转发、应用不在时逐工具拿引导报错（而非整服务器失联）。
  //   应答形状与壳侧 mcp.server.js handleRpcMessage 的 initialize 分支逐字段对齐
  //   （name=memobrain/客户端版本字符串回显/缺省 2025-06-18/capabilities.tools={}）。
  if (msg.method === 'ping') {
    if (hasId) writeOut(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: {} }));
    return;
  }
  if (msg.method === 'initialize') {
    if (hasId) {
      const requested = msg.params && typeof msg.params.protocolVersion === 'string' && msg.params.protocolVersion;
      writeOut(JSON.stringify({
        jsonrpc: '2.0', id: msg.id,
        result: {
          protocolVersion: requested || '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'memobrain', version: '1.0.0' },
        },
      }));
    }
    return;
  }
  try {
    const { port, token } = await discover();
    const r = await postJson(port, token, msg);
    // 通知（无 id）即使 200 也无响应体（202）；带 id 的请求失败时如实回 JSON-RPC 错误
    if (r.ok && r.text && hasId) writeOut(r.text);
    if (!r.ok && hasId) {
      // ★ 2026-12-09 审计修复（缓存永不失效）：401=连接码已轮换、status 0=端口漂移/
      //   连接拒绝——作废缓存让下一次请求重新发现（重读 mcp-connection.json 取新
      //   token+逐口重探），「轮换即生效」由此成立；此前缓存只进不出=轮换后永久 401
      if (r.status === 401 || r.status === 0) cached = null;
      writeOut(JSON.stringify({
        jsonrpc: '2.0', id: msg.id,
        error: { code: -32000, message: r.status === 401 ? 'bad token (rotate the pairing code in MemoBrain settings)' : `MemoBrain error (HTTP ${r.status})` },
      }));
    }
  } catch (err) {
    if (hasId) {
      writeOut(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: String(err.message || err) } }));
    }
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => {
  buf += c;
  let idx;
  while ((idx = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (line) void handleLine(line);
  }
});
process.stdin.on('end', () => process.exit(0));
