# Twiggy Genie — Remote MCP Server Guide

## Overview

The Twiggy Remote MCP Server is an **independently deployable** service built with the official `@modelcontextprotocol/sdk` using the **Streamable HTTP** transport.

- **Endpoint:** `http://localhost:4001/mcp`
- **Health:** `http://localhost:4001/health`
- **Authentication:** `Authorization: Bearer <TOKEN>` (required on every request)
- **Session Isolation:** Stateless per-request `McpServer` + `StreamableHTTPServerTransport` bound strictly to the authenticated user.

## Generating a Test Token

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Hyderabad","budget":500}'
```

Response:
```json
{
  "token": "tge_xxxxxxxxxxxxxxxxxxxxxxxx"
}
```

## Registered Tools (Exact Set of 8)

| Tool | Description |
|---|---|
| `search_restaurants` | Search restaurants with city, cuisine, diet, Jain, price, rating, openOnly, and ETA filters. |
| `get_menu` | Retrieve filtered menu items for a restaurant ID (e.g. `R001`). Descriptions are sanitized. |
| `add_to_cart` | Add a dish (e.g. `D0001`) to the authenticated user's cart with safety validation. |
| `view_cart` | Return live cart contents, recomputed prices, fees, ETA, and policy checks. |
| `preview_order` | Revalidate all safety/budget/ETA rules and generate a single-use expiring `confirmationId`. |
| `place_order` | Atomically consume `confirmationId` and create the order. Rejects replay/tampered/expired IDs. |
| `track_order` | Fetch live order status, ETA, items snapshot, and lifecycle event log. |
| `cancel_order` | Cancel an eligible order belonging to the authenticated user. |

## Connecting MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```
- Transport Type: **Streamable HTTP**
- URL: `http://localhost:4001/mcp`
- Header: `Authorization: Bearer <TOKEN>`

## Claude Desktop / Cursor Configuration

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4001/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

> Never pass `user_id` as a tool argument. User identity is always derived from the verified Bearer token.
