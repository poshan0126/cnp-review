# Simplification checklist

Less code, fewer concepts, same behavior: same results, errors, ordering and edge cases.

## Look for

- **Dead code**: unused functions, exports, parameters, flags, unreachable branches, commented-out code.
- **Duplication**: the same logic in three or more places. A rule written twice matters more than similar syntax.
- **Needless layers**: wrappers that only forward, an interface with one implementation, a factory for one product, config for a value that never changes.
- **Early generality**: parameters nobody passes, options for callers that do not exist.
- **Reinvented helpers**: a hand-written version of something in the standard library, the framework or this codebase.
- **Control flow**: nesting an early return would flatten; a boolean flag that selects between two behaviors; a long conditional a lookup table replaces.
- **State**: variables that can be constants; stored state that can be derived; caches with no measured need.
- **Error handling**: a try block wider than the failing operation; a rethrow that adds nothing.
- **Names**: a name that removes the need for a comment.

## Rules

- Measure each suggestion: lines, concepts (types, functions, flags) or depth removed. Skip one that only moves complexity.
- Keep validation at a trust boundary, error handling callers rely on, and tests. They look removable and they hold behavior.
- Keep public APIs stable unless the user asks otherwise.
- Match the codebase's style.
- Change mode: only changed code and what it touches. Full mode: rank by payoff and propose.
- Apply edits only on request, one at a time.

## Output

Per suggestion: location, the change, short before and after, what it removes, why behavior is unchanged. Domain `simplify`, severity `low` or `info`. Complexity that hides a defect is a bug finding.
