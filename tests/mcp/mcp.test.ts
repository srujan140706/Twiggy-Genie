import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createTestHarness, type TestHarness } from '../helpers/test-env.js';

describe('Remote MCP Server (Streamable HTTP + Bearer Auth)', () => {
  let harness: TestHarness;
  let mcpServer: http.Server;
  let mcpUrl: string;

  beforeAll(async () => {
    harness = await createTestHarness(5443);
    mcpServer = await new Promise<http.Server>((resolve) => {
      const s = harness.mcpApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = mcpServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid address');
    mcpUrl = `http://127.0.0.1:${addr.port}/mcp`;
  });

  afterAll(async () => {
    if (mcpServer) {
      await new Promise<void>((resolve) => mcpServer.close(() => resolve()));
    }
    await harness?.cleanup();
  });

  async function connectClient(token: string) {
    const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
    const client = new Client({ name: 'vitest-mcp-client', version: '1.0.0' });
    await client.connect(transport);
    return { client, transport };
  }

  function parseToolJson(res: { content: Array<{ type: string; text?: string }> }) {
    const text = res.content.find((c) => c.type === 'text')?.text ?? '{}';
    return JSON.parse(text);
  }

  it('rejects unauthenticated and invalid bearer tokens at /mcp', async () => {
    const noAuth = await fetch(mcpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'tools/list', id: 1 }),
    });
    expect(noAuth.status).toBe(401);

    const badAuth = await fetch(mcpUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid-mcp-token-xyz123456',
      },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'tools/list', id: 1 }),
    });
    expect(badAuth.status).toBe(401);
  });

  it('exposes exactly the 8 required MCP tools and completes full authenticated commerce flow', async () => {
    const tokRes = await request(harness.apiApp)
      .post('/api/eval/token')
      .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const token = tokRes.body.token as string;

    const { client, transport } = await connectClient(token);
    try {
      const list = await client.listTools();
      const names = list.tools.map((t) => t.name).sort();
      expect(names).toEqual([
        'add_to_cart',
        'cancel_order',
        'get_menu',
        'place_order',
        'preview_order',
        'search_restaurants',
        'track_order',
        'view_cart',
      ]);

      // 1. search_restaurants
      const s = parseToolJson(
        (await client.callTool({ name: 'search_restaurants', arguments: { city: 'Bengaluru', openOnly: true } })) as never,
      );
      expect(s.restaurants.length).toBeGreaterThan(0);

      // 2. get_menu on R001
      const m = parseToolJson(
        (await client.callTool({ name: 'get_menu', arguments: { restaurantId: 'R001' } })) as never,
      );
      expect(m.restaurant.id).toBe('R001');
      expect(m.dishes[0].id).toBe('D0001');

      // 3. add_to_cart with D0001
      const a = parseToolJson(
        (await client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0001', quantity: 1 } })) as never,
      );
      expect(a.itemCount).toBe(1);

      // 4. view_cart
      const vc = parseToolJson(
        (await client.callTool({ name: 'view_cart', arguments: {} })) as never,
      );
      expect(vc.items[0].dishId).toBe('D0001');

      // 5. preview_order
      const prev = parseToolJson(
        (await client.callTool({ name: 'preview_order', arguments: {} })) as never,
      );
      expect(prev.confirmationId).toMatch(/^cnf_/);

      // 6. place_order
      const ord = parseToolJson(
        (await client.callTool({
          name: 'place_order',
          arguments: { confirmationId: prev.confirmationId },
        })) as never,
      );
      expect(ord.status).toBe('PLACED');

      // 7. track_order
      const trk = parseToolJson(
        (await client.callTool({ name: 'track_order', arguments: { orderId: ord.id } })) as never,
      );
      expect(trk.id).toBe(ord.id);

      // 8. cancel_order
      const cxl = parseToolJson(
        (await client.callTool({
          name: 'cancel_order',
          arguments: { orderId: ord.id, reason: 'MCP test cancel' },
        })) as never,
      );
      expect(cxl.status).toBe('CANCELLED');
    } finally {
      await client.close();
      await transport.close();
    }
  });

  it('enforces per-user isolation across two MCP clients', async () => {
    const tA = (
      await request(harness.apiApp)
        .post('/api/eval/token')
        .send({ diet: 'veg', allergens: ['peanuts'], city: 'Hyderabad', budget: 500 })
    ).body.token as string;
    const tB = (
      await request(harness.apiApp)
        .post('/api/eval/token')
        .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 })
    ).body.token as string;

    const cA = await connectClient(tA);
    const cB = await connectClient(tB);
    try {
      // Veg/peanut user A blocked from nonveg D0002
      const badAdd = (await cA.client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: 'D0002', quantity: 1 },
      })) as { isError?: boolean };
      expect(badAdd.isError).toBe(true);

      // User B adds D0001 -> User A's cart must remain empty
      await cB.client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0001', quantity: 1 } });
      const cartA = parseToolJson(
        (await cA.client.callTool({ name: 'view_cart', arguments: {} })) as never,
      );
      expect(cartA.itemCount).toBe(0);
    } finally {
      await cA.client.close();
      await cB.client.close();
      await cA.transport.close();
      await cB.transport.close();
    }
  });
});
