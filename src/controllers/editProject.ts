import { Request, Response } from "express";
import { updateProjectDataFile } from "../services/updateRepo";
import db from "../utils/db";

/**
 * PUT /edit
 *
 * Updates the projectData.json file inside a project's GitHub repository.
 * Requires verifyOwner middleware to have already confirmed the caller's key.
 * Writes only to `res.locals.repoName`, the repo verifyOwner checked the key
 * against. The handler never resolves a name of its own (e.g. a planetId),
 * so the repo written to is always the repo whose key was verified.
 * Also updates `updatedAt` in SQLite so the browse/sort index stays in sync.
 *
 * Body:
 *   repoName     {string} - exact repository name in the org (no planetId)
 *   projectData  {object} - new project data to write
 *   commitMessage {string} - git commit message (required)
 *
 * Responses:
 *   200  { message }  - project updated successfully
 *   400  { message }  - missing commitMessage
 *   500  { error }    - GitHub API or other server error
 */
export const handleEditProject = async (req: Request, res: Response) => {
    const { projectData, commitMessage } = req.body;
    const repoName = res.locals.repoName;

    if (!commitMessage) {
        res.status(400).json({ message: "commitMessage is required" });
        return;
    }

    // Fail closed: without a verified name (e.g. the route lost verifyOwner)
    // there is no repo this request is allowed to write to.
    if (!repoName || typeof repoName !== 'string') {
        res.status(403).json({ message: "Project ownership not verified" });
        return;
    }

    try {
        await updateProjectDataFile(repoName, projectData, commitMessage);

        // ── Keep SQLite in sync: bump updatedAt ───────────────────────────────
        try {
            db.prepare(`UPDATE projects SET updatedAt = ? WHERE repoName = ?`)
                .run(new Date().toISOString(), repoName);
        } catch (dbErr) {
            console.error('[handleEditProject] SQLite updatedAt sync failed:', dbErr);
        }

        res.status(200).json({ message: "Project updated successfully" });
    } catch (error) {
        console.error("[handleEditProject] Error updating project:", error);
        res.status(500).json({ error: "Failed to update project" });
    }
};
