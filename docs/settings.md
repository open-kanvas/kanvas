# Live settings

The settings display saves each owner/editor selection immediately; no Apply button is needed. Contributing guests can request a change but cannot write settings. Agent updates also refresh an open settings display. Revisions still reject conflicting writes.

Choose **This session** or **All new sessions** before editing. The latter saves account defaults, not every existing session. Existing standalone sessions retain their settings. Group-inherited sessions retain their documented inheritance rules and explicit overrides. Open settings refresh account defaults; when viewing session scope they show an account-update notice without silently switching scope or pretending the session changed. Select All new sessions to inspect the saved defaults.

Ocean, dark theme, Ocean-blue accent, 22px reading text, 220 words/minute, and 100% zoom are the system defaults. Regional source/device defaults are labelled. The 22px option remains available after selecting another size.

Zoom presets and Exact zoom factor are two inputs for the same readingZoom value, not separate settings. 1 means 100%; the permitted factor is 0.75–1.75.

There is no application-wide comfortable/compact density setting. Stored legacy density fields are ignored at the storage boundary; old density-only settings views become the full settings view. Template-specific layout options are independent of global appearance.

## Display defaults and per-view overrides

Titles default **on**, captions and utility controls **off**. The three boolean settings showTitle, showCaption, and showControls use the existing settings path at account, session, team and organization scope. Account choices seed new standalone sessions; existing standalone sessions retain their saved choices. Linked sessions use installation/session baseline → organization → team → explicit personal preferences → explicit session overrides. Omitted group keys inherit; false is a real override, never an absence.

Agents must leave the three **view-level** fields unset unless the person asks to show or hide that feature. A stored view's explicit true or false wins over inherited settings. An existing view without a flag now inherits; no history or source data is rewritten. Titles only render when nonempty. Caption/control flags do not hide intrinsic content, required attribution, response permissions or navigation.

### Renderer integration

Use liveSurfaceOptions(view, containerView, config) for effective flags. Pass the effective SessionConfig through nested renderers, retained previews and display miniatures. A slide's explicit flag wins over its deck's explicit flag, then session config, then built-ins; heading text always comes from the slide, never the deck. Do not materialize default flags into published views: that would freeze inheritance. Test explicit false as well as true, omitted flags and old stored config lacking these keys.

## One color picker

Source inspection confirms styles are named accent presets only: they do not set fonts, backgrounds or chart palettes. The clock's style dependency only invalidates its text measurement; it does not select a typeface. Style and custom accent therefore share one **Color** picker: sixteen flat preset tiles and Custom, with a taller native color input. Both existing settings dimensions style and accent open that same picker, preserving old settings views and API clients. Stored style remains the preset identity; a differing accent selects Custom, not a misleading preset. Selecting a preset replaces the accent. Theme stays separate and its Follow device tile follows the device color scheme.

Custom background/text/chart palettes and a default font are future work. The Google TV forced-dark device quirk is outside this change.
