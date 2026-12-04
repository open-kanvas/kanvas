# Superseded native screen grants
Independent native pairing and durable screen-only authorization are unsupported.
Legacy grants fail closed; never upgraded to full account access. Android/TV use
normal full-account code sign-in and the core overview. See native-account-signin.md.
Removed authorize-screen/retarget endpoints cannot grant access. Ordinary web
screen pairing is separate and unchanged. Legacy native revocation is explicit,
per-ID, never an automatic migration.
