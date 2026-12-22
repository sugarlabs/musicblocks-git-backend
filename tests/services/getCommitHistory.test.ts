import { jest } from '@jest/globals';
import { getCommitHistory } from '../../src/services/getCommitHistory';

jest.mock('../../src/config/gitConfig', () => ({
  config: {
    org: 'test-org',
  },
}));

jest.mock('../../src/utils/octokit', () => ({
  getAuthenticatedOctokit: jest.fn(),
}));

import { getAuthenticatedOctokit } from '../../src/utils/octokit';

const mockGetAuthenticatedOctokit = jest.mocked(getAuthenticatedOctokit);

describe('getCommitHistory service', () => {
  let mockOctokit: {
    paginate: jest.MockedFunction<(...args: unknown[]) => Promise<unknown>>;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockOctokit = {
      paginate: jest.fn(),
    };
    mockGetAuthenticatedOctokit.mockResolvedValue(mockOctokit as never);
  });

  it('should return all commits as a flat array in GitHub order', async () => {
    const mockCommitsData = Array.from({ length: 151 }, (_, index) => ({
      sha: `commit-${151 - index}`,
    }));
    mockOctokit.paginate.mockResolvedValueOnce(mockCommitsData);

    const result = await getCommitHistory('my-project');

    expect(mockGetAuthenticatedOctokit).toHaveBeenCalledTimes(1);
    expect(mockOctokit.paginate).toHaveBeenCalledWith(
      'GET /repos/{owner}/{repo}/commits',
      {
        owner: 'test-org',
        repo: 'my-project',
        per_page: 100,
        headers: {
          'X-GitHub-Api-Version': '2022-11-28',
        },
      }
    );
    expect(result).toEqual(mockCommitsData);
  });

  it('should return an empty array for an empty commit list', async () => {
    mockOctokit.paginate.mockResolvedValueOnce([]);
    await expect(getCommitHistory('my-project')).resolves.toEqual([]);
  });

  it('should propagate errors thrown by octokit.paginate', async () => {
    const apiError = new Error('GitHub API rate limit exceeded');
    mockOctokit.paginate.mockRejectedValueOnce(apiError);

    await expect(getCommitHistory('my-project')).rejects.toThrow('GitHub API rate limit exceeded');
  });
});
