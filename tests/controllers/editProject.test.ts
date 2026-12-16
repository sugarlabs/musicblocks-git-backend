import { jest } from '@jest/globals';
import Database from 'better-sqlite3';
import { Request, Response } from 'express';
import { handleEditProject } from '../../src/controllers/editProject';
import { getAllRepositories } from '../../src/services/getAllRepos';
import { PUBLIC_PROJECT_COLUMNS } from '../../src/services/projectColumns';

let mockDb: Database.Database;
jest.mock('../../src/utils/db', () => ({
  __esModule: true,
  get default() { return mockDb; },
}));
jest.mock('../../src/services/updateRepo');
jest.mock('../../src/utils/db', () => ({
  __esModule: true,
  default: { prepare: () => ({ run: () => undefined }) },
}));

import { updateProjectDataFile } from '../../src/services/updateRepo';

const mockUpdateProjectDataFile = jest.mocked(updateProjectDataFile);

describe('handleEditProject', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockStatus: jest.MockedFunction<Response['status']>;
  let mockJson: jest.MockedFunction<Response['json']>;

  // verifyOwner normally sets res.locals.repoName to the repo whose key it
  // checked. These tests stand in for it with the name the client sent.
  // Pass a value (even undefined) to override the verified name.
  const runEdit = (...override: [unknown?]) => {
    const verifiedRepoName = override.length ? override[0] : mockRequest.body?.repoName;
    (mockResponse as Response).locals = { repoName: verifiedRepoName } as Response['locals'];
    return handleEditProject(mockRequest as Request, mockResponse as Response);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockDb = new Database(':memory:');
    mockDb.exec(`CREATE TABLE projects (${PUBLIC_PROJECT_COLUMNS});
      INSERT INTO projects (repoName, updatedAt, visible) VALUES
        ('my-project', '2024-01-01', 1), ('newer-project', '2024-02-01', 1);`);
    
    mockStatus = jest.fn().mockReturnThis() as jest.MockedFunction<Response['status']>;
    mockJson = jest.fn().mockReturnThis() as jest.MockedFunction<Response['json']>;
    
    mockResponse = {
      status: mockStatus,
      json: mockJson,
    } as Partial<Response>;

    mockUpdateProjectDataFile.mockResolvedValue(undefined);
  });

  afterEach(() => {
    mockDb.close();
    jest.useRealTimers();
  });

  describe('successful project editing', () => {
    it('should refresh updatedAt and move an older project to the top of Recent', async () => {
      const now = new Date('2024-03-01T12:00:00.000Z');
      jest.useFakeTimers().setSystemTime(now);
      const pagination = { page: 1, limit: 1, offset: 0 };
      const before = await getAllRepositories(pagination);
      expect(before.data[0]).toMatchObject({ repoName: 'newer-project' });

      mockRequest = {
        body: { repoName: 'my-project', projectData: { notes: ['C'] }, commitMessage: 'Add note' }
      };
      await handleEditProject(mockRequest as Request, mockResponse as Response);

      expect(mockStatus).toHaveBeenCalledWith(200);
      const after = await getAllRepositories(pagination);
      expect(after.data[0]).toMatchObject({ repoName: 'my-project', updatedAt: now.toISOString() });
    });

    it('should update a project with valid input', async () => {
      mockRequest = {
        body: {
          repoName: 'my-project',
          projectData: { notes: ['C', 'D', 'E', 'F'] },
          commitMessage: 'Add new note F'
        }
      };

      await runEdit();

      expect(mockUpdateProjectDataFile).toHaveBeenCalledWith(
        'my-project',
        { notes: ['C', 'D', 'E', 'F'] },
        'Add new note F'
      );
      expect(mockStatus).toHaveBeenCalledWith(200);
      expect(mockJson).toHaveBeenCalledWith({ message: 'Project updated successfully' });
    });

    it('should handle complex project data structures', async () => {
      const complexProjectData = {
        tracks: [
          { name: 'Piano', notes: ['C4', 'D4', 'E4'], velocity: 0.8 },
          { name: 'Bass', notes: ['C2', 'G2'], velocity: 0.6 }
        ],
        settings: {
          tempo: 120,
          key: 'C major',
          timeSignature: '4/4'
        }
      };

      mockRequest = {
        body: {
          repoName: 'complex-project',
          projectData: complexProjectData,
          commitMessage: 'Update track configuration'
        }
      };

      await runEdit();

      expect(mockUpdateProjectDataFile).toHaveBeenCalledWith(
        'complex-project',
        complexProjectData,
        'Update track configuration'
      );
      expect(mockStatus).toHaveBeenCalledWith(200);
    });
  });

