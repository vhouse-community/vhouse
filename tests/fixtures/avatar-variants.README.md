# Synthetic avatar variants

All are generated solids, not photographs:
- `avatar-16bit.png`: Pillow-created 64×64 16-bit grayscale value 30000.
- `avatar-animation.apng`: Pillow-created 64×64 RGBA red/blue two-frame animation (70 ms each).
- `avatar-jpegxl.jxl`: FFmpeg libjxl 64×64 purple RGB still, bare codestream (no container).
- `avatar-jp2.jp2`: ImageMagick/OpenJPEG 64×64 purple JPEG 2000 still.

None contains private or third-party image content. The browser tests verify actual decoded, normalized avatar output where the client has a decoder, or helpful fallback where it does not.
