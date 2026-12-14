# Select affected work deliberately

Choose an existing comparison base appropriate to the task. Do not assume the
local `main` branch is current or that a shallow CI checkout contains its history.

```bash
pnpm nx show projects --affected --base=<base-ref> --head=HEAD
pnpm nx affected -t typecheck lint test --base=<base-ref> --head=HEAD
```

Check `pnpm nx affected --help` when including uncommitted/untracked files or
using other selection flags. State which changes the comparison covers; do not
claim an explicit committed range validated additional working-tree changes.

If the base is unavailable, inspect the task's changed files and resolved project
dependencies, then run explicit relevant projects. Do not fetch, reset, or alter
the checkout merely to manufacture an affected result without task context.

Repository-wide structural gates such as `verify-tools:layering` still run when
their contract requires them. Shared configuration changes may affect many
projects; do not narrow them based solely on the nearest file directory.
