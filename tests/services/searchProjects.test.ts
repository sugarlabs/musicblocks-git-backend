import Database from "better-sqlite3";

let mockDb: Database.Database;
jest.mock("../../src/utils/db", () => ({
  __esModule: true,
  get default() { return mockDb; },
}));

import { searchProjects } from "../../src/services/searchProjects";

const pagination = { page: 1, limit: 24, offset: 0 };

const search = async (query: string) => {
  const { data, meta } = await searchProjects(query, pagination);
  const names = (data as { projectName: string }[]).map(project => project.projectName);
  expect(meta.total).toBe(names.length);
  return names;
};

describe("searchProjects", () => {
  beforeEach(() => {
    mockDb = new Database(":memory:");
    mockDb.exec(`CREATE TABLE projects (
      repoName TEXT PRIMARY KEY, projectName TEXT, planetId TEXT,
      description TEXT, theme TEXT, creatorName TEXT,
      createdAt TEXT, updatedAt TEXT, likes INTEGER, downloads INTEGER,
      hasThumbnail INTEGER, isMigrated INTEGER, visible INTEGER, isMusicBlocks INTEGER
    );
    CREATE VIRTUAL TABLE projects_fts USING fts5(projectName)`);
  });

  afterEach(() => mockDb.close());

  const addProject = (projectName: string, visible = 1) => {
    const { lastInsertRowid } = mockDb
      .prepare("INSERT INTO projects (repoName, projectName, visible) VALUES (?, ?, ?)")
      .run(projectName, projectName, visible);
    mockDb
      .prepare("INSERT INTO projects_fts (rowid, projectName) VALUES (?, ?)")
      .run(lastInsertRowid, projectName);
  };

  it.each([
    "Don't let mouse catch you",
    "rangoli 2.0",
    "Turtle Guide Card (Debugging/Show/Hide Blocks)",
    "Project #3",
    "l’amour",
    "ফুলের গান",
    "हिन्दी गीत",
  ])("finds %s by its own name", async (projectName) => {
    addProject(projectName);
    addProject("Something else");

    expect(await search(projectName)).toEqual([projectName]);
  });

  it("matches the start of a word", async () => {
    addProject("Mary's lamb");
    expect(await search("mar lam")).toEqual(["Mary's lamb"]);
  });

  it.each(['"', '"mary"', 'mary" OR "x', "mary*", "mary\0", "NEAR(mary lamb)", "projectName:mary", "-mary"])(
    "treats %j as text and not as search syntax",
    async (query) => {
      addProject("Mary");
      addProject("Hidden Mary", 0);
      addProject("Something else");

      await expect(search(query)).resolves.not.toContain("Something else");
      expect(await search('"mary"')).toEqual(["Mary"]);
      expect(console.warn).not.toHaveBeenCalled();
    }
  );

  it("returns nothing for a query without letters or numbers", async () => {
    addProject("Mary");
    expect(await search("' . #")).toEqual([]);
  });

  it("ignores separate punctuation", async () => {
    addProject("Tom & Jerry");
    expect(await search("Tom & Jerry")).toEqual(["Tom & Jerry"]);
  });
});
