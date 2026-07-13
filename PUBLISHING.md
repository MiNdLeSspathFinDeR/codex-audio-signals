# Publishing to GitHub

The project is prepared for:

- source publication at `MiNdLeSspathFinDeR/codex-audio-signals`;
- CI on pushes and pull requests;
- automated VSIX builds and GitHub Releases from version tags.

## First publication

Create an empty public repository named `codex-audio-signals` under the
`MiNdLeSspathFinDeR` account. Do not add a README, license, or `.gitignore` in the
GitHub form because those files already exist locally.

The local repository already has that URL configured as `origin`. Verify it,
then push from this directory:

```powershell
git remote -v
git push -u origin main
```

If a different GitHub owner or repository name is used, update these files
before the first push:

- `package.json` (`repository`, `homepage`, and `bugs`);
- badge and Releases links in `README.md` and `README_RU.md`;
- the private-advisory URL in `SECURITY.md`.

## Prepare a release

1. Update `version` in `package.json` and `package-lock.json`:

   ```powershell
   npm version 0.1.1 --no-git-tag-version
   ```

2. Update `CHANGELOG.md`.
3. Verify the exact publishable tree:

   ```powershell
   npm ci
   npm run lint
   npm test
   npm run package
   npx @vscode/vsce ls --tree
   git status --short
   ```

4. Commit the release, then create a matching tag:

   ```powershell
   git add .
   git commit -m "release: v0.1.1"
   git tag v0.1.1
   git push origin main
   git push origin v0.1.1
   ```

The release workflow rejects a tag that does not exactly match
`v<package.json version>`. A valid tag builds on Windows and attaches
`codex-audio-signals-<version>.vsix` to the GitHub release.

## Marketplace note

This repository is configured for GitHub Releases and local VSIX installation.
`publisher: "local"` is intentionally retained. Publishing to the Visual Studio
Marketplace requires a registered publisher and an explicit identifier
migration; it is a separate release process.
