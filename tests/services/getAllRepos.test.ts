import Database from "better-sqlite3";

let mockDb: Database.Database;
jest.mock("../../src/utils/db", () => ({
  __esModule: true,
  get default() { return mockDb; },
}));

import { getAllRepositories } from "../../src/services/getAllRepos";

const pagination = { page: 1, limit: 24, offset: 0 };
const repoNames = (result: Awaited<ReturnType<typeof getAllRepositories>>) =>
  (result.data as { repoName: string }[]).map(project => project.repoName);

describe("getAllRepositories", () => {
  beforeEach(() => {
    mockDb = new Database(":memory:");
    mockDb.exec(`CREATE TABLE projects (
      repoName TEXT PRIMARY KEY, projectName TEXT, planetId TEXT,
      description TEXT, theme TEXT, creatorName TEXT,
      createdAt TEXT, updatedAt TEXT, likes INTEGER, downloads INTEGER,
      hasThumbnail INTEGER, isMigrated INTEGER, visible INTEGER, isMusicBlocks INTEGER
    )`);
    const insert = mockDb.prepare(`INSERT INTO projects
      (repoName, projectName, createdAt, updatedAt, likes, downloads, theme, visible)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    insert.run('older-edited', 'Bravo', '2024-01-01', '2024-04-01', 10, 30, 'music', 1);
    insert.run('newer-created', 'Alpha', '2024-03-01', '2024-03-01', 30, 10, 'music', 1);
    insert.run('middle', 'Charlie', '2024-02-01', '2024-02-01', 20, 20, 'art', 1);
    insert.run('hidden', 'Hidden', '2024-05-01', '2024-05-01', 100, 100, 'music', 0);
  });
  afterEach(() => mockDb.close());

  it("should default to most recently updated, not most recently created", async () => {
    const result = await getAllRepositories(pagination);
    expect(repoNames(result)).toEqual(['older-edited', 'newer-created', 'middle']);
    expect(result.meta).toEqual({ page: 1, limit: 24, total: 3, totalPages: 1 });
  });

  it.each(['updatedAt', 'invalid-sort'])(
    "should use updatedAt descending for %s", async sort => {
      const result = await getAllRepositories(pagination, sort);
      expect(repoNames(result)).toEqual(['older-edited', 'newer-created', 'middle']);
    }
  );

  it.each([
    ['createdAt', ['newer-created', 'middle', 'older-edited']],
    ['likes', ['newer-created', 'middle', 'older-edited']],
    ['downloads', ['older-edited', 'middle', 'newer-created']],
    ['projectName', ['newer-created', 'older-edited', 'middle']],
  ])("should preserve explicit %s sorting", async (sort, expected) => {
    const result = await getAllRepositories(pagination, sort as string);
    expect(repoNames(result)).toEqual(expected);
  });

  it("should break equal updatedAt timestamps by repoName across pages", async () => {
    mockDb.exec("UPDATE projects SET updatedAt = '2024-04-01' WHERE visible = 1");

    const first = await getAllRepositories({ page: 1, limit: 2, offset: 0 });
    const second = await getAllRepositories({ page: 2, limit: 2, offset: 2 });

    expect(repoNames(first)).toEqual(['middle', 'newer-created']);
    expect(repoNames(second)).toEqual(['older-edited']);
  });

  it("should sort before paginating and retain topic and visibility filters", async () => {
    const first = await getAllRepositories({ page: 1, limit: 1, offset: 0 }, 'updatedAt', 'music');
    const second = await getAllRepositories({ page: 2, limit: 1, offset: 1 }, 'updatedAt', 'music');

    expect(repoNames(first)).toEqual(['older-edited']);
    expect(repoNames(second)).toEqual(['newer-created']);
    expect(first.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });
    expect(second.meta).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 });
  });
});
