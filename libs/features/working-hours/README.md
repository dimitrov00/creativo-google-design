# Working hours

The schedule and team screens supply their own roster and save operation through
`@creativo/features/working-hours/desk`. Keep `/sheet` deferred in the host
templates. `/words` contains the shared weekday keys, refusal text and pipe.
The three editor stylesheets are shared with the visit and block editors.
Verify with `pnpm nx test working-hours`.
