# AI Code Review Agent branding

The approved AI Code Review Agent (ACR) brand identity uses the recovered original raster concept and its emblem-only raster exports, approved by Eric Nolan on **2026-12-05** (matching the live portfolio icon).

## Approved raster assets

| File                  | Dimensions        | Role                                                                                                                                      | SHA-256                                                            |
| --------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `logo-original.png`   | `1254 × 1254` RGB | Active README logo — untouched recovered original raster concept (with `ACR` wordmark)                                                    | `5DDF7D482A4458BF331FD9341A8EB9067CF1BDB23536DEDDBA03FA315CA3B403` |
| `emblem-crop-960.png` | `960 × 960` RGB   | Emblem-only square crop master derived from `logo-original.png`                                                                           | `909E564ECD398DDE500CCD22CCE8481CDC0B3CB64A027A6B43FC97DFEB875FF8` |
| `icon-128.png`        | `128 × 128` RGB   | Approved 128px icon export (byte-for-byte match to the live icon at https://unyieldingclaw.com/project-icons/acr.png, checked 2026-12-05) | `090CB48DEAB73DCA04DBA27D50B66EDA5133C2E8311CA4315631552A1B08F634` |

### Provenance & crop/padding method

- **Original archive:** `PMB-ACR-approved-branding-assets.zip` (SHA-256 `7B663CCB574EB0E3B5E49886D4209438618DF23790CC70B789570034E07448D2`), member `PMB-ACR-branding-kit/acr/approved-concept-original.png`.
- **Emblem-only square master (`emblem-crop-960.png`):** Untouched emblem crop `(146, 0, 1106, 836)` (`960 × 836`, stopping 8px above the `y = 844` wordmark so the wider `905 × 696` emblem stays completely uncropped) centered vertically (`+24px` y-offset, placing emblem center `y = 456.5` at `480.5`) on a `960 × 960` RGB canvas filled with the exact sampled background `#010820` (`RGB(1, 8, 32)`). Zero redrawing, zero recoloring, zero cropping of emblem pixels, and zero simplification.
- **128px export (`icon-128.png`):** Direct `128 × 128` Lanczos downsampling from `emblem-crop-960.png`.

## Superseded legacy vector adaptations (retained, not active)

The following earlier SVG vector adaptations and derived PNG exports from PR #106 remain in this directory for historical reference and were not deleted, but they are **superseded** by the approved raster assets above. The SVG artwork is a vector **adaptation**, not an exact trace of the originally generated concept.

- `logo.svg` and `logo-1024.png` — full logo on dark navy.
- `logo-transparent.svg` and `logo-transparent-1024.png` — transparent-background wordmark.
- `icon.svg` — scalable square symbol.
- `icon-small.svg` — simplified vector mark for smaller presentation sizes.
- `icon-32.png`, `icon-64.png`, `icon-256.png`, `icon-512.png`, `icon-1024.png` — exported PNG icon sizes. The earlier `icon-128.png` export was replaced by the approved raster export above.
- `icon-monochrome-dark.svg`, `icon-monochrome-light.svg` — monochrome variants for appropriate backgrounds.
- `social-preview.svg` and `social-preview-1280x640.png` — GitHub sharing preview source and image.

## GitHub social preview

`social-preview-1280x640.png` **is committed here**, but it is still the earlier superseded vector adaptation. GitHub's repository **Settings → General → Social preview → Edit** setting must be configured separately; committing an image does **not** automatically activate it as the repository's social preview. On 2026-12-05 the repository had no custom social preview set. Producing and setting a raster-matched one remains a separate follow-up step. No repository administration setting was changed in this PR.

## VS Code extension

`vscode-extension/package.json` has no `icon` field and no branding assets were modified there; any extension Marketplace icon packaging remains a separate follow-up.

Palette: navy `#020B22`, electric blue `#086BFF`, cyan `#05ECF7`, mint `#00E8C4` and (ACR diff) coral `#FF496A`.

Branding is documentation/media only: no runtime, package, CI, tests, release gates or global agent configuration changed.