//   describe('input validation', () => {
//     it('should return 300 when commit message is missing', async () => {
//       mockRequest = {
//         body: {
//           repoName: 'my-project',
//           projectData: { notes: ['C', 'D', 'E'] }
//         }
//       };

//       await runEdit();

//       expect(mockStatus).toHaveBeenCalledWith(300);
//       expect(mockJson).toHaveBeenCalledWith({ message: 'Commit message is required' });
//       expect(mockUpdateProjectDataFile).not.toHaveBeenCalled();
//     });

//     it('should return 300 when commit message is empty string', async () => {
//       mockRequest = {
//         body: {
//           repoName: 'my-project',
//           projectData: { notes: ['C', 'D', 'E'] },
//           commitMessage: ''
//         }
//       };

//       await runEdit();

//       expect(mockStatus).toHaveBeenCalledWith(300);
//       expect(mockJson).toHaveBeenCalledWith({ message: 'Commit message is required' });
//       expect(mockUpdateProjectDataFile).not.toHaveBeenCalled();
//     });

//     it('should return 300 when commit message is null', async () => {
//       mockRequest = {
//         body: {
//           repoName: 'my-project',
//           projectData: { notes: ['C', 'D', 'E'] },
//           commitMessage: null
//         }
//       };

//       await runEdit();

//     //   expect(mockStatus).toHaveBeenCalledWith(300);
//       expect(mockJson).toHaveBeenCalledWith({ message: 'Commit message is required' });
//       expect(mockUpdateProjectDataFile).not.toHaveBeenCalled();
//     });

//     it('should return 300 when commit message is undefined', async () => {
//       mockRequest = {
//         body: {
//           repoName: 'my-project',
//           projectData: { notes: ['C', 'D', 'E'] },
//           commitMessage: undefined
//         }
//       };

//       await runEdit();

