import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestHarness, type TestHarness } from '../helpers/test-env.js';

describe('Commerce REST API Integration', () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await createTestHarness(5441);
  });

  afterAll(async () => {
    await harness?.cleanup();
  });

  it('GET /api/health returns connected database status', async () => {
    const res = await request(harness.apiApp).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  it('POST /api/eval/token implements exact contract and creates unique users', async () => {
    const payload = {
      diet: 'veg',
      allergens: ['peanuts'],
      city: 'Hyderabad',
      budget: 500,
    };
    const r1 = await request(harness.apiApp).post('/api/eval/token').send(payload);
    const r2 = await request(harness.apiApp).post('/api/eval/token').send(payload);
    expect(r1.status).toBe(201);
    expect(typeof r1.body.token).toBe('string');
    expect(Object.keys(r1.body)).toEqual(['token']);
    expect(r2.body.token).not.toBe(r1.body.token);

    const p1 = await request(harness.apiApp)
      .get('/api/profile')
      .set('Authorization', `Bearer ${r1.body.token}`);
    expect(p1.status).toBe(200);
    expect(p1.body.diet).toBe('veg');
    expect(p1.body.allergens).toEqual(['peanut']);
    expect(p1.body.city).toBe('Hyderabad');
    expect(p1.body.budget).toBe(500);
  });

  it('rejects invalid diet on POST /api/eval/token', async () => {
    const res = await request(harness.apiApp)
      .post('/api/eval/token')
      .send({ diet: 'keto', allergens: [], city: 'Pune' });
    expect(res.status).toBe(400);
  });

  it('completes full signup -> login -> search -> menu -> cart -> preview -> order -> track -> advance -> cancel flow', async () => {
    const signup = await request(harness.apiApp)
      .post('/api/auth/signup')
      .send({
        name: 'Priya Test',
        email: 'priya.int@twiggy.test',
        password: 'StrongPassword123!',
        diet: 'nonveg',
        allergens: [],
        city: 'Bengaluru',
        budget: 1000,
      });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toBeTruthy();

    const login = await request(harness.apiApp)
      .post('/api/auth/login')
      .send({ email: 'priya.int@twiggy.test', password: 'StrongPassword123!' });
    expect(login.status).toBe(200);
    const token = login.body.token as string;

    const search = await request(harness.apiApp)
      .get('/api/restaurants?city=Bengaluru&openOnly=true')
      .set('Authorization', `Bearer ${token}`);
    expect(search.status).toBe(200);
    expect(search.body.restaurants.length).toBeGreaterThan(0);

    const menu = await request(harness.apiApp)
      .get('/api/restaurants/R001/menu')
      .set('Authorization', `Bearer ${token}`);
    expect(menu.status).toBe(200);
    expect(menu.body.dishes.length).toBe(25);
    expect(menu.body.dishes[0].id).toBe('D0001');

    const add = await request(harness.apiApp)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 1 });
    expect(add.status).toBe(201);
    expect(add.body.itemCount).toBe(1);

    const preview = await request(harness.apiApp)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(preview.status).toBe(200);
    expect(preview.body.confirmationId).toMatch(/^cnf_/);

    const order = await request(harness.apiApp)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: preview.body.confirmationId });
    expect(order.status).toBe(201);
    expect(order.body.status).toBe('PLACED');

    const advanced = await request(harness.apiApp)
      .post(`/api/orders/${order.body.id}/advance`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(advanced.status).toBe(200);
    expect(advanced.body.status).toBe('ACCEPTED');

    const cancelled = await request(harness.apiApp)
      .post(`/api/orders/${order.body.id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Changed my mind' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('CANCELLED');
  });

  it('supports multi-turn Genie AI chat without placing orders unconfirmed', async () => {
    const evalRes = await request(harness.apiApp)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanuts'], city: 'Bengaluru', budget: 500 });
    const token = evalRes.body.token as string;

    const turn1 = await request(harness.apiApp)
      .post('/api/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: 'Order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian',
      });
    expect(turn1.status).toBe(200);
    expect(turn1.body.order).toBeNull(); // Must NOT place without confirmation
    expect(turn1.body.toolTraces.length).toBeGreaterThan(0);

    const turn2 = await request(harness.apiApp)
      .post('/api/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        sessionId: turn1.body.sessionId,
        message: 'Make it two',
      });
    expect(turn2.status).toBe(200);
    expect(turn2.body.order).toBeNull();
  });
});
