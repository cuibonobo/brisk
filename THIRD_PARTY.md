# Third-party code

Brisk is licensed under Apache 2.0 (see `LICENSE`). These parts are not ours and keep their own licenses.

## Review page

`apps/review/vendor/` holds unmodified copies of:

| Library | Version | License |
|---|---|---|
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | 1.66.8 | MPL 2.0, in `vendor/mediabunny.LICENSE` |
| [fflate](https://github.com/101arrowz/fflate) | 0.8.4 | MIT, in `vendor/fflate.LICENSE` |

Mediabunny's file is minified. Its source is at the link above, under the same version number.

## Shot format prototype

`spike/gpu/brisk_gpu.js` is compiled from our `brisk_gpu.cpp` and the libraries below. Their license texts are in `spike/gpu/licenses/`.

| Library | Version | License |
|---|---|---|
| [rive-runtime](https://github.com/rive-app/rive-runtime) | commit `bf865e6` | MIT |
| [HarfBuzz](https://github.com/rive-app/harfbuzz) (Rive's fork) | `rive_13.1.1` | Old MIT |
| [SheenBidi](https://github.com/Tehreer/SheenBidi) | 2.6 | Apache 2.0 |
| [Yoga](https://github.com/rive-app/yoga) (Rive's fork) | `rive_yoga_b40b7659aa14` | MIT |
| [libpng](https://github.com/glennrp/libpng) | 1.6 (`libpng16` branch) | libpng |
| [zlib](https://github.com/madler/zlib) | 1.3.1 | zlib |
| [Emscripten](https://github.com/emscripten-core/emscripten) runtime, with musl and libc++ | 4.0.23 | MIT; Apache 2.0 with LLVM exceptions for libc++ |

The prototype also loads Rive's Canvas package (MIT) from jsDelivr when its own renderer can't run, and the Barlow font from Google Fonts. Neither is stored here.
