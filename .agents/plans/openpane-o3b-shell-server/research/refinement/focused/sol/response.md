One blocking finding remains. Boundaries **1, 2, 4, 5, 6 and 7 are executable as planned**; boundary **3** needs this correction.

**Blocking — interrupted restore can activate the wrong database.**

- **Evidence:** 03:42 binds restore replay to a stable ID/snapshot digest. But 03:44 says a crash before replacement resumes “whichever validated DB is installed.” That permits resetting and activating the original DB without installing the requested snapshot.
- **Requirement:** changed boundary 3’s stable offline restore identity; 03:38’s “resume exactly that operation”; source-plan `09-execution-handoff.md:70` H5 restored-database conformance.
- **Correction:** durably stage the validated target before advancing authority. Bind the recovery marker to its digest/reference and installation phase. Reconciliation must install that target or recognize its already committed reset. If neither is available, remain closed.
- **Acceptance:** extend 03:50 with distinguishable original/target surfaces, crash after authority advance before replacement, and retry. Assert target contents, one epoch advance and one reset. Repeat for `--builtin`.

All implementation gates remain unrun, including full browser PNG validation, S1 closure/served-byte identity, H5 restore and native/Mac qualification. No files changed.
