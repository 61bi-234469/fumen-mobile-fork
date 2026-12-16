# Fumen data contracts

Apply these rules together with [AGENTS.md](../../AGENTS.md). Paths start at the project root.

## Data And State Invariants

- A page's `field.ref` and `comment.ref` must point to an earlier page index. Reorder, insert, extraction, and tree operations must resolve or rebuild refs with the existing helpers; never move raw pages and leave stale indices.
- The first page's fumen-wide `colorize` value must survive reorder, extraction, and replacement when a different page becomes first. Rotation system (`classic`, `srs`, `srsPlus`) is a separate user setting, not a page `srs` flag.
- The tree root is always virtual (`pageIndex === -1`). After every tree mutation, `normalizeTreeAndPages` must preserve `tree DFS pre-order === pages order` and keep the active page/node coherent.
- Tree metadata is embedded in the first page comment as `#TREE=<base64>`. URL/fumen export, import, local-storage save, and undo/redo depend on the existing `embedTreeInPages` / `extractTreeFromPages` format. Do not change the format casually.
- INPUT contexts are saved per page as `isnap=<version>.<base64url>` comment tokens (`src/lib/input_snapshot.ts`). `toPagesForStorage` in `src/actions/memento.ts` embeds them before `#TREE=`, and the tree takes priority when the first page comment would exceed the limit. Keep that order and the extraction path when touching storage or comments.
- List reorder is disabled while tree mode is enabled. Tree-enabled reorder and structural changes must go through tree operations.
- Piece/HOLD/NEXT queue state is represented through standard fumen quiz comments (`#Q=...`) and is consumed by editor and Cold Clear flows. Trace all consumers before changing its syntax or synchronization.
- `localStorageWrapper.saveViewSettings` and `saveUserSettings` in `src/memento.ts` replace the whole stored object. Never call them with a partial object; use or extend `persistViewSettings` in `src/actions/view_settings.ts` for view settings. Access `localStorage` through `localStorageWrapper`, whose helpers tolerate blocked storage, quota errors, and corrupted JSON. Known exceptions are `src/lib/parts.ts` (its own guarded key) and the guarded early read in `src/states.ts`.
- The fumen encoder truncates each comment to 4095 characters after `escape()`, which can cut `#TREE=` data. Autosave and URL export warn through `warnIfTreeCommentOverLimit` (`src/lib/tree_overflow_toast.ts`); keep that check on any new path that encodes tree data.
- `normalizeTreeAndPages` lives in `src/actions/tree_operations.ts`. List and tree reorder both rebuild refs with `rebuildPageRefsForOrder` from the same module.
- Treat URL/hash parsing, local-storage restoration, history snapshots, and screen/view transitions as cross-cutting behavior. Trace `src/actions.ts`, `src/memento.ts`, and the related action modules before changing them.
- Autosave runs through `saveToMemento` in `src/actions/memento.ts` (called by `registerHistoryTask`) and `src/lib/autosave_scheduler.ts`, which debounces saves for long fumens. Schedule it from the state after an operation, not before, and flush it where the stored data must be current. Startup restore chooses between the URL `d=` data and the saved edit with `src/lib/autosave_session.ts`, which also keeps a guarded per-tab `sessionStorage` key.
