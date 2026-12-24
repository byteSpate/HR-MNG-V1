---
name: release
description: Take the current branch to production. Check, open the PR, review, wait for CI, merge, deploy, confirm it is live.
disable-model-invocation: true
---

# Release the current branch

The owner typed `/release`. That is the yes for **one** merge and **one** deploy of this branch.
Do every step without asking again, except where "Stop and ask" says so.

Text after the command narrows it. `/release no deploy` ends after the merge.

## Stop and ask

Say what you found in easy English, then wait, when:

- A migration drops or renames something, changes existing rows, or adds a required column with no
  default. Merging is enough to send it to production on the next deploy.
- Payroll results change and there is no before-and-after check of the same payslips.
- The review finds a problem whose fix changes a business rule.
- The branch holds work the owner did not mention, or `main` has a commit that is not live and is
  not part of this branch. The deploy sends all of `main`.
- A step needs a password, a sign-in or a forced push.

## Steps

1. **Look.** `git status`, `git fetch origin`, `git log origin/main..HEAD`. Refuse on `main`. Commit
   leftover work that belongs to this branch. This repo is **public**: no client files, real names,
   salaries or secrets in the diff.
2. **Update.** Merge `origin/main` in if the branch is behind.
3. **Verify.** Use the `verify` skill for what changed, unless this session already did so on this code.
4. **PR.** Push and open it, ready for review. Say what changed for users and what was checked.
5. **Review.** Run `/code-review medium`. Fix the real problems and push.
6. **CI.** Wait with `gh pr checks <number> --watch`. If it fails, find the cause and fix it. Never merge
   with a failed or missing check, and never skip a test to get past one.
7. **Merge.** `gh pr merge <number> --merge`.
8. **Deploy** from a clean copy of `main`, because `deploy.sh` refuses anything else:

   ```bash
   git fetch origin
   git worktree add --detach .worktrees/release origin/main
   cd .worktrees/release/server && npm ci && npx prisma generate && cd ..
   DRY_RUN=1 bash server/scripts/deploy.sh
   bash server/scripts/deploy.sh
   ```

   Read the dry run before the real one. If the tests fail on macOS with another request's status
   code or `ECONNRESET`, run the script again once: it stops before it pushes anything. Any other
   failure is real.
9. **Confirm.** The script checks the API's `/health`. Vercel builds the client from the `reza` remote:
   wait until the newest entry in `gh api 'repos/rezaulrht/hr/deployments?per_page=1'` is this commit
   and its status is `success`. Then open https://hr-sigma-seven.vercel.app and confirm the sign-in page
   loads. Do not sign in to production.
10. **Clean up.** `git worktree remove .worktrees/release`.

## If the deploy fails

Do not try fixes on production. Say what is live now, what failed, and the way back
(`heroku rollback -a hr-payroll-server`), and wait. A rollback does not undo a migration.

## Report

The PR link, what is live, what was checked, and anything not checked.
