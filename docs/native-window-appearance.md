# Native window appearance

Android owns phone safe areas: system bars and cutouts become root padding without hardcoded heights. TV remains fullscreen with no new padding. Root background paints modern edge-to-edge strips. Web sends window-appearance through the existing correlated KanvasNative bridge with an opaque #rrggbb background; native computes icon contrast.

Only the configured HTTPS origin main frame can invoke it; current top-level URL must remain trusted. No addJavascriptInterface, iframe relay, credentials or navigation authority added. Host observes visible effective render surface, viewer shell or document background on theme/navigation changes including black/white blanks, never iframe contents. Old wrappers fail harmlessly; new wrapper starts with system-theme fallback.

Ship both web and native changes. No DB migration or preference reset. APK distribution/install remains owner controlled. Chromium tests do not prove Pixel cutout/rotation/gesture-bar behavior, keyboard resize, physical icon contrast or Google TV immersive acceptance.
