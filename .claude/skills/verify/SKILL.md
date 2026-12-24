---
name: verify
description: Run the HR app on a throwaway local database and check a change in a real browser. Use after any change a user can see or an API rule changes, before saying it works, and when asked to "check in browser", "test it" or "run it locally".
---

# Verify a change

**Never start the app with plain `npm run dev` to check something.** `server/.env` can point at a
shared online database. `start.sh` here always uses a database on this computer only.

## Start

Needs Docker running and `npm ci` done in `server/` and `client/`.

1. `bash .claude/skills/verify/start.sh db`. This deletes the last verify database and makes a new one.
2. Start `start.sh server` and `start.sh client` as background tasks, or as entries in
   `.claude/launch.json` (ports 4100 and 3100) when the browser tool starts servers from there.
3. `bash .claude/skills/verify/start.sh staff` once the server answers on `/health`.

Open http://localhost:3100/login. Every password is `Demo@12345`. The first sign-in shows a "choose your
colours" box: close it.

| Role | Sign-in tab | Sign in with |
|---|---|---|
| Super Admin | Administrator | admin@demo.com |
| HR Admin | Administrator | hr@demo.com |
| Finance | Administrator | finance@demo.com |
| Manager | Staff | BS-MNG-00001 |
| Employee | Staff | BS-EMP-00001 |

The database starts almost empty: no payroll, sales or assets. Make what the check needs through
the app. Invent the people and companies. Never copy real ones.

## Check

- Do the task as the person who will use it, from the first click to the saved result. Reload and
  confirm it is still there.
- Sign in as a role that must **not** be able to do it, and confirm the server refuses. A hidden
  button is not enough.
- Try one bad input. The message must say what went wrong and what to do next, in easy English.
- Look at the empty, loading and error screens if the change touches them.
- Look at 390 px wide as well as desktop.
- Read the browser console and the server output for errors.
- Payroll or money: also compare the figures before and after with the same data.

Fix what you find and check again. Then run the tests for the files you changed.

## Finish

Stop the server and client you started, then `start.sh stop`. Report what you checked, as which
role, and what you did not check. A page you did not open was not checked.