//       expect(mockStatus).toHaveBeenCalledWith(300);
//       expect(mockJson).toHaveBeenCalledWith({ message: 'Commit message is required' });
//       expect(mockUpdateProjectDataFile).not.toHaveBeenCalled();
//     });
//   });

  describe('ownership binding', () => {
    it('writes to the repo verifyOwner verified, not to the name in the body', async () => {
      mockRequest = {
        body: {
          repoName: '1584361992611043',
          projectData: 'EVIL',
          commitMessage: 'x'
        }
      };

      await runEdit('attacker-own-repo');

      expect(mockUpdateProjectDataFile).toHaveBeenCalledTimes(1);
      expect(mockUpdateProjectDataFile).toHaveBeenCalledWith('attacker-own-repo', 'EVIL', 'x');
      expect(mockStatus).toHaveBeenCalledWith(200);
    });

    it('does not resolve an all-digit name to a migrated project', async () => {
      mockRequest = {
        body: {
          repoName: '1584361992611043',
          projectData: { notes: ['C'] },
          commitMessage: 'x'
        }
      };

      await runEdit();

      expect(mockUpdateProjectDataFile).toHaveBeenCalledWith('1584361992611043', { notes: ['C'] }, 'x');
    });

    it('refuses to write when ownership was not verified', async () => {
      mockRequest = {
        body: {
          repoName: 'my-project',
          projectData: { notes: ['C'] },
          commitMessage: 'x'
        }
      };

      await runEdit(undefined);

      expect(mockStatus).toHaveBeenCalledWith(403);
      expect(mockUpdateProjectDataFile).not.toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('should return 500 when updateProjectDataFile throws an error', async () => {
      mockRequest = {
        body: {
          repoName: 'my-project',
          projectData: { notes: ['C', 'D', 'E'] },
          commitMessage: 'Update notes'
        }
      };

      const error = new Error('GitHub API error');
      mockUpdateProjectDataFile.mockRejectedValue(error);

      await runEdit();

      expect(mockDb.prepare('SELECT updatedAt FROM projects WHERE repoName = ?').get('my-project'))
        .toEqual({ updatedAt: '2024-01-01' });
      expect(mockStatus).toHaveBeenCalledWith(500);
      expect(mockJson).toHaveBeenCalledWith({ error: 'Failed to update project' });
    });

    it('should handle different types of errors', async () => {
      mockRequest = {
        body: {
          repoName: 'my-project',
          projectData: { notes: ['C', 'D', 'E'] },
          commitMessage: 'Update notes'
        }
      };

      const networkError = new Error('Network timeout');
      mockUpdateProjectDataFile.mockRejectedValue(networkError);

      await runEdit();

      expect(mockStatus).toHaveBeenCalledWith(500);
      expect(mockJson).toHaveBeenCalledWith({ error: 'Failed to update project' });
    });
  });

  describe('edge cases', () => {
    it('should handle empty project data', async () => {
      mockRequest = {
        body: {
          repoName: 'empty-project',
          projectData: {},
          commitMessage: 'Clear project data'
        }
      };

      await runEdit();

      expect(mockUpdateProjectDataFile).toHaveBeenCalledWith(
        'empty-project',
        {},
        'Clear project data'
      );
      expect(mockStatus).toHaveBeenCalledWith(200);
    });

    it('should handle very long commit messages', async () => {
      const longCommitMessage = 'a'.repeat(1000);
      
      mockRequest = {
        body: {
          repoName: 'long-commit-project',
          projectData: { notes: ['C'] },
          commitMessage: longCommitMessage
        }
      };

      await runEdit();

      expect(mockUpdateProjectDataFile).toHaveBeenCalledWith(
        'long-commit-project',
        { notes: ['C'] },
        longCommitMessage
      );
      expect(mockStatus).toHaveBeenCalledWith(200);
    });

    it('should handle special characters in repo name', async () => {
      mockRequest = {
        body: {
          repoName: 'my-project@#$%^&*()',
          projectData: { notes: ['C', 'D'] },
          commitMessage: 'Update with special chars'
        }
      };

      await runEdit();

      expect(mockUpdateProjectDataFile).toHaveBeenCalledWith(
        'my-project@#$%^&*()',
        { notes: ['C', 'D'] },
        'Update with special chars'
      );
      expect(mockStatus).toHaveBeenCalledWith(200);
    });
  });

  describe('data types', () => {
    it('should handle string project data', async () => {
      mockRequest = {
        body: {
          repoName: 'string-project',
          projectData: 'simple string data',
          commitMessage: 'Update to string'
        }
      };

      await runEdit();

      expect(mockUpdateProjectDataFile).toHaveBeenCalledWith(
        'string-project',
        'simple string data',
        'Update to string'
      );
      expect(mockStatus).toHaveBeenCalledWith(200);
    });

    it('should handle numeric project data', async () => {
      mockRequest = {
        body: {
          repoName: 'numeric-project',
          projectData: 42,
          commitMessage: 'Update to number'
        }
      };

      await runEdit();

      expect(mockUpdateProjectDataFile).toHaveBeenCalledWith(
        'numeric-project',
        42,
        'Update to number'
      );
      expect(mockStatus).toHaveBeenCalledWith(200);
    });

    it('should handle array project data', async () => {
      mockRequest = {
        body: {
          repoName: 'array-project',
          projectData: ['item1', 'item2', 'item3'],
          commitMessage: 'Update to array'
        }
      };

      await runEdit();

      expect(mockUpdateProjectDataFile).toHaveBeenCalledWith(
        'array-project',
        ['item1', 'item2', 'item3'],
        'Update to array'
      );
      expect(mockStatus).toHaveBeenCalledWith(200);
    });
  });
});
