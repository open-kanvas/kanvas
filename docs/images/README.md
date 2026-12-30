# Screenshot provenance

The README uses these screenshots, in this order, in two rows of five:

| Full-size image | Caption | Preview |
| --- | --- | --- |
| [001.png](001.png) | Choropleth | [WebP](thumbs/001.webp) |
| [008.png](008.png) | Data charts | [WebP](thumbs/008.webp) |
| [024.png](024.png) | Code | [WebP](thumbs/024.webp) |
| [033.png](033.png) | Checklist | [WebP](thumbs/033.webp) |
| [035.png](035.png) | Calendar | [WebP](thumbs/035.webp) |
| [040.png](040.png) | Signage | [WebP](thumbs/040.webp) |
| [048.png](048.png) | Weather | [WebP](thumbs/048.webp) |
| [067.png](067.png) | Flashcards | [WebP](thumbs/067.webp) |
| [096.png](096.png) | Presentations | [WebP](thumbs/096.webp) |
| [102.png](102.png) | Kiosk | [WebP](thumbs/102.webp) |

Full-size PNGs and WebP previews are copied unchanged from open-kanvas/kanvas-website, verified main commit 63947fa2324b9e7219be21ff73d36878ad1febd1, respectively assets/gallery/full/ and assets/gallery/thumbs/. SHA-256 values are pinned in tests/fixtures/readme-images.json and checked by the README test.

024.png and 033.png were already present and match that source byte for byte. 052.png and 054.png remain available here but are no longer shown in the README; their original source is website commit d1bfa3d3b66ac22a7796f17e1542e817688be1bd, assets/gallery/full/.

## Videos

Below the screenshots, the README shows two stills that open a film on the website:

| Still | Film |
| --- | --- |
| [videos/open-source.svg](videos/open-source.svg) | https://open-kanvas.ai/assets/videos/kanvas-open-source.mp4, 1:09 |
| [videos/forty-lines.svg](videos/forty-lines.svg) | https://open-kanvas.ai/assets/videos/kanvas-explained-3-forty-lines.mp4, 1:20 |

GitHub does not play video from a link inside a README, so each still links to the film. The films live in open-kanvas/kanvas-website, assets/videos/, which keeps this repository small to clone. Replacing a film there at the same address needs no change here, except to the time on the still if its length changes.

The stills are drawn after a frame of each film and contain no fonts or external references: the lettering is outlined from Inter and JetBrains Mono, both under the SIL Open Font License.
