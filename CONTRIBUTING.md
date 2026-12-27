# How we work on SpicyMeal WMS

Two people work on this repository. These rules keep us from overwriting each other's work. AI coding assistants also follow [CLAUDE.md](CLAUDE.md).

## The golden rules

1. **Never work on `main` directly.** `main` is what the next deploy to Vercel is made from. It is protected, so pushes to it are refused.
2. **One task, one branch.** Start every task from the latest `main`:
   ```
   git checkout main
   git pull
   git checkout -b mohammed/short-task-name     # or yourname/short-task-name
   ```
3. **Open a pull request (PR) to get it into `main`.** The other person reviews it, the Tests check must be green, then it is merged.
4. **Keep branches short-lived.** Merge within a day or two. Long branches are where conflicts come from.
5. **Pull `main` into your branch often** (at least every morning) so you see the other person's changes early:
   ```
   git fetch origin
   git merge origin/main
   ```
6. **Say what you are working on** before you start (WhatsApp is fine), so you don't both change the same page or file.

## Merging a PR

- Use **Squash and merge**, so each task is one clean commit on `main`.
- Delete the branch after merging.
- A merge does **not** put anything live: automatic Vercel builds are switched off. Mohammed says when to deploy; check the live site after it.

## Database changes (Supabase)

Changes to tables affect the live data straight away. Mention them in the PR, and agree who runs them and when. Never run a delete or drop on the live database without telling the other person.

## Secrets

Never commit passwords, keys or `.env` files. They live in Vercel and Supabase settings only.
