# Split pane fitting

Leaves retain their own CSS viewport. Fitting changes only the leaf render surface, not global TV font size or stored data. It measures actual layout, retries reflow at most three times, and stops at 65% natural scale. Remaining template scroll regions stay scrollable. Images/fonts, content mutations and pane resize trigger refitting. Readiness requires the existing media gate plus a post-fit paint.

Publish delivery paneFit reports CSS geometry per receiving browser on the current split revision. Fresh viewport observations win; otherwise native/browser device type selects a labelled estimate: TV 960×540, phone 390×844, unknown 1024×768. No browser means explicitly unknown. Template authoring minima are advisory, not layout guarantees. Gaps/borders and nested grids are included. Small panes suggest separate views or slides.

Fresh navigation.read contentOverflowsViewport includes leaf internal overflow after paint, not just outer iframe geometry. Revision/version guards remain. No measurement means unknown. Fit resets navigation; it does not promise dense content fits readably. Remote iframe content is not inspected or verified. Physical couch readability and WebView differences need device acceptance; 65% is a relative floor, not a physical font-size guarantee.

Authoring minima: simple number/clock/countdown/image/QR 240×160; table/code/calendar/planner/schedule/checklist 640×360; other templates 480×270. Optional outer title/branding reduces usable content further. Unknown or stale telemetry must never be represented as actual dimensions.
