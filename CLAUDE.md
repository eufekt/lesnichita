# lesnichita.info

Static site, no build step. See `README.md` for the structure and the project catalog format.

- Preview: `python3 -m http.server 8788 -d public`, or `npx wrangler@4.108.0 dev`.
- Check the deploy config without deploying: `npx wrangler@4.108.0 deploy --dry-run`.
- Deploy: merging or pushing to `main` publishes to production through `.github/workflows/deploy.yml`. Do not run `wrangler deploy` by hand; no Cloudflare login is needed.
- Make changes on a branch and open a pull request. Merging is the publish step, so it needs the owner's go-ahead.
- Roll back by reverting the commit on `main`.
- When a project in `public/projects.json` changes, also update the `<noscript>` list in `public/index.html`.
