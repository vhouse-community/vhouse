import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { avatarAccept, avatarRaster } from '../apps/web/lib/prepare-avatar';

test('profile raster sniffing refuses active/spoofed formats and detects dimensions without decoding',()=>{
  const accepted=avatarAccept.split(',');
  for(const extension of ['.jpg','.jpeg','.jfif','.png','.apng','.webp','.gif','.avif','.avifs','.bmp','.ico','.tif','.tiff','.heic','.heif','.jxl','.jp2']) assert.ok(accepted.includes(extension),extension);
  assert.ok(!accepted.includes('image/svg+xml')&&!accepted.includes('image/*'));
  const png=Buffer.alloc(24);
  png.set([137,80,78,71,13,10,26,10]);
  png.writeUInt32BE(8000,16);png.writeUInt32BE(9000,20);
  assert.deepEqual(avatarRaster(png),{mime:'image/png',pixels:72_000_000});
  const jpeg=Buffer.from([255,216,255,192,0,7,8,0,64,0,32]);
  assert.deepEqual(avatarRaster(jpeg),{mime:'image/jpeg',pixels:2048});
  assert.equal(avatarRaster(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')),undefined);
  assert.equal(avatarRaster(Buffer.from('%PDF-1.7')),undefined);
  assert.equal(avatarRaster(Buffer.from('0000ftypisom0000mp42')),undefined);
  for(const [file,mime] of [['avatar-hevc-64.heic','image/heic'],['avatar-jpegxl.jxl','image/jxl'],['avatar-jp2.jp2','image/jp2']] as const) {
    assert.equal(avatarRaster(readFileSync(resolve('tests/fixtures',file)))?.mime,mime);
  }
  const brand=Buffer.from([0,0,0,20,...Buffer.from('ftypmif1'),0,0,0,0,...Buffer.from('avif')]);
  assert.equal(avatarRaster(brand)?.mime,'image/avif');
});
