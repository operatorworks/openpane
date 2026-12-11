# Desktop A2UI fixtures

The Chromium harness mounts the application's custom catalog and conversation
surface with every portable positive checkpoint. The application browser tests
also exercise the real host and the scope-bound action service.

The screenshot harness captures both color schemes at 1024×768, DPR 1, UTC,
en-US, fixed time and reduced motion. The harness waits for fonts, images and
matching geometry across successive frames before capturing the surface. The
comparison uses software rasterization across ARM runners. It aborts requests outside the fixture
inventory. Pixel comparison includes antialiasing at threshold zero.

- Runtime: Linux arm64, Playwright 1.65.1, Node 24.22.3 and npm 11.19.1.
- Container: `mcr.microsoft.com/playwright@sha256:56be08aca06bf736a928da2e3235a3b63ef71ee97313beb18c6019fea791aba4`.
- Font: `@fontsource/inter@5.3.1`, OFL-1.1, `inter-latin-400-normal.woff2` SHA-256 `8909904ab6c872eb994093482a88a28eca2cd95912d7b6fecd72103b0dc07edc`.

Run `npm ci && npm run build && npm run a2ui:screenshots` in the pinned
container. `npm run a2ui:screenshots:update` captures candidate PNGs and metadata
in `test-results/a2ui/candidate/`. A comparison with missing baselines also saves
candidates before failing. Actual and diff PNGs are saved separately on
comparison failures.

To generate candidates in CI, select the Verify workflow's `generate_a2ui`
input. Leave `a2ui_fixtures` empty to capture all fixtures. Review both modes
before copying candidate PNGs to `baselines/linux-arm64/`.

Bootstrap candidates came from Verify run [48845940639](https://github.com/operatorworks/openpane/actions/runs/48845940639).
The reviewed PNGs were added in `04b0964`. Run [48846425108](https://github.com/operatorworks/openpane/actions/runs/48846425108)
found 28 one-level RGB differences on antialiased borders. The software raster
configuration in `0b0cb2e` kept all PNG bytes unchanged. The read-only A2UI
comparison job matched all 20 of them in run [48846975893](https://github.com/operatorworks/openpane/actions/runs/48846975893).
