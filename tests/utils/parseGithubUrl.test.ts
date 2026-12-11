import { parseGitHubRepoUrl } from '../../src/utils/parseGithubUrl';

describe('parseGitHubRepoUrl', () => {
  it('reads the owner and the repo out of a project URL', () => {
    expect(parseGitHubRepoUrl('https://github.com/sugarlabs/musicblocks')).toEqual({
      owner: 'sugarlabs',
      repo: 'musicblocks',
    });
  });

  it('drops a .git suffix', () => {
    expect(parseGitHubRepoUrl('https://github.com/sugarlabs/musicblocks.git')).toEqual({
      owner: 'sugarlabs',
      repo: 'musicblocks',
    });
  });

  it('keeps dots that belong to the repo name', () => {
    expect(parseGitHubRepoUrl('https://github.com/sugarlabs/music.blocks.v4')).toEqual({
      owner: 'sugarlabs',
      repo: 'music.blocks.v4',
    });
  });

  it('returns null for a URL that is not a GitHub project', () => {
    expect(parseGitHubRepoUrl('https://example.com/sugarlabs/musicblocks')).toBeNull();
  });
});
