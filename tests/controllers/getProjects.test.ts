import { jest } from '@jest/globals';
import { Request, Response } from 'express';
import { handleGetProjects } from '../../src/controllers/getProjects';

jest.mock('../../src/services/getAllRepos', () => ({
  getAllRepositories: jest.fn(),
}));
import { getAllRepositories } from '../../src/services/getAllRepos';

const mockGetAllRepositories = jest.mocked(getAllRepositories);

describe('handleGetProjects', () => {
  let mockResponse: Partial<Response>;
  let mockStatus: jest.MockedFunction<Response['status']>;
  let mockJson: jest.MockedFunction<Response['json']>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockStatus = jest.fn().mockReturnThis() as jest.MockedFunction<Response['status']>;
    mockJson = jest.fn().mockReturnThis() as jest.MockedFunction<Response['json']>;
    mockResponse = { status: mockStatus, json: mockJson };
  });

  it('should default to updatedAt and preserve the returned project order', async () => {
    const result = {
      data: [{ repoName: 'older-edited' }, { repoName: 'newer-created' }],
      meta: { page: 1, limit: 24, total: 2, totalPages: 1 },
    };
    mockGetAllRepositories.mockResolvedValueOnce(result);

    await handleGetProjects({ query: {} } as Request, mockResponse as Response);

    expect(mockGetAllRepositories).toHaveBeenCalledWith(
      { page: 1, limit: 24, offset: 0 }, 'updatedAt', undefined
    );
    expect(mockStatus).toHaveBeenCalledWith(200);
    expect(mockJson).toHaveBeenCalledWith(result);
  });

  it.each(['updatedAt', 'createdAt', 'likes', 'downloads', 'projectName'])(
    'should forward explicit %s sorting with pagination and topic', async sort => {
      const mockRequest: Partial<Request> = {
        query: { sort, page: '2', limit: '10', topic: 'music' },
      };
      await handleGetProjects(
        mockRequest as Request,
        mockResponse as Response
      );

      expect(mockGetAllRepositories).toHaveBeenCalledWith(
        { page: 2, limit: 10, offset: 10 }, sort, 'music'
      );
    }
  );
});
