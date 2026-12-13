import { jest } from '@jest/globals';
import { Request, Response } from 'express';

jest.mock('../../src/services/createRepo');
jest.mock('../../src/utils/db', () => ({
  __esModule: true,
  default: { prepare: () => ({ run: () => undefined }) },
}));

import { handleCreateProject } from '../../src/controllers/createProject';
import { createRepo } from '../../src/services/createRepo';

const mockCreateRepo = jest.mocked(createRepo);

// All-digit repo names are reserved for legacy planetIds, so /create must never
// produce one (otherwise a new repo could share a name with a migrated project).
describe('handleCreateProject repo naming', () => {
  let res: Partial<Response>;
  let json: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    json = jest.fn();
    res = { json, status: jest.fn().mockReturnValue({ json }) } as unknown as Partial<Response>;
    mockCreateRepo.mockImplementation(async (name: string) => `https://github.com/test-org/${name}`);
  });

  const create = (repoName: string) =>
    handleCreateProject({ body: { repoName, projectData: { a: 1 } } } as Request, res as Response);

  it.each([
    ['1584361992611043', 'project-1584361992611043'],
    ['2024', 'project-2024'],
    [' 42 ', 'project-42'],
  ])('prefixes all-digit name %j -> %j', async (input, expected) => {
    await create(input);

    expect(mockCreateRepo.mock.calls[0][0]).toBe(expected);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ success: true, repository: expected }));
  });

  it.each([
    ['my-song', 'my-song'],
    ['song 2024', 'song-2024'],
    ['2024-01-01', '2024-01-01'],
  ])('leaves non-numeric name %j as %j', async (input, expected) => {
    await create(input);

    expect(mockCreateRepo.mock.calls[0][0]).toBe(expected);
  });
});
