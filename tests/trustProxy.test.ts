import { jest } from '@jest/globals';
import request from 'supertest';
import type { Express } from 'express';
import { rateLimit } from 'express-rate-limit';

jest.mock('../src/routes/projectRoutes', () => ({
  __esModule: true,
  default: jest.requireActual<typeof import('express')>('express').Router(),
}));
jest.mock('../src/swagger', () => ({ setupSwagger: jest.fn() }));
jest.mock('dotenv', () => ({
  __esModule: true,
  default: { config: jest.fn() },
}));

const originalTrustProxy = process.env.TRUST_PROXY;

const loadApp = async (setting?: string, dotenvSetting?: string): Promise<Express> => {
  jest.resetModules();
  if (setting === undefined) {
    delete process.env.TRUST_PROXY;
  } else {
    process.env.TRUST_PROXY = setting;
  }

  const dotenv = await import('dotenv');
  jest.mocked(dotenv.default.config).mockImplementation(() => {
    if (dotenvSetting !== undefined && process.env.TRUST_PROXY === undefined) {
      process.env.TRUST_PROXY = dotenvSetting;
    }
    return { parsed: {} };
  });

  const express = await import('express');
  const apps: Express[] = [];
  jest.spyOn(express.default.application, 'listen').mockImplementation(function (this: Express) {
    apps.push(this);
    return {} as never;
  });

  await import('../src/index');
  if (!apps.length) throw new Error('Express app did not start');
  return apps[0];
};

const addProbe = (app: Express) => {
  app.get('/probe', rateLimit({ windowMs: 60_000, limit: 2 }), (_req, res) => {
    res.sendStatus(200);
  });
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  if (originalTrustProxy === undefined) {
    delete process.env.TRUST_PROXY;
  } else {
    process.env.TRUST_PROXY = originalTrustProxy;
  }
});

describe('TRUST_PROXY configuration', () => {
  it.each([undefined, '0', 'true', '2', '01'])(
    'keeps proxy trust disabled for %s', async (setting) => {
      expect((await loadApp(setting)).get('trust proxy')).toBe(false);
    }
  );

  it('trusts exactly one proxy hop when explicitly set to 1', async () => {
    expect((await loadApp('1')).get('trust proxy')).toBe(1);
  });

  it('applies TRUST_PROXY loaded by dotenv before configuring Express', async () => {
    expect((await loadApp(undefined, '1')).get('trust proxy')).toBe(1);
  });

  it('keeps local requests in one bucket when proxy trust is disabled', async () => {
    const app = await loadApp();
    addProbe(app);

    await request(app).get('/probe').set('X-Forwarded-For', '198.51.100.10').expect(200);
    await request(app).get('/probe').set('X-Forwarded-For', '198.51.100.10').expect(200);
    await request(app).get('/probe').set('X-Forwarded-For', '198.51.100.20').expect(429);
  });

  it('isolates clients by the address added by the one trusted proxy', async () => {
    const app = await loadApp('1');
    addProbe(app);

    await request(app).get('/probe').set('X-Forwarded-For', '203.0.113.1, 198.51.100.10').expect(200);
    await request(app).get('/probe').set('X-Forwarded-For', '203.0.113.2, 198.51.100.10').expect(200);
    await request(app).get('/probe').set('X-Forwarded-For', '203.0.113.3, 198.51.100.10').expect(429);
    await request(app).get('/probe').set('X-Forwarded-For', '203.0.113.3, 198.51.100.20').expect(200);
  });
});
