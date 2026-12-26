# Appearance

`ThemeService`, the one runtime writer of the light/dark appearance (OR-47):
the `data-theme` attribute, the `ui-theme` storage key and
`<meta name="theme-color">`, every value read from the pre-paint contract of
`@creativo/ui/foundations/tokens`. It saves only an explicit choice and follows the
system appearance until one is made. The web app starts it at boot. Import it from `@creativo/ui/foundations` and keep the initial bundle within its budget.
