# Development notes

## Merge conflict: payments and notices

`feature/payments` and `feature/notices` were both branched from `main` after billing was merged.
Each added its router to `backend/src/app.js` and its service to `backend/src/server.js`, on the same
lines after billing. `feature/payments` merged cleanly. Merging `feature/notices` then failed with
conflicts in both files:

```text
<<<<<<< HEAD
  app.use('/api/payments', paymentsRouter(services.payments, auth));
=======
  app.use('/api/notices', noticesRouter(services.notices, auth));
  app.use('/api/activity', activityRouter(services.activity, auth));
>>>>>>> feature/notices
```

**Resolution:** neither side replaces the other; both blocks are needed. Both were kept, payments first and
then notices and activity, the markers were removed, the full test suite was run, and a check confirmed that `server.js` still
parses (`node --check`). The merge commit message records the conflict.

**Follow-up:** the activity subscriber on `feature/notices` was written before payments existed, so it
did not log payments. That was added in `feature/activity-payments`.

## Bug 1: meal rate was Infinity with no meals

- **Symptom:** at the start of a month the manager logged an expense before anyone had eaten. The
  All bills screen showed the meal rate as `null` (Infinity in JSON). With no expenses either it was NaN.
- **Cause:** `totalExpense / totalMeals` with `totalMeals = 0`.
- **Fix:** a regression test was added first (`gives a zero meal rate when no meals were taken`) and
  failed with `expected Infinity to be +0`. Then the rate was set to 0 when there are no meals.
- **Branch:** `fix/billing-zero-meals`

## Bug 2: meal change accepted exactly at the cutoff

- **Symptom:** a meal change made at exactly 22:00:00 was accepted, after the kitchen's count is final.
- **Cause:** `clock() > cutoff` instead of `>=`. The first tests only checked times clearly before or after.
- **Fix:** boundary value tests at 21:59:59 (allowed) and 22:00:00 (refused) were added first, and the
  22:00:00 case failed. Changing the comparison to `>=` made it pass.
- **Branch:** `fix/meal-cutoff-boundary`
- **Lesson:** test both sides of every boundary, not just values far away from it.
