# Own-press test independent of the design-system version (#500)

The plain-area test now fires a pointermove past the swipe threshold after the press, so it passes when the row captures on press (1.9.0) and after the first move (1.9.1). The ownPress workaround is unchanged.

Test: not run locally (no node_modules, memory is tight); CI runs it on 1.9.0 here and on 1.9.1 in project-standards#1699.
