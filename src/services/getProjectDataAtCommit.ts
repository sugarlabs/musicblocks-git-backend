import { config } from "../config/gitConfig";
import { getAuthenticatedOctokit } from "../utils/octokit";

/**
 * Reads projectData.json as it was at a commit.
 * Throws on error so the controller can return a proper HTTP error response.
 */
export const getProjectDataAtCommit = async (
  repoName: string,
  commitSha: string
) => {
  const octokit = await getAuthenticatedOctokit();
  const response = await octokit.request(
    "GET /repos/{owner}/{repo}/contents/{path}",
    {
      owner: config.org,
      repo: repoName,
      path: "projectData.json",
      ref: commitSha,
      headers: {
        "X-GitHub-Api-Version": "2022-11-28",
      },
    }
  );

  const content = Buffer.from(response.data.content, "base64").toString();
  return JSON.parse(content);
};
