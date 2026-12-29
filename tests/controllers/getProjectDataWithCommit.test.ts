import { jest } from '@jest/globals';
import express from 'express';
import { AddressInfo } from 'net';
import { Server } from 'http';

jest.mock('../../src/config/gitConfig', () => ({
  config: {
    org: 'test-org'
  }
}));

jest.mock('../../src/utils/octokit', () => ({
  getAuthenticatedOctokit: jest.fn()
}));

jest.mock('../../src/utils/resolveRepoName', () => ({
  resolveRepoName: (name: unknown) => name
}));

import { handleGetProjectDataWithCommit } from '../../src/controllers/getProjectDataWithCommit';
import { getAuthenticatedOctokit } from '../../src/utils/octokit';

// Goes through a real HTTP response, because the client depends on the status
// and on the body being valid JSON.
describe('GET /getProjectDataAtCommit', () => {
  const request = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  let server: Server;
  let url: string;

  beforeAll((done) => {
    const app = express();
    app.get('/getProjectDataAtCommit', handleGetProjectDataWithCommit);
    server = app.listen(0, '127.0.0.1', () => {
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/getProjectDataAtCommit`;
      done();
    });
  });

  afterAll((done) => {
    server.close(done);
  });

  beforeEach(() => {
    request.mockReset();
    jest.mocked(getAuthenticatedOctokit).mockResolvedValue({ request } as never);
  });

  it('returns the project as it was at the commit', async () => {
    const project = [[0, 'start', 100, 100, [null]]];
    request.mockResolvedValue({
      data: { content: Buffer.from(JSON.stringify(project)).toString('base64') }
    });

    const res = await fetch(`${url}?repoName=song&sha=abc123`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(project);
    expect(request).toHaveBeenCalledWith(
      'GET /repos/{owner}/{repo}/contents/{path}',
      expect.objectContaining({ repo: 'song', path: 'projectData.json', ref: 'abc123' })
    );
  });

  it('returns an error when the commit cannot be read', async () => {
    request.mockRejectedValue(Object.assign(new Error('No commit found'), { status: 404 }));

    const res = await fetch(`${url}?repoName=song&sha=missing`);

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ message: 'Internal error' });
  });

  it('returns an error when the saved file is not valid JSON', async () => {
    request.mockResolvedValue({ data: { content: Buffer.from('{broken').toString('base64') } });

    const res = await fetch(`${url}?repoName=song&sha=abc123`);

    expect(res.status).toBe(500);
  });

  it('requires a sha', async () => {
    const res = await fetch(`${url}?repoName=song`);

    expect(res.status).toBe(400);
    expect(request).not.toHaveBeenCalled();
  });
});
