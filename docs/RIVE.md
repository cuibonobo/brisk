# Can Rive's GPU renderer draw Brisk shots?

**Yes.** The browser build draws the inked shot correctly at 1920x1080. On a GeForce 2070 SUPER in Firefox with a 144 Hz screen it ran at 112 frames per second the first time and 120 to 140 after that. An Apple silicon Mac and a weak laptop are still to be tested.

Tested against rive-runtime `bf865e6`, native C++ with OpenGL 4.5 on a software rasterizer (Mesa llvmpipe), at 1920x1080. No `.riv` file is involved: `spike/gpu/brisk_gpu.cpp` calls the C++ drawing interface directly.

| Question | Result |
|---|---|
| Matches the Canvas2D player | Yes. Over 5 frames, the average difference is under 0.2 levels of 255, all at edges |
| A note changes only what it should | Yes. 12 predicted frames, same region, in both antialiasing modes |
| Scrub order changes a frame | No in the default mode. In MSAA, 1 of 12 shuffled frames had 37 pixels off by 1 level |
| Textured, varying-width outlines | Yes, as ribbon meshes built from the vector path |
| Grain inside fills | Yes, with a workaround (below) |
| Outlined limbs without joint seams | Yes, by redrawing both fills inside a circle at the joint |
| Vector mattes, multiply, soft edges | Yes, built in |
| Soft alpha mattes | Not built in. Added with a small shader of ours |
| Transparent export | Yes, within 3 levels of an opaque render |
| 21 inked characters, 1,369 draws | Correct. CPU time to evaluate and encode averaged about 3 ms a frame over 48 frames |

## Quirks to know

1. **Textured fills smear on long thin shapes** in Rive's atomic mode. The edge softening grows with the shape's aspect ratio. Our binding clips and fills a padded square instead. Worth reporting upstream.
2. **Feathered fills draw nothing** unless the path uses the clockwise fill rule.
3. Texture matrices work in unit image space, not pixels.
4. On the web, Rive uses pixel local storage only on Apple silicon Macs. Elsewhere expect MSAA.
5. Blur works on shapes only. Blurring a whole layer, and most compositing effects, would be our own shaders.

## Not tested

- Frame rate on Apple silicon, integrated graphics, at 4K, or with crowds.
- Mesh deformers. Rive draws image meshes, but bending vector outlines is our job.
- Other platforms: Metal, Direct3D, Vulkan. Rive has backends; our binding covers OpenGL and WebGL.

## The published web packages (2.60 and 2.61)

- The **WebGL2** package has type definitions for paths and paints but doesn't expose them at run time. It can only draw `.riv` files.
- The **Canvas2D** package does expose them, but draws through the browser's 2D canvas instead of the GPU renderer. The spike uses it as a fallback.
- In that package, `transform` takes six numbers, and draws appear only after `beginFrame()` and `resolveAnimationFrame()`.

## Rerun the native tests

```
cd spike
python3 gpu/prep-textures.py
RIVE=/path/to/rive-runtime gpu/build-native.sh          # see the script for building Rive first
node gpu/make-stream.mjs shots/ink-test /tmp/s.bin 1-48
gpu/out/native /tmp/s.bin 1920 1080 0 /tmp/out.rgba     # 0 = Rive's choice, 4 = MSAA
ffmpeg -f rawvideo -pix_fmt rgba -s 1920x1080 -r 24 -i /tmp/out.rgba out.mp4
```
