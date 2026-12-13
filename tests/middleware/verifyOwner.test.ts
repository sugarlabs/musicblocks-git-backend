import { jest } from '@jest/globals';
import { NextFunction, Request, Response } from 'express';

const mockRequestFn = jest.fn<(route: string, params: Record<string, unknown>) => Promise<unknown>>();

jest.mock('../../src/utils/octokit', () => ({
  getAuthenticatedOctokit: async () => ({ request: mockRequestFn }),
}));
jest.mock('../../src/config/gitConfig', () => ({ config: { org: 'test-org' } }));

import { verifyOwner } from '../../src/middleware/verifyOwner';
import { hashKey } from '../../src/utils/hash';

const metaFile = (hashedKey: unknown) => ({
  data: {
    content: Buffer.from(JSON.stringify({ hashedKey })).toString('base64'),
    sha: 'meta-sha',
  },
});

describe('verifyOwner', () => {
  let res: Partial<Response>;
  let status: jest.Mock;
  let json: jest.Mock;
  let next: jest.Mock;

  const run = (body: unknown) =>
    verifyOwner({ body } as Request, res as Response, next as unknown as NextFunction);

  beforeEach(() => {
    jest.clearAllMocks();
    json = jest.fn();
    status = jest.fn().mockReturnValue({ json });
    next = jest.fn();
    res = { status, locals: {} } as unknown as Partial<Response>;
  });

  it('passes and pins res.locals.repoName to the exact name it checked', async () => {
    mockRequestFn.mockResolvedValue(metaFile(hashKey('owner-key')));

    await run({ repoName: 'my-song-abc', key: 'owner-key' });

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.locals!.repoName).toBe('my-song-abc');
    expect(res.locals!.metaSha).toBe('meta-sha');
    expect(mockRequestFn).toHaveBeenCalledWith(
      'GET /repos/{owner}/{repo}/contents/metaData.json',
      { owner: 'test-org', repo: 'my-song-abc' },
    );
  });

  it('checks an all-digit name literally, without resolving it as a planetId', async () => {
    mockRequestFn.mockResolvedValue(metaFile(hashKey('k')));

    await run({ repoName: '1584361992611043', key: 'k' });

    expect(mockRequestFn).toHaveBeenCalledWith(
      'GET /repos/{owner}/{repo}/contents/metaData.json',
      { owner: 'test-org', repo: '1584361992611043' },
    );
    expect(res.locals!.repoName).toBe('1584361992611043');
  });

  it('returns 403 and does not continue for a wrong key', async () => {
    mockRequestFn.mockResolvedValue(metaFile(hashKey('owner-key')));

    await run({ repoName: 'my-song-abc', key: 'wrong' });

    expect(status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
    expect(res.locals!.repoName).toBeUndefined();
  });

  it('returns 403 for a project that has no key (e.g. migrated)', async () => {
    mockRequestFn.mockResolvedValue(metaFile(null));

    await run({ repoName: 'migrated-song', key: 'anything' });

    expect(status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 404 when metaData.json cannot be read', async () => {
    mockRequestFn.mockRejectedValue(Object.assign(new Error('Not Found'), { status: 404 }));

    await run({ repoName: 'missing', key: 'k' });

    expect(status).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    [{ key: 'k' }],
    [{ repoName: 'my-song-abc' }],
    [{ repoName: ['my-song-abc'], key: 'k' }],
    [{ repoName: 'my-song-abc', key: { $ne: '' } }],
  ])('returns 400 for a missing or non-string repoName/key: %j', async (body) => {
    await run(body);

    expect(status).toHaveBeenCalledWith(400);
    expect(next).not.toHaveBeenCalled();
    expect(mockRequestFn).not.toHaveBeenCalled();
  });
});
