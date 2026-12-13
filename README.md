# Auto-Keep for Copilot

Auto-Keep for Copilot is a VS Code extension that automatically keeps chat-agent edits in the editor after a configurable quiet period. It is opt-in: the default policy is `off`.

## Approval policy

Set **Auto-Keep: Auto Approve Sensitivity** in Settings, or click the Auto-Keep status-bar item:

| Policy | Automatically keeps |
| --- | --- |
| `off` | Nothing (default) |
| `low` | Documentation files (`.md`, `.mdx`, `.txt`, `.rst`, `.adoc`) |
| `medium` | Low-sensitivity files plus ordinary source and test files |
| `high` | Medium-sensitivity files plus files Auto-Keep classifies as sensitive configuration or automation |
| `all` | Every detected file edit |

Auto-Keep treats environment/secrets and key files, dependency manifests and lockfiles, VS Code configuration, CI workflows, infrastructure, security/auth paths, and shell scripts as high sensitivity. Other files are medium sensitivity unless they are documentation.

**Important:** VS Code does not expose a stable extension API for approving every agent permission. Auto-Keep uses VS Code's built-in per-file chat “Keep” command; it does not approve terminal commands, tool permissions, or other non-editor actions. Automatic keeping applies to file changes observed through VS Code's document-change event, which does not identify their source. Keep the policy at `off` or `low` if you do not want ordinary edits in an active chat workspace to be auto-kept.

`autoKeep.autoApproveDelay` controls how long a file must remain unchanged before Auto-Keep asks VS Code to keep it (default: 1200 ms).

## Commands

- **Auto-Keep: Set Sensitivity** changes the policy.
- **Auto-Keep: Keep All Edits in Current Chat** invokes VS Code's built-in “Keep All Edits” action for the current chat.

## Development

Open this folder in VS Code and press **F5** to launch an Extension Development Host. The extension has no build step.

## Publishing a GitHub release

The GitHub Actions workflow packages Auto-Keep for Copilot as a `.vsix` and attaches it to a GitHub Release whenever you push a version tag. It checks that the tag matches `version` in `package.json`; Node.js and the VS Code packager run on GitHub-hosted runners, so they are not needed locally.

1. Create a GitHub repository for Auto-Keep.
2. In PowerShell, from this folder, initialize Git and push the source (replace the URL with your repository):

   ```powershell
   git init
   git add .
   git commit -m "Initial Auto-Keep extension"
   git branch -M main
   git remote add origin https://github.com/YOUR-USER/Auto-Keep.git
   git push -u origin main
   ```

3. Tag the current `package.json` version and push the tag:

   ```powershell
   git tag v0.1.0
   git push origin v0.1.0
   ```

4. Once the **Package and release Auto-Keep** workflow succeeds, download `Auto-Keep-v0.1.0.vsix` from the repository's GitHub Releases page. Install it in VS Code with **Extensions: Install from VSIX...**.

## Publishing to the VS Code Marketplace

The VS Code Marketplace is the catalog searched from VS Code's Extensions view. This is separate from GitHub Marketplace, which lists GitHub Apps and Actions.

1. Sign in at [Visual Studio Marketplace publisher management](https://marketplace.visualstudio.com/manage) with a Microsoft account and create a publisher. Choose its ID carefully; it becomes part of the extension's permanent Marketplace identity.
2. Replace `"publisher": "vitalsoft"` in `package.json` with the exact publisher ID you created. Commit and push this change to GitHub.
3. In publisher management, open the publisher's **Trusted Publishing** settings and create a policy for the GitHub Actions workflow:
   - Repository owner: your GitHub user or organization
   - Repository: the Auto-Keep repository name
   - Workflow: `release.yml`
   - Environment: leave empty (the workflow does not use a GitHub environment)
4. In the GitHub repository, open **Settings → Secrets and variables → Actions → Variables** and add the repository variable `PUBLISH_TO_MARKETPLACE` with value `true`.
5. Increment `version` in `package.json` before the next release, commit and push it, then push a matching tag (for example, version `0.1.1` uses tag `v0.1.1`). The workflow publishes to the Marketplace and attaches the `.vsix` to a GitHub Release.

The workflow uses Marketplace Trusted Publishing (OIDC), so you do not need to create or store a long-lived Azure DevOps Personal Access Token. The Marketplace step is skipped until `PUBLISH_TO_MARKETPLACE` is set to `true`; GitHub Releases continue to work independently.
