# Study Nook Group

An account-free study library for GitHub Pages. Everyone can view and study every deck. Anyone can edit an unlocked deck, including adding and removing cards. A creator can lock or unlock their deck from the browser that created it. A locked deck remains visible and can be copied into a new public deck with a new creator name. There is no deck-delete action.

The static website runs on GitHub Pages. A Cloudflare Worker handles shared writes and enforces locks. A separate private GitHub repository stores the group’s public deck data. No member needs an account, email, or access code to use the site.

## Before connecting

With the API URL left blank in `config.js`, the site runs in **local preview**. Changes stay in that browser and are not shared. The banner explains this in the app.

Creator permission is a random key stored in that browser’s local storage. The server stores only its hash. Clearing site data or switching browsers loses the ability to lock or unlock that deck. Anyone can enter any creator name, so names are not verified. Everyone can edit an unlocked deck. There is no moderation or deck deletion interface.

## Set up the shared site

1. Keep a **private** GitHub repository for storage, initialized with a README. You can reuse `study-nook-storage` from the earlier setup. This version writes a separate file named `study-group-decks.json`. It does not use the earlier account data.
2. Create a fine-grained GitHub token scoped only to that storage repository, with **Contents: Read and write**. You can reuse a valid token with those permissions. Keep it private.
3. In `worker/wrangler.toml`, replace `GITHUB_OWNER` with your GitHub username, `GITHUB_REPO` with the storage repository name, and `ALLOWED_ORIGIN` with your Pages origin. For example, for `https://example.github.io/studynookfamily2/`, use `https://example.github.io` with no path or trailing slash.
4. Install Node.js 22 or newer. Open a terminal in the `worker` folder. Run these commands one at a time:

   ```text
   npx wrangler@4 login
   npx wrangler@4 deploy
   npx wrangler@4 secret put GITHUB_TOKEN
   ```

   Paste the GitHub token only when Wrangler asks for the secret. The first deploy creates the Worker; the secret command adds the token. Copy the Worker’s HTTPS URL from the deployment output.
5. Put the Worker URL in `config.js` as the value of `window.STUDY_API_URL`. Use the URL without a trailing slash. This URL is public and is safe to put in the app repository. Never put the GitHub token in `config.js`.
6. Upload the contents of this project to your app repository. Keep `worker` as a folder. The app files `index.html`, `styles.css`, `app.js`, and `config.js` belong at the repository root.
7. On GitHub, open the app repository’s **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save. GitHub Pages availability for private repositories depends on your plan. A public app repository also works if it contains no secrets. Keep the storage repository private.
8. Open the Pages link when deployment finishes. The local-preview banner should be gone. Create a deck, open it in another browser, and check that a lock prevents edits there while copying still works.

## Notes

Shared saves create GitHub commits and use the GitHub API quota. The Worker caps the storage file at 850 KB and rate-limits writes. This design is for a small study group. Git history may retain earlier versions of cards, including removed cards. If multiple people edit the same deck at once, the later save asks them to load the latest version before retrying.

The Worker uses a rate-limit binding. Wrangler 4.36 or newer is required. Keep the token in Worker secrets and renew it when it expires. If you change the Pages domain, update `ALLOWED_ORIGIN` and redeploy the Worker.

Cloudflare setup reference: https://developers.cloudflare.com/workers/get-started/guide/

GitHub Pages reference: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
