# Aurum · Agent

Code behind the Agent drawer on [useaurum.dev/agent](https://useaurum.dev/agent): let an AI agent read Robinhood Chain and prepare requests, while every write still waits for you.

## What is here

| File | What it does |
|---|---|
| `site/agent.js` | Requests, Rules and History tabs. Decodes a request, simulates it on mainnet, checks your rules and daily limits, then asks your wallet to sign. |
| `site/mcp-tab.js` | MCP tab: server URL, config to copy and a connection test. |
| `worker/mcp.js` | The `/mcp` endpoint (JSON-RPC 2.0 over HTTP) that runs in the Aurum API worker. |

## How a write works

1. Your agent calls a prepare tool. It gets back a link to `useaurum.dev/agent#req=…`. Nothing is signed or sent.
2. You open the link. Aurum reads the request itself and shows what it does.
3. Aurum simulates it on Robinhood Chain from your wallet. If it fails, it is refused.
4. Your rules are checked: off, read only, or reads and writes, plus daily ETH and USDG limits.
5. You sign in your own wallet. Aurum never holds a key.

Always on: exact approvals only, never unlimited. Calls Aurum cannot read are refused. Transfers of tokens Aurum cannot value are refused.

## MCP tools

| Tool | Kind |
|---|---|
| `radar` | Read: newest Uniswap v3 and v4 pools |
| `clip` | Read: token facts (owner, proxy, burned share, pools) |
| `prepare_send_eth` | Link for an ETH send |
| `prepare_token_transfer` | Link for a USDG or WETH send |
| `prepare_approve` | Link for an exact approval |
| `prepare_wrap` | Link to wrap or unwrap ETH |

Server: `https://aurum-api.useaurum.workers.dev/mcp`, header `Authorization: Bearer <your Aurum key>`. Get a free key on [useaurum.dev/ai](https://useaurum.dev/ai), Developer tab. 100 calls a day per key, reset at 00:00 UTC.

```json
{
  "mcpServers": {
    "aurum": {
      "type": "http",
      "url": "https://aurum-api.useaurum.workers.dev/mcp",
      "headers": { "Authorization": "Bearer YOUR_AURUM_KEY" }
    }
  }
}
```

## Data kept

Rules, daily spend and history stay in your browser (localStorage). The worker keeps only a hash of each key and daily call counters. No keys or secrets are in this repository. All times are UTC.
