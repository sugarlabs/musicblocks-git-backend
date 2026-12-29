import { jest } from '@jest/globals';
import { execFileSync } from 'child_process';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';

jest.mock('../../src/config/gitConfig', () => ({
  config: {
    org: 'test-org'
  }
}));

// Keep real git, but let each test add git config (used to redirect GitHub URLs).
const mockGitConfig: string[] = [];
jest.mock('simple-git', () => {
  const actual = jest.requireActual<typeof import('simple-git')>('simple-git');
  return {
    __esModule: true,
    default: (baseDir?: string) => actual.simpleGit({ baseDir, config: mockGitConfig }),
  };
});

jest.mock('../../src/utils/octokit', () => ({
  getAuthenticatedOctokit: jest.fn()
}));

jest.mock('../../src/services/getToken', () => ({
  getInstallationToken: jest.fn()
}));

import { forkWithHistory } from '../../src/services/forkWithHistory';
import { getInstallationToken } from '../../src/services/getToken';
import { getAuthenticatedOctokit } from '../../src/utils/octokit';
import { hashKey } from '../../src/utils/hash';

// The service runs real git here. Only the GitHub URLs are redirected, to bare
// repos in a temp folder, so clone and push behave as they do in production.
describe('forkWithHistory', () => {
  let root: string;
  let orgDir: string;

  const git = (cwd: string, ...args: string[]): string =>
    execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();

  const commitProject = (cwd: string, version: number): void => {
    fs.writeJsonSync(path.join(cwd, 'projectData.json'), { version });
    git(cwd, 'add', '.');
    git(cwd, 'commit', '-m', `version ${version}`);
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'fork-history-test-'));
    orgDir = path.join(root, 'org');
    fs.ensureDirSync(orgDir);

    const orgUrl = `file://${orgDir}/`;
    mockGitConfig.splice(
      0,
      mockGitConfig.length,
      'commit.gpgsign=false',
      `url.${orgUrl}.insteadOf=https://github.com/test-org/`,
      `url.${orgUrl}.insteadOf=https://x-access-token:test-token@github.com/test-org/`
    );

    const work = path.join(root, 'work');
    fs.ensureDirSync(work);
    git(work, 'init', '-b', 'main');
    git(work, 'config', 'user.name', 'Student');
    git(work, 'config', 'user.email', 'student@example.com');
    git(work, 'config', 'commit.gpgsign', 'false');
    fs.writeJsonSync(path.join(work, 'metaData.json'), { theme: 'piano', hashedKey: 'old' });
    [1, 2, 3].forEach((version) => commitProject(work, version));
    git(root, 'clone', '--bare', work, path.join(orgDir, 'song.git'));

    const request = jest.fn(async (...args: unknown[]) => {
      const [route, params] = args as [string, { name?: string }];
      if (route.startsWith('POST /orgs')) {
        git(root, 'init', '--bare', '-b', 'main', path.join(orgDir, `${params.name}.git`));
      }
      return { data: { description: 'A song' } };
    });
    jest.mocked(getAuthenticatedOctokit).mockResolvedValue({ request } as never);
    jest.mocked(getInstallationToken).mockResolvedValue('test-token' as never);
  });

  afterEach(() => {
    fs.removeSync(root);
  });

  it('copies every commit of the original project to the fork', async () => {
    const { repoName } = await forkWithHistory('song', 'Ada', 'Fork of song');

    const subjects = git(path.join(orgDir, `${repoName}.git`), 'log', '--format=%s', 'main').split('\n');
    expect(subjects).toEqual([
      'Update metaData.json with new hashedKey',
      'version 3',
      'version 2',
      'version 1',
    ]);
  });

  it('returns the latest project and stores the new owner key in the fork', async () => {
    const { repoName, key, projectData, description } = await forkWithHistory('song', 'Ada', 'Fork of song');

    const metaData = JSON.parse(git(path.join(orgDir, `${repoName}.git`), 'show', 'main:metaData.json'));
    expect(projectData).toEqual({ version: 3 });
    expect(description).toBe('A song');
    expect(metaData).toMatchObject({
      hashedKey: hashKey(key),
      theme: 'piano',
      forkedFrom: 'https://github.com/test-org/song',
    });
  });
});
