# Report text preservation and redaction

Feedback/error submit, author patch and review notes share server-side sensitive-span redaction before persistence. Reads return the stored record without URL parsing or repair. Error steps, expected/actual and self-reported client details use the same sanitizer. Content-free diagnostics remain separate; raw error arguments are not attached.

Benign URLs and Markdown (including case, percent escapes, query order, anchors, Unicode, brackets, backticks and punctuation) are not canonicalized. Existing input-schema outer-whitespace trimming and limits are unchanged. Report content remains untrusted plain text, not markup to execute or authority to act.

Recognized credential formats, URL userinfo, secret-labelled query/fragment parameters (including percent-encoded names), opaque token-like query/fragment values, session-agent keys and monitor ingest capabilities are replaced with [redacted]. This is best-effort detection, not a guarantee that arbitrary private text is safe to submit. Unknown secret formats cannot be inferred reliably; never submit credentials or private raw logs.

## Additive response contract

The existing sticky redacted boolean is retained. New writes also persist an optional redaction object:
- policy: sensitive-spans-v1
- revision: report revision at this write
- changed: whether this write removed sensitive spans
- fields: affected input field paths, never removed values
- warning: explicit warning text when changed is true

The receipt is for the latest write only, so a harmless note can produce changed:false while redacted remains true from earlier history. Submit retries retain the persisted receipt; subsequent read/restart returns it unchanged. Older records without receipts remain valid and their old redacted flag may reflect URL normalization rather than credential removal. Neither reads nor deployment rewrite old records or reconstruct lost text. No database migration is required.

HTTP and MCP return the same report record; browser submission and report review visibly show genuine-redaction warnings. Agents must communicate the warning and inspect returned text rather than claiming verbatim storage when changed:true. Reconnect connectors to refresh changed operation/help descriptions.

Sensitive query/hash values consume balanced or nested URL parentheses and brackets together with their secret; only unbalanced trailing formatting closers and sentence punctuation are preserved. Ambiguous unmatched punctuation followed by arbitrary text is conservatively redacted, not treated as a secret terminator. Userinfo is removed through its final @, including valid URL punctuation. This does not decode nested redirect payloads, identify unknown signed paths, or fully parse cookie headers; those remain unsupported secret formats and must not be submitted.
