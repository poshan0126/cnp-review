# Variant search

Find other places with the same root cause as a confirmed finding.

1. **State the root cause.** Why the code is wrong, in one sentence. Not what it does.
2. **Match the known instance.** Write a search (`rg`, `git grep`, or Semgrep or CodeQL if installed) that hits the original. No hit means you misread the bug.
3. **Generalize one element at a time**: the name, then the call shape, then the data flow. Read every match after each step. Stop when more than half the matches are noise.
4. **Check siblings by hand**: the batch, async, legacy, admin and retry versions of the same operation, and other implementations of the same interface.
5. **Triage each candidate separately.** A variant shares the root cause. Its reachability and impact need their own proof.

Limits: run for confirmed findings of medium severity or higher, most severe first, at most 10 per scan.

Report each confirmed variant as a finding with the same fingerprint category and `variant_of: <fingerprint>`. Also report the searches that found nothing, and one rule that would stop the class from returning (lint rule, Semgrep pattern or test).
